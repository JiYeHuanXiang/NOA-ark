import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { parseConfig } from '../src/config.js';
import { BridgeModeService } from '../src/dsh/bridge-mode.js';
import type { NoaAiChat } from '../src/noa/router.js';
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

function privateEvent(text: string, userId = 40001): Record<string, unknown> {
  return {
    post_type: 'message',
    message_type: 'private',
    sub_type: 'friend',
    self_id: 30001,
    user_id: userId,
    message_id: 9001,
    message: [{ type: 'text', data: { text } }],
    raw_message: text,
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

function fakeAi(): NoaAiChat {
  return {
    chat: async (request) => ({
      reply: `echo:${request.message}`,
      conversationId: request.conversationId ?? 'test',
      restricted: true,
    }),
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

interface RemotePeer {
  ws: WebSocket;
  actions: Array<Record<string, unknown>>;
}

async function connect(url: string): Promise<RemotePeer> {
  const ws = new WebSocket(url);
  const actions: Array<Record<string, unknown>> = [];
  ws.on('message', (raw) => {
    const frame = JSON.parse(String(raw)) as Record<string, unknown>;
    if (typeof frame.action !== 'string') return;
    actions.push(frame);
    ws.send(JSON.stringify({
      status: 'ok',
      retcode: 0,
      data: { message_id: 1 },
      echo: frame.echo,
    }));
  });
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  ws.send(JSON.stringify(lifecycle));
  return { ws, actions };
}

describe('BridgeModeService reverse WS', () => {
  let service: BridgeModeService | undefined;
  let forwardServer: WebSocketServer | undefined;
  let forwardSocket: WebSocket | undefined;
  const remotePeers: RemotePeer[] = [];

  afterEach(async () => {
    for (const peer of remotePeers) peer.ws.close();
    remotePeers.length = 0;
    forwardSocket?.close();
    forwardSocket = undefined;
    service?.close();
    service = undefined;
    await new Promise((resolve) => setTimeout(resolve, 80));
    await new Promise<void>((resolve) => {
      if (forwardServer === undefined) {
        resolve();
        return;
      }
      forwardServer.close(() => resolve());
    });
    forwardServer = undefined;
  });

  async function startReverse(extra: Record<string, unknown> = {}): Promise<string> {
    service = new BridgeModeService({
      config: parseConfig({
        bridge: {
          mode: 'reverse',
          wsUrl: '',
          reversePort: 0,
          reversePath: '/ws',
          safeMode: false,
          ...extra,
        },
      }),
      logger,
      assistant: fakeAi(),
    });
    service.start();
    return waitFor(() => service!.reverseUrl);
  }

  async function startForward(): Promise<string> {
    forwardServer = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    await new Promise<void>((resolve) => forwardServer!.once('listening', () => resolve()));
    forwardServer.on('connection', (ws) => {
      forwardSocket = ws;
      ws.send(JSON.stringify(lifecycle));
      ws.on('message', (raw) => {
        const frame = JSON.parse(String(raw)) as Record<string, unknown>;
        ws.send(JSON.stringify({
          status: 'ok',
          retcode: 0,
          data: { message_id: 1 },
          echo: frame.echo,
        }));
      });
    });
    const address = forwardServer.address() as AddressInfo;
    return `ws://127.0.0.1:${address.port}`;
  }

  it('accepts a reverse connection and replies on the same connection', async () => {
    const url = await startReverse();
    const peer = await connect(url);
    remotePeers.push(peer);

    peer.ws.send(JSON.stringify(privateEvent('hello')));
    await waitFor(() => peer.actions.length > 0);

    expect(peer.actions[0].action).toBe('send_private_msg');
    expect(actionText(peer.actions[0])).toBe('echo:hello');
  });

  it('routes replies to the connection that produced the event', async () => {
    const url = await startReverse();
    const alice = await connect(url);
    const bob = await connect(url);
    remotePeers.push(alice, bob);

    alice.ws.send(JSON.stringify(privateEvent('from-alice', 40001)));
    bob.ws.send(JSON.stringify(privateEvent('from-bob', 40002)));
    await waitFor(() => alice.actions.length > 0 && bob.actions.length > 0);

    expect(actionText(alice.actions[0])).toBe('echo:from-alice');
    expect(actionText(bob.actions[0])).toBe('echo:from-bob');
  });

  it('supports both forward and reverse connections at the same time', async () => {
    const forwardUrl = await startForward();
    service = new BridgeModeService({
      config: parseConfig({
        bridge: {
          mode: 'both',
          wsUrl: forwardUrl,
          reversePort: 0,
          reversePath: '/ws',
          safeMode: false,
        },
      }),
      logger,
      assistant: fakeAi(),
    });
    service.start();
    const reverseUrl = await waitFor(() => service!.reverseUrl);
    await waitFor(() => forwardSocket !== undefined && forwardSocket.readyState === WebSocket.OPEN);

    const reversePeer = await connect(reverseUrl);
    remotePeers.push(reversePeer);

    forwardSocket!.send(JSON.stringify(privateEvent('from-forward', 40001)));
    reversePeer.ws.send(JSON.stringify(privateEvent('from-reverse', 40002)));
    await waitFor(() => reversePeer.actions.length > 0);

    expect(actionText(reversePeer.actions[0])).toBe('echo:from-reverse');
    expect(forwardSocket!.readyState).toBe(WebSocket.OPEN);
  });

  it('rejects a reverse connection with a wrong token', async () => {
    const url = await startReverse({ accessToken: 'secret' });
    const ws = new WebSocket(url, { headers: { Authorization: 'Bearer wrong' } });
    const status = await new Promise<number>((resolve) => {
      const timer = setTimeout(() => resolve(-2), 3000);
      ws.on('unexpected-response', (_req, res) => {
        clearTimeout(timer);
        resolve(res.statusCode ?? 0);
      });
      ws.on('open', () => {
        clearTimeout(timer);
        resolve(0);
      });
      ws.on('error', () => undefined);
    });
    ws.close();
    expect(status).toBe(401);
  });
});
