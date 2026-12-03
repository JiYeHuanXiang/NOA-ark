# noa-ark

把 **QQ 官方机器人开放平台**（`api.bot.qq.com`，v2 WSS + REST）翻译成 **[OneBot v11](https://github.com/botuniverse/onebot-11)** 的独立适配器，让 go-cqhttp 时代的旧 OneBot 程序（NoneBot、Koishi、zerobot 插件等）可以像连接 NapCat / go-cqhttp 一样继续运行。0.2 起还提供 **Bridge 模式**：把 dsh 作为 OneBot v11 客户端接入外部 OneBot 平台，由 dsh AI 回复消息。

> 状态：`0.2.0`，早期版本。Ark 模式只使用 QQ 官方开放平台能力；Bridge 模式只做标准 OneBot v11 客户端接入，由用户自备外部 OneBot 平台。不做 QQ 客户端协议逆向、不模拟客户端登录。平台不支持或本适配器未接线的动作会**明确失败**，不会静默成功。

```
Ark 模式
QQ 用户
   │
   ▼
QQ 开放平台（api.bot.qq.com，WSS + REST）
   │
   ▼
noa-ark
   └─ OneBot v11 正向 WS / 反向 WS

Bridge 模式（dsh 插件）
外部 OneBot 平台（NapCat / go-cqhttp / …）
   ⇅  正向 WS 或反向 WS
noa-ark（Bridge）
   │
   ▼
dsh AI
```

## 特性

> **Ark 模式**提供以下 OneBot 服务端能力；**dsh 组合包**另有 Bridge 模式，连接方式与安全模式见下文「dsh 插件」章节。

- **OneBot v11**：38 个标准动作（其中 16 个平台无能力/未接线的动作明确拒绝）、消息 / 通知 / 请求事件、正向 WS 与反向 WS。
- **稳定的伪 QQ 号**：官方只有 openid；`mapped` 模式会持久化映射成可反查的伪号。
- **被动回复窗口**：按官方 `msg_id` + 递增 `msg_seq` 记账；超窗可显式失败或转主动消息。
- **富媒体**：公网 URL、≤5MB 本地文件 / `base64://` 直传，>5MB 自动分片上传（官方硬上限 200MB）；入站图片/语音可缓存为本地文件。
- **群成员**：列表、详情、移除成员（官方白名单接口，底层为批量接口）。
- **可选扩展 `noa/1`**：markdown（含模板/素材图片）、内嵌键盘、图文卡片、互动事件、菜单/面板读写、入群申请与自动审批、群管理（禁言/黑名单/群状态）、单聊流式、互动召回、分享链接与补充通知事件。
- **dsh 组合包**：可作为 DeepSeek Harness 插件加载。Ark 模式接管已运行的 `dsh-qqbot`，对外提供 OneBot 正/反向 WS 并与 dsh 做回复隔离；Bridge 模式作为 OneBot v11 客户端通过正向/反向 WS 接入外部平台，由 dsh AI 回复消息，可选安全模式（默认关闭，仅作用于 Bridge 入站消息）。

## 快速开始（Ark 模式）

要求 **Node.js >= 20.3**。Ark 模式先在 [QQ 开放平台](https://q.qq.com/) 创建机器人，获取 AppID 与 AppSecret；Bridge 模式不需要 QQ 凭据，见下文「dsh 插件」。

```bash
git clone <repo-url> noa-ark
cd noa-ark
npm install
npm run build
```

凭据推荐用环境变量传入（不会写入日志）：

```bash
# Linux / macOS
export NOA_APP_ID="你的 AppID"
export NOA_APP_SECRET="你的 AppSecret"
npm start
```

```powershell
# Windows PowerShell
$env:NOA_APP_ID="你的 AppID"
$env:NOA_APP_SECRET="你的 AppSecret"
npm start
```

也兼容 `QQBOT_APPID` / `QQBOT_SECRET`。配置文件里的 `appId` / `appSecret` 仅作为回退，优先级低于环境变量；不建议把 secret 写进配置文件。

在 QQ 中把机器人添加到群或加为好友后，再启动适配器。

启动后默认监听（仅绑定 `127.0.0.1`，OneBot 仅 WebSocket）：

| 协议 | 端点 |
|---|---|
| OneBot v11 正向 WS | `ws://127.0.0.1:7791/ws`（普通 HTTP 请求返回 426） |
| OneBot v11 反向 WS | 适配器主动连接 `onebot.reverseUrls[]` |

鉴权：`Authorization: Bearer <accessToken>` 或 `?access_token=`；token 为空表示不鉴权，**仅限本机使用**。

`npm start` 运行独立进程（Ark 模式）。Bridge 模式只在 dsh 插件中提供，不需要 QQ 开放平台凭据；安装与配置见下文「dsh 插件」或 [docs/PLUGIN.zh.md](docs/PLUGIN.zh.md)。

## 配置

复制 `config.example.json` 到 `~/.noa/config.json`（或 `NOA_CONFIG` 指向的位置），按需修改。最小配置示例：

```json
{
  "onebot": {
    "enable": true,
    "mode": "both",
    "accessToken": "",
    "wsPort": 7791,
    "wsPath": "/ws",
    "reverseUrls": []
  }
}
```

需要反向 WS 时，把下游程序地址填入 `reverseUrls`；`onebot.mode` 可限定只开正向（`forward`）、只连反向（`reverse`）或两者（`both`，默认）。

dsh 插件的顶层 `mode` 与 `bridge` 配置见下方完整示例；独立进程只读取 Ark 相关字段。Bridge 模式（dsh 接入外部 OneBot 平台）的配置说明见 [docs/PLUGIN.zh.md](docs/PLUGIN.zh.md)。

常用配置项：

| 键 | 说明 |
|---|---|
| `idMode` | `mapped`（默认）：openid → 稳定伪 QQ 号；`passthrough`：直接透传 openid 字符串 |
| `passiveOverflow` | 被动窗口用尽后：`fail`（默认，明确失败）或 `proactive`（转主动消息，受本地配额节流） |
| `intents` | `0`（默认，自动）：订阅 `1<<25 \| 1<<24`，平台拒绝群成员事件时回退 `1<<25`；填正整数则原样使用 |
| `mode` | dsh 插件运行模式：`ark`（默认，接管 dsh-qqbot）/ `bridge`（接入外部 OneBot 平台） |
| `onebot.mode` | Ark 模式 WS：`forward`（只开正向服务端）/ `reverse`（只连 `reverseUrls`）/ `both`（默认） |
| `onebot.wsPort` / `onebot.wsPath` | Ark 正向 WS 监听端口与路径（默认 `7791` / `/ws`） |
| `onebot.reverseUrls` | Ark 反向 WS：适配器拨号连接旧程序 |
| `bridge.mode` | Bridge 连接方式：`forward`（默认，dsh 拨入外部平台）/ `reverse`（外部平台拨入 dsh）/ `both` |
| `bridge.wsUrl` | Bridge 正向 WS 地址，默认 `ws://127.0.0.1:5701` |
| `bridge.reversePort` / `bridge.reversePath` | Bridge 反向 WS 本机监听，默认 `6700` / `/ws` |
| `bridge.accessToken` | 外部平台鉴权令牌（正向与反向共用） |
| `bridge.groupReply` | 群聊回复策略：`mention`（默认，仅被 @ 时回复）/ `all` / `off` |
| `bridge.safeMode` / `bridge.safeReply` | 安全模式（默认关闭）与拒绝回复语（默认空，表示忽略）；只影响 Bridge 入站消息 |
| `bridge.interruptNotice` | 切换模式、修改连接配置或停止 Bridge 时发给外部平台的提示；留空表示只关闭连接、不发送提示 |
| `noa.ext.*` | `noa/1` 扩展开关，全部默认 `false`；未启用时对应段/动作明确失败 |
| `noa.autoAckInteraction` | `INTERACTION_CREATE`（type 11/12）是否先自动 ACK `code=0`（默认 `true`） |
| `noa.interactionRaw` | 互动事件里是否附带官方原始 `d`（默认 `false`） |
| `dshChat.enable` | 仅 dsh 插件：允许 OneBot 客户端用 `noa_dsh_chat` 调用 dsh AI（默认 `false`） |
| `dshChat.restrictTools` | 限制开关，默认 `true`：仅对话回复，拒绝一切读/写/改与命令工具；`false` 时给 AI 完整工具权限 |

<details>
<summary>完整配置示例（含 noa/1 开关）</summary>

```json
{
  "mode": "ark",
  "bridge": {
    "mode": "forward",
    "wsUrl": "ws://127.0.0.1:5701",
    "reversePort": 6700,
    "reversePath": "/ws",
    "accessToken": "",
    "groupReply": "mention",
    "safeMode": false,
    "safeReply": "",
    "interruptNotice": "Bridge 连接已中断，当前对话已终止。"
  },
  "idMode": "mapped",
  "passiveOverflow": "fail",
  "intents": 0,
  "onebot": {
    "enable": true,
    "mode": "both",
    "accessToken": "",
    "wsPort": 7791,
    "wsPath": "/ws",
    "reverseUrls": []
  },
  "noa": {
    "ext": {
      "markdown": false,
      "keyboard": false,
      "card": false,
      "interaction": false,
      "typing": false,
      "menu": false,
      "joinPolicy": false,
      "stream": false,
      "wakeup": false,
      "groupAdmin": false,
      "material": false,
      "share": false,
      "events": false
    },
    "autoAckInteraction": true,
    "interactionRaw": false
  },
  "dshChat": {
    "enable": false,
    "restrictTools": true,
    "timeoutMs": 120000,
    "sessionIdleMs": 1800000,
    "cwd": ""
  }
}
```

</details>

环境变量：

| 变量 | 作用 |
|---|---|
| `NOA_APP_ID` / `NOA_APP_SECRET` | 机器人凭据（也兼容 `QQBOT_APPID` / `QQBOT_SECRET`） |
| `NOA_CONFIG` | 配置文件路径 |
| `NOA_HOME` | 数据与默认配置根目录（默认 `~/.noa`） |
| `NOA_DEBUG=1` | 输出调试日志（可能包含消息摘要，注意不要公开贴出） |

## 能力边界

- **只有 openid，没有 QQ 号**：`mapped` 模式分配稳定伪号，映射持久化在 `~/.noa/data/registry/`。
- **群聊默认只收 @ 机器人消息**：群主在手机 QQ 的群设置 → 机器人里把「机器人可获取的群聊消息范围」设为「获取群内全部消息」后，才能收到未 @ 的群消息。
- **重复投递**：同一官方 `msg_id` 在 5 分钟内只向下游投递一次，覆盖网关重连、平台重试等场景。
- **被动窗口**：群 5 分钟 / 5 条，单聊 60 分钟 / 4 条；超窗按 `passiveOverflow` 处理。
- **主动消息**：受平台配额与用户开关限制，可能返回 `40034105`（无权限）或 `40034100`（超频）。
- **富媒体**：文本与图片混排会拆成多条官方消息，各自消耗一次被动槽；本地文件 >5MB 自动走分片上传。
- **群成员接口**：仅官方白名单机器人可用；平台错误 `11253` 会转成明确的 OneBot 失败。
- **媒体缓存**：`get_image` / `get_record` 下载到 `~/.noa/data/cache/media`，单文件上限 20MB、20 秒超时；拒绝本机/内网字面量地址与跳入内网的重定向。
- **明确拒绝**：好友列表、管理员任免、群名片、头衔、匿名、退群、群聊 @具体成员（标准文本通道）、合并转发、json/xml 卡片、消息撤回事件下发等。

### 引用回复与 @

- `reply` 段使用消息缓存里的官方 `REFIDX`；取不到时退化为普通被动回复并返回 `quoted:false`。
- 群聊 `at(qq=all)` 发送为 `<qqbot-at-everyone />`，机器人需为群管理员，每群每天 1 次。
- 群聊 `@具体成员` 只在 `noa_markdown` 消息里转换为 `<qqbot-at-user />`；标准文本通道明确失败。
- 单聊不支持 @；系统表情明确拒绝。

## 扩展协议 noa/1（默认关闭）

标准协议覆盖不到的官方能力通过 `noa_*` 段 / 动作 / 事件提供，需在 `noa.ext.*` 显式启用。未启用时一律明确失败，不静默降级。调用方式与字段见 **[docs/USER-MANUAL.md](docs/USER-MANUAL.md)** 的扩展动作章节。

- **消息段**：`noa_markdown`（`msg_type=2`）、`noa_keyboard`（内嵌按钮）、`noa_card`（`msg_type=8` 图文卡片）。
- **事件**：`INTERACTION_CREATE` → `notice/noa_interaction`；需要 `intents` 包含 `1<<26`。
- **动作**：菜单/面板读写、入群申请列表与审批、禁言/黑名单/群状态、素材图片、分享链接、流式消息、互动确认、输入状态等 29 个 `noa_*` 动作。
- **dsh 专属**：`noa_dsh_chat` 把 QQ 输入交回 dsh AI（受 `dshChat.*` 控制，独立进程不可用）。
- **发送侧**：`send_*` 支持可选 `event_id` 被动回复；本地富媒体 >5MB 自动分片上传。
- `get_version_info` 会返回 `noa_ext_version: "noa/1"` 与已启用能力列表。

## dsh 插件：Ark / Bridge 两种模式

本仓库同时是一个 **dsh（DeepSeek Harness）组合包**。安装到 dsh profile 后有两种运行模式（设置页「运行模式」或配置顶层 `mode`）：

- **Ark 模式**（默认）：不另开 QQ 连接，而是旁路已运行的 `@tencent-connect/dsh-qqbot`：
  - 入站消息在中间件之前从 `handleInboundMessage` 取出，非消息事件从 `rawEvent` 取出，统一转成 OneBot v11 事件；
  - OneBot 动作走官方 REST，复用运行中 QQBot 的凭据；
  - 对外提供 OneBot 正向 / 反向 WS。
- **Bridge 模式**：不接管 dsh-qqbot，作为 OneBot v11 客户端通过正向/反向 WS 接入外部平台，由 dsh AI 回复消息（详见下文）。

目标宿主组合：dsh `0.2.2-rc.5` + `@tencent-connect/dsh-qqbot` `0.5.5` + `@tencent-connect/qqbot-nodejs` `1.0.5`。`package.json` 的 `engines.dsh` 声明为 `>=0.2.2-rc.5 <0.2.3-0`，dsh 安装与启动时会按它检查兼容性；dsh-qqbot 或 QQ Bot SDK 升级后需要重新验收接管层。

Ark 模式下默认 `takeover.isolation: auto`：**有 OneBot 客户端在线时，dsh-qqbot 暂停处理入站消息**（包括斜杠命令与 typing），避免 dsh 与外接 OneBot 程序同时回复；客户端全部断开后 dsh 自动恢复。`auto` 需要至少一个 OneBot 客户端保持连接；桥启动时的第一条消息可能仍由 dsh 处理。

Ark 模式隔离生效时，QQ 消息只到外接 OneBot 程序，dsh AI 不会看到它。需要由 dsh AI 回答时，外接程序调用 `noa_dsh_chat`（`dshChat.enable=true`）拿回文本回复，再自行发送。切换模式或卸载插件时，插件创建的在途 AI 对话会被取消；Ark 侧的 OneBot 客户端会收到连接关闭。`dshChat.restrictTools`（默认 `true`）是限制开关：开启时 AI 只能对话，任何读文件 / 写文件 / 命令 / 子代理等工具调用都会被拒绝；关闭后 AI 拥有 dsh 完整工具权限。Ark 模式的 OneBot 服务开关、回复隔离（`auto`/`always`/`off`）与 `dshChat` 开关都在「设置 → NOA 方舟」页（或「插件管理 → noa-ark → 配置」）可热切换；Bridge 模式的连接方式、群回复策略与安全模式也在同一页。

### Bridge 模式：dsh 接入外部 OneBot 平台

把设置页的「运行模式」切到 **Bridge** 后，noa-ark 不再接管 dsh-qqbot，而是作为 OneBot v11 客户端接入外部平台：

- 连接方式 `bridge.mode`：
  - `forward`（默认）：dsh 主动拨入外部平台的正向 WS（`bridge.wsUrl`，默认 `ws://127.0.0.1:5701`，与本地 `tools/fake-onebot` 的端口一致）；
  - `reverse`：dsh 在本机监听（`bridge.reversePort` / `bridge.reversePath`，默认 `6700` / `/ws`），由外部平台拨入；
  - `both`：两者同时启用；事件从哪条连接来，回复就从哪条连接发回。
- 私聊消息，以及群里 @ 机器人 的消息，会交给 dsh AI 生成回复；
- 回复通过来源连接调用 `send_private_msg` / `send_group_msg` 发回纯文本；
- 群聊策略 `bridge.groupReply`：`mention`（默认，仅被 @ 时回复）/ `all` / `off`；
- 安全模式 `bridge.safeMode`（默认关闭，可在设置页开启；仅作用于 Bridge 入站消息，不影响 dsh 本体会话）：
  - 每条消息先由 dsh 判断是否包含本地执行指令；判定为 `UNSAFE` 时固定拒绝；
  - 拒绝时发送 `bridge.safeReply`，留空表示忽略该消息、不回复；
  - AI 工具策略只允许 `web_search` / `web_fetch` 与知识库回复，禁止读取/写入/修改/执行本地文件与命令；
  - 分类失败或结果无法解析时按拒绝处理（fail closed）；
  - 安全模式会额外增加一次 AI 分类调用；关闭后由 `dshChat.restrictTools` 决定是否只允许对话；
- 切换模式、修改 Bridge 连接配置或停止 Bridge 时：立即取消在途 AI 对话与排队中的后续轮次，并向来源私聊/群发送 `bridge.interruptNotice`（默认“Bridge 连接已中断，当前对话已终止。”）；留空则只关闭连接。提示发送最多等待 1.5 秒，避免切换被长时间阻塞；
- `user_id == self_id` 的自身消息会被忽略，避免回复回环；
- 外部平台的鉴权令牌放在 `bridge.accessToken`（正向与反向共用），设置页不回显。

Bridge 模式不会开放 Ark 的 OneBot 服务端，也不会加载 dsh-qqbot 接管层；反向模式只接受你要桥接的那个外部平台拨入。切换模式即时生效，无需重启 dsh。

```bash
# 联调：先启动本地的假 OneBot 平台（纯 Python 标准库）
# tools/fake-onebot 未纳入版本库，可从 stella 的 mock-onebot 同步
python tools/fake-onebot/fake_onebot.py
# 控制台 http://127.0.0.1:8899，正向 WS ws://127.0.0.1:5701
```

正向联调：在设置页选择 Bridge → forward，地址填 `ws://127.0.0.1:5701`，再从假平台控制台注入一条私聊或被 @ 的群聊消息即可看到 dsh 回复。

反向联调：在设置页选择 Bridge → reverse，监听端口保持 `6700`；把假平台的「反向WS」地址设为 `ws://127.0.0.1:6700/ws`（控制台设置或 `tools/fake-onebot/config.json` 的 `reverse_ws`），假平台会自动拨入并推送事件。

```bash
npm run build
dsh plugin --profile <profile> add link:/absolute/path/to/noa-ark
# Windows 路径示例：
# dsh plugin --profile <profile> add link:C:\path\to\noa-ark
# 没有全局 dsh 时，可用 npx @deepseek-ai/dsh@<version> plugin ...
# 重启 dsh
```

Ark 模式要求 dsh-qqbot 已在当前 profile 的 `dsh.profile.bundles` 中启用并完成 QQ 绑定；Bridge 模式不需要 dsh-qqbot，只需要 dsh AI 服务（`dsh-agent-loop`）可用。插件页与开关说明见 **[docs/PLUGIN.zh.md](docs/PLUGIN.zh.md)** / **[docs/PLUGIN.md](docs/PLUGIN.md)**。

## 开发与测试

```bash
npm test          # vitest
npm run typecheck
npm run build
npm run doctor    # 检查配置、凭据与数据目录
```

测试覆盖协议转换、伪号映射、被动窗口、主动配额、动作路由、事件映射、富媒体、群成员白名单、媒体缓存、`noa/1`、dsh 接管、Bridge 模式与端到端链路。

## 项目结构

```
src/
  config.ts            配置模型与加载
  core/                openid 映射、被动窗口、主动配额、媒体缓存、消息段转换
  official/            官方 WSS 网关与 v2 REST
  onebot/              OneBot v11 事件、动作路由、正向 / 反向 WS、Bridge 上游客户端与反向服务端
  noa/                 noa/1 扩展（事件、动作路由、服务、入群审批）
  dsh/                 dsh 组合包入口、dsh-qqbot 接管层、Bridge 模式
  bridge.ts            事件 fan-out 与发送实现
  cli.ts               start / doctor
cordis.patch.yml       dsh 组合包默认配置
locale/                dsh 插件管理器显示元数据
tools/fake-onebot/     本地联调用假 OneBot v11 平台（同步自 stella，纯 Python，不提交）
docs/                  用户手册与插件说明
```

## 文档

- **[docs/USER-MANUAL.md](docs/USER-MANUAL.md)**：动作、事件、错误码与常见问题。
- **[docs/PLUGIN.zh.md](docs/PLUGIN.zh.md)**：dsh 插件说明（中文）。
- **[docs/PLUGIN.md](docs/PLUGIN.md)**：dsh 插件说明（English）。

## 安全

- 所有监听默认只绑定 `127.0.0.1`；对公网暴露请自行加反向代理与鉴权。
- 非空 `accessToken` 会校验 `Authorization: Bearer` 或 `?access_token=`。
- 凭据不会写入日志；`NOA_DEBUG=1` 会输出更多消息摘要，排查后请关闭。
- 媒体缓存会拒绝本机/内网字面量地址与跳入内网的重定向，但不做 DNS 解析后的 IP 固定。
- Bridge 安全模式默认关闭；开启后只作用于 Bridge 入站消息，AI 工具仅放行 `web_search` / `web_fetch`，分类失败一律拒绝。

## 已知限制与后续计划

- `noa/1` 灰度能力（菜单 / 面板 / 群管理 / 素材 / 流式）的真机验证；全员禁言端点真机确认。
- 更多群管理接口。
- Bridge 模式只支持 OneBot v11 WS（正向客户端 / 反向服务端），不支持 HTTP API；只发送纯文本；反向监听仅绑定 `127.0.0.1`。
- Bridge 安全模式的分类由 AI 完成，不是确定性规则；真正的硬边界是 `safe` 工具策略，分类失败一律拒绝。
- dsh-qqbot master 的未发布改动（0.6 方向）与 `@tencent-connect/qqbot-nodejs` 1.0.6 / 1.1.0 尚未验证。

欢迎提交 issue / PR。

## License

本项目以 **GNU Affero General Public License v3.0 or later（AGPL-3.0-or-later）** 发布，完整条款见 [LICENSE](LICENSE)。

- 你可以自由使用、修改、分发本项目；分发衍生作品时须继续以 AGPL-3.0 授权并提供源码。
- 修改后通过网络向用户提供服务时，须按 AGPL 第 13 条向这些用户提供对应的完整源码（Corresponding Source）。
- 原样运行、不对外提供服务不触发额外的源码提供义务。

### 治理说明

本项目由个人立项维护。贡献请使用带 `Signed-off-by` 的提交（DCO），本项目不要求签署 CLA，贡献者保留其贡献的版权。若主仓库停止维护，社区可自由 fork、修改并以新名称继续发布，无需取得额外授权；继续发布时请遵守 AGPL 的源码提供义务。
