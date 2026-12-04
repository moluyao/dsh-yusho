    // ── 出错隔离（12-03，由 yusho-pc/build.mjs 放在界面代码的最前面、try 外面）────────────────────────────
    // DSH 的规矩：前端插件加载 / 启动时抛错，整个 DSH 网页停在“Failed to load plugins”；插槽里的组件渲染时抛错，
    // 没有保护的话整棵界面都会卸掉。鱼Sho 装在用户自己的 DSH 里，绝不能把它拖垮，所以：
    //   1. 界面代码整个包在 try 里：加载出错 → 换成下面这个只带“修复页”的小插件；
    //   2. apply 出错 → 记下来，左栏鱼Sho 打开就是修复页；
    //   3. 每个放进 DSH 插槽的组件都套一层错误边界：小地方出错就藏起来，鱼Sho 主页出错就显示修复页。
    // 修复页能让 DSH 里的 AI 修（插件版后端的 /api/yusho-doctor 开一件任务），也能复制出错信息。
    // 这一段不能用界面主体里的任何东西（它可能就是坏的那部分），只用 React 和浏览器自己的东西。
    var __yuDoc = (globalThis.__yushoDoc = globalThis.__yushoDoc || { errors: [], broken: false, mainYusho: false, subs: new Set() })
    var __yuR = null
    try { __yuR = require('react') } catch (e) { console.error('[鱼Sho] 拿不到 React', e) }
    var __yuCtx = null
    function __yuNote(where, e, extra) {
      try {
        __yuDoc.errors.push({ where: String(where), message: String((e && e.message) || e || '未知错误').slice(0, 2000), stack: (String((e && e.stack) || '') + (extra ? '\n' + extra : '')).slice(0, 4000), at: new Date().toISOString() })
        if (__yuDoc.errors.length > 20) __yuDoc.errors.splice(0, __yuDoc.errors.length - 20)
        console.error('[鱼Sho] ' + where + ' 出错（DSH 照常用）', e)
        __yuDoc.subs.forEach(function (f) { try { f() } catch (x) {} })
      } catch (x) {}
    }
    var __yuEn = function () { try { var l = localStorage.getItem('yu-lang'); return l ? l === 'en' : !String(navigator.language || '').toLowerCase().startsWith('zh') } catch (x) { return false } }
    var __yuT = function (zh, en) { return __yuEn() ? en : zh }
    function __yuDocApi(op, extra) {
      return fetch(new URL('api/yusho-doctor', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ op: op, lang: __yuEn() ? 'en' : 'zh', errors: __yuDoc.errors }, extra || {})) })
        .then(function (r) { return r.text().then(function (t) { var j; try { j = JSON.parse(t) } catch (x) { j = { error: t || ('HTTP ' + r.status) } } if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j }) })
    }
    var __yuStatus = null // 只问一次后端（版本提示、修复页共用）
    // 后端坏到鱼Sho 用不了：内核没起来、给界面转接口的 shoal-mobile 没起来、插件启动出错
    function __yuBackendBroken(st) { return !!st && (st.kernel === 'failed' || (st.errors || []).some(function (e) { return /^(后端 shoal-mobile|插件启动)/.test(e.where) })) }
    function __yuGetStatus(force) { if (!__yuStatus || force) __yuStatus = __yuDocApi('status', force ? { force: true } : null).catch(function () { return null }); return __yuStatus }
    // 没有后端自检（电脑版、后端也坏了）时，自己拼一份交给 AI 的说明
    function __yuLocalPrompt() {
      var errs = __yuDoc.errors.slice(-5).map(function (e, i) { return (i + 1) + '. [' + e.where + '] ' + e.message + (e.stack ? '\n' + e.stack.split('\n').slice(0, 8).join('\n') : '') }).join('\n\n')
      return __yuT('鱼Sho 的界面在这个 DeepSeek Harness 里出错了，请帮我查原因、修好。\n\n出的错：\n' + (errs || '（没有记下错误）') + '\n\n先看有没有新版鱼Sho（插件版查 https://yusho.chat/update/plugin/latest.json，有新版先问我再更新）；没有的话根据错误找原因，改文件前先备份成 .bak 并告诉我改了什么。不要删、也不要改鱼Sho 的数据目录（身份和聊天记录）。最后写一份简短的问题报告给我。',
        'The YuSho UI has an error in this DeepSeek Harness. Please find the cause and fix it.\n\nErrors:\n' + (errs || '(none recorded)') + '\n\nFirst check for a newer YuSho (plugin: https://yusho.chat/update/plugin/latest.json — ask me before updating). Otherwise find the cause from the errors; back up any file as .bak before changing it and tell me what you changed. Never delete or edit the YuSho data folder (identity and chats). Finally give me a short problem report.')
    }
    function __yuCopy(text) { try { return navigator.clipboard.writeText(text).then(function () { return true }, function () { return false }) } catch (x) { return Promise.resolve(false) } }
    function __yuOpenSession(sid) { try { var w = __yuCtx && ((__yuCtx.get ? __yuCtx.get('uiWorkspace') : null) || __yuCtx.uiWorkspace); if (w && w.openSession) { w.openSession(sid); return true } } catch (x) {} return false }
    // 让 AI 修：后端开一件 DSH 任务并打开它；后端不在就把说明复制下来，让用户自己新建任务粘贴
    function __yuRepair() {
      return __yuDocApi('repair').then(function (j) { if (!__yuOpenSession(j.sessionId)) throw new Error(__yuT('修复任务开好了，在左栏“任务”里', 'Repair task created — find it under Tasks')); return { ok: true } })
        .catch(function (e) { return __yuGetStatus().then(function (st) { return __yuCopy((st && st.prompt) || __yuLocalPrompt()).then(function (ok) { return { ok: false, copied: ok, error: e.message } }) }) })
    }
    var __yuS = {
      wrap: { minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 24px', boxSizing: 'border-box', fontFamily: 'var(--font, inherit)', color: 'var(--text-1, inherit)' },
      card: { width: '100%', maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 16 },
      mark: { width: 48, height: 48, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, background: 'var(--need-soft, rgba(168,100,0,.12))', color: 'var(--need-ink, #8A5208)' },
      h: { margin: 0, fontSize: 20, fontWeight: 600, lineHeight: 1.3 },
      p: { margin: 0, fontSize: 14, lineHeight: 1.6, color: 'var(--text-2, inherit)' },
      meta: { margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--text-3, inherit)', opacity: 0.9 },
      row: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 },
      pri: { height: 36, padding: '0 16px', borderRadius: 10, border: 0, background: 'var(--brand, #3A58EE)', color: 'var(--on-brand, #fff)', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
      sec: { height: 36, padding: '0 14px', borderRadius: 10, border: '1px solid var(--line, rgba(127,127,127,.3))', background: 'transparent', color: 'inherit', fontSize: 14, cursor: 'pointer' },
      note: { margin: 0, fontSize: 13, lineHeight: 1.5, padding: '10px 12px', borderRadius: 10, background: 'var(--fill, rgba(127,127,127,.1))' },
      det: { fontSize: 12, lineHeight: 1.5, color: 'var(--text-2, inherit)' },
      pre: { margin: '8px 0 0', padding: 12, borderRadius: 10, background: 'var(--fill, rgba(127,127,127,.1))', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 240, overflow: 'auto', fontFamily: 'var(--mono, ui-monospace, monospace)', fontSize: 12 },
      bar: { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px 8px 16px', margin: '8px 12px 0', borderRadius: 10, background: 'var(--need-soft, rgba(168,100,0,.12))', color: 'var(--need-ink, #8A5208)', fontSize: 13, lineHeight: 1.4 },
      barBtn: { flex: 'none', height: 28, padding: '0 10px', borderRadius: 8, border: 0, background: 'transparent', color: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer' },
    }
    // 修复页：鱼Sho 加载 / 启动 / 主页出错时，左栏“鱼Sho”打开的就是它
    function YushoDoctor() {
      var R = __yuR, h = R.createElement
      var st0 = R.useState(null), st = st0[0], setSt = st0[1]
      var b0 = R.useState(false), busy = b0[0], setBusy = b0[1]
      var m0 = R.useState(''), msg = m0[0], setMsg = m0[1]
      var f0 = R.useState(0), bump = f0[1]
      R.useEffect(function () { __yuGetStatus(true).then(function (j) { setSt(j || {}) }); var f = function () { bump(function (x) { return x + 1 }) }; __yuDoc.subs.add(f); return function () { __yuDoc.subs.delete(f) } }, [])
      var errs = __yuDoc.errors.concat((st && st.errors) || [])
      var ver = st && st.plugin ? __yuT('鱼Sho 插件 ', 'YuSho plugin ') + st.plugin + (st.dsh ? ' · DSH ' + st.dsh : '') + (st.newer && st.tested ? __yuT('（鱼Sho 在 DSH ' + st.tested + ' 上测过）', ' (tested on DSH ' + st.tested + ')') : '') : ''
      var info = errs.map(function (e) { return '[' + e.where + '] ' + e.message + (e.stack ? '\n' + e.stack : '') }).join('\n\n') || __yuT('（没有记下具体错误）', '(no error recorded)')
      var full = (ver ? ver + '\n' : '') + (typeof location !== 'undefined' ? location.origin + '\n' : '') + navigator.userAgent + '\n\n' + info
      var repair = function () {
        setBusy(true); setMsg('')
        __yuRepair().then(function (r) { setBusy(false); if (!r.ok) setMsg(r.copied ? __yuT('没能自动开任务（' + r.error + '）。修复说明已经复制好了：在 DSH 里新建一个任务，粘贴进去发送就行。', 'Could not open a task automatically (' + r.error + '). The repair instructions are copied — start a new task in DSH, paste and send.') : __yuT('没能自动开任务：' + r.error, 'Could not open a task: ' + r.error)) })
      }
      return h('div', { style: __yuS.wrap, role: 'alert' }, h('div', { style: __yuS.card },
        h('div', { style: __yuS.mark, 'aria-hidden': true }, '🐟'),
        h('h2', { style: __yuS.h }, __yuT('鱼Sho 出了点问题', 'YuSho ran into a problem')),
        h('p', { style: __yuS.p }, __yuT('DSH 照常能用，只是鱼Sho 暂时打不开。可以让 DSH 里的 AI 帮你查原因、修好——它会先看有没有新版，要改东西之前会先问你，不会动你的聊天记录。', 'DSH still works; only YuSho is unavailable for now. The AI in DSH can find the cause and fix it — it checks for a newer version first, asks before changing anything, and never touches your chats.')),
        st && st.latest && st.latest.newer ? h('p', { style: __yuS.note }, __yuT('鱼Sho 已经有新版 ' + st.latest.version + '，多半已经修好了。让 AI 修复时会先帮你更新。', 'YuSho ' + st.latest.version + ' is out and likely fixes this. The AI will update it first.')) : null,
        h('div', { style: __yuS.row },
          h('button', { type: 'button', style: Object.assign({}, __yuS.pri, busy ? { opacity: 0.6, cursor: 'default' } : null), disabled: busy, onClick: repair }, busy ? __yuT('正在开修复任务…', 'Opening a repair task…') : __yuT('让 AI 修复', 'Fix with AI')),
          h('button', { type: 'button', style: __yuS.sec, onClick: function () { __yuCopy(full).then(function (ok) { setMsg(ok ? __yuT('出错信息已复制，可以发给鱼Sho 的开发者。', 'Error details copied — you can send them to the YuSho developers.') : __yuT('复制没成功，可以展开下面的出错信息手动复制。', 'Copy failed — expand the details below and copy by hand.')) }) } }, __yuT('复制出错信息', 'Copy details')),
          h('button', { type: 'button', style: __yuS.sec, onClick: function () { location.reload() } }, __yuT('重新加载', 'Reload'))),
        msg ? h('p', { style: __yuS.note, role: 'status' }, msg) : null,
        ver ? h('p', { style: __yuS.meta }, ver) : null,
        h('details', { style: __yuS.det }, h('summary', { style: { cursor: 'pointer' } }, __yuT('出错信息', 'Error details') + (errs.length ? '（' + errs.length + '）' : '')), h('pre', { style: __yuS.pre }, info))))
    }
    // 版本提示：用户的 DSH 比这一版鱼Sho 测过的新（插件版）。照常能用，只在鱼Sho 主页顶上提一句，可以关掉（每个 DSH 版本关一次）
    function YushoVerNote() {
      var R = __yuR, h = R.createElement
      var s0 = R.useState(null), st = s0[0], setSt = s0[1]
      var b0 = R.useState(false), busy = b0[0], setBusy = b0[1]
      var k0 = R.useState(''), hide = k0[0], setHide = k0[1]
      R.useEffect(function () { __yuGetStatus().then(function (j) { if (j) { setSt(j); try { setHide(localStorage.getItem('yu-vernote') || '') } catch (x) {} } }) }, [])
      if (!st) return null
      var part = (st.errors || []).length > 0 && !__yuBackendBroken(st)
      if (!part && (!st.newer || !st.dsh || hide === st.dsh)) return null
      return h('div', { style: __yuS.bar, role: 'note' },
        h('span', { style: { flex: 1, minWidth: 0 } }, part ? __yuT('鱼Sho 有一部分功能出错了（' + st.errors[st.errors.length - 1].where + '）。其他照常能用，可以让 AI 修复。', 'Part of YuSho ran into an error (' + st.errors[st.errors.length - 1].where + '). Everything else still works — the AI can fix it.') : __yuT('你的 DSH 是 ' + st.dsh + '，这一版鱼Sho 是在 ' + st.tested + ' 上测的。大部分功能应该没问题，用着不对可以让 AI 检查。', 'Your DSH is ' + st.dsh + '; this YuSho was tested on ' + st.tested + '. Most things should work — if something seems off, let the AI check.')),
        h('button', { type: 'button', style: __yuS.barBtn, disabled: busy, onClick: function () { setBusy(true); __yuRepair().then(function () { setBusy(false) }) } }, busy ? '…' : part ? __yuT('让 AI 修复', 'Fix with AI') : __yuT('让 AI 检查', 'Check with AI')),
        part ? null : h('button', { type: 'button', style: Object.assign({}, __yuS.barBtn, { fontWeight: 400 }), 'aria-label': __yuT('关闭', 'Dismiss'), onClick: function () { try { localStorage.setItem('yu-vernote', st.dsh) } catch (x) {} setHide(st.dsh) } }, '✕'))
    }
    // 给每个放进 DSH 插槽的组件套错误边界；鱼Sho 主页（main · yusho）在出错 / 启动没完成时显示修复页，正常时顶上带版本提示
    function __yuGuard(C, id, slot, key) {
      if (!__yuR || typeof C !== 'function') return C
      var R = __yuR, isMain = slot === 'main' && key === 'yusho'
      function G(props) { R.Component.call(this, props); this.state = { err: null } }
      G.prototype = Object.create(R.Component.prototype); G.prototype.constructor = G
      G.getDerivedStateFromError = function (err) { return { err: err } }
      G.prototype.componentDidMount = function () {
        if (!isMain) return
        var self = this; this._sub = function () { self.forceUpdate() }; __yuDoc.subs.add(this._sub)
        __yuGetStatus().then(function (st) { if (__yuBackendBroken(st) && !__yuDoc.broken) { __yuDoc.broken = true; __yuDoc.subs.forEach(function (f) { try { f() } catch (x) {} }) } })
      }
      G.prototype.componentWillUnmount = function () { if (this._sub) __yuDoc.subs.delete(this._sub) }
      G.prototype.componentDidCatch = function (err, info) { __yuNote(__yuT('界面 · ', 'UI · ') + id, err, info && info.componentStack) }
      G.prototype.render = function () {
        if (this.state.err || (isMain && __yuDoc.broken)) return isMain || slot === 'main' ? R.createElement(YushoDoctor) : null
        var el = R.createElement(C, this.props)
        return isMain ? R.createElement(R.Fragment, null, R.createElement(YushoVerNote), el) : el
      }
      G.displayName = 'YushoGuard(' + id + ')'
      return G
    }
    function __yuReg(slots, o, C) {
      if (o && o.name === 'main' && o.key === 'yusho') __yuDoc.mainYusho = true
      return slots.register(o, __yuGuard(C, (o && (o.id || o.key || o.name)) || '?', o && o.name, o && o.key))
    }
    // 只放修复页的小插件：界面代码加载失败、或者 apply 在登记左栏入口之前就出错时用
    function __yuFallbackApply(ctx) {
      __yuCtx = ctx; __yuDoc.broken = true; __yuDoc.subs.forEach(function (f) { try { f() } catch (x) {} })
      if (__yuDoc.mainYusho || !__yuR || !ctx || !ctx.slots) return // 入口已经在了：主页那层保护会显示修复页
      try {
        var h = __yuR.createElement
        ctx.slots.inject('sidebar.panellist', function () { return ctx.slots.register({ name: 'sidebar.panellist', id: 'yusho', order: 50, label: function () { return '鱼Sho' } }, function YushoDoctorIcon() { return h('span', { 'aria-hidden': true, style: { position: 'relative', display: 'inline-flex', width: 18, height: 18, alignItems: 'center', justifyContent: 'center', fontSize: 14 } }, '🐟', h('i', { style: { position: 'absolute', right: -2, top: -2, width: 7, height: 7, borderRadius: 7, background: 'var(--need, #A86400)' } })) }) })
        ctx.slots.inject('main', function () { return ctx.slots.register({ name: 'main', key: 'yusho' }, YushoDoctor) })
        __yuDoc.mainYusho = true
      } catch (e) { console.error('[鱼Sho] 修复页也没放上', e) }
    }
    function __yuSafeApply(fn) {
      return function (ctx) {
        __yuCtx = ctx
        try { return fn(ctx) } catch (e) { __yuNote(__yuT('启动', 'start-up'), e); __yuFallbackApply(ctx) }
      }
    }
    // ── 出错隔离到这里为止；下面是界面主体（整个在 try 里）
