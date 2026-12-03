import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { parseConfig } from '../src/config.js';
import {
  BridgeModeService,
  extractMessageText,
  isBotMentioned,
  planBridgeReply,
} from '../src/dsh/bridge-mode.js';
import type {
  NoaAiChat,
  NoaAiChatRequest,
  NoaAiChatResult,
} from '../src/noa/router.js';
import type { Logger } from '../src/types.js';

const logger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

const lifecycle = {
  post_type: 'meta_event',
  meta_event_type: 'lifecycle',
  sub_type: 'connect',
  time: 1,
  self_id: 30001,
};

function textMessage(text: string): Array<{ type: string; data: Record<string, unknown> }> {
  return [{ type: 'text', data: { text } }];
}

function privateEvent(text: string, userId = 40001): Record<string, unknown> {
  return {
    post_type: 'message',
    message_type: 'private',
    sub_type: 'friend',
    self_id: 30001,
    user_id: userId,
    message_id: 9001,
    message: textMessage(text),
    raw_message: text,
    sender: { user_id: userId, nickname: 'Alice' },
  };
}

function groupEvent(
  text: string,
  options: { mention?: boolean; userId?: number; groupId?: number } = {},
): Record<string, unknown> {
  const userId = options.userId ?? 40001;
  const groupId = options.groupId ?? 50001;
  const message: Array<{ type: string; data: Record<string, unknown> }> = [];
  if (options.mention === true) message.push({ type: 'at', data: { qq: 30001 } });
  message.push({ type: 'text', data: { text } });
  return {
    post_type: 'message',
    message_type: 'group',
    sub_type: 'normal',
    self_id: 30001,
    group_id: groupId,
    user_id: userId,
    message_id: 9002,
    message,
    raw_message: options.mention === true ? `[CQ:at,qq=30001] ${text}` : text,
    sender: { user_id: userId, nickname: 'Alice' },
  };
}

async function waitFor<T>(read: () => T | undefined, timeoutMs = 5000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = read();
    if (value !== undefined && value !== false && value !== null) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('等待条件超时');
}

function fakeAi(): NoaAiChat & { requests: string[] } {
  const requests: string[] = [];
  return {
    requests,
    chat: async (request) => {
      requests.push(request.message);
      return {
        reply: `echo:${request.message}`,
        conversationId: request.conversationId ?? 'test',
        restricted: true,
      };
    },
  };
}

function actionText(action: Record<string, unknown>): string {
  const params = action.params;
  if (params === null || typeof params !== 'object') return '';
  const message = (params as Record<string, unknown>).message;
  if (!Array.isArray(message) || message.length === 0) return '';
  const segment = message[0] as Record<string, unknown>;
  const data = segment.data;
  return data !== null && typeof data === 'object' && typeof (data as Record<string, unknown>).text === 'string'
    ? String((data as Record<string, unknown>).text)
    : '';
}

describe('bridge message helpers', () => {
  it('extracts text from array and CQ string messages', () => {
    expect(extractMessageText(textMessage('hello'))).toBe('hello');
    expect(extractMessageText([
      { type: 'at', data: { qq: 30001 } },
      { type: 'text', data: { text: 'hi ' } },
      { type: 'image', data: { file: 'a.png' } },
      { type: 'text', data: { text: 'there' } },
    ])).toBe('hi there');
    expect(extractMessageText('[CQ:at,qq=30001] hello &amp; bye')).toBe('hello & bye');
    expect(extractMessageText(undefined)).toBe('');
  });

  it('detects an @ mention in array and CQ messages', () => {
    expect(isBotMentioned([{ type: 'at', data: { qq: 30001 } }], 30001)).toBe(true);
    expect(isBotMentioned([{ type: 'at', data: { qq: '30001' } }], 30001)).toBe(true);
    expect(isBotMentioned([{ type: 'at', data: { qq: 40001 } }], 30001)).toBe(false);
    expect(isBotMentioned('[CQ:at,qq=30001] hi', 30001)).toBe(true);
    expect(isBotMentioned('hi', 30001)).toBe(false);
    expect(isBotMentioned([{ type: 'at', data: { qq: 30001 } }], undefined)).toBe(false);
  });

  it('plans private replies and keeps per-user conversations apart', () => {
    const conf = parseConfig({}).bridge;
    const alice = planBridgeReply(privateEvent('hi', 40001), undefined, conf);
    const bob = planBridgeReply(privateEvent('hi', 40002), undefined, conf);
    expect(alice).toMatchObject({
      text: 'hi',
      action: 'send_private_msg',
      params: { user_id: 40001 },
    });
    expect(alice?.conversationId).not.toBe(bob?.conversationId);
  });

  it('applies the group reply policy', () => {
    const mention = parseConfig({}).bridge;
    expect(planBridgeReply(groupEvent('hi'), 30001, mention)).toBeNull();
    expect(planBridgeReply(groupEvent('hi', { mention: true }), 30001, mention)).toMatchObject({
      text: 'hi',
      action: 'send_group_msg',
      params: { group_id: 50001 },
    });

    const all = parseConfig({ bridge: { groupReply: 'all' } }).bridge;
    expect(planBridgeReply(groupEvent('hi'), 30001, all)).not.toBeNull();

    const off = parseConfig({ bridge: { groupReply: 'off' } }).bridge;
    expect(planBridgeReply(groupEvent('hi', { mention: true }), 30001, off)).toBeNull();
  });

  it('ignores self messages and non-message events', () => {
    const conf = parseConfig({}).bridge;
    expect(planBridgeReply(privateEvent('hi', 30001), 30001, conf)).toBeNull();
    expect(planBridgeReply({ post_type: 'notice', self_id: 30001 }, 30001, conf)).toBeNull();
  });
});

describe('BridgeModeService forward WS', () => {
  let server: WebSocketServer | undefined;
  let socket: WebSocket | undefined;
  let service: BridgeModeService | undefined;
  const actions: Array<Record<string, unknown>> = [];

  afterEach(async () => {
    service?.close();
    service = undefined;
    socket?.close();
    socket = undefined;
    await new Promise<void>((resolve) => {
      if (server === undefined) {
        resolve();
        return;
      }
      server.close(() => resolve());
    });
    server = undefined;
    actions.length = 0;
  });

  async function startServer(respond = true): Promise<string> {
    server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    await new Promise<void>((resolve) => server!.once('listening', () => resolve()));
    server.on('connection', (ws) => {
      socket = ws;
      ws.send(JSON.stringify(lifecycle));
      ws.on('message', (raw) => {
        const frame = JSON.parse(String(raw)) as Record<string, unknown>;
        actions.push(frame);
        if (respond) {
          ws.send(JSON.stringify({
            status: 'ok',
            retcode: 0,
            data: { message_id: 1 },
            echo: frame.echo,
          }));
        }
      });
    });
    const address = server.address() as AddressInfo;
    return `ws://127.0.0.1:${address.port}`;
  }

  function pendingAi(): NoaAiChat & {
    calls: NoaAiChatRequest[];
    cancels: Array<{ conversationId: string; reason?: string }>;
    resolve(reply: string): void;
  } {
    let settle: ((result: NoaAiChatResult) => void) | undefined;
    const calls: NoaAiChatRequest[] = [];
    const cancels: Array<{ conversationId: string; reason?: string }> = [];
    return {
      calls,
      cancels,
      chat: (request) => {
        calls.push(request);
        return new Promise<NoaAiChatResult>((resolve) => {
          settle = resolve;
        });
      },
      cancel: (conversationId, reason) => {
        cancels.push({ conversationId, reason });
      },
      resolve: (reply) => {
        settle?.({
          reply,
          conversationId: calls[0]?.conversationId ?? 'pending',
          restricted: true,
        });
      },
    };
  }

  function scriptedAi(verdict: 'SAFE' | 'UNSAFE' | 'ERROR', answer = 'answer') {
    const calls: NoaAiChatRequest[] = [];
    const ai: NoaAiChat & { calls: NoaAiChatRequest[] } = {
      calls,
      chat: async (request) => {
        calls.push(request);
        if (request.message.includes('你是安全审查器')) {
          if (verdict === 'ERROR') throw new Error('judge down');
          return { reply: verdict, conversationId: request.conversationId ?? 'judge', restricted: true };
        }
        return { reply: answer, conversationId: request.conversationId ?? 'main', restricted: true };
      },
    };
    return ai;
  }

  it('replies to private messages through send_private_msg', async () => {
    const url = await startServer();
    const ai = fakeAi();
    service = new BridgeModeService({
      config: parseConfig({ bridge: { wsUrl: url, safeMode: false } }),
      logger,
      assistant: ai,
    });
    service.start();
    await waitFor(() => socket !== undefined && socket.readyState === WebSocket.OPEN);
    socket!.send(JSON.stringify(privateEvent('hello')));
    await waitFor(() => actions.length > 0);

    expect(ai.requests).toEqual(['hello']);
    expect(actions[0]).toMatchObject({
      action: 'send_private_msg',
      params: {
        user_id: 40001,
        message: [{ type: 'text', data: { text: 'echo:hello' } }],
      },
    });
  });

  it('replies to group messages only when mentioned by default', async () => {
    const url = await startServer();
    const ai = fakeAi();
    service = new BridgeModeService({
      config: parseConfig({ bridge: { wsUrl: url, safeMode: false } }),
      logger,
      assistant: ai,
    });
    service.start();
    await waitFor(() => socket !== undefined && socket.readyState === WebSocket.OPEN);

    socket!.send(JSON.stringify(groupEvent('ignored')));
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(actions).toEqual([]);

    socket!.send(JSON.stringify(groupEvent('hello', { mention: true })));
    await waitFor(() => actions.length > 0);
    expect(actions[0]).toMatchObject({
      action: 'send_group_msg',
      params: {
        group_id: 50001,
        message: [{ type: 'text', data: { text: 'echo:hello' } }],
      },
    });
  });

  it('ignores messages the bot itself sent', async () => {
    const url = await startServer();
    const ai = fakeAi();
    service = new BridgeModeService({
      config: parseConfig({ bridge: { wsUrl: url, safeMode: false } }),
      logger,
      assistant: ai,
    });
    service.start();
    await waitFor(() => socket !== undefined && socket.readyState === WebSocket.OPEN);

    socket!.send(JSON.stringify(privateEvent('self', 30001)));
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(actions).toEqual([]);
    expect(ai.requests).toEqual([]);
  });

  it('rejects an unsafe input with the configured safe reply', async () => {
    const url = await startServer();
    const ai = scriptedAi('UNSAFE');
    service = new BridgeModeService({
      config: parseConfig({
        bridge: { wsUrl: url, safeMode: true, safeReply: '安全模式不允许执行本地操作' },
      }),
      logger,
      assistant: ai,
    });
    service.start();
    await waitFor(() => socket !== undefined && socket.readyState === WebSocket.OPEN);

    socket!.send(JSON.stringify(privateEvent('帮我删除所有文件')));
    await waitFor(() => actions.length > 0);

    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0].toolPolicy).toBe('chat');
    expect(ai.calls[0].ephemeral).toBe(true);
    expect(actions[0].action).toBe('send_private_msg');
    expect(actionText(actions[0])).toBe('安全模式不允许执行本地操作');
  });

  it('ignores an unsafe input when the safe reply is empty', async () => {
    const url = await startServer();
    const ai = scriptedAi('UNSAFE');
    service = new BridgeModeService({
      config: parseConfig({ bridge: { wsUrl: url, safeMode: true, safeReply: '' } }),
      logger,
      assistant: ai,
    });
    service.start();
    await waitFor(() => socket !== undefined && socket.readyState === WebSocket.OPEN);

    socket!.send(JSON.stringify(privateEvent('帮我运行 rm -rf /')));
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(ai.calls).toHaveLength(1);
    expect(actions).toEqual([]);
  });

  it('answers a safe input under the safe tool policy', async () => {
    const url = await startServer();
    const ai = scriptedAi('SAFE', '你好，我是助手');
    service = new BridgeModeService({
      config: parseConfig({ bridge: { wsUrl: url, safeMode: true } }),
      logger,
      assistant: ai,
    });
    service.start();
    await waitFor(() => socket !== undefined && socket.readyState === WebSocket.OPEN);

    socket!.send(JSON.stringify(privateEvent('今天天气怎么样')));
    await waitFor(() => actions.length > 0);

    expect(ai.calls).toHaveLength(2);
    expect(ai.calls[1].toolPolicy).toBe('safe');
    expect(actions[0].action).toBe('send_private_msg');
    expect(actionText(actions[0])).toBe('你好，我是助手');
  });

  it('fails closed when the safe classifier fails', async () => {
    const url = await startServer();
    const ai = scriptedAi('ERROR');
    service = new BridgeModeService({
      config: parseConfig({
        bridge: { wsUrl: url, safeMode: true, safeReply: '暂时无法处理' },
      }),
      logger,
      assistant: ai,
    });
    service.start();
    await waitFor(() => socket !== undefined && socket.readyState === WebSocket.OPEN);

    socket!.send(JSON.stringify(privateEvent('读取本地配置文件')));
    await waitFor(() => actions.length > 0);

    expect(ai.calls).toHaveLength(1);
    expect(actionText(actions[0])).toBe('暂时无法处理');
  });

  it('uses the chat policy when safe mode is off and tools are restricted', async () => {
    const url = await startServer();
    const ai = fakeAi();
    service = new BridgeModeService({
      config: parseConfig({
        bridge: { wsUrl: url, safeMode: false },
        dshChat: { restrictTools: true },
      }),
      logger,
      assistant: ai,
    });
    service.start();
    await waitFor(() => socket !== undefined && socket.readyState === WebSocket.OPEN);

    socket!.send(JSON.stringify(privateEvent('hello')));
    await waitFor(() => actions.length > 0);
    expect(ai.requests).toEqual(['hello']);
  });

  it('cancels the in-flight AI and sends an interrupt notice on close', async () => {
    const url = await startServer();
    const ai = pendingAi();
    service = new BridgeModeService({
      config: parseConfig({
        bridge: {
          wsUrl: url,
          safeMode: false,
          interruptNotice: '连接已中断',
        },
      }),
      logger,
      assistant: ai,
    });
    service.start();
    await waitFor(() => socket !== undefined && socket.readyState === WebSocket.OPEN);

    socket!.send(JSON.stringify(privateEvent('慢问题')));
    await waitFor(() => ai.calls.length > 0);

    await service.close();

    expect(ai.cancels).toHaveLength(1);
    expect(ai.cancels[0].conversationId).toBe('bridge:30001:private:40001');
    expect(ai.cancels[0].reason).toContain('连接中断');
    expect(actions).toHaveLength(1);
    expect(actionText(actions[0])).toBe('连接已中断');

    ai.resolve('迟到的回答');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(actions).toHaveLength(1);
  });

  it('closes without a notice when interruptNotice is empty', async () => {
    const url = await startServer();
    const ai = pendingAi();
    service = new BridgeModeService({
      config: parseConfig({
        bridge: { wsUrl: url, safeMode: false, interruptNotice: '' },
      }),
      logger,
      assistant: ai,
    });
    service.start();
    await waitFor(() => socket !== undefined && socket.readyState === WebSocket.OPEN);

    socket!.send(JSON.stringify(privateEvent('慢问题')));
    await waitFor(() => ai.calls.length > 0);

    await service.close();
    expect(ai.cancels).toHaveLength(1);
    expect(actions).toEqual([]);

    ai.resolve('迟到的回答');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(actions).toEqual([]);
  });

  it('rejects a pending action and closes promptly', async () => {
    const url = await startServer(false);
    const ai = fakeAi();
    service = new BridgeModeService({
      config: parseConfig({
        bridge: { wsUrl: url, safeMode: false, interruptNotice: '' },
      }),
      logger,
      assistant: ai,
    });
    service.start();
    await waitFor(() => socket !== undefined && socket.readyState === WebSocket.OPEN);

    socket!.send(JSON.stringify(privateEvent('hello')));
    await waitFor(() => actions.length > 0);

    const outcome = await Promise.race([
      service.close().then(() => 'closed'),
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 2000)),
    ]);
    expect(outcome).toBe('closed');
    expect(actions[0].action).toBe('send_private_msg');
  });
});
