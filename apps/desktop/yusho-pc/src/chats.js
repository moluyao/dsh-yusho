// ── 会话（v6 §5）：左 300 列表 | 中间聊天 | 右栏资料（默认关，Ctrl+\ 开关）
//    聊天的消息和输入框用手机里的（内容组件），外面的页头、列表、右栏都是电脑版自己的
const dkLast = (t) => String(t ?? '').replace(/^\[贴纸:[^\]]*\]$/, tr('[贴纸]')).replace(/^(\[(?:小应用|文件|图片|表情)\]|［对方用了新版本的功能，升级鱼Sho 后就能看到］)/, (x) => tr(x)).replace(/\s+/g, ' ')
// 这一个对话里有没有等你的事（列表里标“[需要你]”）
function dkChatNeed(net, sel) {
  if (sel.kind === 'group') return (net?.groupAsks ?? []).some((q) => q.gid === sel.gid)
  if (sel.kind === 'work') return (net?.plans ?? []).some((p) => p.status === 'proposed') || (net?.localAsks ?? []).some((a) => a.lane !== 'life')
  if (sel.kind === 'agent') return (net?.tasks ?? []).some((t) => t.to === sel.to && t.agent === sel.agent && liveAsk(t))
  if (sel.kind === 'friend') return (net?.social?.agentAsks ?? []).some((x) => x.from === sel.pk)
  return false
}
const dkSameSel = (a, b) => !!a && !!b && a.kind === b.kind && (a.gid ?? a.pk ?? a.to ?? '') === (b.gid ?? b.pk ?? b.to ?? '') && (a.agent ?? '') === (b.agent ?? '')

// 群号：会话列表里没有，从群资料里取一次记住
const DK_GNO = {}
function dkGroupNo(gid) {
  if (!(gid in DK_GNO)) { DK_GNO[gid] = null; api('GET', '/api/social/group?gid=' + gid).then((d) => { DK_GNO[gid] = d?.group?.number ?? null; setStore({ dkGno: Date.now() }) }).catch(() => {}) }
  return DK_GNO[gid]
}
// 列表里的每一行（工作秘书、我的 Agent、群、好友），按置顶、时间排
function dkChatRows(net, hist, pf) {
  const S = net?.social, rows = [], last = hist?.at(-1)
  rows.push({ sel: { kind: 'work' }, t: 'agent', at: last?.at ?? 0, av: h(DkShoAv, null), title: store.net?.aliases?.work?.name ? workName() : '工作秘书', sub: net?.asking ? tr('在做…') : last ? dkLast(last.text ?? last.a ?? '') : tr('交代一件事，Sho 会拆成几步交给合适的 Agent') })
  if (pcModOn('assistant')) rows.push({ sel: { kind: 'life' }, t: 'agent', at: net?.lifeAt ?? 0, av: h(DkGAgAv, { a: { phone: true, mine: true, agent: 'life', name: pcShoName || tr('助理') } }), title: pcShoName || tr('助理'), sub: net?.lifeAsking ? tr('在想…') : tr('你的助理 · 聊聊天，或者让她帮你记事、找人') })
  if (pf) rows.push(dkPhoneRow(pf)) // 我的手机（phone.js）：电脑版外壳里、接单开着时才有
  for (const m of dkLiveOthers(net)) for (const a of m.agents) { // 自己（这台电脑）不当成别的电脑列
    const ts = (net?.tasks ?? []).filter((t) => t.to === m.pk && t.agent === a)
    rows.push({ sel: { kind: 'agent', to: m.pk, agent: a }, t: 'agent', at: ts.at(-1)?.updated ?? 0, av: h(DkAgAv, { a }), title: dkAgName(a), tags: h(DkTag, { tone: 'ag' }, dkPcName(m)), sub: agentStatus(net?.tasks ?? [], m.pk, a) })
  }
  for (const g of S?.groups ?? []) if (!g.hidden) rows.push({ sel: { kind: 'group', gid: g.gid }, t: 'group', u: g.unread, mute: g.muted, pinned: g.pinned, at: g.last?.at ?? g.joined, av: h(DkGroupAv, { g }), title: g.name, tags: [h(DkTag, { key: 'n', tone: 'dim' }, String(g.count + (g.agents ?? 0))), g.circle ? h(DkTag, { key: 'c' }, UI_LANG === 'en' ? 'Circle' : '兴趣圈') : null],
    sub: g.blocked ? tr('已屏蔽') : g.last ? tr(g.last.from) + dkC() + dkLast(g.last.text) : tr('新建的群') })
  for (const f of S?.friends ?? []) if (!f.hidden) rows.push({ sel: { kind: 'friend', pk: f.pk }, t: 'friend', u: f.unread, mute: f.muted, pinned: f.pinned, at: f.last?.at ?? f.added, av: h(DkAv, { name: dkFname(f), sha: f.avatar }), title: dkFname(f),
    sub: f.blocked ? tr('已屏蔽') : f.last ? (f.last.from === 'me' ? tr('我：') : '') + dkLast(f.last.text) : f.sig || tr('还没有聊过') })
  const top = { work: 3, life: 2, files: 1 } // 工作秘书、助理、我的手机固定在最上面（用户：传文件的入口要一眼看得到）
  return rows.sort((a, b) => (!!b.pinned - !!a.pinned) || ((top[b.sel.kind] ?? 0) - (top[a.sel.kind] ?? 0)) || ((b.at ?? 0) - (a.at ?? 0)))
}

function DkChatList({ sel, onSel }) {
  const { net, hist } = useStore()
  const [flt, setFlt] = useState('all'), [menu, setMenu] = useState(false), plus = useRef(null)
  useDkOrder()
  const conn = useDkConn(), phoneOn = PC_SHELL && !PC_HOSTED && !!conn?.on, pf0 = useDkPhoneFiles(false, phoneOn), pf = phoneOn ? pf0 ?? {} : null
  const rid = (r) => JSON.stringify(r.sel)
  const rows = dkApplyOrder('chats', dkChatRows(net, hist, pf), rid).filter((r) => flt === 'all' || (flt === 'unread' ? r.u > 0 : flt === 'group' ? r.t === 'group' : r.t === 'agent'))
  const allIds = dkApplyOrder('chats', dkChatRows(net, hist, pf), rid).map(rid)
  const reorderItem = dkOrderOf('chats') ? [{ label: '恢复按时间排', icon: 'clock', go: () => dkSetOrder('chats', null) }] : []
  return [
    h(DkLh, { key: 'h', title: '会话', right: h('span', { ref: plus }, h(DkIb, { icon: 'plus', tip: '新建', onClick: (e) => { const r = e.currentTarget.getBoundingClientRect(); dkCtxSet?.({ x: r.right - 220, y: r.bottom + 4, items: [
      { label: '建群', icon: 'users', go: () => dkGo('yusho-circle', { add: 'group' }) }, { label: '加好友', icon: 'user-plus', go: () => dkGo('yusho-circle', { add: 'friend' }) },
      ...(PC_HOSTED ? [] : [{ label: '新任务', icon: 'square-pen', go: () => pcCtx?.get('layout')?.selectPanel(null) }]), { label: '连一台电脑', icon: 'laptop', go: () => dkGo('yusho-circle', { add: 'pc' }) }] }) } })) }),
    h(DkSearch, { key: 's', ph: '搜好友、群、聊天记录、任务', onOpen: () => dkPalette() }), // Ctrl K 写在顶栏那个搜索框上，这里不重复
    h(DkChips, { key: 'c', items: [['all', '全部'], ['unread', '未读'], ['group', '群'], ['agent', 'Agent']], value: flt, onChange: setFlt, label: '筛选' }),
    h('div', { key: 'r', className: 'dk-rows dk-chatrows' }, rows.length ? rows.map((r) => h(DkRow, { key: JSON.stringify(r.sel), on: dkSameSel(r.sel, sel), onClick: () => onSel(r.sel), av: r.av, title: r.title, drag: { list: 'chats', id: rid(r), ids: allIds },
      tags: [r.tags, r.pinned ? h('span', { key: 'p' }, I('pin')) : null], tm: r.at ? dkTime(r.at) : '', need: dkChatNeed(net, r.sel), sub: r.sub, subR: r.mute ? I('bell-off') : null, badge: r.u, mute: r.mute, menu: () => [...(r.sel.kind === 'friend' || r.sel.kind === 'group' ? dkRowMenu(r.sel.kind, r.sel.pk ?? r.sel.gid, 'chat') : r.sel.kind === 'work' || r.sel.kind === 'life' ? dkLaneMenu(r.sel.kind, () => onSel(r.sel)) : r.sel.kind === 'agent' ? dkAgentRowMenu(r.sel.to, r.sel.agent) : r.sel.kind === 'files' ? dkPhoneMenu() : []), ...(reorderItem.length ? ['-', ...reorderItem] : [])].filter((x, i, a) => x && !(x === '-' && (i === 0 || i === a.length - 1))) })) : h('p', { className: 'dk-hint' }, '没有符合的对话'))]
}

// 工作秘书、助理这两行的右键菜单（好友、群走 dkRowMenu）：只放真能用的——打开、去她的设置 / 主页、清空对话（DELETE /api/history?lane=，和设置 › 存储里那个一样）
function dkLaneMenu(lane, open) {
  const work = lane === 'work', who = work ? workName() : pcShoName || tr('助理')
  const clear = async () => {
    if (!(await dkConfirm(work ? tr('清空后它也不记得这段对话里说过的事了；定时、成果、记忆不受影响。') : tr('清空后她不记得这段对话里说过的事了；她的记忆、人设不受影响。'), { title: tr('清空和') + who + tr('的对话？'), danger: true, ok: tr('清空') }))) return
    try { await api('DELETE', '/api/history?lane=' + lane); poll(); pcToast(tr('清空了')) } catch (e) { pcToast(e.message, true) }
  }
  return [{ label: '发消息', icon: 'message-circle', go: open },
    work ? (dkSetVisible('secretaries') ? { label: '工作秘书设置', icon: 'settings', go: () => dkGo('yusho-account', { set: 'secretaries' }) } : null) : { label: '她的主页', icon: 'bot', go: () => dkGo('yusho-sho') },
    '-', dkPinItem({ kind: lane }), '-', { label: '清空聊天记录', icon: 'trash-2', danger: true, go: clear }]
}

// 聊天页头：头像、名字、副标题；右边（按对话不同）：模型、语音、聊天内搜索、右栏开关
function DkChatHead({ sel, pane, flipPane }) {
  const { net } = useStore()
  const tipPane = (sel.kind === 'group' ? '群资料' : '资料') + '  Ctrl+\\'
  const right = (extra) => [extra, h(DkIb, { key: 's', icon: 'search', tip: '在聊天里搜  Ctrl+F', onClick: () => dkPalette() }), h(DkIb, { key: 'p', icon: 'app-window', tip: tipPane, on: pane, onClick: () => flipPane() })]
  if (sel.kind === 'group') {
    const g = (net?.social?.groups ?? []).find((x) => x.gid === sel.gid), no = g?.number ?? dkGroupNo(sel.gid)
    return h(DkHead, { av: g ? h(DkGroupAv, { g, size: 'sm' }) : null, title: g?.name ?? '群聊', tags: g?.muted ? I('bell-off') : null, sub: g ? g.count + tr(' 人') + (g.agents ? tr(' · ') + g.agents + tr(' 个 Agent') : '') + (no ? tr(' · 群号 ') + no : '') : '', right: right() })
  }
  if (sel.kind === 'friend') {
    const f = dkFriend(sel.pk)
    return h(DkHead, { av: h(DkAv, { name: dkFname(f), sha: f?.avatar, size: 'sm' }), title: dkFname(f), sub: f?.number && !String(dkFname(f)).includes(String(f.number)) ? tr('鱼Sho号 ') + f.number : '', right: right() }) // 没起名字时标题就是号码，副标题不再重复
  }
  if (sel.kind === 'agent') {
    const m = dkMember(sel.to), me = !!DK_CONN?.pk && sel.to === DK_CONN.pk
    return h(DkHead, { av: h(DkAgAv, { a: sel.agent, size: 'sm' }), title: dkAgName(sel.agent), sub: me ? tr('这台电脑 · 直接和它说话，改文件这类操作会先问你') : (m ? dkPcName(m) : tr('电脑')) + tr(' · 经中继，端到端加密'), right: right() })
  }
  if (sel.kind === 'files') return h(DkPhoneHead)
  if (sel.kind === 'life') return h(DkHead, { av: h(DkGAgAv, { a: { phone: true, mine: true, agent: 'life', name: pcShoName || tr('助理') } }), title: pcShoName || tr('助理'), sub: tr('你的助理'), right: [h(DkModelChip, { key: 'm', lane: 'life' }), h(DkBtn, { key: 'go', kind: 'ghost', sm: true, icon: 'bot', onClick: () => dkGo('yusho-sho') }, '她的主页')] })
  return h(DkHead, { av: h(DkShoAv, { size: 'sm' }), title: workName(), sub: '交代一件事，她会拆开交给合适的 Agent 或电脑', right: right(h(DkModelChip, { key: 'm', lane: 'work' })) })
}
// 页头里的模型小标签：“DeepSeek V4 Flash · 官方 ›”，点了去设置 › 模型
// 页头的模型：在原地选（sho.js 的 DkModelPick），不跳设置
const DkModelChip = ({ lane }) => h(DkModelPick, { lane, who: lane === 'work' ? workName() : null })

// 中间：用手机里的聊天页（消息 + 输入框），它自己的页头藏掉，用上面电脑版的页头
function DkChatBody({ sel, onPane, onSel }) {
  const push = (p) => {
    if (!p) return
    if (p.kind === 'groupinfo' || p.kind === 'contact') return onPane()
    if (p.kind === 'friend') return onSel({ kind: 'friend', pk: p.pk })
    if (p.kind === 'group') return onSel({ kind: 'group', gid: p.gid })
    if (p.kind === 'agentchat') return onSel({ kind: 'agent', to: p.to, agent: p.agent })
    dkGo('yusho-circle', { page: p })
  }
  const pop = () => {}
  // 群里别人叫你的 Agent、等你批：卡片直接出现在这个群的聊天里（v6），批完就收起；“需要你”里也有同一张
  const { net } = useStore()
  const asks = sel.kind === 'group' ? (net?.groupAsks ?? []).filter((q) => q.gid === sel.gid) : []
  const tail = asks.length ? asks.map((q) => h('div', { key: q.id, className: 'dk-inchat' }, h(DkGroupAsk, { q }))) : null
  const body = sel.kind === 'files' ? null : sel.kind === 'group' ? h(GroupPage, { key: sel.gid, gid: sel.gid, pop, push, tail })
    : sel.kind === 'friend' ? h(FriendPage, { key: sel.pk, pk: sel.pk, pop, push })
    : sel.kind === 'agent' ? h(AgentChatPage, { key: sel.to + sel.agent, to: sel.to, agent: sel.agent, pop, push })
    : sel.kind === 'life' ? h(AssistantPage, { key: 'life', lane: 'life', pop, push })
    : h(AssistantPage, { key: 'work', lane: 'work', pop, push })
  const box = useRef(null)
  useEffect(() => dkTintAvs(box.current), [])
  // dk-chat-<kind>：同一套消息组件，工作秘书（一对一和 Agent 说话）和好友 / 群（IM）在 chat.css 里分开排
  if (sel.kind === 'files') return h(DkPhonePage) // 我的手机：自己一页（hooks 都在上面调过了，这里再分开，不然切过来 hooks 数目对不上）
  return h('div', { ref: box, className: 'dk-chat dk-chat-' + sel.kind, onKeyDownCapture: dkMentionKeys, onMouseOverCapture: dkMentionHover }, body)
}

// 消息里没有照片的人：手机组件只画“首字 + 统一浅蓝”，和左边列表（DkAv：首字 + 按名字算的颜色）对不上。
// 电脑版在这里给它们补上同一套颜色（按首字算，DkAv 也按首字算），同一个人在列表、页头、消息、@ 候选里长得一样
function dkTintAvs(root) {
  if (!root) return
  const paint = () => root.querySelectorAll('.av:not(.img):not(.sho):not(.grp)').forEach((el) => {
    const ch = el.textContent.trim()
    if (!ch || el.dataset.tint === ch) return
    el.dataset.tint = ch; el.style.background = dkHue(ch); el.style.color = '#fff'
  })
  paint()
  const mo = new MutationObserver(paint)
  mo.observe(root, { childList: true, subtree: true, characterData: true })
  return () => mo.disconnect()
}

// @ 候选（手机组件，没有键盘操作）：电脑版在外面接住按键。↑↓ 换一行，Enter / Tab 选中，Esc 收起；
// 高亮的那一行加 .kb（React 不管这个类名，重画时不会被冲掉）
function dkMentionRows(root) {
  const box = root.querySelector('.composerwrap > .mentions:not(.dk-off)')
  return box ? [...box.querySelectorAll('.mrow')] : []
}
function dkMentionMark(rows, i) {
  rows.forEach((r, k) => { r.classList.toggle('kb', k === i); r.setAttribute('aria-selected', k === i ? 'true' : 'false') })
  rows[i]?.scrollIntoView({ block: 'nearest' })
}
function dkMentionKeys(e) {
  if (e.target.tagName !== 'TEXTAREA') return
  const root = e.currentTarget, rows = dkMentionRows(root)
  // 打字以后（候选会变）：保证总有一行是高亮的，默认第一行，Enter 直接选它
  if (!rows.length) { requestAnimationFrame(() => { const r = dkMentionRows(root); if (r.length && !r.some((x) => x.classList.contains('kb'))) dkMentionMark(r, 0) }); return }
  const cur = Math.max(0, rows.findIndex((r) => r.classList.contains('kb')))
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); dkMentionMark(rows, (cur + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length); return }
  if ((e.key === 'Enter' && !e.shiftKey && !e.isComposing) || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); rows[cur].click(); return }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); root.querySelector('.composerwrap > .mentions')?.classList.add('dk-off'); return }
  requestAnimationFrame(() => { const r = dkMentionRows(root); if (r.length && !r.some((x) => x.classList.contains('kb'))) dkMentionMark(r, 0) })
}
function dkMentionHover(e) {
  const row = e.target.closest?.('.mentions .mrow'); if (!row || row.classList.contains('kb')) return
  const rows = dkMentionRows(e.currentTarget); dkMentionMark(rows, rows.indexOf(row))
}

// 群里的 Agent 头像（右栏、页头这些电脑版自己画的地方）：和群聊消息里的一致——
// 我的工作秘书 = 工作秘书的头像（和“工作秘书”对话页头一样），我的助理 = 她的形象，别人手机上的 = 名字首字，电脑上的 = Agent 图
function DkGAgAv({ a, size = 'sm' }) {
  const comp = useCompanion()
  if (!a) return h(DkAv, { name: '?', size })
  if (!a.phone) return h(DkAgAv, { a: a.agent, size })
  if (!a.mine) return h(DkAv, { name: a.name, size, agent: true })
  if (a.agent === 'work') return h(DkShoAv, { size })
  // 助理：和新任务页的形象（pc.js PcHeroMark）、手机会话列表同一个来源——先用改过的头像，再用自己换的形象图，最后 Sho 酱头像。
  // 自己换的形象多是全身立绘，cover 居中会把头裁掉：top = 从上往下取（chat.css .dk-av.top）
  const al = store.net?.aliases?.life, own = al?.avatar ? blobUrl('/api/alias-avatar?key=life', al.avatar) : customAvatar(comp?.hasAvatar)
  return h(DkAv, { name: a.name, src: own ?? shoImg('avatar'), size, agent: true, top: !!own && !al?.avatar })
}
// 群里的 Agent 是不是我带进来的：内核按 by === 我 的公钥算 mine；老记录没有 by（或是我另一台设备带进来的）时，
// 手机上的工作秘书 / 助理按 to（跑在谁那儿）认——to 是我，就是我的。认错了会画成别人的首字头像
const dkMineAg = (a, myPk) => !!a && (a.mine || (!!a.phone && !!myPk && (a.by === myPk || a.to === myPk)))

// ── 右栏：群资料（v6 §5c）
const DK_VIS = [['private', 'lock', '不公开', '只有被拉进来的人知道它，按群号也搜不到。扫你给的二维码还能申请'], ['number', 'search', '搜群号能找到', '把群号告诉谁，谁就能搜到、申请加入；“发现”里不出现'], ['public', 'globe', '在“发现”里公开', '谁都能在“发现”里看到。只公开名字、简介、头像、人数，聊天内容看不到']]
const DK_POLS = [['me', '只有我'], ['ask', '群里的人叫，先问我'], ['members', '群里的人都能叫']]
function DkGroupPane({ gid, onClose, onMore }) {
  const { net } = useStore(), g0 = (net?.social?.groups ?? []).find((x) => x.gid === gid)
  const [d, setD] = useState(null), [tab, setTab] = useState('info'), [arm, setArm] = useState(false), [busy, setBusy] = useState(false)
  const load = () => api('GET', '/api/social/group?gid=' + gid).then(setD).catch(() => {})
  useEffect(() => { load() }, [gid, g0?.last?.at])
  const act = (fn, ok) => { setBusy(true); fn().then(() => { if (ok) pcToast(ok); load(); poll() }).catch((e) => pcToast(e.message, true)).finally(() => setBusy(false)) }
  const g = d?.group
  const files = (d?.messages ?? []).filter((m) => m.file).slice().reverse()
  const head = h('div', { className: 'dk-ptabs' }, h(DkTabs, { items: [['info', '群资料'], ['files', '文件', files.length]], value: tab, onChange: setTab, label: '群' }), h('span', { className: 'dk-sp' }), h(DkIb, { icon: 'x', tip: '收起  Ctrl+\\', onClick: onClose }))
  if (!g) return [head, h('p', { key: 'l', className: 'dk-hint' }, '读取中…')]
  if (tab === 'files') return [head, h('div', { key: 'f', className: 'dk-pbody' }, files.length ? files.map((m, i) => h(DkKv, { key: i, k: h('span', { className: 'dk-file' }, I('file-text'), m.file.name), v: (m.who ?? '') + ' · ' + dkTime(m.at) })) : h(DkEmpty, { title: '还没有文件', text: '群里发的文件会列在这里' }))]
  const myPk = (g.members ?? []).find((m) => m.me)?.pk ?? store.net?.pk
  const vis = visOfG(g), mine = (g.agents ?? []).filter((a) => a.mine)
  const setPol = (a, policy) => act(() => api('POST', '/api/social/group-agents', { gid, agents: mine.map((x) => (x.key === a.key ? { ...x, policy } : x)) }), a.name + dkC() + tr(DK_POLS.find(([k]) => k === policy)?.[1] ?? ''))
  return [head, h('div', { key: 'b', className: 'dk-pbody' },
    h('div', { className: 'dk-hero' }, h(DkGroupAv, { g: g0 ?? g, size: 'lg' }), h('h3', null, g.name), h('p', null, (g.members?.length ?? 0) + tr(' 人 · ') + (g.agents?.length ?? 0) + tr(' 个 Agent'))),
    h(DkGroupJobs, { key: g.gid, g, msgs: d?.messages ?? [] }),
    h(DkSec, { title: '群号和公开范围' },
      g.number ? h(DkKv, { k: '群号', v: h('span', { className: 'dk-mono' }, g.number) }, h(DkBtn, { kind: 'ghost', sm: true, onClick: async () => { if (await copyText(g.number)) pcToast('群号复制好了：' + g.number) } }, '复制')) : null,
      h('div', { className: 'dk-opts', role: 'radiogroup', 'aria-label': tr('公开范围') }, DK_VIS.map(([k, , t, s]) => h('button', { key: k, role: 'radio', 'aria-checked': vis === k, className: 'dk-opt' + (vis === k ? ' on' : ''), disabled: !g.owner || busy, onClick: () => vis !== k && act(() => api('POST', '/api/social/group-info', { gid, vis: k }), VIS_DONE[k]) }, h('span', { className: 'dk-rd' }), h('span', null, h('b', null, t), h('small', null, s))))),
      !g.owner ? h('p', { className: 'dk-hint' }, '只有群主能改') : null,
      vis !== 'private' && mine.some((a) => !a.phone) ? h('div', { className: 'dk-pad' }, h(DkNote, { tone: 'need' }, '公开的群里可能有不认识的人：你电脑上的 Agent 被别人叫时，一律先问你。')) : null),
    h(DkSec, { title: tr('成员 · ') + ((g.members?.length ?? 0) + (g.agents?.length ?? 0)), right: g.owner || g.role === 'admin' ? h('button', { onClick: onMore }, tr('邀请')) : null },
      // Agent 在前：只有几个，而且有“谁能叫它”要改；人可能很多，放后面，超过 12 个折起来
      (g.agents ?? []).map((a) => h('div', { key: a.key, className: 'dk-row compact' }, h('span', { className: 'dk-row-av' }, h(DkGAgAv, { a: a.mine ? a : { ...a, mine: dkMineAg(a, myPk) }, size: 'sm' })), // 只影响头像；“谁能叫它”还按内核的 mine h('span', { className: 'dk-row-tx' }, h('span', { className: 'dk-t1' }, h('b', null, a.name), a.mine ? h(DkTag, { tone: 'ag' }, '我的 Agent') : null), h('span', { className: 'dk-t2' }, h('span', { className: 'dk-t2x' }, (a.mine ? tr('在') + (a.computer || tr('手机')) : (a.byName ?? '') + tr(' 带进来的')) + (a.mine ? tr(' · 谁能叫它') : '')))),
        a.mine ? h('select', { className: 'dk-mini', value: a.policy ?? (a.phone ? 'members' : 'ask'), disabled: busy, onChange: (e) => setPol(a, e.target.value), 'aria-label': a.name + tr('：谁能叫它') }, DK_POLS.map(([k, l]) => h('option', { key: k, value: k }, tr(l)))) : null)),
      h(DkGroupPeople, { key: g.gid, members: g.members ?? [] })),
    g.owner || g.role === 'admin' || (g.agents ?? []).some((a) => a.mine && a.phone && a.agent === 'work') ? h(DkAgentMgr, { gid, g, busy, act, mgr: !!(g.owner || g.role === 'admin') }) : null,
    h(DkSec, null,
      h(DkSwRow, { k: '免打扰', checked: !!g0?.muted, onChange: (v) => act(() => api('POST', '/api/social/flags', { kind: 'group', id: gid, muted: v })) }),
      h(DkSwRow, { k: '置顶', checked: !!g0?.pinned, onChange: (v) => act(() => api('POST', '/api/social/flags', { kind: 'group', id: gid, pinned: v })) })),
    h(DkSec, null, h(DkKv, { k: '群公告、管理员、群昵称、二维码…', onClick: onMore })),
    h(DkSec, null, h(DkKv, { k: arm ? '再点一次退出' : '退出群', danger: true, onClick: () => { if (!arm) return setArm(true); act(() => api('POST', '/api/social/group-leave', { gid }), '退出了群') } })))]
}

// 群成员里的“人”：大群一次画几百行又慢又没法找。先列 12 个，下面一行“显示全部 N 人”；超过 12 个时上面有搜索框（按名字找，搜的时候不折叠）
const DK_PEOPLE_MAX = 12
function DkGroupPeople({ members }) {
  const [all, setAll] = useState(false), [q, setQ] = useState('')
  const n = members.length, k = q.trim().toLowerCase()
  const hit = k ? members.filter((m) => String(m.name ?? '').toLowerCase().includes(k)) : members
  const shown = k || all ? hit : hit.slice(0, DK_PEOPLE_MAX)
  const myAv = useStore().net?.social?.me?.avatar ?? null // 我自己：用“我的资料”里的头像（和聊天里我的消息 MyAv 同一个），群成员表里的那份可能是旧的、空的
  const row = (m) => h(DkRow, { key: m.pk, compact: true, av: h(DkAv, { name: m.name, sha: (m.me ? myAv : null) ?? m.avatar?.sha ?? (typeof m.avatar === 'string' ? m.avatar : null), size: 'sm' }), title: m.me ? m.name + tr('（我）') : m.name, tags: m.owner ? h(DkTag, null, '群主') : m.admin ? h(DkTag, null, '管理员') : null, sub: m.agent ? tr('有自己的 Agent：') + m.agent : null })
  return [
    n > DK_PEOPLE_MAX ? h('div', { key: 's', className: 'dk-psearch' }, h(DkSearch, { ph: '搜成员', value: q, onChange: setQ })) : null,
    ...shown.map(row),
    k && !hit.length ? h('p', { key: 'e', className: 'dk-hint' }, '没有叫这个名字的人') : null,
    !k && n > DK_PEOPLE_MAX ? h('button', { key: 'm', className: 'dk-kv click dk-pmore', onClick: () => setAll(!all), 'aria-expanded': all }, h('span', { className: 'dk-k grow' }, all ? tr('收起') : tr('显示全部 ') + n + tr(' 人')), I(all ? 'chevron-up' : 'chevron-down')) : null]
}

// 群资料：工作秘书帮忙管群（手机版在群资料的同名卡片里）。开了以后再选“怎么叫它”：
// 只在被 @ 时（默认，不额外花钱）/ 主动看群消息（内核每条新消息都让它看，最多每 2 分钟一次）。存在 group.agentMgr.mode
const DK_AMODE = [['mention', '只在被 @ 时'], ['active', '主动看群消息']]
function DkAgentMgr({ gid, g, busy, act, mgr = true }) {
  const m = g.agentMgr ?? {}, on = !!m.on, mode = m.mode === 'active' ? 'active' : 'mention', name = workName(), en = UI_LANG === 'en'
  const save = (b, ok) => act(() => api('POST', '/api/social/group-agentmgr', { gid, on, auto: !!m.auto, mode, ...b }), ok)
  const inGroup = (g.agents ?? []).some((a) => a.mine && a.phone && a.agent === 'work')
  // 怎么叫它：只要我的工作秘书在群里就能选（和管不管群无关）
  const modeEl = inGroup ? h('div', { className: 'dk-amode' },
      h('span', { className: 'dk-amode-k', id: 'dk-amode-' + gid }, tr('它在群里怎么说话')),
      h('div', { className: 'dk-seg', role: 'radiogroup', 'aria-labelledby': 'dk-amode-' + gid }, DK_AMODE.map(([k, l]) => h('button', { key: k, role: 'radio', 'aria-checked': mode === k, className: mode === k ? 'on' : '', disabled: busy, onClick: () => mode !== k && act(() => api('POST', '/api/social/group-agentmgr', { gid, mode: k }), tr('改好了：') + tr(l)) }, tr(l)))),
      h('p', { className: 'dk-amode-hint' }, mode === 'active' ? tr('没人 @ 它也会隔一会儿看一眼群聊：有人等你回话、有问题它能答，才开口；看到约定、截止时间会记下来。最多每 2 分钟看一次') : tr('只有群里有人 @ 它才回答，不额外花钱'))) : null
  if (!inGroup && !mgr) return null
  return h(DkSec, { title: inGroup ? tr(name) + tr('在群里') : tr(name) + tr('帮忙管群'), cls: 'dk-amgr' },
    modeEl,
    !mgr ? null : h(DkSwRow, { k: en ? 'Let ' + tr(name) + ' manage the group' : '让' + name + '管群', small: tr('你或管理员在群里 @ 它，就能让它撤回某条消息、发公告。它不会自己决定撤回谁'), checked: on, disabled: busy,
      onChange: (v) => save({ on: v, auto: v && !!m.auto }, v ? tr('开了：在群里 @ 它说要做什么') : tr('关了')) }),
    // （“怎么叫它”挪到上面了：不用先开管群）
    on ? h(DkSwRow, { k: '自动巡查', small: tr('只管违规：每条新消息过一遍，明显是广告、辱骂、色情、诈骗、刷屏就撤回并说一声，不聊天、不记事。会多用一些模型额度；拿不准的不撤'), checked: !!m.auto, disabled: busy, onChange: (v) => save({ auto: v }, v ? tr('自动巡查开了') : tr('自动巡查关了')) }) : null,
    on && !inGroup ? h('div', { className: 'dk-pad' }, h(DkNote, { tone: 'need' }, en ? 'Bring ' + tr(name) + ' into the group first (group settings below), then you can @ it.' : '还要把' + name + '带进群（在下面的群设置里）才能 @ 它。')) : null)
}

// ── 右栏：好友资料（v6 §6d），会话和圈子都用
function DkFriendPane({ pk, onClose, onChat }) {
  const { net } = useStore(), f = dkFriend(pk)
  const [busy, setBusy] = useState(false), [arm, setArm] = useState(''), [edit, setEdit] = useState(null), [moms, setMoms] = useState([])
  useEffect(() => { api('GET', '/api/social/moments').then((j) => setMoms((j.items ?? []).filter((m) => m.author?.pk === pk).slice(0, 3))).catch(() => {}) }, [pk])
  if (!f) return [h('div', { key: 'h', className: 'dk-ptabs' }, h('span', { className: 'dk-sp' }), h(DkIb, { icon: 'x', tip: '收起', onClick: onClose })), h(DkEmpty, { key: 'e', title: '不是好友了' })]
  const act = (fn, ok) => { setBusy(true); fn().then(() => { if (ok) pcToast(ok); poll() }).catch((e) => pcToast(e.message, true)).finally(() => setBusy(false)) }
  const flag = (b, ok) => act(() => api('POST', '/api/social/flags', { kind: 'friend', id: pk, ...b }), ok)
  const groups = (net?.social?.groups ?? []).filter((g) => (g.faces ?? []).includes(dkFname(f)) || (g.memberPks ?? []).includes(pk))
  return [h('div', { key: 'h', className: 'dk-ptabs' }, h(DkTabs, { items: [['info', '资料']], value: 'info', onChange: () => {} }), h('span', { className: 'dk-sp' }), h(DkIb, { icon: 'x', tip: '收起  Ctrl+\\', onClick: onClose })),
    h('div', { key: 'b', className: 'dk-pbody' },
      h('div', { className: 'dk-hero' }, h(DkAv, { name: dkFname(f), sha: f.avatar, size: 'lg' }), h('h3', null, dkFname(f), f.starred ? h('span', { className: 'dk-star' }, I('star')) : null), h('p', null, tr('鱼Sho号 ') + (f.number ?? '—')), h('p', { className: 'dk-sign' }, '“' + (f.sig || tr('这个人很懒')) + '”'),
        h('div', { className: 'dk-acts' },
          onChat ? h('button', { onClick: onChat }, I('message-circle'), tr('发消息')) : null,
          h('button', { className: f.starred ? 'on' : '', disabled: busy, onClick: () => flag({ starred: !f.starred }, f.starred ? '取消了星标' : '加了星标') }, I('star'), tr(f.starred ? '已星标' : '星标')),
          f.agent ? h('button', { onClick: () => dkGo('yusho-circle', { page: { kind: 'fagent', pk } }) }, I('bot'), tr('TA 的 Agent')) : null)),
      h(DkPeerCheck, { f }),
      h(DkSec, { title: '资料' },
        edit != null ? h('div', { className: 'dk-kv' }, h('span', { className: 'dk-k' }, '备注'), h('input', { className: 'dk-in', autoFocus: true, value: edit, maxLength: 32, onChange: (e) => setEdit(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') { act(() => api('POST', '/api/social/remark', { pk, remark: edit }), '备注改好了'); setEdit(null) } else if (e.key === 'Escape') setEdit(null) } }), h(DkBtn, { sm: true, kind: 'pri', onClick: () => { act(() => api('POST', '/api/social/remark', { pk, remark: edit }), '备注改好了'); setEdit(null) } }, '存'))
          : h(DkKv, { k: '备注', v: f.remark || tr('没写') }, h(DkBtn, { sm: true, kind: 'ghost', onClick: () => setEdit(f.remark ?? '') }, '改')),
        h(DkKv, { k: '标签', v: (f.tags ?? []).length ? f.tags.join(dkL()) : tr('没有') }),
        h(DkKv, { k: '成为好友', v: f.added ? new Date(f.added).toLocaleDateString(UI_LANG === 'en' ? 'en' : 'zh-CN') : '—' })),
      f.agent ? h(DkSec, { title: 'TA 的 Agent' }, h(DkKv, { k: f.agent.name, small: tr('只能在共同的群里叫，要 TA 同意') })) : null,
      h(DkSec, { title: 'TA 的动态', right: h('button', { onClick: () => dkGo('yusho-circle', { tab: 'feed' }) }, tr('看全部')) }, moms.length ? moms.map((m, i) => h(DkKv, { key: i, k: dkLast(m.text).slice(0, 40) || tr('[图片]'), v: dkTime(m.at) })) : h('p', { className: 'dk-hint' }, '最近没发')),
      groups.length ? h(DkSec, { title: tr('共同的群 · ') + groups.length }, groups.map((g) => h(DkRow, { key: g.gid, compact: true, av: h(DkGroupAv, { g, size: 'sm' }), title: g.name, onClick: () => dkGo('yusho-chat', { kind: 'group', gid: g.gid }) }))) : null,
      h(DkSec, null, h(DkSwRow, { k: '置顶聊天', checked: !!f.pinned, onChange: (v) => flag({ pinned: v }) }), h(DkSwRow, { k: '消息免打扰', checked: !!f.muted, onChange: (v) => flag({ muted: v }) })),
      h(DkSec, null,
        h(DkKv, { k: arm === 'b' ? '再点一次屏蔽' : f.blocked ? '取消屏蔽' : '屏蔽', danger: true, onClick: () => { if (!f.blocked && arm !== 'b') return setArm('b'); setArm(''); flag({ blocked: !f.blocked }, f.blocked ? '取消屏蔽了' : '屏蔽了') } }),
        h(DkKv, { k: arm === 'd' ? '再点一次删除' : '删除好友', danger: true, onClick: () => { if (arm !== 'd') return setArm('d'); act(() => api('POST', '/api/social/remove', { pk }), '删掉了') } })))]
}

// 右栏里打开手机的完整页面（群公告、管理员这些更细的设置），上面一条“返回”
const DkPanePage = ({ title, onBack, children }) => [h('div', { key: 'h', className: 'dk-ptabs' }, h(DkIb, { icon: 'chevron-left', tip: '返回', onClick: onBack }), h('b', { className: 'dk-ptitle' }, title)), h('div', { key: 'b', className: 'dk-pbody legacy' }, children)]

function DkChats() {
  const [sel, setSel] = useDkGo('yusho-chat', { kind: 'work' })
  const [pane, flipPane] = useDkPane('chat', false)
  const [more, setMore] = useState(false)
  useDkPaneKey(flipPane)
  useEffect(() => setMore(false), [JSON.stringify(sel)])
  const paneEl = !pane ? null
    : more && sel.kind === 'group' ? h(DkPanePage, { title: '群设置', onBack: () => setMore(false) }, h(GroupInfoPage, { gid: sel.gid, pop: () => setMore(false), push: () => {} }))
    : sel.kind === 'group' ? h(DkGroupPane, { gid: sel.gid, onClose: () => flipPane(false), onMore: () => setMore(true) })
    : sel.kind === 'friend' ? h(DkFriendPane, { pk: sel.pk, onClose: () => flipPane(false) })
    : sel.kind === 'agent' ? h(DkAgentPane, { to: sel.to, agent: sel.agent, onClose: () => flipPane(false) })
    : sel.kind === 'life' || sel.kind === 'files' ? null
    : h(DkWorkPane, { onClose: () => flipPane(false) })
  return h(DkRoot, null, h(DkSplit, {
    list: h(DkChatList, { sel, onSel: setSel }),
    main: [h(DkChatHead, { key: 'h', sel, pane, flipPane }), h(DkChatBody, { key: 'b', sel, onSel: setSel, onPane: () => flipPane(true) })],
    pane: paneEl }))
}
// 右栏：工作秘书交代的活（进行中的计划、电脑上的活）
function DkWorkPane({ onClose }) {
  const { net, pcDsh } = useStore(), v = useDkSessions()
  const [tab, setTab] = useState('jobs')
  const [conn, setConn] = useState(null)
  useEffect(() => { api('GET', '/api/pc/connector').then(setConn).catch(() => {}) }, [])
  const plans = (net?.plans ?? []).filter((p) => p.status === 'running' && !p.stopped)
  const all = (net?.tasks ?? []).slice().reverse(), live = all.filter((t) => !t.settled).slice(0, 10), done = all.filter((t) => t.settled).slice(0, 6)
  // 这台电脑上她开的 DSH 任务（手机派来的、她交出去的）：在跑的
  const ts = (s) => (typeof s.updatedAt === 'number' ? s.updatedAt : Date.parse(s.updatedAt ?? 0) || 0)
  const dsh = (v?.ids ?? []).map((i) => v.byId[i]).filter((s) => s && !s.blank && !s.parentId && (s.running || (pcDsh ?? []).some((x) => x.sessionId === s.id))).sort((a, b) => ts(b) - ts(a)).slice(0, 8)
  const tag = (t) => (liveAsk(t) ? h(DkTag, { tone: 'need' }, '等你批') : t.settled ? h(DkTag, { tone: t.status === 'done' ? 'ok' : 'dim' }, t.status === 'done' ? '做完了' : '没做成') : h(DkTag, { tone: 'run' }, '在做'))
  const openTask = (t) => dkGo('yusho-chat', { kind: 'agent', to: t.to, agent: t.agent })
  const jobs = [
    h(DkSec, { key: 'l', title: '进行中' }, plans.length || live.length || dsh.length ? [
      ...plans.map((p) => h(DkKv, { key: p.id, wide: true, k: h('span', { className: 'dk-file' }, I('list-checks'), h('span', null, h('b', null, p.title), h('small', null, tr('计划 · 完成 ') + p.jobs.filter((j) => j.task?.status === 'done').length + '/' + p.jobs.length))) })),
      ...live.map((t) => h(DkKv, { key: t.id, wide: true, onClick: () => openTask(t), k: h('span', { className: 'dk-file' }, h(DkAgAv, { a: t.agent, size: 'xs' }), h('span', null, h('b', null, t.title), h('small', null, dkAgName(t.agent) + ' · ' + (t.computer ?? '')))) }, tag(t))),
      ...dsh.map((s) => h(DkKv, { key: s.id, wide: true, onClick: () => pcOpenSession(s.id), k: h('span', { className: 'dk-file' }, I('laptop'), h('span', null, h('b', null, s.displayTitle || s.title || tr('（没有标题）')), h('small', null, tr('这台电脑的 DSH')))) }, (pcDsh ?? []).some((x) => x.sessionId === s.id) ? h(DkTag, { tone: 'need' }, '等你') : h(DkTag, { tone: 'run' }, '在做')))]
      : h('p', { className: 'dk-hint' }, '现在没有在做的活')),
    done.length ? h(DkSec, { key: 'd', title: '刚做完' }, done.map((t) => h(DkKv, { key: t.id, wide: true, onClick: () => openTask(t), k: h('span', { className: 'dk-file' }, h(DkAgAv, { a: t.agent, size: 'xs' }), h('span', null, h('b', null, t.title), h('small', null, dkAgName(t.agent) + ' · ' + dkTime(t.endAt ?? t.updated ?? t.at)))) }, tag(t)))) : null]
  // 接力：她能把活交给谁（这台电脑上的、连着的电脑上的），在线不在线；在对话里 @ 它就交过去
  const others = dkLiveOthers(net)
  const relay = [
    h(DkSec, { key: 'me', title: '这台电脑' }, ['dsh', 'codex', 'claude'].map((a) => h(DkKv, { key: a, wide: true, k: h('span', { className: 'dk-file' }, h(DkAgAv, { a, size: 'xs' }), h('span', null, h('b', null, dkAgName(a)), h('small', null, a === 'dsh' ? tr('自己做：读写文件、跑命令、上网') : conn?.agents?.includes(a) ? tr('装了 · 一次性的活交给它') : tr('没装')))) }, h(DkTag, { tone: a === 'dsh' || conn?.agents?.includes(a) ? 'ok' : 'dim' }, a === 'dsh' || conn?.agents?.includes(a) ? '能用' : '不能用')))),
    others.length ? h(DkSec, { key: 'o', title: '连着的电脑' }, others.flatMap((m) => m.agents.map((a) => h(DkKv, { key: m.pk + a, wide: true, k: h('span', { className: 'dk-file' }, h(DkAgAv, { a, size: 'xs' }), h('span', null, h('b', null, dkAgName(a) + ' · ' + m.name), h('small', null, m.lastSeen ? tr('最近在线 ') + ago(m.lastSeen) : ''))) }, h(DkTag, { tone: Date.now() - (m.lastSeen ?? 0) < 600_000 ? 'ok' : 'dim' }, Date.now() - (m.lastSeen ?? 0) < 600_000 ? '在线' : '不在线'))))) : null,
    h(DkNote, { key: 'n', tone: 'plain' }, '在对话里说“交给 Codex”“在公司台式机上做”，或者 @ 它，她就交过去；做完结果回到这里。')]
  return [h('div', { key: 'h', className: 'dk-ptabs' }, h(DkTabs, { items: [['jobs', '交代的活'], ['relay', '接力']], value: tab, onChange: setTab }), h('span', { className: 'dk-sp' }), h(DkIb, { icon: 'x', tip: '收起  Ctrl+\\', onClick: onClose })),
    h('div', { key: 'b', className: 'dk-pbody' }, tab === 'jobs' ? jobs : relay)]
}
// 右栏：电脑上的 Agent 资料（圈子里也用）
function DkAgentPane({ to, agent, onClose }) {
  return [h('div', { key: 'h', className: 'dk-ptabs' }, h(DkTabs, { items: [['info', '资料']], value: 'info', onChange: () => {} }), h('span', { className: 'dk-sp' }), h(DkIb, { icon: 'x', tip: '收起  Ctrl+\\', onClick: onClose })), h('div', { key: 'b', className: 'dk-pbody' }, h(DkAgentCard, { to, agent, compact: true }))]
}


// ── 好友 / 群的右键菜单（会话列表、圈子都用）。星标比置顶高一级：星标 = 重要的人，放在圈子最上面的“星标”里、到处带星；置顶 = 只在这一个列表里排最前
function dkFlag(kind, id, b, ok) { return api('POST', '/api/social/flags', { kind, id, ...b }).then(() => { poll(); if (ok) pcToast(tr(ok)) }).catch((e) => pcToast(e.message, true)) }
async function dkClearChat(kind, id) { if (await dkConfirm(trx(kind === 'group' ? '清空这个群的聊天记录？只删这台电脑上的。' : '清空和这个好友的聊天记录？只删这台电脑上的。'))) api('POST', '/api/social/clear-chat', { kind, id }).then(() => { poll(); pcToast(tr('清空了')) }).catch((e) => pcToast(e.message, true)) }
function dkRowMenu(kind, id, where) {
  const S = store.net?.social
  if (kind === 'friend') {
    const f = (S?.friends ?? []).find((x) => x.pk === id); if (!f) return []
    return [{ label: '发消息', icon: 'message-circle', go: () => dkGo('yusho-chat', { kind: 'friend', pk: id }) },
      '-',
      { label: f.pinned ? '取消置顶' : where === 'circle' ? '在好友里置顶' : '置顶', icon: 'pin', go: () => dkFlag('friend', id, { pinned: !f.pinned }) },
      { label: f.starred ? '取消星标' : '设为星标（放到圈子最上面）', icon: 'star', go: () => dkFlag('friend', id, { starred: !f.starred }) },
      { label: f.muted ? '取消免打扰' : '免打扰', icon: f.muted ? 'bell' : 'bell-off', go: () => dkFlag('friend', id, { muted: !f.muted }) },
      where === 'chat' ? { label: '从会话列表拿掉', icon: 'eye-off', go: () => dkFlag('friend', id, { hidden: true }, '拿掉了：来新消息会回来') } : null,
      '-',
      ...[...new Set([...DK_TAGS0, ...(S?.friends ?? []).flatMap((x) => x.tags ?? [])])].slice(0, 8).map((t) => { const has = (f.tags ?? []).includes(t); return { label: (has ? '✓ ' : '') + tr('标签：') + t, icon: 'tag', go: () => dkFlag('friend', id, { tags: has ? (f.tags ?? []).filter((x) => x !== t) : [...(f.tags ?? []), t] }) } }),
      { label: '新标签…', icon: 'tag', go: async () => { const t = ((await dkPrompt(trx('新标签（最多 12 个字）'))) ?? '').trim().slice(0, 12); if (t) dkFlag('friend', id, { tags: [...new Set([...(f.tags ?? []), t])] }) } },
      '-',
      { label: f.blocked ? '取消屏蔽' : '屏蔽', icon: 'ban', danger: !f.blocked, go: async () => { if (f.blocked || await dkConfirm(trx('屏蔽后收不到 TA 的消息，会话列表里也不显示。'), { danger: true, ok: trx('屏蔽') })) dkFlag('friend', id, { blocked: !f.blocked }) } },
      { label: '清空聊天记录', icon: 'trash-2', danger: true, go: () => dkClearChat('friend', id) },
      { label: '删除好友', icon: 'user-x', danger: true, go: async () => { if (await dkConfirm(trx('删除这个好友？聊天记录也会删掉。'), { danger: true, ok: trx('删除') })) api('POST', '/api/social/remove', { pk: id }).then(() => { poll(); pcToast(tr('删除了')) }).catch((e) => pcToast(e.message, true)) } }]
  }
  const g = (S?.groups ?? []).find((x) => x.gid === id); if (!g) return []
  return [{ label: '打开群聊', icon: 'message-circle', go: () => dkGo('yusho-chat', { kind: 'group', gid: id }) },
    '-',
    { label: g.pinned ? '取消置顶' : where === 'circle' ? '在群里置顶' : '置顶', icon: 'pin', go: () => dkFlag('group', id, { pinned: !g.pinned }) },
    { label: g.muted ? '取消免打扰' : '免打扰', icon: g.muted ? 'bell' : 'bell-off', go: () => dkFlag('group', id, { muted: !g.muted }) },
    where === 'chat' ? { label: '从会话列表拿掉', icon: 'eye-off', go: () => dkFlag('group', id, { hidden: true }, '拿掉了：来新消息会回来') } : null,
    '-',
    { label: '清空聊天记录', icon: 'trash-2', danger: true, go: () => dkClearChat('group', id) },
    { label: '退出群', icon: 'log-out', danger: true, go: async () => { if (await dkConfirm(trx('退出这个群？'), { danger: true, ok: trx('退出') })) api('POST', '/api/social/group-leave', { gid: id }).then(() => { poll(); pcToast(tr('退出了')) }).catch((e) => pcToast(e.message, true)) } }]
}

// 好友资料里的“工作秘书看过”：TA 怎么加进来的（她判断加好友时记的）、看一眼最近的聊天有没有风险、TA 让你做的事能不能做。
// “打开就自动看”在这里开关（默认关：每次看都要调一次模型）
const DK_PEER_K = 'yu-pc-peer-auto', DK_PEER = {}
function DkPeerCheck({ f }) {
  const [r, setR] = useState(DK_PEER[f.pk] ?? null), [busy, setBusy] = useState(false), [auto, setAuto] = useState(() => localStorage.getItem(DK_PEER_K) === '1')
  const [how, setHow] = useState(null)
  useEffect(() => { setR(DK_PEER[f.pk] ?? null); api('GET', '/api/judge').then((j) => setHow((j.log ?? []).find((x) => x.kind === 'friend' && x.who === f.pk && x.decision === 'allow') ?? null)).catch(() => {}) }, [f.pk])
  const look = () => { setBusy(true); api('POST', '/api/judge/peer', { pk: f.pk }).then((x) => { DK_PEER[f.pk] = x; setR(x) }).catch((e) => pcToast(e.message, true)).finally(() => setBusy(false)) }
  useEffect(() => { if (auto && !DK_PEER[f.pk]) look() }, [f.pk, auto])
  const addTags = () => api('POST', '/api/social/flags', { kind: 'friend', id: f.pk, tags: [...new Set([...(f.tags ?? []), ...r.tags])].slice(0, 8) }).then(() => { poll(); pcToast(tr('标签加上了')) }).catch((e) => pcToast(e.message, true))
  const rk = r ? DK_RISK[r.risk] ?? DK_RISK.mid : null
  return h(DkSec, { title: '工作秘书看过' },
    how ? h(DkKv, { k: '怎么加进来的', v: how.reason + (how.remark ? tr(' · 备注“') + how.remark + '”' : '') }) : null,
    r ? [h(DkKv, { key: 'r', k: '风险', v: r.summary }, h(DkTag, { tone: rk[0] }, rk[1])),
      ...r.flags.map((x, i) => h(DkKv, { key: 'f' + i, k: h('span', { className: 'dk-file' }, I('triangle-alert'), x) })),
      ...r.asks.map((x, i) => h(DkKv, { key: 'a' + i, k: h('span', { className: 'dk-file' }, I('list-checks'), x) })),
      r.tags.filter((t) => !(f.tags ?? []).includes(t)).length ? h(DkKv, { key: 't', k: tr('建议标签：') + r.tags.join(dkL()) }, h(DkBtn, { sm: true, kind: 'ghost', onClick: addTags }, '加上')) : null] : null,
    h('div', { className: 'dk-ibf' }, h(DkBtn, { sm: true, kind: r ? 'ghost' : 'pri', icon: 'sparkles', disabled: busy, onClick: look }, busy ? '在看…' : r ? '再看一次' : '看一下有没有风险'), h('span', { className: 'dk-sp' }),
      h('label', { className: 'dk-peerauto' }, h('input', { type: 'checkbox', checked: auto, onChange: (e) => { setAuto(e.target.checked); localStorage.setItem(DK_PEER_K, e.target.checked ? '1' : '0') } }), tr('打开就自动看'))))
}

// 群资料：最近交给 Agent 的活（v6 的“待办”）。从群聊里找：谁 @ 了哪个 Agent、要它做什么；后面它回过话就算做完了
// 群资料里的“待办”（v6 想法：交给群里 Agent 的活、让它记下的事，像一个 ToDo）。
// 从聊天里认：@ 了群里的 Agent 的那句话；话里有“记/备注/待办/提醒/别忘”的算“记下的”，用 Agent 的回复当摘要；其余算“交给它的活”。
// 打勾只记在这台电脑上（键：群 + 那句话的时间）
const DK_NOTE_RE = /记一下|记下|记住|备注|待办|提醒|别忘|todo/i
function DkGroupJobs({ g, msgs }) {
  const ags = (g.agents ?? []).map((a) => a.name).filter(Boolean)
  const tk = 'yu-pc-gtodo:' + g.gid
  const [ok, setOk] = useState(() => { try { return JSON.parse(localStorage.getItem(tk) || '{}') } catch { return {} } })
  if (!ags.length) return null
  const jobs = []
  msgs.forEach((m, i) => {
    if (m.agent || !m.text || m.from === 'system') return
    const who = ags.find((n) => m.text.includes('@' + n)); if (!who) return
    const done = msgs.slice(i + 1).find((x) => x.agent === who)
    const text = m.text.split('@' + who).join('').trim()
    jobs.push({ i, key: String(m.at ?? i), who, note: DK_NOTE_RE.test(text), by: m.mine ? tr('我') : m.who || tr('群里的人'), text: text.slice(0, 80), at: m.at, done: !!done, res: done?.text?.replace(/\s+/g, ' ').slice(0, 120) })
  })
  const tick = (k) => { const n = { ...ok }; if (n[k]) delete n[k]; else n[k] = Date.now(); localStorage.setItem(tk, JSON.stringify(n)); setOk(n) }
  const row = (x) => h(DkKv, { key: x.key, wide: true, k: h('span', { className: 'dk-file dk-todo' + (ok[x.key] ? ' off' : '') },
    h('input', { type: 'checkbox', checked: !!ok[x.key], onChange: () => tick(x.key), 'aria-label': tr('做完了') }),
    h('span', null, h('b', null, x.note && x.res ? x.res : x.text || tr('（没写要做什么）')), h('small', null, x.by + ' → ' + x.who + ' · ' + dkTime(x.at) + (!x.note && x.res ? ' · ' + x.res : '') + (x.note && x.res ? tr(' · 原话：') + x.text : '')))), v: null },
    h(DkTag, { tone: ok[x.key] ? 'dim' : x.done ? 'ok' : 'run' }, ok[x.key] ? '勾掉了' : x.note ? (x.done ? '记下了' : '等它记') : x.done ? '回了' : '在做'))
  const notes = jobs.filter((x) => x.note).slice(-8).reverse(), work = jobs.filter((x) => !x.note).slice(-6).reverse()
  const open = (xs) => xs.filter((x) => !ok[x.key]).length
  return [h(DkSec, { key: 'n', title: tr('记下的事') + (open(notes) ? ' · ' + open(notes) : '') }, notes.length ? notes.map(row) : h('p', { className: 'dk-hint' }, tr('在群里 @') + ags[0] + tr(' 说“记一下……”，它整理好的会放在这里，像待办一样能勾掉。'))),
    h(DkSec, { key: 'w', title: tr('最近交给 Agent 的活') + (open(work) ? ' · ' + open(work) : '') }, work.length ? work.map(row) : h('p', { className: 'dk-hint' }, tr('在群里 @') + ags[0] + tr(' 说要做什么，就会记在这里。')))]
}
