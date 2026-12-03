# NOA 方舟 OneBot 桥

把 QQ 官方机器人（QQ 开放平台）转成 OneBot v11，或把 dsh 接入外部 OneBot 平台。既可以独立进程运行，也可以作为 dsh 组合包使用：Ark 模式接管已安装的 `@tencent-connect/dsh-qqbot` 并做回复隔离；Bridge 模式作为 OneBot v11 客户端拨入外部平台。

## 能力

- **Ark 模式**：OneBot v11 正向 WebSocket：`ws://127.0.0.1:7791/ws`；也可配置反向 WebSocket。
- **Ark 模式**：QQ 群聊/私聊消息转 OneBot 事件；OneBot 动作走官方 REST，复用同一凭据。
- **Ark 模式**：回复隔离——开启后 dsh agent 暂停处理入站消息，避免 dsh 与外接 OneBot 程序同时回复。
- **Bridge 模式**：作为 OneBot v11 客户端拨入外部平台的正向 WS，把私聊与被 @ 群消息交给 dsh AI，并用 `send_private_msg` / `send_group_msg` 发回文本。
- 可选 `noa/1` 扩展动作：markdown、键盘、图文卡片、流式、群管理、素材、`noa_dsh_chat` 等（Ark 模式）。

## 兼容性

目标宿主为 dsh `0.2.2-rc.5`、`@tencent-connect/dsh-qqbot` `0.5.5`、`@tencent-connect/qqbot-nodejs` `1.0.5`；本版本按该宿主的插件契约核对。包的 `engines.dsh` 为 `>=0.2.2-rc.5 <0.2.3-0`，dsh 安装与启动时据此检查；宿主、dsh-qqbot 或 QQ Bot SDK 升级后需重新验收接管层。

## 设置页

在 dsh Desktop 打开「设置 → NOA 方舟」即可进入设置表单；也可以从「插件管理 → noa-ark」的组件行点击「配置」进入同一个表单。

- 运行模式：`Ark`（接管 dsh-qqbot）/ `Bridge`（连接外部 OneBot 平台），切换即时生效。
- Ark 模式：OneBot 服务启用开关、WS 模式（正向 / 反向 / 双向）、正向端口与路径、反向地址。
- Ark 模式：回复隔离 `auto` / `always` / `off`。
- Ark 模式：dsh AI 对话——是否允许 `noa_dsh_chat`，以及是否限制为「仅对话回复」。
- Bridge 模式：连接方式（`forward` / `reverse` / `both`）、正向 WS 地址、反向监听端口与路径、群聊回复策略（`mention` / `all` / `off`）、安全模式与拒绝回复语、切换模式/修改连接配置/停止时的中断提示语。

鉴权令牌不会回显；Ark 模式在 profile 配置里设置 `onebot.accessToken`，Bridge 模式设置 `bridge.accessToken`。`takeover.appId`、`takeover.autoAckInteraction`、`noa.ext.*` 等其余配置仍在 profile 的 `cordis.patch.yml` 中编辑。

## 回复隔离

- `auto`（默认）：有至少一个 OneBot 客户端在线时，dsh 暂停入站处理。启动桥的第一条消息可能仍由 dsh 处理；可再发一条，或等客户端重连后再测。
- `always`：dsh 不再回复 QQ 消息。请先确认 OneBot 客户端已接管，否则消息无人回复。
- `off`：dsh 与 OneBot 都可能回复，不推荐。

隔离只影响 dsh-qqbot 的中间件/agent 路径，不改变 OneBot 事件流。

## Bridge 模式

Bridge 模式不接管 dsh-qqbot，而是作为 OneBot v11 客户端连接外部平台（NapCat / go-cqhttp / 本地 `tools/fake-onebot` 假平台，后者未纳入版本库）：

- 连接方式 `bridge.mode`：
  - `forward`（默认）：dsh 拨入外部平台的正向 WS `bridge.wsUrl`；
  - `reverse`：dsh 监听 `bridge.reversePort` / `bridge.reversePath`（只绑定 `127.0.0.1`），由外部平台拨入；
  - `both`：两者同时启用，事件从哪条连接来，回复就从哪条连接发回。
- 私聊：所有非自身消息都会交给 dsh AI；
- 群聊：默认只在被 @ 时回复（`mention`），也可改为 `all` 或 `off`；
- 回复：通过来源连接调用 `send_private_msg` / `send_group_msg` 发送纯文本；
- 会话：按「平台 self_id + 私聊/群 + 用户」隔离，不同用户不会串话；
- `user_id == self_id` 的自身消息会被忽略，避免回复回环；
- 鉴权：`bridge.accessToken` 同时用于正向握手与反向握手（`Authorization: Bearer` 或 `?access_token=`）；
- 正向断线自动重连（指数退避，最长 60 秒）；改地址、端口、路径或令牌后即时重连。

### 安全模式

`bridge.safeMode`（默认关闭，可在设置页开启）只作用于 Bridge 收到的 OneBot 消息，不影响 dsh 本体会话：

- 每条消息先交给 dsh 做一次安全分类：如果它要求读取/写入/修改/删除本地文件、运行命令或脚本、访问本地路径、安装软件、修改系统/网络配置或执行代码，则固定拒绝；
- 拒绝时发送 `bridge.safeReply`；留空表示忽略该消息（不发送任何回复）；
- 通过分类后，AI 使用 `safe` 工具策略：只允许 `web_search` / `web_fetch` 和基于自身知识的回复，其余工具（`read` / `write` / `edit` / `bash` / `pwsh` / 子代理等）一律拒绝；
- 分类失败、超时或输出无法解析时按拒绝处理（fail closed）；分类本身禁用全部工具，并使用一次性会话；
- 安全模式会额外增加一次 AI 调用；关闭安全模式后，是否限制工具由 `dshChat.restrictTools` 决定（默认只允许对话，不联网）。

切换模式、修改 Bridge 连接配置或停止 Bridge 时：

- 立即取消在途 AI 对话（包括安全分类）与排队中的后续轮次，不会让旧回复继续生成后丢弃；
- 向来源私聊/群发送 `bridge.interruptNotice`（默认“Bridge 连接已中断，当前对话已终止。”），留空则只关闭连接；
- 提示发送最多等待 1.5 秒，随后关闭正向/反向 WS；模式切换会等待旧连接收尾后再启动新模式。

联调：`python tools/fake-onebot/fake_onebot.py`，控制台 `http://127.0.0.1:8899`。正向 WS 为 `ws://127.0.0.1:5701`；反向联调把假平台的「反向WS」地址设为 `ws://127.0.0.1:6700/ws`，并在设置页选择 Bridge → reverse 或 both。

## 使用步骤

**Ark 模式：**

1. 确认 profile 已启用 `@tencent-connect/dsh-qqbot`，且 QQ 连接已就绪。
2. 启动 OneBot 客户端，连接 `ws://127.0.0.1:7791/ws`（或把 `reverseUrls` 指向该客户端）。
3. 发送 `get_status` 确认桥在线，然后使用标准 OneBot 动作。
4. 隔离生效时若希望 dsh AI 回答，开启 `dshChat.enable` 后调用 `noa_dsh_chat`；动作只返回文本，不代发 QQ 消息。

**Bridge 模式：**

1. 在设置页把运行模式切到 Bridge，选择连接方式：正向填 `bridge.wsUrl`；反向填监听端口与路径；双向两者都生效。
2. 确认 dsh AI 服务可用（`dsh-agent-loop`）。
3. 根据需要调整安全模式与拒绝回复语；安全模式开启时会先分类再回复。
4. 向机器人发私聊，或在群里 @ 机器人；dsh AI 的回复会通过来源连接发回。

## 限制

- Ark 模式必须由 dsh-qqbot 维持 QQ 连接；本包不会另开第二条 QQ 连接。
- Bridge 模式只支持 OneBot v11 的 WS 接入（正向客户端或反向服务端），不接 HTTP API；不开放 Ark 的 OneBot 服务端。
- Bridge 模式只发送纯文本回复；图片、语音、CQ 码等入站非文本内容会被忽略。
- 安全模式的分类由 AI 完成，不是确定性规则；真正的硬边界是 `safe` 工具策略。分类失败时一律拒绝。
- 切换模式、修改 Bridge 连接配置或卸载插件会取消插件创建的在途 AI 对话；Ark 侧外接 OneBot 客户端会收到连接关闭。
- 修改磁盘文件后需要重启 dsh；设置页中的易变字段（运行模式、OneBot 绑定、隔离、Bridge 连接方式与安全模式、dsh AI 开关）保存后即时生效。
- 用 `file:` 安装会固定当前打包快照；仓库更新后需重新打包并重装。
- `@tencent-connect/dsh-qqbot` 的未发布改动（0.6 方向）与 `@tencent-connect/qqbot-nodejs` 1.0.6 / 1.1.0 尚未验证。
- OneBot 监听只绑定 `127.0.0.1`；对公网暴露需自行加反向代理与鉴权。

本包随附本页及其中文版作为插件说明。
