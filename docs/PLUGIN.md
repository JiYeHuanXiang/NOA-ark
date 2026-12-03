# NOA Ark OneBot bridge

Exposes a QQ official bot (QQ Open Platform) as OneBot v11, or connects dsh to an external OneBot platform. It runs standalone or as a dsh bundle: Ark mode takes over the installed `@tencent-connect/dsh-qqbot` connection and isolates replies; Bridge mode dials an external platform as an OneBot v11 client.

## What you get

- **Ark mode**: OneBot v11 forward WebSocket at `ws://127.0.0.1:7791/ws` and optional reverse WebSocket connections.
- **Ark mode**: QQ group and private messages translated to OneBot events; OneBot actions call the official REST API with the same credentials.
- **Ark mode**: reply isolation — when enabled, the dsh agent pauses inbound handling so dsh and an external OneBot program do not both answer.
- **Bridge mode**: dsh dials an external OneBot platform over its forward WS, sends private messages and group mentions to the dsh AI, and posts replies back with `send_private_msg` / `send_group_msg`.
- Optional `noa/1` extension actions (markdown, keyboard, cards, stream, group management, media, `noa_dsh_chat`; Ark mode).

## Compatibility

Target host: dsh `0.2.2-rc.5`, `@tencent-connect/dsh-qqbot` `0.5.5`, and `@tencent-connect/qqbot-nodejs` `1.0.5`; this release was checked against that host's plugin contracts. The package declares `engines.dsh` as `>=0.2.2-rc.5 <0.2.3-0`; dsh checks it on install and startup. Re-verify the takeover layer after upgrading the host, dsh-qqbot, or the QQ Bot SDK.

## Settings

Open **Settings → NOA Ark** in dsh Desktop, or click **Configure** on the component row under **Plugins → noa-ark**; both open the same form.

- Run mode: `Ark` (take over dsh-qqbot) / `Bridge` (dial an external OneBot platform); switching applies immediately.
- Ark mode: OneBot service enable, WS mode (forward / reverse / both), forward port and path, reverse URLs.
- Ark mode: reply isolation `auto` / `always` / `off`.
- Ark mode: dsh AI chat — allow `noa_dsh_chat`, and restrict the AI to chat-only replies.
- Bridge mode: connection mode (`forward` / `reverse` / `both`), forward WS URL, reverse listen port and path, group reply policy (`mention` / `all` / `off`), safe mode and its rejection reply, and the interrupt notice sent when switching modes, changing connection settings, or stopping the bridge.

The access token is intentionally not echoed in the form; set `onebot.accessToken` (Ark) or `bridge.accessToken` (Bridge) in the profile patch if you need authentication. Other keys (`takeover.appId`, `takeover.autoAckInteraction`, `noa.ext.*`) remain in the profile `cordis.patch.yml`.

## Reply isolation

- `auto` (default): dsh pauses inbound handling while at least one OneBot client is connected. The first message that starts the bridge may still be handled by dsh; send a follow-up or wait for the client reconnection.
- `always`: dsh never replies to QQ messages. Use this only after an OneBot client is connected, otherwise no one answers.
- `off`: dsh and OneBot may both reply; not recommended.

Isolation never changes the OneBot event stream. It only suppresses the dsh-qqbot middleware/agent path for inbound messages.

## Bridge mode

Bridge mode does not take over dsh-qqbot. It connects to an external OneBot platform (NapCat / go-cqhttp / a local fake platform under `tools/fake-onebot`, which is not committed):

- Connection mode `bridge.mode`:
  - `forward` (default): dsh dials the platform's forward WS at `bridge.wsUrl`.
  - `reverse`: dsh listens on `bridge.reversePort` / `bridge.reversePath` (localhost only) and the platform dials in.
  - `both`: both are active; a reply goes back over the connection that produced the event.
- Private chats: every non-self message is sent to the dsh AI.
- Groups: replies only when mentioned by default (`mention`); switch to `all` or `off` as needed.
- Replies: `send_private_msg` / `send_group_msg` with plain text over the source connection.
- Conversations are keyed by platform `self_id` + private/group + user, so users do not share context.
- Messages with `user_id == self_id` are ignored to prevent reply loops.
- Auth: `bridge.accessToken` is used for both forward and reverse handshakes (`Authorization: Bearer` or `?access_token=`).
- Forward connections reconnect automatically with exponential backoff (up to 60 seconds); changing the URL, port, path, or token reconnects immediately.

### Safe mode

`bridge.safeMode` (off by default; enable it in the settings form) applies only to messages received through Bridge; normal dsh sessions are unaffected:

- Every message is first classified by dsh. If it asks to read/write/modify/delete local files, run commands or scripts, access local paths, install software, change system/network settings, or execute code, it is rejected.
- A rejection sends `bridge.safeReply`; leaving it empty ignores the message silently.
- After classification passes, the AI runs under the `safe` tool policy: only `web_search` / `web_fetch` and knowledge-based replies are allowed; `read` / `write` / `edit` / `bash` / `pwsh` / subagents and every other tool are denied.
- Classification failures, timeouts, or unparseable output fail closed (reject). The classifier itself has all tools denied and runs in a one-shot conversation.
- Safe mode adds one extra AI call per message. With safe mode off, `dshChat.restrictTools` decides whether to allow only chat (default) or full tools.

When switching modes, changing Bridge connection settings, or stopping Bridge:

- In-flight AI turns (including the safety classifier) and queued follow-up turns are cancelled immediately, so an old reply is not generated and then discarded;
- The source private chat/group receives `bridge.interruptNotice` (default: “Bridge 连接已中断，当前对话已终止。”); leave it empty to only close the connection;
- Notice delivery waits at most 1.5 seconds, then the forward/reverse WS is closed. A mode switch waits for the old connection to finish shutting down before starting the new mode.

For a local test, run `python tools/fake-onebot/fake_onebot.py` (console at `http://127.0.0.1:8899`). Forward WS is `ws://127.0.0.1:5701`; for reverse, point the fake platform's reverse WS at `ws://127.0.0.1:6700/ws` and select Bridge → reverse or both.

## Using it

**Ark mode:**

1. Make sure `@tencent-connect/dsh-qqbot` is enabled in the profile and its QQ connection is ready.
2. Start the OneBot client and connect to `ws://127.0.0.1:7791/ws` (or point `reverseUrls` at it).
3. Send `get_status` to confirm the bridge is online, then use normal OneBot actions.
4. To let the dsh AI answer a message while isolation is active, enable `dshChat.enable` and call `noa_dsh_chat`; the action returns text only and does not send QQ messages.

**Bridge mode:**

1. Switch the run mode to Bridge and choose a connection mode: forward fills `bridge.wsUrl`; reverse fills the listen port and path; both enables each.
2. Make sure the dsh AI service is available (`dsh-agent-loop`).
3. Adjust safe mode and the rejection reply as needed; when safe mode is on, each message is classified before it is answered.
4. Send a private message or mention the bot in a group; the dsh AI reply is posted back over the source connection.

## Limitations

- Ark mode requires dsh-qqbot to keep the QQ connection; this bundle does not open a second QQ connection.
- Bridge mode supports OneBot v11 WS only (forward client or reverse server); it does not expose an HTTP API or the Ark OneBot server.
- Bridge mode sends plain text only; inbound non-text content (images, records, CQ codes) is ignored.
- Safe-mode classification is AI-based rather than a deterministic rule; the hard boundary is the `safe` tool policy. Classification failures always reject.
- Switching modes, changing Bridge connection settings, or unloading the plugin cancels in-flight AI turns created by this plugin; Ark-side external OneBot clients see the connection close.
- Changes to files on disk require a restart of dsh. Volatile settings in the form (run mode, OneBot binding, isolation, Bridge connection mode and safe mode, dsh AI switches) apply without restarting.
- A `file:` installation pins the packaged snapshot. Rebuild and reinstall to pick up repository changes.
- Unreleased dsh-qqbot changes (toward 0.6) and `@tencent-connect/qqbot-nodejs` 1.0.6 / 1.1.0 have not been verified.
- The OneBot listener binds `127.0.0.1` only. Exposing it publicly requires a reverse proxy and authentication.

This page and its Chinese translation are the plugin documentation shipped with the package.
