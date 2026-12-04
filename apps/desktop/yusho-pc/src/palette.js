// ── Ctrl K 搜索面板（v6 §13）：搜好友、群、任务、Agent、设置；找不到就按 Enter 当成新任务交给 Sho
let dkPalOpen = null
const dkPalette = (q) => dkPalOpen?.(q ?? '')
// 设置的各页：用 settings.js 里的 DK_SETS（同一份导航）
function dkSessions() {
  try { const s = pcCtx?.get('sessions')?.list; const v = s?.getSnapshot ? s.getSnapshot() : s?.value; return (v?.ids ?? []).map((id) => v.byId[id]).filter((x) => x && !x.blank) } catch { return [] }
}
function DkPalette() {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [i, setI] = useState(0), inp = useRef(null)
  // 12-01：面板从顶栏搜索框的位置展开（淡入 + 往下 4px + 0.98→1），收起时反着走一遍再卸掉；系统设了“减少动态效果”就直接开关
  const [leaving, setLeaving] = useState(false), leaveT = useRef(null)
  const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const shut = () => { if (still()) { setOpen(false); return } clearTimeout(leaveT.current); setLeaving(true); leaveT.current = setTimeout(() => { setOpen(false); setLeaving(false) }, 110) }
  const shutRef = useRef(shut); shutRef.current = shut
  useEffect(() => {
    dkPalOpen = (x) => { clearTimeout(leaveT.current); setLeaving(false); setQ(x); setI(0); setOpen(true) }
    const f = (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); e.stopPropagation(); setQ(''); setI(0); if (document.querySelector('.dk-palette:not(.leaving)')) shutRef.current(); else { clearTimeout(leaveT.current); setLeaving(false); setOpen(true) } } }
    // Ctrl B（v6）：开关左边 DSH 的侧边栏（点 DSH 自己那个按钮，状态由 DSH 记）；在可编辑的富文本里不抢
    const fb = (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'b' || e.key === 'B') && !e.target?.isContentEditable) { const b = [...document.querySelectorAll('button[aria-label]')].find((x) => x.offsetParent && /^(收起|打开|展开|关闭)侧边栏$|^(collapse|expand|open|close|hide|show) sidebar$/i.test(x.getAttribute('aria-label').trim())); if (b) { e.preventDefault(); b.click() } } }
    window.addEventListener('keydown', f, true); window.addEventListener('keydown', fb, true); return () => { window.removeEventListener('keydown', f, true); window.removeEventListener('keydown', fb, true); dkPalOpen = null }
  }, [])
  useEffect(() => { if (open) setTimeout(() => inp.current?.focus(), 20) }, [open])
  // 聊天记录、和 Sho 酱的对话：输入两个字以上，停一下再去内核里搜（App 的全局搜索同一个接口）
  const [found, setFound] = useState(null)
  useEffect(() => { const t = q.trim(); if (!open || t.length < 2) { setFound(null); return } const k = setTimeout(() => api('GET', '/api/search?q=' + encodeURIComponent(t)).then(setFound).catch(() => setFound(null)), 250); return () => clearTimeout(k) }, [q, open])
  if (!open) return null
  const net = store.net, ql = q.trim().toLowerCase(), hit = (...xs) => !ql || xs.some((x) => String(x ?? '').toLowerCase().includes(ql))
  const close = shut
  const groups = [
    ['动作', [{ ic: 'plus', t: '新任务', k: 'Ctrl+Alt+N', go: () => pcCtx?.get('layout')?.selectPanel(null) }, { ic: 'bell', t: '需要你', go: () => dkGo('yusho-inbox') }, { ic: 'list-checks', t: '工作台', go: () => dkGo('yusho-work') }].filter((x) => hit(trx(x.t)))],
    ['会话', [...(net?.social?.groups ?? []).filter((g) => hit(g.name, g.number)).map((g) => ({ ic: 'users-round', t: g.name, s: g.number ? tr('群号 ') + g.number : '', go: () => dkGo('yusho-chat', { kind: 'group', gid: g.gid }) })),
      ...(net?.social?.friends ?? []).filter((f) => hit(dkFname(f), f.number, f.remark)).map((f) => ({ ic: 'user-round', t: dkFname(f), s: f.number && !String(dkFname(f)).includes(f.number) ? tr('鱼Sho号 ') + f.number : '', go: () => dkGo('yusho-chat', { kind: 'friend', pk: f.pk }) }))]],
    ['任务', dkSessions().filter((x) => hit(x.displayTitle)).slice(0, 8).map((x) => ({ ic: 'list-checks', t: x.displayTitle || tr('（没有标题）'), s: x.running ? tr('在做') : '', go: () => pcOpenSession(x.id) }))],
    ['Agent', [...['dsh', 'codex', 'claude'].filter((a) => hit(dkAgName(a), '这台电脑')).map((a) => ({ ic: 'bot', t: dkAgName(a) + tr(' · 这台电脑'), go: () => dkGo('yusho-circle', { page: null, agent: { to: 'local', agent: a } }) })),
      ...dkLiveOthers(net).flatMap((m) => m.agents.filter((a) => hit(dkAgName(a), m.name)).map((a) => ({ ic: 'bot', t: dkAgName(a) + ' · ' + m.name, go: () => dkGo('yusho-chat', { kind: 'agent', to: m.pk, agent: a }) })))]],
    ['设置', DK_SETS.filter(([, t]) => hit(trx(t))).map(([k, t]) => ({ ic: 'settings', t, go: () => dkGo('yusho-account', { set: k }) }))],
    ['聊天记录', (found?.q === ql ? found.messages ?? [] : []).map((m) => ({ ic: 'message-circle', t: m.text, s: m.title + ' · ' + dkTime(m.at), go: () => dkGo('yusho-chat', m.kind === 'group' ? { kind: 'group', gid: m.id } : { kind: 'friend', pk: m.id }) }))],
    ['和 Sho 酱的对话', (found?.q === ql ? found.assistant ?? [] : []).filter((x) => x.lane === 'life').map((x) => ({ ic: 'bot', t: x.text, s: dkTime(x.at), go: () => dkGo('yusho-sho') }))],
  ].map(([g, xs]) => [g, xs.slice(0, 6)]).filter(([, xs]) => xs.length)
  const flat = groups.flatMap(([, xs]) => xs)
  const fallback = ql && !flat.length ? [{ ic: 'send', t: tr('新任务：') + '“' + q.trim() + '”', k: 'Enter', go: () => dkNewTask(q.trim()) }] : []
  const all = flat.length ? flat : fallback, cur = Math.min(i, all.length - 1)
  const run = (x) => { close(); x?.go() }
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close() } else if (e.key === 'ArrowDown') { e.preventDefault(); setI((cur + 1) % all.length) } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((cur - 1 + all.length) % all.length) }
    else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (all[cur]) run(all[cur]); else if (ql) run({ go: () => dkNewTask(q.trim()) }) }
  }
  let n = -1
  const row = (x) => { n++; const k = n; return h('button', { key: k, className: 'dk-pr' + (k === cur ? ' on' : ''), onMouseEnter: () => setI(k), onClick: () => run(x) }, I(x.ic), h('span', { className: 'dk-pr-t' }, x.t), x.s ? h('small', null, x.s) : null, x.k ? h('kbd', null, x.k) : null) }
  return h('div', { className: 'yu-pc dk-scrim' + (leaving ? ' leaving' : ''), onMouseDown: (e) => { if (e.target === e.currentTarget) close() } },
    h('div', { className: 'dk-palette' + (leaving ? ' leaving' : ''), role: 'dialog', 'aria-label': trx('搜索') },
      h('input', { ref: inp, value: q, onChange: (e) => { setQ(e.target.value); setI(0) }, onKeyDown: onKey, placeholder: trx('搜好友、群、任务、Agent、设置，或者输入要做的事'), 'aria-label': trx('搜索') }),
      h('div', { className: 'dk-pres' }, flat.length ? groups.map(([g, xs]) => [h('h6', { key: 'h' + g }, g), ...xs.map(row)]) : fallback.length ? [h('h6', { key: 'h' }, '交给 Sho'), ...fallback.map(row)] : h('p', { className: 'dk-hint' }, '输入要找的')),
      h('div', { className: 'dk-pfoot' }, h('span', null, '↑↓ 选择 · Enter 打开 · Esc 关闭'), h('span', { className: 'dk-sp' }), h('span', null, '找不到？按 Enter 直接当成新任务交给 Sho'))))
}
// 新任务：开一件 DSH 任务，把这句话放进输入框（不替用户直接发出去）
function dkNewTask(text) {
  const ui = pcCtx?.get('uiWorkspace')
  try { if (ui?.startSession) { ui.startSession(undefined, { prompt: text, whenDraftExists: 'append' }); return } } catch {}
  pcCtx?.get('layout')?.selectPanel(null)
}
