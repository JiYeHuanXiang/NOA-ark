window.__ModuleLoader__.load({
  id: 'noa-ark',
  factory: (require) => {
    const React = require('react');
    const NS = 'noa-ark.settings';
    const inject = ['slots', 'locale', 'configForms'];

    const zh = {
      title: 'NOA 方舟 OneBot 桥',
      settingsLabel: 'NOA 方舟',
      intro: '把 QQ 官方机器人转成 OneBot v11，或把 dsh 接入外部 OneBot 平台。',
      runMode: '运行模式',
      runModeHint: 'Ark：接管 dsh-qqbot，把 QQ 官方机器人转为 OneBot 服务；Bridge：作为 OneBot 客户端接入外部平台，由 dsh AI 回复消息。切换后立即生效。',
      runModeArk: 'Ark（QQ 官方机器人）',
      runModeBridge: 'Bridge（外部 OneBot 平台）',
      bridge: '外部 OneBot 平台',
      bridgeMode: '连接方式',
      bridgeModeForward: '正向：dsh 拨入外部平台',
      bridgeModeReverse: '反向：外部平台拨入 dsh',
      bridgeModeBoth: '正向 + 反向',
      bridgeModeHint: '正向适合 NapCat 等提供 WS 服务端的平台；反向适合把 dsh 当作 WS 服务端、由外部平台拨入。',
      bridgeUrl: '正向 WS 地址',
      bridgeUrlHint: '外部平台的 WS 服务地址，例如假平台 ws://127.0.0.1:5701。鉴权令牌请在 profile 配置中设置，设置页不回显密钥。',
      bridgeReversePort: '反向 WS 监听端口',
      bridgeReversePath: '反向 WS 监听路径',
      bridgeReverseHint: '外部平台拨入地址为 ws://127.0.0.1:<端口><路径>；只监听本机。',
      bridgeGroupReply: '群聊回复策略',
      groupReplyMention: '仅被 @ 时回复',
      groupReplyAll: '回复所有群消息',
      groupReplyOff: '不回复群聊',
      bridgeAi: 'Bridge AI 回复',
      bridgeAiHint: 'Bridge 模式下，外部平台的私聊与被 @ 群消息会自动交给 dsh AI 回复；该链路不受 noa_dsh_chat 开关影响。',
      safeMode: '安全模式',
      safeModeHint: '仅作用于 Bridge 收到的 OneBot 消息，不影响你在 dsh 里的正常会话。禁止 AI 读/写/改本地文件或执行命令，只允许联网查询与知识库回复；每条消息先由 dsh 判断是否包含执行指令。',
      safeReply: '安全模式拒绝回复语',
      safeReplyHint: '留空表示忽略被拒绝的消息，不发送任何回复。',
      interruptNotice: '中断提示语',
      interruptNoticeHint: '切换模式、修改连接配置或停止 Bridge 时发送给外部平台；留空表示只关闭连接、不发送提示。',
      bridgeSafeOverride: '安全模式下由安全策略接管工具权限。',
      onebot: 'OneBot 服务',
      enable: '启用 OneBot v11 服务',
      mode: 'WS 模式',
      modeForward: '只开正向服务端',
      modeReverse: '只连反向地址',
      modeBoth: '正向 + 反向',
      wsPort: '正向 WS 端口',
      wsPath: '正向 WS 路径',
      reverseUrls: '反向 WS 地址（每行一个）',
      tokenHint: '鉴权令牌请在 profile 配置文件中设置；设置页不回显密钥。',
      isolation: 'dsh 与 OneBot 的回复隔离',
      isolationAuto: '自动：有 OneBot 客户端在线时暂停 dsh 回复',
      isolationAlways: '始终：dsh 不再回复 QQ 消息',
      isolationOff: '关闭：dsh 与 OneBot 都可能回复',
      isolationHint: '自动模式需要至少一个 OneBot 客户端保持连接；桥启动时的第一条消息可能仍由 dsh 处理。始终模式会丢弃 dsh 侧回复，请确认 OneBot 客户端已接管。',
      dshChat: 'dsh AI 对话',
      dshChatEnable: '允许 noa_dsh_chat 调用 dsh AI',
      restrictTools: '仅对话回复（拒绝读写/命令等工具）',
      restrictHint: '关闭后 AI 拥有 dsh 完整工具权限，请自行评估风险。',
      loading: '正在读取配置…',
      unavailable: '当前 profile 没有暴露 noa-ark 的可编辑配置。',
      readonly: '当前配置为只读。',
      saveFailed: '保存失败，请重试。',
      saved: '已保存',
    };
    const en = {
      title: 'NOA Ark OneBot bridge',
      settingsLabel: 'NOA Ark',
      intro: 'Exposes the QQ official bot as OneBot v11, or connects dsh to an external OneBot platform.',
      runMode: 'Run mode',
      runModeHint: 'Ark takes over dsh-qqbot and serves OneBot; Bridge dials an external OneBot platform and lets the dsh AI reply. Switching applies immediately.',
      runModeArk: 'Ark (QQ official bot)',
      runModeBridge: 'Bridge (external OneBot platform)',
      bridge: 'External OneBot platform',
      bridgeMode: 'Connection mode',
      bridgeModeForward: 'Forward: dsh dials the platform',
      bridgeModeReverse: 'Reverse: the platform dials dsh',
      bridgeModeBoth: 'Forward + reverse',
      bridgeModeHint: 'Forward suits platforms that expose a WS server (NapCat and similar); reverse makes dsh the WS server that the platform dials into.',
      bridgeUrl: 'Forward WS URL',
      bridgeUrlHint: 'The external platform WS endpoint, for example the fake platform at ws://127.0.0.1:5701. Set the access token in the profile config; the settings page never echoes secrets.',
      bridgeReversePort: 'Reverse WS listen port',
      bridgeReversePath: 'Reverse WS listen path',
      bridgeReverseHint: 'The platform dials ws://127.0.0.1:<port><path>; the listener binds localhost only.',
      bridgeGroupReply: 'Group reply policy',
      groupReplyMention: 'Only when mentioned',
      groupReplyAll: 'Reply to every group message',
      groupReplyOff: 'Do not reply in groups',
      bridgeAi: 'Bridge AI replies',
      bridgeAiHint: 'In Bridge mode, private messages and group mentions are sent to the dsh AI automatically; this path is independent of the noa_dsh_chat switch.',
      safeMode: 'Safe mode',
      safeModeHint: 'Only applies to messages received through Bridge; your normal dsh sessions are unaffected. Blocks local file reads/writes/edits and command execution; only web queries and knowledge replies are allowed. Each message is classified by dsh for execution instructions first.',
      safeReply: 'Safe-mode rejection reply',
      safeReplyHint: 'Leave empty to ignore rejected messages without sending a reply.',
      interruptNotice: 'Interrupt notice',
      interruptNoticeHint: 'Sent to the external platform when switching modes, changing connection settings, or stopping Bridge; leave empty to only close the connection.',
      bridgeSafeOverride: 'Safe mode owns the AI tool policy.',
      onebot: 'OneBot service',
      enable: 'Enable the OneBot v11 service',
      mode: 'WS mode',
      modeForward: 'Forward server only',
      modeReverse: 'Reverse connections only',
      modeBoth: 'Forward + reverse',
      wsPort: 'Forward WS port',
      wsPath: 'Forward WS path',
      reverseUrls: 'Reverse WS URLs (one per line)',
      tokenHint: 'Set the access token in the profile config; the settings page never echoes secrets.',
      isolation: 'Reply isolation between dsh and OneBot',
      isolationAuto: 'Auto: pause dsh while an OneBot client is connected',
      isolationAlways: 'Always: dsh never replies to QQ messages',
      isolationOff: 'Off: both dsh and OneBot may reply',
      isolationHint: 'Auto needs at least one connected OneBot client; the first message while the bridge starts may still be handled by dsh. Always drops dsh replies, so make sure an OneBot client took over.',
      dshChat: 'dsh AI chat',
      dshChatEnable: 'Allow noa_dsh_chat to call the dsh AI',
      restrictTools: 'Chat only (reject read/write/command tools)',
      restrictHint: 'When off, the AI gets the full dsh tool set. Evaluate the risk yourself.',
      loading: 'Reading configuration…',
      unavailable: 'This profile does not expose editable noa-ark configuration.',
      readonly: 'Configuration is read-only.',
      saveFailed: 'Save failed. Try again.',
      saved: 'Saved',
    };

    function valueAt(root, path) {
      let current = root;
      for (const key of path) {
        if (current === undefined || current === null) return undefined;
        current = current[key];
      }
      return current;
    }

    function Row(props) {
      return React.createElement(
        'label',
        { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, marginBottom: 12 } },
        React.createElement('span', { style: { fontWeight: 600 } }, props.label),
        props.children,
        props.hint ? React.createElement('span', { style: { opacity: 0.68, fontSize: 12 } }, props.hint) : null,
      );
    }

    function Check(props) {
      return React.createElement(
        'label',
        { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 12 } },
        React.createElement('input', {
          type: 'checkbox',
          checked: props.checked === true,
          disabled: props.disabled,
          onChange: (event) => props.onChange(event.target.checked),
        }),
        React.createElement('span', null, props.label),
      );
    }

    const inputStyle = { padding: '6px 8px', fontSize: 13, borderRadius: 6, border: '1px solid rgba(128,128,128,.45)', background: 'transparent', color: 'inherit' };

    function Settings(props) {
      const scope = props.scope;
      const t = props.t;
      const subscribe = React.useMemo(() => scope.subscribe.bind(scope), [scope]);
      const getSnapshot = React.useMemo(() => scope.getSnapshot.bind(scope), [scope]);
      const snapshot = React.useSyncExternalStore(subscribe, getSnapshot);
      const [notice, setNotice] = React.useState('');
      const [busy, setBusy] = React.useState(false);

      const write = (path, value) => {
        setBusy(true);
        setNotice('');
        scope
          .mutate([{ op: 'set', path: path, value: value }])
          .then((accepted) => {
            setNotice(accepted ? t('saved') : t('saveFailed'));
          })
          .catch((error) => {
            setNotice(t('saveFailed') + ' ' + (error && error.message ? error.message : String(error)));
          })
          .finally(() => setBusy(false));
      };

      React.useEffect(() => {
        if (notice !== t('saved')) return undefined;
        const timer = setTimeout(() => setNotice(''), 1500);
        return () => clearTimeout(timer);
      }, [notice, t]);

      if (snapshot.status === 'loading') {
        return React.createElement('p', { style: { fontSize: 13, opacity: 0.7 } }, t('loading'));
      }
      if (snapshot.status === 'unavailable') {
        return React.createElement('p', { style: { fontSize: 13, opacity: 0.7 } }, t('unavailable'));
      }

      const config = snapshot.value || {};
      const onebot = config.onebot || {};
      const takeover = config.takeover || {};
      const dshChat = config.dshChat || {};
      const bridge = config.bridge || {};
      const runMode = config.mode === 'bridge' ? 'bridge' : 'ark';
      const disabled = snapshot.writable !== true || busy;

      const textInput = (path, fallback) =>
        React.createElement('input', {
          type: 'text',
          style: inputStyle,
          defaultValue: valueAt(config, path) === undefined ? fallback : String(valueAt(config, path)),
          disabled: disabled,
          onBlur: (event) => {
            const next = event.target.value.trim();
            if (next !== String(valueAt(config, path) === undefined ? fallback : valueAt(config, path))) write(path, next);
          },
        });

      const runModeRow = React.createElement(
        Row,
        { label: t('runMode'), hint: t('runModeHint') },
        React.createElement(
          'select',
          {
            style: inputStyle,
            value: runMode,
            disabled: disabled,
            onChange: (event) => write(['mode'], event.target.value),
          },
          React.createElement('option', { value: 'ark' }, t('runModeArk')),
          React.createElement('option', { value: 'bridge' }, t('runModeBridge')),
        ),
      );

      const arkSections = [
        React.createElement('h3', { style: { margin: '8px 0 10px' } }, t('onebot')),
        React.createElement(Check, {
          label: t('enable'),
          checked: onebot.enable === true,
          disabled: disabled,
          onChange: (value) => write(['onebot', 'enable'], value),
        }),
        React.createElement(
          Row,
          { label: t('mode') },
          React.createElement(
            'select',
            {
              style: inputStyle,
              value: onebot.mode || 'both',
              disabled: disabled,
              onChange: (event) => write(['onebot', 'mode'], event.target.value),
            },
            React.createElement('option', { value: 'forward' }, t('modeForward')),
            React.createElement('option', { value: 'reverse' }, t('modeReverse')),
            React.createElement('option', { value: 'both' }, t('modeBoth')),
          ),
        ),
        React.createElement(
          Row,
          { label: t('wsPort') },
          React.createElement('input', {
            type: 'number',
            min: 0,
            max: 65535,
            style: inputStyle,
            defaultValue: onebot.wsPort === undefined ? 7791 : onebot.wsPort,
            disabled: disabled,
            onBlur: (event) => {
              const port = Number(event.target.value);
              if (Number.isInteger(port) && port >= 0 && port <= 65535) write(['onebot', 'wsPort'], port);
            },
          }),
        ),
        React.createElement(
          Row,
          { label: t('wsPath') },
          textInput(['onebot', 'wsPath'], '/ws'),
        ),
        React.createElement(
          Row,
          { label: t('reverseUrls'), hint: t('tokenHint') },
          React.createElement('textarea', {
            rows: 3,
            style: { ...inputStyle, resize: 'vertical' },
            defaultValue: Array.isArray(onebot.reverseUrls) ? onebot.reverseUrls.join('\n') : '',
            disabled: disabled,
            onBlur: (event) => {
              const urls = event.target.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
              write(['onebot', 'reverseUrls'], urls);
            },
          }),
        ),
        React.createElement('h3', { style: { margin: '8px 0 10px' } }, t('isolation')),
        React.createElement(
          Row,
          { label: t('isolation'), hint: t('isolationHint') },
          React.createElement(
            'select',
            {
              style: inputStyle,
              value: takeover.isolation || 'auto',
              disabled: disabled,
              onChange: (event) => write(['takeover', 'isolation'], event.target.value),
            },
            React.createElement('option', { value: 'auto' }, t('isolationAuto')),
            React.createElement('option', { value: 'always' }, t('isolationAlways')),
            React.createElement('option', { value: 'off' }, t('isolationOff')),
          ),
        ),
        React.createElement('h3', { style: { margin: '8px 0 10px' } }, t('dshChat')),
        React.createElement(Check, {
          label: t('dshChatEnable'),
          checked: dshChat.enable === true,
          disabled: disabled,
          onChange: (value) => write(['dshChat', 'enable'], value),
        }),
        React.createElement(Check, {
          label: t('restrictTools'),
          checked: dshChat.restrictTools !== false,
          disabled: disabled || dshChat.enable !== true,
          onChange: (value) => write(['dshChat', 'restrictTools'], value),
        }),
        React.createElement('p', { style: { opacity: 0.68, fontSize: 12, marginTop: 0 } }, t('restrictHint')),
      ];

      const bridgeMode = bridge.mode === 'reverse' || bridge.mode === 'both'
        ? bridge.mode
        : 'forward';
      const bridgeSafe = bridge.safeMode === true;
      const bridgeSections = [
        React.createElement('h3', { style: { margin: '8px 0 10px' } }, t('bridge')),
        React.createElement(
          Row,
          { label: t('bridgeMode'), hint: t('bridgeModeHint') },
          React.createElement(
            'select',
            {
              style: inputStyle,
              value: bridgeMode,
              disabled: disabled,
              onChange: (event) => write(['bridge', 'mode'], event.target.value),
            },
            React.createElement('option', { value: 'forward' }, t('bridgeModeForward')),
            React.createElement('option', { value: 'reverse' }, t('bridgeModeReverse')),
            React.createElement('option', { value: 'both' }, t('bridgeModeBoth')),
          ),
        ),
        bridgeMode !== 'reverse'
          ? React.createElement(
            Row,
            { label: t('bridgeUrl'), hint: t('bridgeUrlHint') },
            textInput(['bridge', 'wsUrl'], 'ws://127.0.0.1:5701'),
          )
          : null,
        bridgeMode !== 'forward'
          ? React.createElement(
            Row,
            { label: t('bridgeReversePort'), hint: t('bridgeReverseHint') },
            React.createElement('input', {
              type: 'number',
              min: 0,
              max: 65535,
              style: inputStyle,
              defaultValue: bridge.reversePort === undefined ? 6700 : bridge.reversePort,
              disabled: disabled,
              onBlur: (event) => {
                const port = Number(event.target.value);
                if (Number.isInteger(port) && port >= 0 && port <= 65535) {
                  write(['bridge', 'reversePort'], port);
                }
              },
            }),
          )
          : null,
        bridgeMode !== 'forward'
          ? React.createElement(
            Row,
            { label: t('bridgeReversePath') },
            textInput(['bridge', 'reversePath'], '/ws'),
          )
          : null,
        React.createElement(
          Row,
          { label: t('bridgeGroupReply') },
          React.createElement(
            'select',
            {
              style: inputStyle,
              value: bridge.groupReply || 'mention',
              disabled: disabled,
              onChange: (event) => write(['bridge', 'groupReply'], event.target.value),
            },
            React.createElement('option', { value: 'mention' }, t('groupReplyMention')),
            React.createElement('option', { value: 'all' }, t('groupReplyAll')),
            React.createElement('option', { value: 'off' }, t('groupReplyOff')),
          ),
        ),
        React.createElement('h3', { style: { margin: '8px 0 10px' } }, t('bridgeAi')),
        React.createElement(Check, {
          label: t('safeMode'),
          checked: bridgeSafe,
          disabled: disabled,
          onChange: (value) => write(['bridge', 'safeMode'], value),
        }),
        React.createElement(
          Row,
          { label: t('safeReply'), hint: t('safeReplyHint') },
          textInput(['bridge', 'safeReply'], ''),
        ),
        React.createElement(
          Row,
          { label: t('interruptNotice'), hint: t('interruptNoticeHint') },
          textInput(['bridge', 'interruptNotice'], 'Bridge 连接已中断，当前对话已终止。'),
        ),
        React.createElement('p', { style: { opacity: 0.68, fontSize: 12, marginTop: 0 } }, t('safeModeHint')),
        React.createElement(Check, {
          label: t('restrictTools'),
          checked: dshChat.restrictTools !== false,
          disabled: disabled || bridgeSafe,
          onChange: (value) => write(['dshChat', 'restrictTools'], value),
        }),
        React.createElement(
          'p',
          { style: { opacity: 0.68, fontSize: 12, marginTop: 0 } },
          bridgeSafe ? t('bridgeSafeOverride') : t('bridgeAiHint'),
        ),
        bridgeSafe
          ? null
          : React.createElement('p', { style: { opacity: 0.68, fontSize: 12, marginTop: 0 } }, t('restrictHint')),
      ].filter(Boolean);

      return React.createElement(
        'div',
        { style: { display: 'flex', flexDirection: 'column', fontSize: 13 } },
        React.createElement('p', { style: { marginTop: 0, opacity: 0.75 } }, t('intro')),
        !snapshot.writable
          ? React.createElement('p', { style: { opacity: 0.75 } }, t('readonly'))
          : null,
        runModeRow,
        ...(runMode === 'bridge' ? bridgeSections : arkSections),
        notice
          ? React.createElement('p', { role: 'status', style: { fontSize: 12, opacity: 0.8 } }, notice)
          : null,
      );
    }

    class Boundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }
      static getDerivedStateFromError(error) {
        return { error: error };
      }
      render() {
        if (this.state.error) {
          return React.createElement(
            'pre',
            { style: { whiteSpace: 'pre-wrap', fontSize: 12 } },
            'NOA 设置渲染失败：' + (this.state.error.message || String(this.state.error)),
          );
        }
        return this.props.children;
      }
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: zh, en: en }), 'noa-ark: dictionaries');
      const t = ctx.locale.bind(NS);
      const scope = ctx.configForms.get('noa-ark');
      const ConfigView = (props) => React.createElement(Boundary, null, React.createElement(Settings, { ...props, scope: scope, t: t }));
      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          {
            name: 'settings.section',
            id: 'noa-ark',
            order: 8,
            label: () => t('settingsLabel'),
          },
          ConfigView,
        ),
      );
      ctx.slots.inject('plugins.row.config', () =>
        ctx.slots.register(
          {
            name: 'plugins.row.config',
            key: 'noa-ark#noa-ark',
            locale: NS,
            inject: () => ({ scope: scope, t: t }),
          },
          ConfigView,
        ),
      );
    }

    const module = { exports: {} };
    module.exports.apply = apply;
    module.exports.inject = inject;
    module.exports.name = 'noa-ark';
    return module.exports;
  },
});
