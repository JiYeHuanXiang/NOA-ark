import { existsSync, readFileSync } from 'node:fs';
import { configPath } from './store/json-store.js';

export type IdMode = 'mapped' | 'passthrough';
export type PassiveOverflow = 'fail' | 'proactive';

export type WsMode = 'forward' | 'reverse' | 'both';

export type NoaMode = 'ark' | 'bridge';

export type BridgeGroupReply = 'mention' | 'all' | 'off';

export type BridgeMode = 'forward' | 'reverse' | 'both';

export interface BridgeConf {
  mode: BridgeMode;
  wsUrl: string;
  reversePort: number;
  reversePath: string;
  accessToken: string;

  groupReply: BridgeGroupReply;

  safeMode: boolean;
  safeReply: string;

  interruptNotice: string;
}

export interface OneBotConf {
  enable: boolean;
  mode: WsMode;
  accessToken: string;

  wsPort: number;
  wsPath: string;
  reverseUrls: string[];
}

export interface MilkyConf {
  enable: boolean;
  port: number;
  accessToken: string;
}

export interface NoaExtConf {
  markdown: boolean;
  keyboard: boolean;
  card: boolean;
  interaction: boolean;
  typing: boolean;
  menu: boolean;
  joinPolicy: boolean;
  stream: boolean;
  wakeup: boolean;

  groupAdmin: boolean;

  material: boolean;

  share: boolean;

  events: boolean;
}

export interface NoaConf {
  ext: NoaExtConf;

  autoAckInteraction: boolean;

  interactionRaw: boolean;
}

export interface DshChatConf {

  enable: boolean;

  restrictTools: boolean;

  timeoutMs: number;

  sessionIdleMs: number;

  cwd: string;
}

export interface NoaConfig {
  appId: string;
  appSecret: string;

  baseUrl: string;
  tokenBaseUrl: string;
  dataDir: string;
  idMode: IdMode;
  passiveOverflow: PassiveOverflow;
  mode: NoaMode;
  bridge: BridgeConf;

  intents: number;

  dailyLimitPerPeer: number;

  perMinuteLimit: number;
  botQpsLimit: number;
  botQpmLimit: number;
  logEnabled: boolean;
  onebot: OneBotConf;
  milky: MilkyConf;
  noa: NoaConf;
  dshChat: DshChatConf;
}

export const DEFAULT_NOA_EXT: NoaExtConf = {
  markdown: false,
  keyboard: false,
  card: false,
  interaction: false,
  typing: false,
  menu: false,
  joinPolicy: false,
  stream: false,
  wakeup: false,
  groupAdmin: false,
  material: false,
  share: false,
  events: false,
};

export const DEFAULT_CONFIG: NoaConfig = {
  appId: '',
  appSecret: '',
  baseUrl: 'https://api.bot.qq.com',
  tokenBaseUrl: 'https://api.bot.qq.com',
  dataDir: '',
  idMode: 'mapped',
  passiveOverflow: 'fail',
  mode: 'ark',
  bridge: {
    mode: 'forward',
    wsUrl: 'ws://127.0.0.1:5701',
    reversePort: 6700,
    reversePath: '/ws',
    accessToken: '',
    groupReply: 'mention',
    safeMode: false,
    safeReply: '',
    interruptNotice: 'Bridge 连接已中断，当前对话已终止。',
  },
  intents: 0,
  dailyLimitPerPeer: 1000,
  perMinuteLimit: 20,
  botQpsLimit: 5,
  botQpmLimit: 30,
  logEnabled: true,
  onebot: {
    enable: true,
    mode: 'both',
    accessToken: '',
    wsPort: 7791,
    wsPath: '/ws',
    reverseUrls: [],
  },
  milky: {
    enable: false,
    port: 7792,
    accessToken: '',
  },
  noa: {
    ext: { ...DEFAULT_NOA_EXT },
    autoAckInteraction: true,
    interactionRaw: false,
  },
  dshChat: {
    enable: false,
    restrictTools: true,
    timeoutMs: 120_000,
    sessionIdleMs: 30 * 60_000,
    cwd: '',
  },
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function mergeConfig<T>(base: T, patch: unknown): T {
  if (!isObject(patch)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(patch)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    const current = out[key];
    if (isObject(current)) {
      if (isObject(value)) out[key] = mergeConfig(current, value);
    } else if (Array.isArray(current)) {
      if (Array.isArray(value)) out[key] = value;
    } else {
      out[key] = value;
    }
  }
  return out as T;
}

export function validateConfig(config: NoaConfig): string[] {
  const warnings: string[] = [];
  if (!['mapped', 'passthrough'].includes(config.idMode)) {
    warnings.push(`idMode「${String(config.idMode)}」无效，按 mapped 运行`);
  }
  if (!['fail', 'proactive'].includes(config.passiveOverflow)) {
    warnings.push(`passiveOverflow「${String(config.passiveOverflow)}」无效，按 fail 运行`);
  }
  if (!['ark', 'bridge'].includes(config.mode)) {
    warnings.push(`mode「${String(config.mode)}」无效，按 ark 运行`);
  }
  const bridge = config.bridge as BridgeConf | undefined;
  if (bridge === undefined || !['forward', 'reverse', 'both'].includes(bridge.mode)) {
    warnings.push('bridge.mode 必须是 forward、reverse 或 both');
  }
  if (bridge === undefined || typeof bridge.wsUrl !== 'string') {
    warnings.push('bridge.wsUrl 必须是字符串');
  } else if (config.mode === 'bridge'
    && (bridge.mode === 'forward' || bridge.mode === 'both')
    && bridge.wsUrl.trim() === '') {
    warnings.push('bridge.mode 需要正向连接但 bridge.wsUrl 为空，不会连接任何外部 OneBot 平台');
  }
  if (bridge === undefined || !Number.isInteger(bridge.reversePort)
    || bridge.reversePort < 0 || bridge.reversePort > 65535) {
    warnings.push('bridge.reversePort 必须是 0..65535 的整数');
  }
  if (bridge === undefined || typeof bridge.reversePath !== 'string') {
    warnings.push('bridge.reversePath 必须是字符串');
  }
  if (bridge === undefined || typeof bridge.accessToken !== 'string') {
    warnings.push('bridge.accessToken 必须是字符串');
  }
  if (bridge === undefined || !['mention', 'all', 'off'].includes(bridge.groupReply)) {
    warnings.push('bridge.groupReply 必须是 mention、all 或 off');
  }
  if (bridge === undefined || typeof bridge.safeMode !== 'boolean') {
    warnings.push('bridge.safeMode 必须是布尔值');
  }
  if (bridge === undefined || typeof bridge.safeReply !== 'string') {
    warnings.push('bridge.safeReply 必须是字符串');
  }
  if (bridge === undefined || typeof bridge.interruptNotice !== 'string') {
    warnings.push('bridge.interruptNotice 必须是字符串');
  }
  if (!Number.isInteger(config.intents) || config.intents < 0) {
    warnings.push('intents 必须是 >=0 的整数（0 表示自动）');
  }
  if (!Number.isInteger(config.onebot.wsPort) || config.onebot.wsPort < 0 || config.onebot.wsPort > 65535) {
    warnings.push('onebot.wsPort 必须是 0..65535 的整数');
  }
  if (!['forward', 'reverse', 'both'].includes(config.onebot.mode)) {
    warnings.push('onebot.mode 必须是 forward、reverse 或 both');
  }
  if (config.onebot.mode === 'reverse' && config.onebot.reverseUrls.length === 0) {
    warnings.push('onebot.mode=reverse 但 reverseUrls 为空，不会连接任何反向 WS');
  }
  if (!Array.isArray(config.onebot.reverseUrls)) warnings.push('onebot.reverseUrls 必须是数组');
  if (!Number.isInteger(config.milky.port) || config.milky.port < 0 || config.milky.port > 65535) {
    warnings.push('milky.port 必须是 0..65535 的整数');
  }
  if (!Number.isInteger(config.dailyLimitPerPeer) || config.dailyLimitPerPeer <= 0) {
    warnings.push('dailyLimitPerPeer 必须是正整数');
  }
  if (!Number.isInteger(config.perMinuteLimit) || config.perMinuteLimit <= 0) {
    warnings.push('perMinuteLimit 必须是正整数');
  }
  if (!Number.isInteger(config.botQpsLimit) || config.botQpsLimit <= 0) {
    warnings.push('botQpsLimit 必须是正整数');
  }
  if (!Number.isInteger(config.botQpmLimit) || config.botQpmLimit <= 0) {
    warnings.push('botQpmLimit 必须是正整数');
  }
  for (const [name, value] of Object.entries(config.noa?.ext ?? {})) {
    if (typeof value !== 'boolean') warnings.push(`noa.ext.${name} 必须是布尔值`);
  }
  if (typeof config.noa?.autoAckInteraction !== 'boolean') {
    warnings.push('noa.autoAckInteraction 必须是布尔值');
  }
  if (typeof config.noa?.interactionRaw !== 'boolean') {
    warnings.push('noa.interactionRaw 必须是布尔值');
  }
  if (typeof config.dshChat?.enable !== 'boolean') {
    warnings.push('dshChat.enable 必须是布尔值');
  }
  if (typeof config.dshChat?.restrictTools !== 'boolean') {
    warnings.push('dshChat.restrictTools 必须是布尔值');
  }
  if (!Number.isInteger(config.dshChat?.timeoutMs) || config.dshChat.timeoutMs <= 0) {
    warnings.push('dshChat.timeoutMs 必须是正整数');
  }
  if (!Number.isInteger(config.dshChat?.sessionIdleMs) || config.dshChat.sessionIdleMs < 0) {
    warnings.push('dshChat.sessionIdleMs 必须是 >=0 的整数');
  }
  if (typeof config.dshChat?.cwd !== 'string') {
    warnings.push('dshChat.cwd 必须是字符串');
  }
  return warnings;
}

function normalizeNoaExt(raw: unknown): NoaExtConf {
  const source = isObject(raw) ? raw : {};
  const ext = { ...DEFAULT_NOA_EXT };
  for (const key of Object.keys(DEFAULT_NOA_EXT) as Array<keyof NoaExtConf>) {
    if (typeof source[key] === 'boolean') ext[key] = source[key] as boolean;
  }
  return ext;
}

function normalize(config: NoaConfig): NoaConfig {
  if (config.idMode !== 'mapped' && config.idMode !== 'passthrough') config.idMode = 'mapped';
  if (config.passiveOverflow !== 'fail' && config.passiveOverflow !== 'proactive') {
    config.passiveOverflow = 'fail';
  }
  if (config.mode !== 'ark' && config.mode !== 'bridge') config.mode = 'ark';
  if (typeof config.bridge !== 'object' || config.bridge === null) {
    config.bridge = { ...DEFAULT_CONFIG.bridge };
  }
  if (config.bridge.mode !== 'forward' && config.bridge.mode !== 'reverse'
    && config.bridge.mode !== 'both') {
    config.bridge.mode = DEFAULT_CONFIG.bridge.mode;
  }
  if (typeof config.bridge.wsUrl !== 'string') config.bridge.wsUrl = DEFAULT_CONFIG.bridge.wsUrl;
  if (!Number.isInteger(config.bridge.reversePort)
    || config.bridge.reversePort < 0 || config.bridge.reversePort > 65535) {
    config.bridge.reversePort = DEFAULT_CONFIG.bridge.reversePort;
  }
  if (typeof config.bridge.reversePath !== 'string' || config.bridge.reversePath.trim() === '') {
    config.bridge.reversePath = DEFAULT_CONFIG.bridge.reversePath;
  } else if (!config.bridge.reversePath.startsWith('/')) {
    config.bridge.reversePath = `/${config.bridge.reversePath}`;
  }
  if (typeof config.bridge.accessToken !== 'string') config.bridge.accessToken = '';
  if (config.bridge.groupReply !== 'mention' && config.bridge.groupReply !== 'all'
    && config.bridge.groupReply !== 'off') {
    config.bridge.groupReply = DEFAULT_CONFIG.bridge.groupReply;
  }
  if (typeof config.bridge.safeMode !== 'boolean') config.bridge.safeMode = false;
  if (typeof config.bridge.safeReply !== 'string') config.bridge.safeReply = '';
  if (typeof config.bridge.interruptNotice !== 'string') {
    config.bridge.interruptNotice = DEFAULT_CONFIG.bridge.interruptNotice;
  }
  if (!Number.isInteger(config.intents) || config.intents < 0) config.intents = 0;
  if (typeof config.onebot !== 'object' || config.onebot === null) {
    config.onebot = { ...DEFAULT_CONFIG.onebot };
  }
  if (typeof config.milky !== 'object' || config.milky === null) {
    config.milky = { ...DEFAULT_CONFIG.milky };
  }
  if (!Number.isInteger(config.onebot.wsPort) || config.onebot.wsPort < 0 || config.onebot.wsPort > 65535) {
    config.onebot.wsPort = DEFAULT_CONFIG.onebot.wsPort;
  }
  if (config.onebot.mode !== 'forward' && config.onebot.mode !== 'reverse' && config.onebot.mode !== 'both') {
    config.onebot.mode = DEFAULT_CONFIG.onebot.mode;
  }
  if (!Array.isArray(config.onebot.reverseUrls)) config.onebot.reverseUrls = [];
  if (!Number.isInteger(config.milky.port) || config.milky.port < 0 || config.milky.port > 65535) {
    config.milky.port = DEFAULT_CONFIG.milky.port;
  }
  if (typeof config.noa !== 'object' || config.noa === null) {
    config.noa = { ...DEFAULT_CONFIG.noa, ext: { ...DEFAULT_NOA_EXT } };
  }
  config.noa.ext = normalizeNoaExt(config.noa.ext);
  if (typeof config.noa.autoAckInteraction !== 'boolean') config.noa.autoAckInteraction = true;
  if (typeof config.noa.interactionRaw !== 'boolean') config.noa.interactionRaw = false;
  if (typeof config.dshChat !== 'object' || config.dshChat === null) {
    config.dshChat = { ...DEFAULT_CONFIG.dshChat };
  }
  if (typeof config.dshChat.enable !== 'boolean') config.dshChat.enable = false;
  if (typeof config.dshChat.restrictTools !== 'boolean') config.dshChat.restrictTools = true;
  if (!Number.isInteger(config.dshChat.timeoutMs) || config.dshChat.timeoutMs <= 0) {
    config.dshChat.timeoutMs = DEFAULT_CONFIG.dshChat.timeoutMs;
  }
  if (!Number.isInteger(config.dshChat.sessionIdleMs) || config.dshChat.sessionIdleMs < 0) {
    config.dshChat.sessionIdleMs = DEFAULT_CONFIG.dshChat.sessionIdleMs;
  }
  if (typeof config.dshChat.cwd !== 'string') config.dshChat.cwd = '';
  if (!Number.isInteger(config.dailyLimitPerPeer) || config.dailyLimitPerPeer <= 0) {
    config.dailyLimitPerPeer = DEFAULT_CONFIG.dailyLimitPerPeer;
  }
  if (!Number.isInteger(config.perMinuteLimit) || config.perMinuteLimit <= 0) {
    config.perMinuteLimit = DEFAULT_CONFIG.perMinuteLimit;
  }
  if (!Number.isInteger(config.botQpsLimit) || config.botQpsLimit <= 0) {
    config.botQpsLimit = DEFAULT_CONFIG.botQpsLimit;
  }
  if (!Number.isInteger(config.botQpmLimit) || config.botQpmLimit <= 0) {
    config.botQpmLimit = DEFAULT_CONFIG.botQpmLimit;
  }
  return config;
}

export function parseConfig(raw: unknown, onWarn?: (message: string) => void): NoaConfig {
  const merged = mergeConfig(DEFAULT_CONFIG, raw);
  for (const warning of validateConfig(merged)) onWarn?.(warning);
  return normalize(merged);
}

export function loadConfig(file?: string, onWarn?: (message: string) => void): NoaConfig {
  const target = file ?? configPath();
  let raw: unknown = {};
  if (existsSync(target)) {
    try {
      raw = JSON.parse(readFileSync(target, 'utf8'));
    } catch (err) {
      throw new Error(`配置文件解析失败: ${target}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return parseConfig(raw, onWarn);
}

export function resolveCredentials(config: NoaConfig): { appId: string; appSecret: string } | null {
  const appId = process.env.NOA_APP_ID ?? process.env.QQBOT_APPID ?? config.appId;
  const appSecret = process.env.NOA_APP_SECRET ?? process.env.QQBOT_SECRET ?? config.appSecret;
  if (appId && appSecret) return { appId, appSecret };
  return null;
}

export function maskedAppId(appId: string): string {
  if (appId.length <= 4) return appId === '' ? '(空)' : `${appId[0]}***`;
  return `${appId.slice(0, 4)}***${appId.slice(-2)}`;
}

export function enabledNoaExt(ext: NoaExtConf): string[] {
  return (Object.keys(ext) as Array<keyof NoaExtConf>).filter((key) => ext[key]);
}
