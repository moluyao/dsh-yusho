// ── Sho 酱（12-01 用户第二轮：桌面式两栏）
//    中栏：页头（左上角换角色的小头像 + “角色与人设”小按钮，右边她用的模型）→ 她的舞台（形象、和她说话、喂她、打电话）
//          → 舞台下面两块并排：她惦记的事 | 想记住的（等你确认的带红色数字）。点“和她说话”中栏换成聊天，左上角返回回到她身边
//    右栏：日记 → 为什么找你 → 她的设置（主动找你的程度、角色与人设）。窗口窄于 1180 时右栏落到中栏下面，整页一起滚
//    以前右栏的页签（想记住的 / 为什么找你 / 日记 / 她的设置）拆开平铺，“想记住的”挪到她身边，不再两处都有
function dkDue(t) {
  const d = new Date(t), n = new Date(), days = Math.round((new Date(d.toDateString()) - new Date(n.toDateString())) / 86400000)
  const hm = d.toTimeString().slice(0, 5)
  return days === 0 ? tr('今天 ') + hm : days === 1 ? tr('明天 ') + hm : days > 1 && days < 7 ? ['周日', '周一', '周二', '周三', '周四', '周五', '周六'].map(tr)[d.getDay()] + ' ' + hm : (d.getMonth() + 1) + '-' + d.getDate()
}
const dkShoName = (comp) => comp?.persona?.name ?? store.net?.aliases?.life?.name ?? 'Sho 酱'

// 页头左上角：她的小头像（28），点开是角色列表（换 IP）；最后一项去“角色与人设”
function DkCharSwitch({ comp, onPersona }) {
  const btn = useRef(null)
  const chars = comp?.chars ?? [], cur = chars.find((x) => x.id === comp?.char)
  if (!cur) return h('span', { className: 'dk-shosw' }, h('img', { src: PC_SHO_FACE, alt: '' }))
  const open = (e) => {
    const r = btn.current.getBoundingClientRect()
    dkCtx({ preventDefault() {}, stopPropagation() {}, clientX: r.left, clientY: r.bottom + 6 }, [
      ...chars.map((x) => ({ label: x.name + (x.id === comp.char ? tr('（现在）') : ''), icon: x.id === comp.char ? 'circle-check' : 'user-round', go: () => { if (x.id !== comp.char) api('POST', '/api/companion/char', { id: x.id }).then(() => { bumpComp(); poll(); pcToast(tr('换成了 ') + x.name) }).catch((er) => pcToast(er.message, true)) } })),
      '-', { label: '角色与人设…', icon: 'settings', go: onPersona }])
  }
  return h('button', { ref: btn, className: 'dk-shosw', onClick: open, title: trx('换角色（现在是 ') + cur.name + trx('）'), 'aria-label': trx('换角色'), 'aria-haspopup': 'menu' }, h('img', { src: charImg(cur) ?? PC_SHO_FACE, alt: '' }), chars.length > 1 ? I('chevron-down') : null)
}

// 一块（舞台下面两块、右栏三块共用）：13/600 的标题行 + 数字 / 红色角标 + 右边的动作，下面是内容
const DkShoSec = ({ title, n, dot, right, children, cls }) => h('section', { className: 'dk-shosec' + (cls ? ' ' + cls : '') },
  h('header', null, h('h3', null, title), n ? h('span', { className: 'dk-shosec-n' }, String(n)) : null, dot ? h('span', { className: 'dk-shodot', role: 'status', 'aria-label': trx('有 ') + dot + trx(' 件等你确认') }, dot > 99 ? '99+' : String(dot)) : null, h('span', { className: 'dk-sp' }), right ?? null),
  h('div', { className: 'dk-shosec-b' }, children))

// 她惦记的事（常看、会到点提醒你）：数据和“为什么找你”同一个接口，由页面取一次传进来
function DkShoCare({ care, reload, onMore }) {
  const del = (id) => api('POST', '/api/companion/commits', { id, drop: true }).then(reload).catch((e) => pcToast(e.message, true))
  const xs = care?.commits ?? []
  return h(DkShoSec, { title: '她惦记的事', n: xs.length, right: h('button', { className: 'dk-link', onClick: onMore }, I('plus'), tr('自己加一件')) },
    care == null ? h('p', { className: 'dk-hint' }, '读取中…')
      : xs.length ? xs.map((x) => h('div', { key: x.id, className: 'dk-li' }, I('clock'), h('span', { className: 'tx' }, x.what, x.about ? h('small', null, x.about) : null), h('span', { className: 'tm' }, dkDue(x.due)), h(DkIb, { icon: 'x', tip: '不用惦记了', onClick: () => del(x.id) })))
        : h('p', { className: 'dk-hint' }, '跟她说“周六早上提醒我带水”，她就记着，到点找你。'))
}

// 想记住的：她从聊天里挑出来、等你点“记住”的（红色数字），下面是已经记住的（能忘掉）
function DkShoMem() {
  const { net } = useStore()
  const [mem, setMem] = useState(null), [busy, setBusy] = useState(false), [all, setAll] = useState(false)
  const load = () => api('GET', '/api/memory').then(setMem).catch(() => setMem({ pending: [], kept: [] }))
  const np = net?.memoryPending?.length ?? 0
  useEffect(() => { load() }, [np])
  const ans = async (ids, keep) => { setBusy(true); try { await api('POST', '/api/memory/answer', { ids, keep }); await load(); poll() } catch (e) { pcToast(e.message, true) } setBusy(false) }
  const del = (id) => api('DELETE', '/api/memory', { id }).then(load).catch((e) => pcToast(e.message, true))
  const pend = mem?.pending ?? [], kept = mem?.kept ?? [], shown = all ? kept : kept.slice(0, 5)
  return h(DkShoSec, { title: '想记住的', dot: pend.length, right: pend.length > 1 ? [h(DkBtn, { key: 'n', kind: 'ghost', sm: true, disabled: busy, onClick: () => ans(pend.map((x) => x.id), false) }, '都不用'), h(DkBtn, { key: 'y', sm: true, disabled: busy, onClick: () => ans(pend.map((x) => x.id), true) }, '全部记住')] : null },
    mem == null ? h('p', { className: 'dk-hint' }, '读取中…') : null,
    pend.length ? h('p', { className: 'dk-shosec-note' }, '她从你们的聊天里挑的。你点了“记住”才存下，以后聊天、派活都会用上。') : null,
    pend.map((x) => h('div', { key: x.id, className: 'dk-shomem' }, h('span', { className: 'tx' }, String(x.text ?? '').split('用户').join('你')),
      h('span', { className: 'acts' }, h(DkBtn, { kind: 'ghost', sm: true, disabled: busy, onClick: () => ans([x.id], false) }, '不用'), h(DkBtn, { kind: 'pri', sm: true, disabled: busy, onClick: () => ans([x.id], true) }, '记住')))),
    kept.length ? [h('div', { key: 'kh', className: 'dk-shosub' }, tr('已经记住的') + ' · ' + kept.length),
      ...shown.map((x) => h('div', { key: x.id, className: 'dk-li' }, I('book-open'), h('span', { className: 'tx' }, x.text), h(DkIb, { icon: 'x', tip: '忘掉这件', onClick: () => del(x.id) }))),
      kept.length > 5 ? h('button', { key: 'more', className: 'dk-link dk-shomore', onClick: () => setAll(!all) }, all ? tr('收起') : tr('看全部 ') + kept.length + tr(' 件')) : null]
      : mem && !pend.length ? h('p', { className: 'dk-hint' }, '她还没记住关于你的事。聊得多了，她会问你“要不要记住”。') : null)
}

// 右栏：日记 → 为什么找你 → 她的设置
const DK_REACH = [['off', '关'], ['low', '低'], ['mid', '中'], ['high', '高'], ['custom', '自定义']]
const DK_REACH_TIP = { off: '她不会主动发消息，惦记的事也不会到点提醒。', low: '克制：真有事才来找你。两次至少隔 5 小时，一天最多 3 次。', mid: '适中：有点事才来找你。两次至少隔 2 小时，一天最多 6 次。', high: '主动：有事、有念头就来找你。两次至少隔 40 分钟，一天最多 12 次。', custom: '按你定的次数和间隔来找你。' }
function DkShoSide({ comp, care, go }) {
  const [old, setOld] = useState(false), [whyAll, setWhyAll] = useState(false), [lvNow, setLvNow] = useState(null)
  const pf = comp?.prefs ?? {}, lv0 = pf.reachOut === false ? 'off' : pf.reachLevel ?? 'high', lv = lvNow ?? lv0
  useEffect(() => { setLvNow(null) }, [lv0])
  const setLv = (k) => { setLvNow(k); api('POST', '/api/companion/prefs', k === 'off' ? { reachOut: false } : { reachOut: true, reachLevel: k }).then(() => bumpComp()).catch((e) => { setLvNow(null); pcToast(e.message, true) }) }
  const diary = (comp?.diary ?? []).slice().reverse(), why = dkWhyRows(care?.log ?? [])
  const dRow = (d, i) => h('div', { key: i, className: 'dk-diary' }, h('p', null, d.text), h('small', null, d.date + tr(' · 她写的')))
  return [
    h(DkShoSec, { key: 'd', title: '日记', n: diary.length, right: diary.length > 1 ? h('button', { className: 'dk-link', onClick: () => setOld(!old) }, old ? tr('只看最新') : tr('前几篇')) : null },
      diary.length ? (old ? diary : diary.slice(0, 1)).map(dRow) : h('p', { className: 'dk-hint' }, '她每天晚上会写一篇日记。')),
    h(DkShoSec, { key: 'w', title: '为什么找你', right: why.length > 3 ? h('button', { className: 'dk-link', onClick: () => setWhyAll(!whyAll) }, whyAll ? tr('收起') : tr('看全部')) : null },
      care == null ? h('p', { className: 'dk-hint' }, '读取中…')
        : why.length ? (whyAll ? why : why.slice(0, 3)).map((x, i) => h('div', { key: i, className: 'dk-li dk-showhy' }, I('bell'), h('span', { className: 'tx' }, x.text, h('small', null, dkTime(x.at) + (x.n > 1 ? tr(' · 这样找过你 ') + x.n + tr(' 次') : '')), h(DkNope, { why: x.text }))))
          : h('p', { className: 'dk-hint' }, '她还没主动找过你。')),
    h(DkShoSec, { key: 's', title: '她的设置', cls: 'dk-shoset' },
      h('div', { className: 'dk-shoreach' }, h('span', { className: 'k' }, '主动找你'), h(DkSeg, { items: DK_REACH, value: lv, onChange: setLv, label: '主动找你的程度' })),
      h('p', { className: 'dk-shosec-note' }, tr(DK_REACH_TIP[lv] ?? '')),
      h(DkKv, { k: '主动找你的更多设置', small: '次数、免打扰、可以说什么、不要这样', onClick: () => go('reach') }),
      h(DkKv, { k: '角色、形象与人设', small: tr('现在是 ') + dkShoName(comp), onClick: () => go('persona') }))]
}

function DkSho() {
  const comp = useCompanion()
  const [view, setView] = useState('home') // home | chat | call | reach | persona
  const [care, setCare] = useState(null)
  const loadCare = () => api('GET', '/api/companion/commits').then(setCare).catch(() => setCare({ commits: [], log: [] }))
  useEffect(() => { loadCare(); const t = setInterval(loadCare, 30000); return () => clearInterval(t) }, [])
  useEffect(() => { if (view === 'home') loadCare() }, [view])
  const name = dkShoName(comp), home = () => setView('home')
  // 喂她的按钮：手机舞台里只放了图标，这里补上吃的名字（小鱼、米饭、红茶…）和悬停说明（舞台是共用组件，不改它，往按钮上加属性，样式见 pages.css）
  const room = useRef(null), food = treatOf(comp)
  useEffect(() => { const b = room.current?.querySelector('.roombowl'); if (b) { b.dataset.food = tr(food[1]); b.title = trx('喂她（点一下，或者按住拖到她嘴边）') } })
  const push = (p) => (p?.kind === 'settings' ? setView('persona') : p?.kind === 'call' ? setView('call') : p?.kind === 'assistant' ? setView('chat') : p?.kind ? dkGo('yusho-circle', { page: p }) : null)
  const model = h(DkModelPick, { key: 'm', lane: 'life', who: name })
  const main = view === 'chat' ? [h(DkHead, { key: 'h', back: { onClick: home, tip: '回到她身边' }, title: UI_LANG === 'en' ? 'Chat with ' + tr(name) : '和' + (/^[A-Za-z0-9]/.test(name) ? ' ' : '') + dkN(name) + '聊天', right: [model, h(DkIb, { key: 'c', icon: 'phone', tip: '打电话', onClick: () => setView('call') })] }),
      h('div', { key: 'b', className: 'dk-chat dk-life' }, h(AssistantPage, { lane: 'life', pop: NOBACK, push: (p) => (p?.kind ? dkGo('yusho-circle', { page: p }) : null) }))]
    : view === 'call' ? h('div', { className: 'dk-chat' }, h(CallPage, { pop: home, push: () => {} }))
    : view === 'reach' || view === 'persona' ? [h(DkHead, { key: 'h', back: { onClick: home, tip: '回到她身边' }, title: view === 'reach' ? '主动找你与惦记的事' : '角色与人设' }),
      h('div', { key: 'b', className: 'dk-scroll' }, h('div', { className: 'dk-inner dk-setlegacy' }, view === 'reach' ? h(ReachPage, { pop: home }) : h(PersonaPage, { pop: home })))]
    : [h(DkHead, { key: 'h', av: h(DkCharSwitch, { comp, onPersona: () => setView('persona') }), title: name,
        tags: h('button', { className: 'dk-btn ghost sm dk-shoperso', onClick: () => setView('persona') }, I('user-round-pen'), tr('角色与人设')), right: [model] }),
      h('div', { key: 'b', className: 'dk-sho3-scroll' },
        h('div', { ref: room, className: 'dk-room dk-sho3-stage' }, h(MeTab, { push })),
        h('div', { className: 'dk-sho3-secs' }, h(DkShoCare, { care, reload: loadCare, onMore: () => setView('reach') }), h(DkShoMem)))]
  return h(DkRoot, { cls: 'dk-sho3' }, h('div', { className: 'dk-sho3-grid' + (view === 'home' ? ' is-home' : '') },
    h('div', { className: 'dk-sho3-main' }, main),
    h('aside', { className: 'dk-sho3-side', 'aria-label': trx('她的日记和设置') }, h(DkShoSide, { comp, care, go: setView }))))
}

// 页头的模型：点开就在这里选（每个助理、每个角色用自己的模型；选了记在现在这个角色名下），不跳到设置
function DkModelPick({ lane, who }) {
  const [cv, setCv] = useState(null), btn = useRef(null)
  const load = () => api('GET', '/api/choices').then(setCv).catch(() => {})
  useEffect(() => { load() }, [lane])
  const own = cv?.[lane], key = own?.key ?? cv?.default?.key, c = (cv?.list ?? []).find((x) => x.key === key)
  const pick = (k) => api('POST', '/api/lane-model', { lane, key: k, thinking: null }).then((r) => { load(); if (r.restart) pcToast(tr('换好了，内核重启一下')); else pcToast(tr('换好了')) }).catch((e) => pcToast(e.message, true))
  const open = () => {
    const r = btn.current.getBoundingClientRect()
    dkCtx({ preventDefault() {}, stopPropagation() {}, clientX: r.left, clientY: r.bottom + 6 }, [
      { label: '跟默认的走' + (cv?.default?.key ? '（' + ((cv.list ?? []).find((x) => x.key === cv.default.key)?.label ?? '') + '）' : ''), icon: !own?.key ? 'circle-check' : 'circle', go: () => pick(null) },
      '-', ...(cv?.list ?? []).map((x) => ({ label: x.label + ((cv.list ?? []).filter((y) => y.label === x.label).length > 1 ? ' · ' + x.provider : ''), icon: own?.key === x.key ? 'circle-check' : 'circle', go: () => pick(x.key) })),
      '-', { label: '管理模型…', icon: 'settings', go: () => dkGo('yusho-account', { set: 'model' }) }])
  }
  return h('button', { ref: btn, className: 'dk-hchip', onClick: open, title: trx((who ? who + trx(' 用的模型') : trx('模型')) + trx('（点了换）')) }, h('span', { className: 'dot' }), h('span', { className: 'dk-hchip-t' }, c ? c.label : tr('模型')), I('chevron-down'))
}

// “为什么找你”：连着几条原因一样的合成一条（写“这样找过你 N 次”），时间只写一次
const dkYou = (t) => String(t ?? '') // 原文照显示（整句换人称会出病句）
function dkWhyRows(log) { const by = new Map(); for (const x of log.slice(0, 60)) { const t = String((x.why ?? []).join(tr('；'))).split('你').join('她').split('用户').join('你') /* 原因写给她看：你→她、用户→你 */; const o = by.get(t); if (o) o.n++; else by.set(t, { text: t, at: x.at, n: 1 }) } return [...by.values()].slice(0, 20) }
// “为什么找你”每条后面的“别这样”（v6）：记进主动找你的“她不该这样”（设置 › 主动找你里能看到、能删），以后同类的事不拿来开口
function DkNope({ why }) {
  const [done, setDone] = useState(false), [busy, setBusy] = useState(false)
  const nope = async () => {
    setBusy(true)
    try { const c = await api('GET', '/api/companion'); const avoid = c?.prefs?.avoid ?? []; const t = ('别因为“' + why + '”来找我').slice(0, 80); if (!avoid.includes(t)) await api('POST', '/api/companion/prefs', { avoid: [...avoid, t] }); setDone(true); pcToast(tr('记住了：这类事以后不拿来找你')) } catch (e) { pcToast(e.message, true) }
    setBusy(false)
  }
  return done ? h('span', { className: 'dk-nope done' }, '记住了') : h(DkBtn, { kind: 'ghost', sm: true, disabled: busy, onClick: nope }, '以后别因为这个找我')
}
