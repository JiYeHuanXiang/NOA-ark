import Schema from '@deepseek-ai/schemastery';

const OneBotSchema = Schema.object({
  enable: Schema.boolean()
    .default(true)
    .volatile()
    .description('启用 OneBot v11 服务'),
  mode: Schema.union(['forward', 'reverse', 'both'])
    .default('both')
    .volatile()
    .description('WS 模式：forward=只开正向服务端，reverse=只连反向地址，both=两者'),
  wsPort: Schema.number()
    .step(1)
    .min(0)
    .max(65535)
    .default(7791)
    .volatile()
    .description('正向 WS 监听端口（0 表示随机端口）'),
  wsPath: Schema.string()
    .default('/ws')
    .volatile()
    .description('正向 WS 路径'),
  accessToken: Schema.string()
    .default('')
    .role('secret')
    .volatile()
    .description('OneBot 鉴权令牌；留空表示不鉴权（仅限本机）'),
  reverseUrls: Schema.array(Schema.string())
    .default([])
    .volatile()
    .description('反向 WS 下游地址列表，例如 ws://127.0.0.1:6700'),
});

const BridgeSchema = Schema.object({
  mode: Schema.union(['forward', 'reverse', 'both'])
    .default('forward')
    .volatile()
    .description('连接方式：forward=dsh 拨入外部平台，reverse=外部平台拨入 dsh，both=两者'),
  wsUrl: Schema.string()
    .default('ws://127.0.0.1:5701')
    .volatile()
    .description('外部 OneBot v11 平台的正向 WS 地址；forward/both 时使用'),
  reversePort: Schema.number()
    .step(1)
    .min(0)
    .max(65535)
    .default(6700)
    .volatile()
    .description('反向 WS 监听端口（0 表示随机端口）；reverse/both 时使用'),
  reversePath: Schema.string()
    .default('/ws')
    .volatile()
    .description('反向 WS 监听路径；reverse/both 时使用'),
  accessToken: Schema.string()
    .default('')
    .role('secret')
    .volatile()
    .description('外部 OneBot 平台的鉴权令牌（正向与反向共用）；留空表示不鉴权'),
  groupReply: Schema.union(['mention', 'all', 'off'])
    .default('mention')
    .volatile()
    .description('群聊回复策略：mention=仅被 @ 时回复，all=回复所有群消息，off=不回复群聊'),
  safeMode: Schema.boolean()
    .default(false)
    .volatile()
    .description('安全模式：只允许联网查询和知识库回复，拒绝本地文件/命令类输入'),
  safeReply: Schema.string()
    .default('')
    .volatile()
    .description('安全模式拒绝时回复的文本；留空表示忽略该消息'),
  interruptNotice: Schema.string()
    .default('Bridge 连接已中断，当前对话已终止。')
    .volatile()
    .description('切换模式、修改连接配置或停止 Bridge 时发送给外部平台的提示语；留空表示不发送'),
});

const TakeoverSchema = Schema.object({
  appId: Schema.string()
    .default('')
    .description('只接管该 AppID 的 QQBot；留空接管第一个出现的实例'),
  autoAckInteraction: Schema.boolean()
    .default(false)
    .description('由 noa 自动 ACK INTERACTION_CREATE；默认交给 dsh-qqbot'),
  isolation: Schema.union(['auto', 'always', 'off'])
    .default('auto')
    .volatile()
    .description('回复隔离：auto=有 OneBot 客户端在线时暂停 dsh；always=始终暂停 dsh；off=不隔离'),
  retryDelayMs: Schema.number()
    .step(1)
    .min(0)
    .default(30000)
    .description('桥启动失败后的重试间隔（毫秒）'),
});

const DshChatSchema = Schema.object({
  enable: Schema.boolean()
    .default(false)
    .volatile()
    .description('允许 OneBot 客户端通过 noa_dsh_chat 调用 dsh 内的 AI'),
  restrictTools: Schema.boolean()
    .default(true)
    .volatile()
    .description('仅对话回复：拒绝 AI 的一切读/写/改与命令工具调用；关闭后 AI 拥有完整工具权限'),
  timeoutMs: Schema.number()
    .step(1)
    .min(1000)
    .max(600000)
    .default(120000)
    .description('单次 AI 调用超时（毫秒）'),
  sessionIdleMs: Schema.number()
    .step(1)
    .min(0)
    .default(1800000)
    .description('对话 agent 闲置回收时间（毫秒）；0 表示每轮结束立即回收'),
  cwd: Schema.string()
    .default('')
    .description('agent 工作目录；留空使用 dsh 进程当前目录'),
});

export const Config = Schema.object({
  mode: Schema.union(['ark', 'bridge'])
    .default('ark')
    .volatile()
    .description('运行模式：ark=接管 dsh-qqbot 并对外提供 OneBot 服务；bridge=连接外部 OneBot 平台并用 dsh AI 回复'),
  onebot: OneBotSchema,
  bridge: BridgeSchema,
  takeover: TakeoverSchema,
  dshChat: DshChatSchema,
});
