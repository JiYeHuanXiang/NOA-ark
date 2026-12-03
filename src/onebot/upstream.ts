import { WebSocket } from 'ws';
import type { Logger } from '../types.js';

export interface UpstreamPeer {
  readonly id: string;
  readonly selfId: number | string | undefined;
  call(action: string, params?: Record<string, unknown>): Promise<unknown>;
}

export interface UpstreamClientOptions {
  url: string;
  accessToken?: string;
  logger: Logger;

  onEvent: (event: Record<string, unknown>, peer: UpstreamPeer) => void;

  reconnectDelayMs?: number;

  actionTimeoutMs?: number;
}

export interface UpstreamClientHandle {
  readonly connected: boolean;
  readonly selfId: number | string | undefined;
  call(action: string, params?: Record<string, unknown>): Promise<unknown>;
  close(): void;
}

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

/**
 * Connect to an external OneBot v11 platform as a Universal WS client.
 * The platform is the server: it pushes events and answers action calls.
 */
export function startUpstreamClient(options: UpstreamClientOptions): UpstreamClientHandle {
  const { logger } = options;
  const target = buildTarget(options.url, options.accessToken ?? '');
  const displayTarget = redactUpstreamUrl(options.url);
  const pending = new Map<string, PendingCall>();
  let socket: WebSocket | undefined;
  let selfId: number | string | undefined;
  let connected = false;
  let stopping = false;
  let attempt = 0;
  let seq = 0;

  const peer: UpstreamPeer = {
    id: 'forward',
    get selfId(): number | string | undefined {
      return selfId;
    },
    call: (action, params = {}) => call(action, params),
  };

  void loop();

  async function loop(): Promise<void> {
    while (!stopping) {
      try {
        await connectOnce();
      } catch (err) {
        logger.warn(`外部 OneBot 平台连接失败（${displayTarget}）：${errorText(err)}`);
      }
      if (stopping) break;
      attempt += 1;
      const base = options.reconnectDelayMs ?? 1000;
      const delay = Math.min(60_000, base * 2 ** Math.min(attempt, 6));
      await sleep(delay);
    }
  }

  function connectOnce(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const current = new WebSocket(target, {
        headers: options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {},
      });
      socket = current;
      let opened = false;

      current.on('open', () => {
        opened = true;
        connected = true;
        attempt = 0;
        logger.info(`外部 OneBot 平台已连接：${displayTarget}`);
      });

      current.on('message', (raw) => {
        handleMessage(String(raw));
      });

      current.on('close', () => {
        if (socket === current) {
          socket = undefined;
          connected = false;
        }
        if (opened) logger.warn(`外部 OneBot 平台连接已断开，准备重连：${displayTarget}`);
        rejectPending(new Error('外部 OneBot 平台连接已断开'));
        resolve();
      });

      current.on('error', (err) => {
        if (!opened) {
          reject(err instanceof Error ? err : new Error(String(err)));
          return;
        }
        logger.warn(`外部 OneBot 平台连接错误：${errorText(err)}`);
      });
    });
  }

  function handleMessage(text: string): void {
    let frame: unknown;
    try {
      frame = JSON.parse(text);
    } catch {
      logger.warn('外部 OneBot 消息不是合法 JSON');
      return;
    }
    if (!isRecord(frame)) return;

    const echo = frame.echo;
    if (typeof echo === 'string' || typeof echo === 'number') {
      const key = String(echo);
      const entry = pending.get(key);
      if (entry !== undefined) {
        pending.delete(key);
        clearTimeout(entry.timer);
        const failure = responseFailure(frame);
        if (failure !== null) entry.reject(new Error(`OneBot 动作失败：${failure}`));
        else entry.resolve(frame.data);
        return;
      }
    }

    if (isId(frame.self_id)) selfId = frame.self_id;
    const postType = frame.post_type;
    if (typeof postType !== 'string' || postType === '') return;
    if (postType === 'meta_event') {
      if (frame.meta_event_type === 'lifecycle') {
        logger.info(`外部 OneBot 平台就绪（self_id=${String(selfId ?? '未知')}）`);
      }
      return;
    }
    try {
      options.onEvent(frame, peer);
    } catch (err) {
      logger.warn(`外部 OneBot 事件处理失败：${errorText(err)}`);
    }
  }

  function call(action: string, params: Record<string, unknown> = {}): Promise<unknown> {
    if (stopping) return Promise.reject(new Error('外部 OneBot 客户端已关闭'));
    if (socket === undefined || socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('外部 OneBot 平台未连接'));
    }
    const echo = `noa-bridge-${++seq}`;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(echo);
        reject(new Error(`OneBot 动作 ${action} 等待响应超时`));
      }, options.actionTimeoutMs ?? 30_000);
      timer.unref?.();
      pending.set(echo, { resolve, reject, timer });
      try {
        socket!.send(JSON.stringify({ action, params, echo }));
      } catch (err) {
        clearTimeout(timer);
        pending.delete(echo);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  function close(): void {
    if (stopping) return;
    stopping = true;
    rejectPending(new Error('外部 OneBot 客户端已关闭'));
    const current = socket;
    socket = undefined;
    connected = false;
    if (current === undefined) return;
    try {
      if (current.readyState === WebSocket.OPEN) current.close();
      else current.terminate();
    } catch {

    }
  }

  function rejectPending(error: Error): void {
    for (const [key, entry] of pending) {
      pending.delete(key);
      clearTimeout(entry.timer);
      entry.reject(error);
    }
  }

  return {
    get connected(): boolean {
      return connected;
    },
    get selfId(): number | string | undefined {
      return selfId;
    },
    call,
    close,
  };
}

export function responseFailure(frame: Record<string, unknown>): string | null {
  const message = typeof frame.message === 'string' && frame.message !== '' ? frame.message : '';
  if (frame.status === 'failed' || frame.status === false) {
    return message || '外部 OneBot 平台返回失败';
  }
  if (typeof frame.retcode === 'number' && frame.retcode !== 0) {
    return message || `retcode=${frame.retcode}`;
  }
  return null;
}

function buildTarget(url: string, token: string): string {
  if (token === '') return url;
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has('access_token')) parsed.searchParams.set('access_token', token);
    return parsed.toString();
  } catch {
    return url;
  }
}

export function redactUpstreamUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.searchParams.has('access_token')) parsed.searchParams.set('access_token', '***');
    return parsed.toString();
  } catch {
    return url;
  }
}

function isId(value: unknown): value is number | string {
  return typeof value === 'number' || (typeof value === 'string' && value !== '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function sleep(ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}
