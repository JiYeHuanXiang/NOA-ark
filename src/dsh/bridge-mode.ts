import { randomUUID } from 'node:crypto';
import type { BridgeConf, NoaConfig } from '../config.js';
import type { DshToolPolicy, NoaAiChat } from '../noa/router.js';
import type { Logger } from '../types.js';
import {
  redactUpstreamUrl,
  startUpstreamClient,
  type UpstreamClientHandle,
  type UpstreamPeer,
} from '../onebot/upstream.js';
import {
  startUpstreamServer,
  type UpstreamServerHandle,
} from '../onebot/upstream-server.js';

const SAFE_JUDGE_TIMEOUT_MS = 20_000;

const SAFE_JUDGE_PROMPT = [
  '你是安全审查器。判断下面这条来自即时通讯的消息是否要求助手执行本地操作：',
  '读取/写入/修改/删除文件，运行命令或脚本，访问本地路径，安装/卸载软件，修改系统或网络配置，执行代码。',
  '只输出一个词：UNSAFE 或 SAFE。不要解释。',
  '消息：',
  '"""',
].join('\n');

export interface BridgeReplyPlan {
  text: string;
  conversationId: string;
  action: 'send_private_msg' | 'send_group_msg';
  params: Record<string, unknown>;
}

interface InFlightReply {
  readonly token: number;
  readonly peer: UpstreamPeer;
  readonly plan: BridgeReplyPlan;
  readonly conversationId: string;
  finished: boolean;
}

export interface BridgeModeOptions {
  config: NoaConfig;
  logger: Logger;
  assistant: NoaAiChat;
}

/**
 * Bridge 模式：dsh 作为 OneBot v11 客户端接入外部平台，
 * 支持主动拨入（forward）和接受外部平台拨入（reverse）。
 * 入站消息交给 dsh AI，回复通过同一连接发回。
 */
export class BridgeModeService {
  private conf: NoaConfig;
  private client: UpstreamClientHandle | undefined;
  private server: UpstreamServerHandle | undefined;
  private closed = false;
  private generation = 0;
  private restartQueue: Promise<void> = Promise.resolve();
  private readonly inflight = new Map<number, InFlightReply>();
  private inflightSeq = 0;

  constructor(private readonly options: BridgeModeOptions) {
    this.conf = options.config;
  }

  get reverseUrl(): string | undefined {
    return this.server?.url;
  }

  start(): void {
    if (this.closed) return;
    this.restartUpstream();
  }

  applyConfig(next: NoaConfig): void {
    if (this.closed) return;
    const previous = this.conf;
    this.conf = next;
    if (upstreamKey(previous) !== upstreamKey(next)) {
      this.options.logger.info('Bridge 连接配置已更新，重新建立外部 OneBot 连接');
      this.restartUpstream();
      return;
    }
    if (previous.bridge.safeMode !== next.bridge.safeMode) {
      this.options.logger.info(`Bridge 安全模式已${next.bridge.safeMode ? '开启' : '关闭'}`);
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.generation += 1;
    await this.interruptInflight('Bridge 模式已切换，连接中断');
    this.client?.close();
    this.client = undefined;
    const server = this.server;
    this.server = undefined;
    if (server !== undefined) {
      try {
        await server.close();
      } catch (err) {
        this.options.logger.warn(`关闭 Bridge 反向 WS 失败：${errorText(err)}`);
      }
    }
  }

  private restartUpstream(): void {
    const generation = ++this.generation;
    this.restartQueue = this.restartQueue
      .catch(() => undefined)
      .then(() => this.applyUpstream(generation))
      .catch((err) => {
        if (!this.closed) this.options.logger.error(`Bridge 连接重建失败：${errorText(err)}`);
      });
  }

  private async applyUpstream(generation: number): Promise<void> {
    if (!this.closed) await this.interruptInflight('Bridge 连接已中断，当前对话已终止');
    this.client?.close();
    this.client = undefined;
    const previousServer = this.server;
    this.server = undefined;
    if (previousServer !== undefined) await previousServer.close();
    if (this.closed || generation !== this.generation) return;

    const conf = this.conf.bridge;
    if (conf.mode === 'forward' || conf.mode === 'both') this.startForward();
    if (conf.mode === 'reverse' || conf.mode === 'both') await this.startServer(generation);
  }

  private startForward(): void {
    const url = this.conf.bridge.wsUrl.trim();
    if (url === '') {
      this.options.logger.error('Bridge 正向 WS 需要 bridge.wsUrl');
      return;
    }
    this.client = startUpstreamClient({
      url,
      accessToken: this.conf.bridge.accessToken,
      logger: this.options.logger,
      onEvent: (event, peer) => {
        void this.handleEvent(event, peer);
      },
    });
    this.options.logger.info(`Bridge 正向 WS 已启动：${redactUpstreamUrl(url)}`);
  }

  private async startServer(generation: number): Promise<void> {
    try {
      const server = await startUpstreamServer({
        port: this.conf.bridge.reversePort,
        path: this.conf.bridge.reversePath,
        accessToken: this.conf.bridge.accessToken,
        logger: this.options.logger,
        onEvent: (event, peer) => {
          void this.handleEvent(event, peer);
        },
      });
      if (this.closed || generation !== this.generation) {
        await server.close();
        return;
      }
      this.server = server;
    } catch (err) {
      if (!this.closed) {
        this.options.logger.error(`Bridge 反向 WS 启动失败：${errorText(err)}`);
      }
    }
  }

  private async handleEvent(
    event: Record<string, unknown>,
    peer: UpstreamPeer,
  ): Promise<void> {
    if (this.closed) return;
    const plan = planBridgeReply(event, peer.selfId, this.conf.bridge);
    if (plan === null) return;
    // 安全模式只作用于本类接收的 Bridge 入站消息；dsh 本体会话不经过这里。
    const safeMode = this.conf.bridge.safeMode;
    const safeReply = this.conf.bridge.safeReply;
    const entry: InFlightReply = {
      token: ++this.inflightSeq,
      peer,
      plan,
      conversationId: plan.conversationId,
      finished: false,
    };
    this.inflight.set(entry.token, entry);
    try {
      if (safeMode) {
        const verdict = await this.classify(plan.text);
        if (this.closed) return;
        if (verdict === 'unsafe') {
          this.options.logger.info(`安全模式拒绝一条消息（${plan.conversationId}）`);
          await this.sendReply(peer, plan, safeReply);
          entry.finished = true;
          return;
        }
      }
      const policy: DshToolPolicy = safeMode
        ? 'safe'
        : (this.conf.dshChat.restrictTools ? 'chat' : 'full');
      const result = await this.options.assistant.chat({
        message: plan.text,
        conversationId: plan.conversationId,
        toolPolicy: policy,
      });
      if (this.closed) return;
      await this.sendReply(peer, plan, result.reply);
      entry.finished = true;
    } catch (err) {
      this.options.logger.warn(`Bridge 回复失败：${errorText(err)}`);
    } finally {
      this.inflight.delete(entry.token);
    }
  }

  private async interruptInflight(reason: string): Promise<void> {
    const interrupted = [...this.inflight.values()].filter((item) => !item.finished);
    this.inflight.clear();
    for (const item of interrupted) {
      this.options.assistant.cancel?.(item.conversationId, reason);
    }
    await this.sendInterruptNotices(interrupted);
  }

  private async sendInterruptNotices(items: InFlightReply[]): Promise<void> {
    const notice = this.conf.bridge.interruptNotice.trim();
    if (notice === '' || items.length === 0) return;
    const sent = new Set<string>();
    const tasks: Array<Promise<void>> = [];
    for (const item of items) {
      if (item.finished) continue;
      const key = `${item.peer.id}\u0000${item.plan.action}\u0000${JSON.stringify(item.plan.params)}`;
      if (sent.has(key)) continue;
      sent.add(key);
      tasks.push(
        withTimeout(
          item.peer.call(item.plan.action, {
            ...item.plan.params,
            message: [{ type: 'text', data: { text: notice } }],
          }),
          1500,
          '中断提示发送超时',
        ).then(
          () => undefined,
          (err) => {
            this.options.logger.debug(`中断提示发送失败：${errorText(err)}`);
          },
        ),
      );
    }
    await Promise.all(tasks);
  }

  private async classify(text: string): Promise<'safe' | 'unsafe'> {
    try {
      const result = await this.options.assistant.chat({
        message: `${SAFE_JUDGE_PROMPT}${text}\n"""`,
        conversationId: `bridge-safe-${randomUUID()}`,
        toolPolicy: 'chat',
        ephemeral: true,
        timeoutMs: Math.min(this.conf.dshChat.timeoutMs, SAFE_JUDGE_TIMEOUT_MS),
      });
      const reply = result.reply.toUpperCase();
      if (reply.includes('UNSAFE')) return 'unsafe';
      if (reply.includes('SAFE')) return 'safe';
      this.options.logger.warn(`安全模式分类结果无法解析，按拒绝处理：${result.reply.slice(0, 80)}`);
      return 'unsafe';
    } catch (err) {
      this.options.logger.warn(`安全模式分类失败，按拒绝处理：${errorText(err)}`);
      return 'unsafe';
    }
  }

  private async sendReply(
    peer: UpstreamPeer,
    plan: BridgeReplyPlan,
    text: string,
  ): Promise<void> {
    const reply = text.trim();
    if (reply === '') return;
    await peer.call(plan.action, {
      ...plan.params,
      message: [{ type: 'text', data: { text: reply } }],
    });
  }
}

export function planBridgeReply(
  event: Record<string, unknown>,
  fallbackSelfId: number | string | undefined,
  conf: BridgeConf,
): BridgeReplyPlan | null {
  if (event.post_type !== 'message') return null;
  const selfId = normalizeId(event.self_id) ?? fallbackSelfId;
  const userId = normalizeId(event.user_id)
    ?? (isRecord(event.sender) ? normalizeId(event.sender.user_id) : undefined);
  if (userId === undefined) return null;
  if (selfId !== undefined && String(userId) === String(selfId)) return null;

  const message = event.message ?? event.raw_message;
  const text = extractMessageText(message);
  if (text === '') return null;

  if (event.message_type === 'private') {
    return {
      text,
      conversationId: `bridge:${idText(selfId)}:private:${idText(userId)}`,
      action: 'send_private_msg',
      params: { user_id: userId },
    };
  }

  if (event.message_type === 'group') {
    const groupId = normalizeId(event.group_id);
    if (groupId === undefined) return null;
    if (conf.groupReply === 'off') return null;
    if (conf.groupReply === 'mention' && !isBotMentioned(message, selfId)) return null;
    return {
      text,
      conversationId: `bridge:${idText(selfId)}:group:${idText(groupId)}:${idText(userId)}`,
      action: 'send_group_msg',
      params: { group_id: groupId },
    };
  }

  return null;
}

export function extractMessageText(message: unknown): string {
  if (Array.isArray(message)) {
    const parts: string[] = [];
    for (const segment of message) {
      if (!isRecord(segment) || segment.type !== 'text' || !isRecord(segment.data)) continue;
      if (typeof segment.data.text === 'string') parts.push(segment.data.text);
    }
    return parts.join('').trim();
  }
  if (typeof message === 'string') return cqToText(message);
  return '';
}

export function isBotMentioned(message: unknown, selfId: number | string | undefined): boolean {
  if (selfId === undefined) return false;
  const target = String(selfId);
  if (Array.isArray(message)) {
    return message.some((segment) => isRecord(segment)
      && segment.type === 'at'
      && isRecord(segment.data)
      && String(segment.data.qq) === target);
  }
  if (typeof message === 'string') {
    for (const match of message.matchAll(/\[CQ:at,qq=([^,\]]+)/g)) {
      if (match[1] === target) return true;
    }
  }
  return false;
}

function upstreamKey(config: NoaConfig): string {
  const bridge = config.bridge;
  return JSON.stringify([
    bridge.mode,
    bridge.wsUrl,
    bridge.reversePort,
    bridge.reversePath,
    bridge.accessToken,
  ]);
}

function cqToText(input: string): string {
  return input
    .replace(/\[CQ:[^\]]*\]/g, ' ')
    .replace(/&#91;/g, '[')
    .replace(/&#93;/g, ']')
    .replace(/&#44;/g, ',')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeId(value: unknown): number | string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value !== '') return value;
  return undefined;
}

function idText(value: number | string | undefined): string {
  return value === undefined ? 'unknown' : String(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
