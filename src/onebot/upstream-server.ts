import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import type { Logger } from '../types.js';
import { responseFailure, type UpstreamPeer } from './upstream.js';

export interface UpstreamServerOptions {
  port: number;
  path: string;
  accessToken?: string;
  logger: Logger;

  onEvent: (event: Record<string, unknown>, peer: UpstreamPeer) => void;

  actionTimeoutMs?: number;
}

export interface UpstreamServerHandle {
  readonly url: string;
  readonly port: number;
  readonly clients: number;
  close(): Promise<void>;
}

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

interface PeerState {
  readonly id: string;
  selfId: number | string | undefined;
  readonly pending: Map<string, PendingCall>;
}

/**
 * Accept external OneBot v11 platforms that dial in (reverse WS).
 * The platform is the client: it pushes events and answers action calls
 * on the same connection.
 */
export async function startUpstreamServer(
  options: UpstreamServerOptions,
): Promise<UpstreamServerHandle> {
  const { logger } = options;
  const path = normalizePath(options.path);
  const token = options.accessToken ?? '';
  const httpServer: Server = createServer((_req: IncomingMessage, res: ServerResponse) => {
    res.writeHead(426, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('noa-ark bridge: connect via WebSocket at the configured reverse path');
  });
  const wss = new WebSocketServer({ noServer: true });
  const states = new Map<WebSocket, PeerState>();
  let connSeq = 0;
  let seq = 0;
  let closing = false;

  httpServer.on('upgrade', (req: IncomingMessage, socket, head) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://127.0.0.1');
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname !== path) {
      socket.destroy();
      return;
    }
    if (!checkAuth(req, url, token)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    const state: PeerState = {
      id: `reverse-${++connSeq}`,
      selfId: undefined,
      pending: new Map(),
    };
    states.set(ws, state);
    const peer: UpstreamPeer = {
      id: state.id,
      get selfId(): number | string | undefined {
        return state.selfId;
      },
      call: (action, params = {}) => callOn(ws, state, action, params),
    };
    logger.info(`Bridge 反向 WS 已连接：${state.id}（当前 ${states.size}）`);

    ws.on('message', (raw) => {
      handleMessage(state, peer, String(raw));
    });

    ws.on('close', () => {
      states.delete(ws);
      rejectPending(state, new Error('外部 OneBot 平台连接已断开'));
      logger.info(`Bridge 反向 WS 已断开：${state.id}（当前 ${states.size}）`);
    });

    ws.on('error', (err) => {
      logger.warn(`Bridge 反向 WS 错误：${errorText(err)}`);
    });
  });

  function handleMessage(
    state: PeerState,
    peer: UpstreamPeer,
    text: string,
  ): void {
    let frame: unknown;
    try {
      frame = JSON.parse(text);
    } catch {
      logger.warn('Bridge 反向 WS 收到非 JSON 消息');
      return;
    }
    if (!isRecord(frame)) return;

    const echo = frame.echo;
    if (typeof echo === 'string' || typeof echo === 'number') {
      const key = String(echo);
      const entry = state.pending.get(key);
      if (entry !== undefined) {
        state.pending.delete(key);
        clearTimeout(entry.timer);
        const failure = responseFailure(frame);
        if (failure !== null) entry.reject(new Error(`OneBot 动作失败：${failure}`));
        else entry.resolve(frame.data);
        return;
      }
    }

    if (isId(frame.self_id)) state.selfId = frame.self_id;
    const postType = frame.post_type;
    if (typeof postType !== 'string' || postType === '') return;
    if (postType === 'meta_event') {
      if (frame.meta_event_type === 'lifecycle') {
        logger.info(
          `Bridge 反向 WS 就绪：${state.id}（self_id=${String(state.selfId ?? '未知')}）`,
        );
      }
      return;
    }
    try {
      options.onEvent(frame, peer);
    } catch (err) {
      logger.warn(`Bridge 反向 WS 事件处理失败：${errorText(err)}`);
    }
  }

  function callOn(
    ws: WebSocket,
    state: PeerState,
    action: string,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    if (closing) return Promise.reject(new Error('反向 WS 服务已关闭'));
    if (ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('外部 OneBot 平台未连接'));
    }
    const echo = `noa-reverse-${state.id}-${++seq}`;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        state.pending.delete(echo);
        reject(new Error(`OneBot 动作 ${action} 等待响应超时`));
      }, options.actionTimeoutMs ?? 30_000);
      timer.unref?.();
      state.pending.set(echo, { resolve, reject, timer });
      try {
        ws.send(JSON.stringify({ action, params, echo }));
      } catch (err) {
        clearTimeout(timer);
        state.pending.delete(echo);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error): void => reject(err);
    httpServer.once('error', onError);
    httpServer.listen(options.port, '127.0.0.1', () => {
      httpServer.off('error', onError);
      resolve();
    });
  });
  const address = httpServer.address() as AddressInfo;
  const port = typeof address === 'object' && address !== null ? address.port : options.port;
  const url = `ws://127.0.0.1:${port}${path}`;
  logger.info(`Bridge 反向 WS 监听：${url}`);

  return {
    url,
    port,
    get clients(): number {
      return states.size;
    },
    async close(): Promise<void> {
      if (closing) return;
      closing = true;
      for (const [ws, state] of states) {
        rejectPending(state, new Error('反向 WS 服务已关闭'));
        try {
          ws.terminate();
        } catch {

        }
      }
      states.clear();
      wss.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}

function rejectPending(state: PeerState, error: Error): void {
  for (const [key, entry] of state.pending) {
    state.pending.delete(key);
    clearTimeout(entry.timer);
    entry.reject(error);
  }
}

function checkAuth(req: IncomingMessage, url: URL, token: string): boolean {
  if (token === '') return true;
  const header = req.headers.authorization;
  const bearer = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : '';
  return bearer === token || (url.searchParams.get('access_token') ?? '') === token;
}

function normalizePath(input: string): string {
  const trimmed = input.trim();
  if (trimmed === '') return '/ws';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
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
