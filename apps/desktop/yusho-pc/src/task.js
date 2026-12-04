// ── 任务页（DSH 对话页）上加的（v6 §8b–8c）：页头的状态、子 Agent；会话面板里的“接力”
//    DSH 自己已经有的不重复做：后台任务（会话面板“后台任务”）、改动的文件（交付卡片）、预设 / 模型 / 权限（输入框）
// DSH 的会话列表（所有任务，含子 Agent 的会话）：订阅它，变了就重画
function useDkSessions() {
  const [v, setV] = useState(() => { try { return pcCtx?.get('sessions')?.list?.getSnapshot() ?? null } catch { return null } })
  useEffect(() => { const l = pcCtx?.get('sessions')?.list; if (!l?.subscribe) return; const f = () => setV(l.getSnapshot()); f(); return l.subscribe(f) }, [])
  return v
}
const dkKids = (v, sid) => (v?.ids ?? []).map((i) => v.byId[i]).filter((x) => x && x.parentId === sid)
const dkTurns = (s) => s?.projectionValues?.sessionStats?.turns ?? 0
// 页头：状态 + 子 Agent N（点开列出来，每个都能打开它的完整记录）
function PcTaskState({ sessionId }) {
  const v = useDkSessions(), { pcDsh } = useStore()
  const [pop, setPop] = useState(false), btn = useRef(null)
  const s = v?.byId?.[sessionId]
  if (!s || s.blank) return null
  const kids = dkKids(v, sessionId), pend = (pcDsh ?? []).find((x) => x.sessionId === sessionId)
  const st = (cls, t) => h('span', { className: 'yu-pc-st ' + cls }, h('i', { 'aria-hidden': true }), tr(t))
  const tag = pend ? st('need', pend.kind === 'approval' ? '等你批' : '等你回答') : s.running ? st('run', '在做') : dkTurns(s) ? st('ok', '做完了') : null
  return h('span', { className: 'yu-pc-hdr' }, tag, h(PcSecToggle, { s }),
    kids.length ? h('button', { ref: btn, className: 'yu-pc-chip', onClick: () => setPop(!pop), title: tr('这件事的子 Agent') }, I('bot'), tr('子 Agent ') + kids.length) : null,
    pop && kids.length ? pcPop({ anchor: btn.current, onClose: () => setPop(false), children: [
      h('div', { key: 'h', className: 'yu-pc-pop-h' }, '这件事的子 Agent'),
      ...kids.map((k) => h('button', { key: k.id, className: 'yu-pc-pop-i', onClick: () => { setPop(false); pcOpenSession(k.id) } }, I('bot'), h('span', null, k.displayTitle || k.title || tr('子 Agent'), h('small', null, k.running ? tr('在做') : tr('做完了') + tr(' · 点开看它的完整记录'))))),
      h('p', { key: 'n', className: 'yu-pc-pop-n' }, '一次性的子 Agent 做完就关，记录只能看；要接着聊，就交给连着的电脑（连接器会话）。')] }) : null)
}
// “这台电脑 · DSH，Codex 和 Claude Code 可当子 Agent”：只写真装了的（服务器上多半没装 Codex / Claude Code）；接单没开时不知道，只写 DSH
let DK_CONN = null
// 连接器状态：刚开机时连接器要十几秒才起来，问到的是空的——空的就每 5 秒再问，最多一分钟（12-03：“交给…”里一直只有 DSH）
function useDkConn() { const [c, setC] = useState(DK_CONN); useEffect(() => { let n = 0, t = null; const ld = () => api('GET', '/api/pc/connector').then((j) => { DK_CONN = j; setC(j); if (j?.pk) SELF_MEMBER = { pk: j.pk, name: j.name, agentOpts: j.agentOpts ?? {} }; if (!(j?.agents?.length) && ++n < 12) t = setTimeout(ld, 5000) }).catch(() => { if (++n < 12) t = setTimeout(ld, 5000) }); ld(); return () => clearTimeout(t) }, []); return c }
function dkSubs(conn) { return (conn?.agents ?? []).filter((a) => a !== 'dsh') }
function dkLocalLine(conn) { const subs = dkSubs(conn); return tr('这台电脑：DSH 自己做') + (subs.length ? tr('，也能交给 ') + subs.map((a) => dkAgName(a)).join(dkL()) : '') }
// 会话面板里的“接力”：这件事从哪来 → 谁在做（这台电脑的 DSH、它叫的子 Agent）→ 做完交到哪
function PcRelaySection({ sessionId }) {
  const v = useDkSessions(), { net } = useStore(), conn = useDkConn()
  const [o, setO] = useState(PC_ORIGIN[sessionId]), [watch, setWatch] = useState(null)
  useEffect(() => {
    if (!(sessionId in PC_ORIGIN)) api('GET', '/api/pc/session/origin?sid=' + encodeURIComponent(sessionId)).then((j) => { PC_ORIGIN[sessionId] = j.origin; setO(j.origin) }).catch(() => {}); else setO(PC_ORIGIN[sessionId])
    api('GET', '/api/pc/session/watch?sid=' + encodeURIComponent(sessionId)).then((j) => setWatch(!!j.on)).catch(() => {})
  }, [sessionId])
  const s = v?.byId?.[sessionId]
  if (!s || s.blank) return null
  const kids = dkKids(v, sessionId)
  const hop = (key, ic, label, sub, here) => h('div', { key, className: 'yu-pc-hop' + (here ? ' here' : '') }, h('span', { className: 'yu-pc-hop-ic' }, I(ic)), h('span', { className: 'yu-pc-hop-t' }, h('b', null, label, here ? h('span', { className: 'yu-pc-tag run' }, '在这') : null), sub ? h('small', null, sub) : null))
  const from = o?.kind === 'phone' ? hop('f', 'smartphone', tr('我 · 手机'), tr('从手机派来的'), false) : o?.kind === 'workflow' ? hop('f', 'list-checks', tr('工作流 · ') + o.name, tr('到点自己跑的'), false) : hop('f', 'user-round', tr('我 · 这台电脑'), tr('在这里交代的'), false)
  const doing = !kids.some((k) => k.running) && s.running
  const back = o?.kind === 'phone' || watch ? hop('b', 'smartphone', tr('交回手机'), tr('做完把结果发到手机'), false) : hop('b', 'folder', tr('结果留在这里'), tr('想发出去：页头“发给…”，或者输入框旁边“发到手机”'), false)
  return h('div', { className: 'yu-pc-relay' },
    h('div', { className: 'yu-pc-chain' }, from,
      hop('d', 'bot', tr('工作秘书 · 这台电脑的 DSH'), s.running ? tr('在做') : dkTurns(s) ? tr('做完了') : tr('等你交代'), doing),
      kids.map((k) => hop('k' + k.id, 'bot', (k.displayTitle || k.title || tr('子 Agent')), tr('子 Agent · 这台电脑') + (k.running ? tr(' · 在做') : ''), k.running)),
      back),
    h('div', { className: 'yu-pc-devs' },
      h('small', null, '能交过去的'),
      h('span', null, I('laptop'), dkLocalLine(conn)),
      ...dkLiveOthers(net).map((m) => h('span', { key: m.pk }, I('laptop'), dkPcName(m) + ' · ' + m.agents.map((a) => dkAgName(a)).join(dkL()) + tr(' · 经中继'))),
      h('span', null, I('smartphone'), tr('我的手机 · Sho 酱'))))
}

// ── 新任务首屏（v6 §8a）：说明一句、四个建议（点了把话放进输入框，不替你发）、底下能用的设备
// 建议只放“开头”，不编具体的 issue 号、PR 号、电脑名：点了放进输入框，你接着把要做的写完
const DK_SUGG = [['修一个问题', '帮我查一下这个问题，找到原因修好，修完跑一遍测试：', 'zap'], ['看一段代码', '帮我看一下这段代码有没有问题，按严重程度列出来：', 'list-checks'],
  ['交给别的电脑', '交给我的另一台电脑去做：', 'laptop'], ['整理文件', '把这个文件夹按类型整理一下：', 'folder']]
function dkFillComposer(text) {
  const box = document.querySelector('[class*="_composer"] [contenteditable="true"], form [contenteditable="true"], [contenteditable="true"]')
  if (!box) return
  box.focus(); const s = getSelection(); s.selectAllChildren(box); document.execCommand('insertText', false, tr(text))
}
function PcHeroFrame({ hero, children }) {
  const { net } = useStore()
  const [top, setTop] = useState(null), [conn, setConn] = useState(null), wrap = useRef(null)
  useEffect(() => { if (!hero) return; api('GET', '/api/pc/connector').then(setConn).catch(() => {}) }, [hero])
  // 放在输入框下面：量出输入框的位置（窗口变了跟着变）
  useLayoutEffect(() => {
    if (!hero || !wrap.current) return
    const place = () => { const c = wrap.current?.querySelector('[class*="_composer"]') ?? wrap.current?.querySelector('[contenteditable="true"]')?.closest('form, [class*="omposer"]'); if (!c) return; const a = wrap.current.getBoundingClientRect(), b = c.getBoundingClientRect(); setTop(b.bottom - a.top + 18) }
    place(); const ro = new ResizeObserver(place); ro.observe(wrap.current); const t = setInterval(place, 1500)
    return () => { ro.disconnect(); clearInterval(t) }
  }, [hero])
  const others = dkLiveOthers(net)
  return h('div', { ref: wrap, className: 'yu-pc-hero-wrap' }, children,
    hero && top != null ? h('div', { className: 'yu-pc-newtask', style: { top } },
      h('p', { className: 'yu-pc-lead' }, tr('这台电脑上的 DSH 能直接做；要用别的 Agent、别的电脑，工作秘书会帮你交过去。') + (dkSubs(conn).length ? (UI_LANG === 'en' ? ' ' : '') + tr('也可以 @') + dkSubs(conn)[0] + tr(' 点名。') : '')),
      h('div', { className: 'yu-pc-sugg' }, DK_SUGG.map(([t, x, ic]) => h('button', { key: t, onClick: () => dkFillComposer(x) }, I(ic), h('span', null, h('b', null, t), x)))),
      h('div', { className: 'yu-pc-devices' },
        h('span', null, h('i', { className: conn?.online ? 'on' : '' }), I('laptop'), dkLocalLine(conn)),
        others.map((m) => h('span', { key: m.pk }, h('i', { className: Date.now() - (m.lastSeen ?? 0) < 600_000 ? 'on' : '' }), I('laptop'), dkPcName(m) + ' · ' + m.agents.map((a) => dkAgName(a)).join(dkL()))),
        // 我的手机：电脑版里点了去“我的手机”传文件（phone.js），和会话里那一行是同一个地方
        PC_SHELL && !PC_HOSTED && conn?.on ? h('span', { className: 'link', role: 'button', tabIndex: 0, title: tr('和手机互传文件'), onClick: () => dkGo('yusho-chat', { kind: 'files' }), onKeyDown: (e) => { if (e.key === 'Enter') dkGo('yusho-chat', { kind: 'files' }) } }, h('i', { className: net?.online ? 'on' : '' }), I('smartphone'), tr('我的手机'))
          : h('span', null, h('i', { className: net?.online ? 'on' : '' }), I('smartphone'), tr('我的手机')))) : null)
}

// 任务里的工作秘书：默认不在（任务用你选的模型直接做）；要她帮忙拆活、交给别的 Agent 时叫进来，用完让她退出。
// 还没开始的任务：直接换成“工作秘书”预设；已经开始的：DSH 不让换预设，就在任务里说一句看得见的“工作秘书加入 / 退出”
// 新任务页：输入框上面“工作区 · 模式”后面的工作秘书开关。打开 = 她加入这件任务（拆活、派给别的 Agent / 电脑），
// 下面“交给谁”多一个“Sho 安排”，权限里的“让工作秘书判断”替你批。关着就是纯 DSH
function PcHeroSecretary({ sessionId }) {
  const v = useDkSessions(), s = sessionId ? v?.byId?.[sessionId] : null
  return s ? h(PcSecToggle, { s, hero: true }) : null
}
// 每件任务的设置（工作秘书在不在、交给谁）：存在内核里，DSH 插件每一步前读、变了作为上下文交给模型；不往对话里插字
const DK_SCTX = {}, dkSctxSubs = new Set()
function dkSctx(sid) {
  if (!sid) return {}
  if (!(sid in DK_SCTX)) { DK_SCTX[sid] = null; api('GET', '/api/pc/session/ctx?sid=' + encodeURIComponent(sid)).then((c) => { DK_SCTX[sid] = c ?? {}; dkSctxSubs.forEach((f) => f(Date.now())) }).catch(() => { DK_SCTX[sid] = {} }) }
  return DK_SCTX[sid] ?? {}
}
async function dkSetSctx(sid, patch) { const c = await api('POST', '/api/pc/session/ctx', { sid, ...patch }); DK_SCTX[sid] = c; dkSctxSubs.forEach((f) => f(Date.now())); return c }
function useDkSctx(sid) { const [, set] = useState(0); useEffect(() => { dkSctxSubs.add(set); return () => { dkSctxSubs.delete(set) } }, []); const c = dkSctx(sid); return c }
// 工作秘书在不在这件任务里：设过就按设的；没设过的老任务按它的 Agent 预设（以前用“工作秘书”预设开的）
const dkSecOn = (s, c) => (typeof c?.secretary === 'boolean' ? c.secretary : s?.projectionValues?.agentPreset === 'secretary')
// 工作秘书开关（新任务页“工作区 · 模式”后面、任务页头）：一个带拨动开关的小按钮，状态一眼看得出
function PcSecToggle({ s, hero }) {
  const [busy, setBusy] = useState(false)
  const c = useDkSctx(s?.id)
  if (!s) return null
  const on = dkSecOn(s, c)
  window.__yuPcSecOn = on // 权限菜单里的“让工作秘书判断”只在工作秘书开着时出现（pc.js 的 pcDshRelabel 看它）
  const go = async () => {
    setBusy(true)
    try { await dkSetSctx(s.id, { secretary: !on }); pcToast(tr(on ? '工作秘书退出了这件任务：接下来按你说的直接做' : '工作秘书加入了：她会先拆活，需要时交给别的 Agent 或电脑')) } catch (e) { pcToast(e.message, true) }
    setBusy(false)
  }
  // 和旁边 DSH 的“工作区”“模式”同一套尺寸（高 28、字 13/500、DSH 自己的 16px 图标），是一个按下去 / 弹起来的切换按钮：
  // 关着和旁边一样；开着整颗变成浅主色底、主色字。说明用 DSH 的 Tooltip，不用浏览器原生的 title
  const tip = tr(on ? '已打开 · 工作秘书在这件任务里：拆活、交给合适的 Agent 或电脑；权限选“让工作秘书判断”时她替你批。再点一下让她退出' : '已关闭 · 点一下叫工作秘书加入这件任务：拆活、交给合适的 Agent 或电脑')
  const btn = h('button', { type: 'button', className: 'yu-pc-sec' + (on ? ' on' : ''), 'aria-pressed': on, 'aria-label': tr('工作秘书'), disabled: busy, onClick: go },
    h('svg', { className: 'yu-pc-sec-ic', width: 16, height: 16, 'aria-hidden': true }, h('use', { href: '#dsw-icon-sparkle-regular' })),
    h('span', null, tr('工作秘书')), h('i', { className: 'yu-pc-sec-dot', 'aria-hidden': true }))
  return DkP?.Tooltip ? h(DkP.Tooltip, { label: tip, side: 'bottom' }, btn) : btn
}
