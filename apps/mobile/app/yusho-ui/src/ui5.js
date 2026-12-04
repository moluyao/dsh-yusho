// ── 第 5 批（上）：头像 / 个签、工作秘书和 Agent 改名换头像、会话列表长按（置顶 / 隐藏 / 删记录 / 屏蔽）、通用的长按和操作表、
//    自己的表情（含动图）、摸摸时说的话（助理自己写，可改可删）
// 和 app.js 拼在同一个作用域里（yusho-ui/build.mjs 会查重名）

// 从内核取一张图（带版本号，换了就重新取），缓存成 blob 地址
const BLOB = {}, blobWait = {}
function blobUrl(path, rev = '') {
  const k = path + '#' + rev
  if (BLOB[k] || blobWait[k]) return BLOB[k] ?? null
  blobWait[k] = fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path }) })
    .then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) { BLOB[k] = URL.createObjectURL(b); setStore({}) } }).catch(() => {})
  return null
}
/** 头像：有图（sha = 聊天图片的哈希；src = 直接的地址）就显示图，否则显示名字的第一个字 */
/** 我自己的头像：私聊、群聊、各处都一样——有照片用照片，没有就用昵称首字 */
const MyAv = () => { const me = useStore().net?.social?.me ?? {}; return h(Av, { name: me.name || '我', sha: me.avatar }) }
const Av = ({ name, kind, sha, src }) => {
  useStore()
  if (kind === 'sho') { const sk = store.net?.secretary?.key || 'work', al = store.net?.aliases?.[sk]; const u = al?.avatar ? blobUrl('/api/alias-avatar?key=' + encodeURIComponent(sk), al.avatar) : shoImg('avatar'); return h('span', { className: 'av sho' + (u ? ' img' : ''), 'aria-hidden': true }, u ? h('img', { src: u, alt: '' }) : I('sparkles')) }
  const u = src ?? (sha ? mediaUrl(sha) : null)
  return h('span', { className: 'av ' + (kind || '') + (u ? ' img' : ''), 'aria-hidden': true }, u ? h('img', { src: u, alt: '' }) : String(name ?? '?').trim().slice(0, 1) || '?')
}
const LIFE_IN_CHATS = 'yu-life-in-chats'
/** 会话列表里的个人助理一行：名字、头像能改（长按 › 改名字和头像，只在这部手机上），默认用她的人设名字 */
function LifeChatRow({ pinned, onClick }) {
  const comp = useCompanion(), { net } = useStore(), al = net?.aliases?.life ?? {}
  const name = al.name || comp?.persona?.name || 'Sho 酱'
  const u = al.avatar ? blobUrl('/api/alias-avatar?key=life', al.avatar) : customAvatar(comp?.hasAvatar) ?? shoImg('idle')
  return [h(Row, { key: 'r', av: h(Av, { name, src: u, kind: 'life' }), title: h('span', { className: 'rtitle' }, name, pinned ? I('pin', 'flag') : null), sub: net?.askingLife ? h('span', { className: 'live' }, '思考中…') : '个人助理 · ' + (comp?.mood?.line ?? '陪你聊天、记事、生活上的事'), onClick }),
    store.lifeAlias ? onTop(h(AliasSheet, { key: 'a', k: 'life', def: comp?.persona?.name ?? '个人助理', onClose: () => setStore({ lifeAlias: false }) })) : null]
}
/** 设置里的开关：个人助理放进会话 */
function LifeInChatsToggle() {
  const [on, setOn] = useState(localStorage.getItem(LIFE_IN_CHATS) === '1')
  return h(Toggle, { icon: 'message-circle', label: '个人助理放进会话', sub: '在会话列表里直接和个人助理聊天，和工作秘书分开；长按那一行能改名字和头像', on, onChange: (v) => { if (v) localStorage.setItem(LIFE_IN_CHATS, '1'); else localStorage.removeItem(LIFE_IN_CHATS); setOn(v); setStore({ lifeChat: Date.now() }) } })
}
const workName = () => store.net?.secretary?.name || store.net?.aliases?.work?.name || '工作秘书'

// ── 长按：按住半秒（或电脑上点右键）。长按后不再触发点击。记下按的位置和那一行，菜单就浮在旁边
//    菜单出来后手指不用松：滑到某一项上松开就选中（像系统桌面）；没滑动就松开，菜单留着再点
let lpAnchor = null
function lpSlide(x0, y0) {
  let moved = false
  const at = (x, y) => document.elementFromPoint(x, y)?.closest('.popitem')
  const hover = (x, y) => { const it = at(x, y); document.querySelectorAll('.popitem.hov').forEach((e) => e !== it && e.classList.remove('hov')); it?.classList.add('hov') }
  const tm = (e) => { e.preventDefault(); const t = e.touches[0]; if (Math.hypot(t.clientX - x0, t.clientY - y0) > 12) moved = true; if (moved) hover(t.clientX, t.clientY) } // 不让列表跟着滚
  const end = (e) => { removeEventListener('touchmove', tm); removeEventListener('touchend', end); removeEventListener('touchcancel', end); const t = e.changedTouches?.[0]; const it = moved && t && at(t.clientX, t.clientY); document.querySelectorAll('.popitem.hov').forEach((x) => x.classList.remove('hov')); if (it) setTimeout(() => it.click(), 0) }
  addEventListener('touchmove', tm, { passive: false }); addEventListener('touchend', end); addEventListener('touchcancel', end)
}
function LP({ onLong, children }) {
  const t = useRef(null), fired = useRef(false), xy = useRef(null), el = useRef(null)
  const mark = (x, y) => { lpAnchor = { x, y, el: el.current, at: Date.now() } }
  const start = (e) => { fired.current = false; xy.current = [e.clientX, e.clientY]; clearTimeout(t.current); t.current = setTimeout(() => { fired.current = true; navigator.vibrate?.(15); mark(xy.current[0], xy.current[1]); if (e.pointerType === 'touch') lpSlide(xy.current[0], xy.current[1]); onLong() }, 450) }
  const stop = () => clearTimeout(t.current)
  return h('div', { ref: el, className: 'lp', onPointerDown: start, onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
    onPointerMove: (e) => { if (xy.current && Math.hypot(e.clientX - xy.current[0], e.clientY - xy.current[1]) > 10) stop() },
    onContextMenu: (e) => { e.preventDefault(); if (fired.current) return; stop(); fired.current = true; mark(e.clientX, e.clientY); onLong() },
    onClickCapture: (e) => { if (fired.current) { e.stopPropagation(); e.preventDefault(); fired.current = false } } }, children)
}
/** 长按菜单：[文字, 点了做什么, 危险?, 要再点一次确认时显示的字]。浮在按住的那一行旁边：下面放得下就放下面，不然放上面；
 *  横向跟着手指，不出屏幕。那一行微微浮起，其余变暗。点外面、按返回都会关 */
const POP_IC = [[/^取消置顶/, 'pin'], [/^置顶/, 'pin'], [/^隐藏|^不显示/, 'eye'], [/^删/, 'circle-x'], [/^屏蔽|^取消屏蔽/, 'circle-minus'], [/^归档|^取消归档/, 'archive'], [/^转/, 'forward'], [/^收起|^展开/, 'chevron-down'], [/免打扰|静音/, 'bell-off'], [/^复制/, 'file-text'], [/^标为|^设为/, 'check']]
function ActionSheet({ title, items, onClose }) {
  const [arm, setArm] = useState(null), [pos, setPos] = useState(null), box = useRef(null)
  const a = lpAnchor && Date.now() - lpAnchor.at < 3000 ? lpAnchor : null
  useEffect(() => {
    const el = a?.el; el?.classList.add('lpon')
    const m = box.current, W = innerWidth, H = innerHeight, mw = m.offsetWidth, mh = m.offsetHeight, pad = 12
    if (!a) setPos({ left: (W - mw) / 2, top: Math.max(pad, (H - mh) / 2), origin: '50% 50%' })
    else {
      const r = el?.getBoundingClientRect() ?? { top: a.y, bottom: a.y }
      const below = r.bottom + 6 + mh <= H - pad - 64, top = below ? r.bottom + 6 : Math.max(pad + 40, r.top - 6 - mh)
      const left = Math.min(W - pad - mw, Math.max(pad, a.x - mw / 2))
      setPos({ left, top: Math.min(top, H - pad - mh), origin: (a.x - left) + 'px ' + (below ? '0' : '100%') })
    }
    const k = (e) => { if (e.key === 'Escape') onClose() }; addEventListener('keydown', k)
    return () => { el?.classList.remove('lpon'); removeEventListener('keydown', k) }
  }, [])
  const ic = (label) => (POP_IC.find(([re]) => re.test(label)) ?? [])[1]
  return h('div', { className: 'popwrap', role: 'presentation' },
    h('div', { className: 'popscrim', onClick: onClose, onContextMenu: (e) => { e.preventDefault(); onClose() } }),
    h('div', { ref: box, className: 'popmenu' + (pos ? ' on' : ''), role: 'menu', 'aria-label': title || '操作', style: pos ? { left: pos.left, top: pos.top, transformOrigin: pos.origin } : { left: -999, top: 0 } },
      title ? h('p', { className: 'poptitle' }, title) : null,
      items.filter(Boolean).map(([label, fn, danger, confirm]) => h('button', { key: label, role: 'menuitem', className: 'popitem' + (danger ? ' bad' : '') + (arm === label ? ' arm' : ''), onClick: () => { if (confirm && arm !== label) return setArm(label); onClose(); fn() } },
        h('span', null, arm === label ? confirm : label), ic(label) ? I(ic(label)) : null))))
}

// ── 会话列表：工作秘书、我的 Agent、群、好友。长按：置顶 / 取消置顶、隐藏（有新消息会重新出现）、删除聊天记录、屏蔽
//    工作秘书和 Agent 的置顶、隐藏存在这部手机上（localStorage）
const CF = 'yu-chatflags'
const chatFlags = () => { try { return JSON.parse(localStorage.getItem(CF) || '{}') } catch { return {} } }
const setChatFlag = (k, b) => { const all = chatFlags(); all[k] = { ...(all[k] ?? {}), ...b }; localStorage.setItem(CF, JSON.stringify(all)); setStore({ cfRev: Date.now() }) }
let openSide = null
function ChatTab({ push }) {
  const { net, hist } = useStore(), S = net?.social, cf = chatFlags()
  const [menu, setMenu] = useState(null), [showHidden, setShowHidden] = useState(false)
  const last = hist.at(-1), pins = usePinned(), doing = net?.asking
  const waitPlans = (net?.plans ?? []).filter((p) => p.status === 'proposed'), runPlan = (net?.plans ?? []).filter((p) => p.status === 'running' && !p.stopped).at(-1)
  // 左上角：第一个总是“负一屏”（小应用和卡片，也能双击底部“会话”打开），后面两个位置放置顶的小应用
  const left = h('div', { className: 'pins' }, h('button', { className: 'pin sidein', onClick: () => openSide?.(), 'aria-label': '打开负一屏：小应用和卡片' }, h('span', null, I('app-window'))), pins.slice(0, 2).map((a) => h('button', { key: a.id, className: 'pin', onClick: () => push({ kind: 'app', id: a.id }), 'aria-label': '打开小应用 ' + a.title }, h(AppIc, { a, cls: '' }))))
  const flagI = (x) => [x.pinned ? I('pin', 'flag') : null, x.muted ? I('bell-off', 'flag') : null, x.blocked ? I('circle-minus', 'flag') : null]
  const social = async (kind, id, b) => { try { await api('POST', '/api/social/flags', { kind, id, ...b }); poll() } catch (e) { alert(e.message) } }
  const clear = async (kind, id) => { try { await api('POST', '/api/social/clear-chat', { kind, id }); poll() } catch (e) { alert(e.message) } }
  const rows = []
  // 工作秘书
  const wk = cf.work ?? {}
  rows.push({ key: 'work', t: 'agent', pinned: !!wk.pinned, hidden: !!wk.hidden && !doing, at: last?.at ?? 0, el: h(Row, { av: h(Av, { kind: 'sho' }), title: h('span', { className: 'rtitle' }, (store.net?.aliases?.work?.name ? workName() : 'Sho 酱 · 工作秘书'), wk.pinned ? I('pin', 'flag') : null), sub: runPlan && !doing ? h('span', { className: 'live' }, '在做：' + runPlan.title + ' · ' + runPlan.jobs.filter(jobFin).length + '/' + runPlan.jobs.length) : doing ? h('span', { className: 'live' }, '正在做：' + String(doing.text).slice(0, 30)) : last ? (last.q && !last.kind ? '你：' + last.q : String(last.a || '').replace(/[*`#|>]/g, '').replace(/\s+/g, ' ')).slice(0, 40) : '交代工作、查资料、派活给电脑', onClick: () => push({ kind: 'assistant', lane: 'work' }) }),
    menu: [[wk.pinned ? '取消置顶' : '置顶', () => setChatFlag('work', { pinned: !wk.pinned })], ['隐藏', () => setChatFlag('work', { hidden: true })]] })
  // 个人助理（生活）：设置里打开了才放进会话列表，和工作秘书分开（她的头像、名字，副标题写“生活”）
  if (localStorage.getItem(LIFE_IN_CHATS) === '1') { const lf = cf.life ?? {}; rows.push({ key: 'life', pinned: !!lf.pinned, hidden: !!lf.hidden && !net?.askingLife, at: store.lifeAt ?? 1, el: h(LifeChatRow, { pinned: lf.pinned, onClick: () => push({ kind: 'assistant', lane: 'life' }) }),
    menu: [[lf.pinned ? '取消置顶' : '置顶', () => setChatFlag('life', { pinned: !lf.pinned })], ['改名字和头像', () => setStore({ lifeAlias: true })], ['不放在会话里', () => { localStorage.removeItem(LIFE_IN_CHATS); setStore({ lifeChat: Date.now() }) }]] }) }
  for (const m of net?.members ?? []) for (const a of m.agents) {
    const k = 'agent:' + m.pk + a, x = cf[k] ?? {}, run = (net?.tasks ?? []).find((t) => t.to === m.pk && t.agent === a && !t.settled)
    rows.push({ key: k, t: 'agent', pinned: !!x.pinned, hidden: !!x.hidden && !run, at: (net?.tasks ?? []).filter((t) => t.to === m.pk && t.agent === a).at(-1)?.updated ?? 0, el: h(Row, { av: h(AgentAv, { name: a, size: 44 }), title: h('span', { className: 'rtitle' }, agentTitle(a, m.name), x.pinned ? I('pin', 'flag') : null), sub: agentStatus(net?.tasks ?? [], m.pk, a), onClick: () => push({ kind: 'agentchat', to: m.pk, agent: a }) }),
      menu: [[x.pinned ? '取消置顶' : '置顶', () => setChatFlag(k, { pinned: !x.pinned })], ['隐藏', () => setChatFlag(k, { hidden: true })]] })
  }
  for (const g of S?.groups ?? []) rows.push({ key: g.gid, t: 'group', u: (g.unread || 0) > 0, pinned: g.pinned, hidden: g.hidden, at: g.last?.at ?? g.joined, el: h(Row, { av: h(GroupAv, { g }), title: h('span', { className: 'rtitle' }, g.name + '（' + (g.count + (g.agents ?? 0)) + '）', ...flagI(g)), sub: g.blocked ? '已屏蔽：不接收这个群的消息' : g.last ? g.last.from + '：' + (STICKER.test(g.last.text) ? '[贴纸]' : g.last.text) : '新建的群，打个招呼吧', badge: g.muted ? (g.unread ? '•' : 0) : g.unread || 0, onClick: () => push({ kind: 'group', gid: g.gid }) }),
    menu: [[g.pinned ? '取消置顶' : '置顶', () => social('group', g.gid, { pinned: !g.pinned })], [g.muted ? '取消免打扰' : '消息免打扰', () => social('group', g.gid, { muted: !g.muted })], ['隐藏', () => social('group', g.gid, { hidden: true })], ['删除聊天记录', () => clear('group', g.gid), true, '确认删除（只删本机）'], [g.blocked ? '取消屏蔽' : '屏蔽这个群', () => social('group', g.gid, { blocked: !g.blocked }), !g.blocked, g.blocked ? null : '确认屏蔽']] })
  for (const f of S?.friends ?? []) rows.push({ key: f.pk, t: 'friend', u: (f.unread || 0) > 0, pinned: f.pinned, hidden: f.hidden, at: f.last?.at ?? f.added, el: h(Row, { av: h(Av, { name: fname(f), sha: f.avatar }), title: h('span', { className: 'rtitle' }, fname(f), ...flagI(f)), sub: f.blocked ? '已屏蔽：不接收 TA 的消息' : f.last ? (f.last.from === 'me' ? '我：' : '') + f.last.text : f.sig || '还没聊过，打个招呼吧', badge: f.muted ? (f.unread ? '•' : 0) : f.unread || 0, onClick: () => push({ kind: 'friend', pk: f.pk }) }),
    menu: [[f.pinned ? '取消置顶' : '置顶', () => social('friend', f.pk, { pinned: !f.pinned })], [f.muted ? '取消免打扰' : '消息免打扰', () => social('friend', f.pk, { muted: !f.muted })], ['隐藏', () => social('friend', f.pk, { hidden: true })], ['删除聊天记录', () => clear('friend', f.pk), true, '确认删除（只删本机）'], [f.blocked ? '取消屏蔽' : '屏蔽', () => social('friend', f.pk, { blocked: !f.blocked }), !f.blocked, f.blocked ? null : '确认屏蔽']] })
  rows.sort((a, b) => (b.pinned - a.pinned) || (a.key === 'work' ? -1 : b.key === 'work' ? 1 : 0) || (a.key === 'life' ? -1 : b.key === 'life' ? 1 : 0) || (b.at - a.at))
  // 电脑版：列表上面一排筛选（全部 / 未读 / 群 / Agent），和 Demo v6 一样；手机上不显示
  const [flt, setFlt] = useState('all')
  const okF = (r) => !IS_PC || flt === 'all' || (flt === 'unread' ? r.u : flt === 'group' ? r.t === 'group' : r.t === 'agent')
  const shown = rows.filter((r) => !r.hidden && okF(r)), hidden = rows.filter((r) => r.hidden)
  const unhide = (r) => (r.key === 'work' || r.key === 'life' || r.key.startsWith('agent:') ? setChatFlag(r.key, { hidden: false }) : social(S.groups.some((g) => g.gid === r.key) ? 'group' : 'friend', r.key, { hidden: false }))
  return h('div', { className: 'page' }, h(Top, { title: '会话', wide: !!left, left, right: h(PlusMenu, { items: [['users-round', '发起群聊', () => push({ kind: 'newgroup' })], ['user-plus', '加好友', () => push({ kind: 'addfriend' })], ['monitor', '接入电脑上的 Agent', () => push({ kind: 'computers' })]] }) }),
    h('div', { className: 'body' }, h(UpdateBar, { push }), h(BgNudge, { push }),
      h('button', { className: 'searchbar', onClick: () => push({ kind: 'search' }) }, I('search'), '搜索好友、群、聊天记录、任务、文件'),
      IS_PC ? h('div', { className: 'pcchips', role: 'group', 'aria-label': '筛选' }, [['all', '全部'], ['unread', '未读'], ['group', '群'], ['agent', 'Agent']].map(([k, l]) => h('button', { key: k, 'aria-pressed': flt === k, onClick: () => setFlt(k) }, l))) : null,
      h(OfflineBar),
      IS_PC ? null : h(NeedCards),
      waitPlans.length ? h('button', { className: 'planwait', onClick: () => push({ kind: 'assistant', lane: 'work' }) }, I('list-checks'), h('span', null, h('b', null, waitPlans.length === 1 ? '计划等你确认：' + waitPlans[0].title : waitPlans.length + ' 个计划等你确认'), h('small', null, '看一下，没问题点“开始执行”')), I('chevron-right')) : null,
      h('div', { className: 'list convlist' }, shown.map((r) => h(LP, { key: r.key, onLong: () => setMenu(r) }, r.el))),
      hidden.length ? h('button', { className: 'secbtn', onClick: () => setShowHidden(!showHidden), 'aria-expanded': showHidden }, '隐藏的对话（' + hidden.length + '）', I(showHidden ? 'chevron-down' : 'chevron-right')) : null,
      showHidden ? h('div', { className: 'list dim' }, hidden.map((r) => h(LP, { key: r.key, onLong: () => setMenu(r) }, h('div', { className: 'hidrow' }, r.el, h('button', { className: 'link', onClick: () => unhide(r) }, '显示'))))) : null,
      (S?.requests ?? []).length ? h(Card, { title: `想加你的人（${S.requests.length}）` }, S.requests.map((r) => h(RequestRow, { key: r.pk, r }))) : null,
      (S?.outgoing ?? []).length ? h(Hint, null, '等对方通过：' + S.outgoing.map((o) => o.name || o.number).join('、')) : null,
      !(S?.friends ?? []).length ? h(Empty, { pose: 'idle', title: '还没有朋友', text: `你的鱼Sho号是 ${net?.number ?? '—'}，发给朋友就能互相加；加了之后在这里聊天。`, action: '加好友', onAction: () => push({ kind: 'addfriend' }) }) : null,
      null),
    menu ? h(ActionSheet, { title: null, items: menu.menu, onClose: () => setMenu(null) }) : null)
}

/** 我的资料：头像、昵称、个签（20 字以内） */
function ProfilePage({ pop }) {
  const { net } = useStore(), me = net?.social?.me ?? {}
  const [name, setName] = useState(me.name ?? net?.social?.name ?? ''), [sig, setSig] = useState(me.sig ?? ''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const sigLen = [...sig].length
  const save = async (extra = {}) => { setBusy(true); setErr(''); setMsg(''); try { const j = await api('POST', '/api/social/profile', { name, sig, ...extra }); const mk = j?.masked ?? []; if (mk.length) { if (mk.includes('name')) setName(j.name); if (mk.includes('sig')) setSig(j.sig); setErr((mk.includes('name') && mk.includes('sig') ? '昵称和个签' : mk.includes('name') ? '昵称' : '个签') + '没通过审核（不能有违法违规、涉政、色情、辱骂、广告引流的内容），先显示成星号了。换一个再保存。') } else setMsg('存好了，已经告诉了好友和群里的人'); poll() } catch (e) { setErr(e.message) } setBusy(false) }
  const pickAv = async () => { try { const p = await pickSquare(); if (p) save({ avatar: p }) } catch (e) { setErr(e.message) } }
  return h('div', { className: 'page' }, h(Top, { title: '我的资料', onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'hero' }, h('button', { className: 'avbtn', onClick: pickAv, 'aria-label': '换头像' }, h(Av, { name: name || '我', sha: me.avatar }), h('span', { className: 'avedit' }, I('camera'))), h('small', null, '鱼Sho号 ' + (net?.number ?? '还在领'))),
      me.avatar ? h(Btn, { kind: 'link', onClick: () => save({ avatar: null }) }, '不用头像了') : null,
      h(Card, null,
        h(Field, { id: 'nick', label: '昵称', value: name, maxLength: 32, onChange: (e) => setName(e.target.value) }),
        h(Field, { id: 'sig', label: '个签（' + sigLen + ' / 20）', value: sig, placeholder: '一句话介绍自己', onChange: (e) => setSig([...e.target.value].slice(0, 20).join('')) }),
        h(Hint, null, '头像只发给好友和群里的人（加密的）；昵称和个签别人查你的鱼Sho号也能看到。'),
        h(Err, { msg: err }), msg ? h(Hint, null, msg) : null,
        h(Btn, { disabled: busy || !name.trim(), onClick: () => save() }, busy ? '保存中…' : '保存'))))
}
/** 选一张图，裁成正方形、缩到 320 像素（头像用） */
async function pickSquare() {
  const p = await pickImage(); if (!p) return null
  const img = new Image(); img.src = p.url; await img.decode()
  const s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 320
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 320, 320)
  const u = c.toDataURL('image/jpeg', 0.88); return { data: u.slice(u.indexOf(',') + 1), type: 'image/jpeg' }
}

/** 改工作秘书 / 某个 Agent 的名字和头像（只在这部手机上） */
/** 清空和这个人 / 这个 Agent / 这个群的聊天记录：点两次才清（第一次变成确认） */
function ClearChatBtn({ what = '聊天记录', note, onClear }) {
  const [arm, setArm] = useState(false), [done, setDone] = useState(false), [err, setErr] = useState('')
  const go = async () => { if (!arm) { setArm(true); setTimeout(() => setArm(false), 4000); return } setArm(false); setErr(''); try { await onClear(); setDone(true); poll() } catch (e) { setErr(e.message) } }
  return h(React.Fragment, null, h(Btn, { kind: 'link bad', onClick: go }, done ? '已清空' + what : arm ? '再点一次：清空' + what : '清空' + what), arm && note ? h(Hint, null, note) : null, h(Err, { msg: err }))
}
function AliasSheet({ k, def, onClose, onClear, clearNote }) {
  const al = store.net?.aliases?.[k] ?? {}
  const [name, setName] = useState(al.name ?? ''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const save = async (b) => { setBusy(true); setErr(''); try { await api('POST', '/api/aliases', { key: k, ...b }); await poll() } catch (e) { setErr(e.message) } setBusy(false) }
  return h('div', { className: 'sheet', role: 'dialog', 'aria-label': '改名字和头像' },
    h('div', { className: 'scrim', onClick: onClose }),
    h('div', { className: 'sheetbody' },
      h('p', { className: 'sec' }, '改名字和头像（只在你这部手机上）'),
      h('div', { className: 'nick' }, h('input', { className: 'in', value: name, maxLength: 20, placeholder: def, onChange: (e) => setName(e.target.value), 'aria-label': '名字' }), h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: () => save({ name }) }, '保存')),
      h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: async () => { try { const p = await pickSquare(); if (p) save({ avatar: p }) } catch (e) { setErr(e.message) } } }, '换头像'), h(Btn, { kind: 'sec', disabled: busy || (!al.avatar && !al.name), onClick: () => { setName(''); save({ name: '', avatar: null }) } }, '恢复默认')),
      onClear ? h(ClearChatBtn, { what: '对话记录', note: clearNote, onClear }) : null,
      h(Err, { msg: err }), h('button', { className: 'link', onClick: onClose }, '完成')))
}

/** 人设页里：摸摸、喂她吃东西时她说的话——她按人设自己写，你可以删、可以加、可以让她重写一批 */
// 每一类：[键, 名字, 什么动作会触发]
const LINE_KINDS = [['pet', '摸摸头', '点她的头顶、头发，或者在头上来回摸'], ['petBusy', '刚摸过', '摸得太勤时（过一会儿才能再摸）'], ['feed', '投喂', '点一下左下角的投喂按钮，或者把它拖到她嘴边'], ['feedBusy', '还在吃', '喂得太勤时'], ['feedEmpty', '存货吃完了', '今天的存货喂完了'], ['poke', '戳她', '点她的脸、身体'], ['dizzy', '晃晕了', '摇手机，或者连着点三下'], ['hug', '抱抱', '按住她的身体不放'], ['wake', '吵醒', '她打瞌睡时碰她一下'], ['m_hungry', '心情：饿了', '她饿的时候被碰到，有一半机会说这些'], ['m_low', '心情：低落', '她低落的时候被碰到，有一半机会说这些'], ['m_miss', '心情：想你', '她想你的时候被碰到，有一半机会说这些'], ['m_happy', '心情：开心', '她开心的时候被碰到，偶尔说这些']]
function LinesCard() {
  const comp = useCompanion()
  const [L, setL] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [add, setAdd] = useState({}), [open, setOpen] = useState(false)
  const load = () => api('GET', '/api/companion/lines').then(setL).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const set = async (k, arr) => { setErr(''); try { setL(await api('POST', '/api/companion/lines', { [k]: arr })) } catch (e) { setErr(e.message) } }
  const regen = async () => { setBusy(true); setErr(''); try { setL(await api('POST', '/api/companion/lines/generate')) } catch (e) { setErr(e.message) } setBusy(false) }
  return h(Card, { title: '互动时说的话', sec: 'lines' },
    h(Hint, null, L?.generated ? '按她的人设写的，人设改了会重写。可以删掉不喜欢的、加自己想听的。' : '还是默认的几句。让她按自己的人设写一批吧。'),
    h(Toggle, { label: '让她自己想改就改', sub: (comp?.prefs?.selfLines === false ? '关着：只有你点了才改' : '她说腻了、心情变了会自己换，你亲手改过的尽量留着') + (L?.selfAt ? ' · 上次她自己改：' + new Date(L.selfAt).toLocaleDateString() : ''), on: comp?.prefs?.selfLines !== false, onChange: async (v) => { try { await api('POST', '/api/companion/prefs', { selfLines: v }); compCache = null; bumpComp() } catch (e) { setErr(e.message) } } }),
    h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: regen }, busy ? '她在想…' : '让她重写一批'), h(Btn, { kind: 'sec', onClick: () => setOpen(!open) }, open ? '收起' : '看看、改改')),
    open && L ? LINE_KINDS.map(([k, label, how]) => h('div', { key: k, className: 'lines' }, h('p', { className: 'sec' }, label + '（' + (L[k]?.length ?? 0) + '）', h('small', { className: 'linehow' }, how)),
      (L[k] ?? []).map((t, i) => h('span', { key: i, className: 'linechip' }, t, h('button', { className: 'ib', onClick: () => set(k, L[k].filter((_, j) => j !== i)), 'aria-label': '删掉这句：' + t }, I('x')))),
      h('div', { className: 'nick' }, h('input', { className: 'in', value: add[k] ?? '', maxLength: 40, placeholder: '加一句', onChange: (e) => setAdd({ ...add, [k]: e.target.value }), 'aria-label': label + '：加一句' }), h(Btn, { kind: 'sec', small: true, disabled: !(add[k] ?? '').trim(), onClick: () => { set(k, [...(L[k] ?? []), add[k].trim()]); setAdd({ ...add, [k]: '' }) } }, '加')))) : null,
    h(Err, { msg: err }))
}

// ── 表情面板：系统 emoji（点了插进输入框）、我的表情（自己加的图和动图，点了直接发）、贴纸（技能带的）
const EMOJI = '😀😁😂🤣😊😍🥰😘😎🤔🤗🙃😉😴😭😢😡🤯😱🥳😇🤤🤪😏🙄😬🤐😷🤒🤧😵🥲😅😆😋😜🤑🤠😈👻💀🤖👽🙈🙉🙊💩👍👎👏🙌🙏💪👌✌️🤞🤝👋✋👀🧠❤️🧡💛💚💙💜🖤🤍💔💯✨🔥🎉🎊🎁🎂🍰🍺🍻☕🍵🍜🍣🍕🍔🍟🍎🍉🐟🐳🐱🐶🐼🐧🌸🌹🌈☀️🌙⭐⚡☔❄️⛄🎵🎮⚽🏀🏃🚗✈️🚀📱💻📷📚✏️📌✅❌❓❗💤💬'
const emojis = [...new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(EMOJI)].map((x) => x.segment)
function EmojiTray({ onEmoji, onMine, onSticker, packs }) {
  const [tab, setTab] = useState('emoji'), [mine, setMine] = useState(null), [edit, setEdit] = useState(false), [err, setErr] = useState('')
  const load = () => api('GET', '/api/mystickers').then((j) => setMine(j.items)).catch((e) => setErr(e.message))
  useEffect(() => { if (tab === 'mine' && !mine) load() }, [tab])
  const add = async () => { try { const f = await pickFile({ accept: 'image/gif,image/png,image/jpeg,image/webp' }); if (!f) return; const j = await api('POST', '/api/mystickers', { data: f.data, type: f.type }); setMine(j.items) } catch (e) { setErr(e.message) } }
  const del = async (id) => { try { setMine((await api('DELETE', '/api/mystickers', { id })).items) } catch (e) { setErr(e.message) } }
  return h('div', { className: 'tray' },
    h('div', { className: 'traytabs', role: 'tablist' }, [['emoji', '表情'], ['mine', '我的'], ['packs', '贴纸']].map(([k, l]) => h('button', { key: k, role: 'tab', 'aria-selected': tab === k, className: tab === k ? 'on' : '', onClick: () => setTab(k) }, l))),
    tab === 'emoji' ? h('div', { className: 'emojigrid' }, emojis.map((e) => h('button', { key: e, onClick: () => onEmoji(e), 'aria-label': e }, e)))
      : tab === 'mine' ? h('div', null, h(Err, { msg: err }),
        h('div', { className: 'traygrid' }, h('button', { className: 'trayit add', onClick: add, 'aria-label': '加一个表情（图片或动图）' }, I('plus')),
          (mine ?? []).map((x) => h('span', { key: x.id, className: 'trayit' + (edit ? ' edit' : '') }, h('button', { onClick: () => (edit ? del(x.id) : onMine(x.id)), 'aria-label': edit ? '删掉这个表情' : '发这个表情' }, blobUrl('/api/mysticker?id=' + x.id) ? h('img', { src: blobUrl('/api/mysticker?id=' + x.id), alt: '' }) : h('span', { className: 'ph' })), edit ? h('i', { className: 'trayx', 'aria-hidden': true }, I('x')) : null))),
        mine?.length ? h('button', { className: 'link', onClick: () => setEdit(!edit) }, edit ? '完成' : '整理（删掉不要的）') : h(Hint, null, '点“+”把图片或动图（GIF）加进来，以后点一下就能发。看大图时也能“添加到表情”。'))
      : !packs ? h(Hint, null, '读取中…') : !packs.length ? h(Hint, null, '还没有贴纸。到“任务 → 技能”里启用贴纸技能。')
      : packs.map((p) => h('div', { key: p.pack, className: 'traygrid' }, p.items.map((it) => h('button', { key: it.name, className: 'trayit', onClick: () => onSticker(it.name), 'aria-label': '发贴纸：' + it.name }, stickerUrl(it.name) ? h('img', { src: STK[it.name], alt: '' }) : h('span', null, it.name))))))
}
/** 看大图时“添加到表情” */
async function saveToMine(url) {
  const b = await (await fetch(url)).blob(); if (b.size > 2_000_000) throw new Error('图片太大（超过 2 MB），加不了')
  const u8 = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000))
  const type = u8[0] === 0x47 ? 'image/gif' : u8[0] === 0x89 ? 'image/png' : u8[0] === 0xff ? 'image/jpeg' : 'image/webp'
  await api('POST', '/api/mystickers', { data: btoa(s), type })
}
