// ── 圈子（第 4 批）：联系人（我的 Agent、好友、群、兴趣圈）、动态（筛选、卡片、详情、发动态页）、发现兴趣圈、拿来用
// 和 app.js 拼在同一个作用域里（yusho-ui/build.mjs 会查重名）

let circleSeg = 'people', feedFilter = 'all', feedHumanOnly = false // feedHumanOnly：电脑版动态页头的“只看真人写的”，叠在好友 / 兴趣圈上
function CircleTab({ push }) {
  const [seg, setSeg] = useState(circleSeg)
  const set = (x) => { circleSeg = x; setSeg(x) }
  const menu = [['square-pen', '发动态', () => push({ kind: 'post' })], ['user-plus', '加好友', () => push({ kind: 'addfriend' })], ['compass', '发现群和兴趣圈', () => push({ kind: 'discover' })], ['users-round', '发起群聊 / 建兴趣圈', () => push({ kind: 'newgroup' })], ['monitor', '接入电脑上的 Agent', () => push({ kind: 'computers' })]]
  const { net } = useStore(), nu = net?.social?.noticesUnread ?? 0, quiet = localStorage.getItem('yu-notice-quiet') === '1'
  const left = h('button', { className: 'ib yuxun', onClick: () => push({ kind: 'notices' }), 'aria-label': '通知' + (nu ? '，' + nu + ' 条没看' : '') }, I('bell'), nu && !quiet ? h('i', { className: 'dot' }, nu > 99 ? '99+' : nu) : null)
  return h('div', { className: 'page' }, h(Top, { title: '圈子', left, right: h(PlusMenu, { items: menu }) }),
    h('div', { className: 'body' },
      h('div', { className: 'seg', role: 'group', 'aria-label': '圈子分类' }, h('button', { 'aria-pressed': seg === 'people', onClick: () => set('people') }, '联系人'), h('button', { 'aria-pressed': seg === 'feed', onClick: () => set('feed') }, '动态'), IS_PC ? h('button', { 'aria-pressed': false, onClick: () => push({ kind: 'discover' }) }, '发现') : null),
      seg === 'people' ? h(PeopleView, { push }) : h(FeedView, { push })))
}
// 联系人：我的 Agent（按电脑分组）、好友、群、兴趣圈
function agentStatus(tasks, to, agent) {
  const xs = tasks.filter((t) => t.to === to && t.agent === agent)
  const run = xs.find((t) => !t.settled), last = xs[0]
  return run ? (run.approval ? '等你批：' : '在做：') + String(run.q ?? run.title).slice(0, 20) : last ? '上次：' + String(last.q ?? last.title).slice(0, 20) + ' · ' + ago(last.endAt ?? last.at) : '空闲 · 点开直接和它说'
}
let peopleTag = '全部'
// 圈子页的长按：置顶（群、兴趣圈各自列表最上面）、隐藏、清空聊天记录；好友是星标、隐藏、清空。存在这部手机上
const CIRF = 'yu-circleflags', AGORD = 'yu-agent-order'
const cirFlags = () => { try { return JSON.parse(localStorage.getItem(CIRF) || '{}') } catch { return {} } }
const setCirFlag = (k, b) => { const all = cirFlags(); all[k] = { ...(all[k] ?? {}), ...b }; localStorage.setItem(CIRF, JSON.stringify(all)); setStore({ cfRev: Date.now() }) }
const agOrder = () => { try { return JSON.parse(localStorage.getItem(AGORD) || '[]') } catch { return [] } }
/** 我的 Agent：一行横着滑；长按进入排序，拖着左右换位置，点“完成”记住 */
// 电脑版（v6）：“我的 Agent”按电脑分组，一行一个，写着它此刻在做什么；点开是和它的对话
function AgentRowsPC({ ms, tasks, push }) {
  return h('div', { className: 'agrows' }, ms.map((m) => h('div', { key: m.pk },
    h('p', { className: 'sec agdev' }, I('laptop'), m.name, m.lastSeen ? h('small', null, ' · 最近在线 ' + ago(m.lastSeen)) : null),
    h('div', { className: 'list' }, m.agents.map((a) => {
      const t = tasks.filter((x) => x.to === m.pk && x.agent === a && !x.settled).at(-1)
      return h(Row, { key: a, av: h(AgentAv, { name: a, size: 36 }), title: AGENT_NAME[agentKey(a)] ?? a, sub: t ? (liveAsk(t) ? '等你批：' : '在做：') + t.title : '空闲 · 点开直接和它说', onClick: () => push({ kind: 'agentchat', to: m.pk, agent: a }) })
    })))))
}
function AgentStrip({ ms, tasks, push }) {
  const all = ms.flatMap((m) => m.agents.map((a) => ({ key: m.pk + '|' + a, m, a })))
  const ord = agOrder(), sorted = [...all].sort((x, y) => { const i = ord.indexOf(x.key), j = ord.indexOf(y.key); return (i < 0 ? 999 : i) - (j < 0 ? 999 : j) })
  const [edit, setEdit] = useState(null), [drag, setDrag] = useState(null), row = useRef(null), lp = useRef(null)
  const list = edit ?? sorted
  const startEdit = () => { navigator.vibrate?.(15); setEdit(sorted) }
  const done = () => { localStorage.setItem(AGORD, JSON.stringify(list.map((x) => x.key))); setEdit(null); setDrag(null) }
  const move = (e) => {
    if (!drag || !edit) return
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-agk]'); const to = el ? edit.findIndex((x) => x.key === el.dataset.agk) : -1
    const from = edit.findIndex((x) => x.key === drag); if (to < 0 || to === from) return
    const nx = [...edit]; const [it] = nx.splice(from, 1); nx.splice(to, 0, it); setEdit(nx); navigator.vibrate?.(5)
  }
  return h('div', { className: 'agstrip' + (edit ? ' sorting' : '') },
    h('div', { className: 'sechead' }, h('p', { className: 'sec' }, '我的 Agent · ' + all.length), edit ? h('button', { className: 'link', onClick: done }, '完成') : all.length > 1 ? h('small', null, '长按头像可以排序') : null),
    h('div', { ref: row, className: 'agrow2', role: 'list', onPointerMove: move, onPointerUp: () => setDrag(null), onPointerCancel: () => setDrag(null), style: edit ? { touchAction: 'none' } : undefined },
      list.map(({ key, m, a }) => { const run = tasks.find((t) => t.to === m.pk && t.agent === a && !t.settled)
        return h('button', { key, 'data-agk': key, role: 'listitem', className: 'agchip' + (drag === key ? ' drag' : ''),
          onPointerDown: (e) => { if (edit) { e.preventDefault(); try { row.current.setPointerCapture(e.pointerId) } catch {} setDrag(key); return } clearTimeout(lp.current); const x0 = e.clientX, y0 = e.clientY; lp.current = setTimeout(startEdit, 500); e.currentTarget.onpointermove = (ev) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) clearTimeout(lp.current) } },
          onPointerUp: () => clearTimeout(lp.current), onPointerLeave: () => clearTimeout(lp.current), onContextMenu: (e) => e.preventDefault(),
          onClick: () => { if (!edit) push({ kind: 'agentchat', to: m.pk, agent: a }) }, 'aria-label': agentName(a) + '，' + m.name + '，' + agentStatus(tasks, m.pk, a) + (edit ? '，拖动换位置' : '') },
          h('span', { className: 'agav' }, h(AgentAv, { name: a, size: 44 }), run ? h('i', { className: 'agdot' + (run.approval ? ' need' : '') }) : null), h('b', null, agentName(a)), ms.length > 1 ? h('small', null, m.name) : null) })))
}
function PeopleView({ push }) {
  const { net } = useStore(), S = net?.social, ms = net?.members ?? [], tasks = net?.tasks ?? []
  const [tag, setTag0] = useState(peopleTag), [q, setQ] = useState(''), setTag = (t) => { peopleTag = t; setTag0(t) }
  const cf = cirFlags(), [menu, setMenu] = useState(null), [showHid, setShowHid] = useState(false), [moreTags, setMoreTags] = useState(false)
  const clear = async (kind, id) => { try { await api('POST', '/api/social/clear-chat', { kind, id }); poll() } catch (e) { alert(e.message) } }
  const allFr = [...(S?.friends ?? [])].sort((a, b) => fname(a).localeCompare(fname(b), 'zh-CN')), all = S?.groups ?? []
  const stars = allFr.filter((f) => f.starred), tags = [...new Set(allFr.flatMap((f) => f.tags ?? []))].sort((a, b) => a.localeCompare(b, 'zh-CN'))
  const ql = q.trim().toLowerCase()
  const hidF = allFr.filter((f) => cf['f:' + f.pk]?.hidden)
  const fr = allFr.filter((f) => (showHid || !cf['f:' + f.pk]?.hidden) && (tag === '全部' || (tag === '★' ? f.starred : (f.tags ?? []).includes(tag))) && (!ql || [fname(f), f.name, f.remark, f.number, f.sig, ...(f.tags ?? [])].some((x) => String(x ?? '').toLowerCase().includes(ql))))
  const pinFirst = (xs) => [...xs].sort((a, b) => (cf['g:' + b.gid]?.pinAt ?? 0) - (cf['g:' + a.gid]?.pinAt ?? 0))
  const hidG = all.filter((g) => cf['g:' + g.gid]?.hidden)
  const gs = pinFirst(all.filter((g) => !g.circle && (showHid || !cf['g:' + g.gid]?.hidden))), cs = pinFirst(all.filter((g) => g.circle && (showHid || !cf['g:' + g.gid]?.hidden)))
  const gMenu = (g) => setMenu({ title: g.name, items: [[cf['g:' + g.gid]?.pinAt ? '取消置顶' : '置顶', () => setCirFlag('g:' + g.gid, { pinAt: cf['g:' + g.gid]?.pinAt ? 0 : Date.now() })], [cf['g:' + g.gid]?.hidden ? '取消隐藏' : '隐藏', () => setCirFlag('g:' + g.gid, { hidden: !cf['g:' + g.gid]?.hidden })], ['删除聊天记录', () => clear('group', g.gid), true, '再点一次：清空这部手机上的群聊记录']] })
  const fMenu = (f) => setMenu({ title: fname(f), items: [[f.starred ? '取消星标' : '星标', () => api('POST', '/api/social/flags', { kind: 'friend', id: f.pk, starred: !f.starred }).then(poll).catch((e) => alert(e.message))], [cf['f:' + f.pk]?.hidden ? '取消隐藏' : '隐藏', () => setCirFlag('f:' + f.pk, { hidden: !cf['f:' + f.pk]?.hidden })], ['删除聊天记录', () => clear('friend', f.pk), true, '再点一次：清空这部手机上和 TA 的聊天记录']] })
  const gRow = (g) => h(LP, { key: g.gid, onLong: () => gMenu(g) }, h(Row, { pinned: !!cf['g:' + g.gid]?.pinAt, av: h(GroupAv, { g }), title: g.name + '（' + g.count + '）', sub: (g.joinReqs ? g.joinReqs + ' 个入圈申请 · ' : '') + (g.circle ? g.circle.category + ' · ' : '') + (g.last ? g.last.from + '：' + (STICKER.test(g.last.text) ? '[贴纸]' : g.last.text) : '新建的'), badge: g.joinReqs || (g.muted ? 0 : g.unread || 0), onClick: () => push({ kind: 'group', gid: g.gid }) }))
  return [
    // 我的 Agent：一排小头像（在做事的带个点），只占一行；横着能滑；点开就是和它的对话
    ms.length ? (IS_PC ? h(AgentRowsPC, { key: 'ags', ms, tasks, push }) : h(AgentStrip, { key: 'ags', ms, tasks, push }))
      : localStorage.getItem('yu-hide-connect') ? null : h(Card, { key: 'noc', title: '连上电脑，你的 Agent 会出现在这里' }, h('button', { className: 'ib cardx', onClick: () => { localStorage.setItem('yu-hide-connect', '1'); setStore({ cfRev: Date.now() }) }, 'aria-label': '不再显示' }, I('x')), h(Hint, null, '电脑上的 Codex、Claude Code、DSH 都能加进来，像好友一样直接和它们说话，也能让 Sho 酱替你派活。'), h(Btn, { onClick: () => push({ kind: 'computers' }) }, '接入电脑上的 Agent')),
    stars.length ? h('div', { key: 'st', className: 'stars', role: 'list', 'aria-label': '星标好友' }, stars.map((f) => h('button', { key: f.pk, role: 'listitem', className: 'star', onClick: () => push({ kind: 'friend', pk: f.pk }), 'aria-label': '和 ' + fname(f) + ' 聊天' }, h(Av, { name: fname(f), sha: f.avatar }), h('small', null, fname(f))))) : null,
    h('div', { key: 'hf', className: 'sechead' }, h('p', { className: 'sec' }, '好友 · ' + allFr.length), allFr.length ? h('small', null, '在好友资料里加星标、贴标签') : null),
    allFr.length > 12 ? h('div', { key: 'fq', className: 'search' }, I('search'), h('input', { className: 'in', type: 'search', value: q, placeholder: '找好友：名字、备注、鱼Sho号、标签', onChange: (e) => setQ(e.target.value), 'aria-label': '找好友' }), q ? h('button', { className: 'ib', onClick: () => setQ(''), 'aria-label': '清空' }, I('x')) : null) : null,
    stars.length || tags.length ? h('div', { key: 'tg', className: 'chips filt', role: 'group', 'aria-label': '按标签看' }, (() => { const xs = ['全部', ...(stars.length ? ['★'] : []), ...tags], cut = moreTags || xs.length <= 9 ? xs : xs.slice(0, 8).concat(xs.slice(8).includes(tag) ? [tag] : []); return [...cut.map((t) => h('button', { key: t, className: 'chip', 'aria-pressed': tag === t, onClick: () => setTag(t) }, t === '★' ? '★ 星标' : t)), xs.length > 9 ? h('button', { key: '__more', className: 'chip more', onClick: () => setMoreTags(!moreTags) }, moreTags ? '收起' : '更多（' + (xs.length - 8) + '）') : null] })()) : null,
    !fr.length && allFr.length ? h(Hint, { key: 'nf' }, q ? '没找到“' + q.trim() + '”。' : '这个标签下还没有人。') : null,
    fr.length ? h('div', { key: 'fr', className: 'list' }, fr.map((f) => h(LP, { key: f.pk, onLong: () => fMenu(f) }, h(Row, { av: h(Av, { name: fname(f), sha: f.avatar }), title: h('span', { className: 'rtitle' }, fname(f), f.starred ? h('i', { className: 'starmark', 'aria-label': '星标' }, '★') : null, ...(f.tags ?? []).slice(0, 2).map((t) => h('i', { key: t, className: 'role' }, t))), sub: f.sig || ((f.remark && f.name ? f.name + ' · ' : '') + '鱼Sho号 ' + (f.number ?? '—')), onClick: () => push({ kind: 'contact', pk: f.pk }) })))) : h(Empty, { key: 'nf', pose: 'idle', title: '还没有朋友', text: '你的鱼Sho号是 ' + (net?.number ?? '—') + '，发给朋友就能互相加。', action: '加好友', onAction: () => push({ kind: 'addfriend' }) }),
    (S?.requests ?? []).length ? h(Card, { key: 'rq', title: '想加你的人（' + S.requests.length + '）' }, S.requests.map((r) => h(RequestRow, { key: r.pk, r }))) : null,
    gs.length ? h('p', { key: 'hg', className: 'sec' }, '群 · ' + gs.length) : null,
    gs.length ? h('div', { key: 'gs', className: 'list' }, gs.map(gRow)) : null,
    cs.length ? h('p', { key: 'hc', className: 'sec' }, '兴趣圈 · ' + cs.length) : null,
    cs.length ? h('div', { key: 'cs', className: 'list' }, cs.map(gRow)) : null,
    hidF.length + hidG.length ? h('button', { key: 'hid', className: 'link showhid', onClick: () => setShowHid(!showHid) }, showHid ? '收起隐藏的' : '显示隐藏的 ' + (hidF.length + hidG.length) + ' 个') : null,
    menu ? onTop(h(ActionSheet, { key: 'menu', title: menu.title, items: menu.items, onClose: () => setMenu(null) })) : null,
  ]
}

// ── 动态
const FILTERS = [['all', '全部'], ['friends', '好友'], ['circles', '兴趣圈'], ['public', '广场'], ['people', '只看真人']] // 广场 = 所有人公开发的；只看真人 = 不看助理（AI）发的
function FeedView({ push }) {
  const { net } = useStore()
  const [mo, setMo] = useState(null), [err, setErr] = useState(''), [flt, setFlt] = useState(feedFilter)
  const load = () => api('GET', '/api/social/moments').then(setMo).catch((e) => setErr(e.message))
  const unread = net?.social?.momentsUnread ?? 0
  const rev = net?.social?.momentsRev
  useEffect(() => { load(); api('POST', '/api/social/moments-seen').catch(() => {}) }, [unread, rev])
  const pick = (k) => { feedFilter = k; setFlt(k) }
  if (flt === 'public') return [h('div', { key: 'f', className: 'chips filt one', role: 'group', 'aria-label': '筛选动态' }, FILTERS.map(([k, l]) => h('button', { key: k, className: 'chip', 'aria-pressed': flt === k, onClick: () => pick(k) }, l))), h(PublicSquare, { key: 'p', push })]
  const items = (mo?.items ?? []).filter((x) => (flt === 'all' || (flt === 'friends' && !x.to.startsWith('circle:')) || (flt === 'circles' && x.to.startsWith('circle:')) || (flt === 'people' && x.by !== 'assistant')) && (!feedHumanOnly || x.by !== 'assistant'))
  return [
    h('div', { key: 'f', className: 'chips filt one', role: 'group', 'aria-label': '筛选动态' }, FILTERS.map(([k, l]) => h('button', { key: k, className: 'chip', 'aria-pressed': flt === k, onClick: () => pick(k) }, l))),
    h(Err, { key: 'e', msg: err }),
    !mo ? h(Hint, { key: 'l' }, '读取中…') : !items.length ? h('div', { key: 'n', className: 'empty' }, I('users', 'big'), h('b', null, flt === 'all' ? '还没有动态' : '这一类还没有动态'), h(Hint, null, flt === 'circles' ? '加入兴趣圈后，圈里的人发的会出现在这里。' : '发第一条吧。好友发的动态也会出现在这里。'))
      : items.map((x) => h(MomentCard, { key: x.id, x, reload: load, push })),
  ]
}
/** 公开广场：所有鱼Sho 用户选“公开”发的动态（中继上的公开帖子）。真昵称、真头像、图片；陌生人的可以举报、不看 TA */
function PublicSquare({ push }) {
  const [pub, setPub] = useState(null), [err, setErr] = useState('')
  const load = () => { setErr(''); api('GET', '/api/social/public-feed').then(setPub).catch((e) => setErr(e.message)) }
  useEffect(() => { load() }, [])
  const report = (x) => api('POST', '/api/social/report', { id: x.id, reason: '公开动态' }).then(() => setPub({ items: pub.items.filter((y) => y.id !== x.id) })).catch((e) => setErr(e.message))
  return [h(Hint, { key: 'h' }, '所有人选“公开”发的动态都在这里，不是好友也看得到。发的时候在“谁能看”里选“公开”。'), h(Err, { key: 'e', msg: err }),
    !pub ? h(Hint, { key: 'l' }, '读取中…') : !pub.items.length ? h('div', { key: 'n', className: 'empty' }, I('globe', 'big'), h('b', null, '还没有公开动态'), h(Hint, null, '发一条“公开”的，就会出现在这里。')) :
      pub.items.map((x) => h('article', { key: x.id, className: 'moment' },
        h('div', { className: 'mhead' }, h(Av, { name: x.name || '鱼', sha: x.avatar }), h('div', { className: 'mwho' }, h('b', null, x.name || '鱼Sho 用户'), h('small', null, ago(x.at) + ' · 公开' + (x.mine ? ' · 我发的' : x.friend ? ' · 好友' : ''))),
          !x.mine ? h('button', { className: 'link', onClick: () => report(x) }, '举报') : null),
        x.text ? h('p', { className: 'mtext' }, x.text) : null,
        x.imgs?.length ? h('div', { className: 'mgrid n' + Math.min(x.imgs.length, 9) }, x.imgs.map((im) => h(MediaImg, { key: im.sha, img: im, cls: 'mimg' }))) : null)),
    h(Btn, { key: 'r', kind: 'link', onClick: load }, '刷新')]
}
const toText = (x) => x.to === 'self' ? '仅自己可见' : x.to === 'public' ? '公开' : x.to?.startsWith('circle:') ? '兴趣圈 · ' + (x.toName ?? '') : '好友'
/** 动态卡：谁、发到哪、谁写的；长文折叠；图、附件、做完的活、做法；赞和评论的摘要（点开看详情） */
function MomentCard({ x, reload, push, full }) {
  const [more, setMore] = useState(false), [err, setErr] = useState(''), [use, setUse] = useState(false)
  const act = async (fn) => { setErr(''); try { await fn(); reload?.() } catch (e) { setErr(e.message) } }
  const long = !full && (x.text?.length ?? 0) > 140
  return h('article', { className: 'moment' },
    h('div', { className: 'mhead' }, h(Av, { name: x.author.name, sha: x.authorAvatar }), h('div', { className: 'mwho' }, h('b', null, x.author.name), h('small', null, ago(x.at) + ' · ' + toText(x) + (x.by === 'assistant' ? ' · Sho 酱帮写的' : ''))),
      !full ? h('button', { className: 'ib', onClick: () => push({ kind: 'moment', id: x.id }), 'aria-label': '看详情' }, I('ellipsis')) : null),
    x.mine && x.modNote ? h('p', { className: 'modnote' }, I('shield-check'), x.modNote) : null,
    x.text ? h('p', { className: 'mtext' + (long && !more ? ' clamp' : '') }, x.text) : null,
    long ? h('button', { className: 'link', onClick: () => setMore(!more) }, more ? '收起' : '全文') : null,
    x.imgs?.length ? h('div', { className: 'mgrid n' + Math.min(x.imgs.length, 9) }, x.imgs.map((im) => h(MediaImg, { key: im.sha, img: im, cls: 'mimg' }))) : null,
    x.file ? h(FileMsg, { f: x.file }) : null,
    x.mine && x.state === 'failed' ? h('div', { className: 'mfail' }, I('circle-alert'), h('span', null, '没发出去（当时连不上）'), h('button', { className: 'link bad', onClick: () => act(() => api('POST', '/api/social/moment-delete', { id: x.id })) }, '删除')) : null,
    x.mine && x.state === 'sending' && Date.now() - x.at > 60000 ? h('div', { className: 'mfail' }, I('clock'), h('span', null, '一直没发出去'), h('button', { className: 'link bad', onClick: () => act(() => api('POST', '/api/social/moment-delete', { id: x.id })) }, '删除')) : null,
    x.work ? h('div', { className: 'workcard' }, h('span', { className: 'rowic' }, I('circle-check')), h('span', { className: 'rowt' }, h('b', null, x.work.title), h('small', null, '做完的活' + (x.work.agent ? ' · ' + agentName(x.work.agent) : '') + (x.work.seconds ? ' · ' + x.work.seconds + ' 秒' : '') + (x.work.files?.length ? ' · 交回 ' + x.work.files.join('、') : '')))) : null,
    x.recipe ? h('div', { className: 'recipe' }, h('span', { className: 'rowic' }, I('list-checks')), h('span', { className: 'rowt' }, h('b', null, '一个做法：' + x.recipe.title), h('small', null, x.recipe.jobs.length + ' 步 · ' + x.recipe.jobs.map((j) => j.title || agentName(j.agent)).join(' → '))), !x.mine ? h(Btn, { kind: 'sec', small: true, onClick: () => setUse(true) }, '拿来用') : null) : null,
    use ? h(RecipeSheet, { r: x.recipe, onClose: () => setUse(false), push }) : null,
    h('div', { className: 'mbar' },
      h('button', { className: 'link' + (x.liked ? ' on' : ''), onClick: () => act(() => api('POST', '/api/social/moment-like', { id: x.id, on: !x.liked })), 'aria-pressed': x.liked }, I('heart'), x.likes.length ? x.likes.length : '赞'),
      h('button', { className: 'link', onClick: () => push({ kind: 'moment', id: x.id, reply: true }) }, I('message-circle'), x.comments.length ? x.comments.length : '评论')),
    !full && (x.likes.length || x.comments.length) ? h('button', { className: 'mfeed', onClick: () => push({ kind: 'moment', id: x.id }) },
      x.likes.length ? h('p', { className: 'mlikes' }, I('heart'), x.likes.join('、')) : null,
      x.comments.slice(-2).map((cm) => h('p', { key: cm.id, className: 'mcmt' }, h('b', null, cm.who + (cm.replyTo ? ' 回复 ' + cm.replyTo : '') + '：'), cm.text)),
      x.comments.length > 2 ? h('small', null, '共 ' + x.comments.length + ' 条评论') : null) : null,
    h(Err, { msg: err }))
}
/** 动态详情：谁赞了、全部评论（回复某人、删自己的）、更多（自己的：改谁能看、删除；别人的：不看 TA、举报） */
function MomentPage({ id, reply, pop, push }) {
  const [mo, setMo] = useState(null), [c, setC] = useState(''), [to, setTo] = useState(null), [err, setErr] = useState(''), [menu, setMenu] = useState(false), [arm, setArm] = useState(null), [msg, setMsg] = useState('')
  const box = useRef(null)
  const load = () => api('GET', '/api/social/moments').then(setMo).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  useEffect(() => { if (reply && mo) box.current?.focus() }, [!!mo])
  const x = mo?.items.find((y) => y.id === id)
  const act = async (fn, after) => { setErr(''); try { await fn(); await load(); poll(); after?.() } catch (e) { setErr(e.message) } }
  if (!mo) return h('div', { className: 'page' }, h(Top, { title: '动态', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, err || '读取中…')))
  if (!x) return h('div', { className: 'page' }, h(Top, { title: '动态', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, msg || '这条动态已经不在了。')))
  const send = () => act(() => api('POST', '/api/social/moment-comment', { id, text: c, replyTo: to?.name }), () => { setC(''); setTo(null) })
  const circles = mo.circles ?? []
  return h('div', { className: 'page' }, h(Top, { title: '动态', onBack: pop, right: h('button', { className: 'ib', onClick: () => setMenu(!menu), 'aria-label': '更多', 'aria-expanded': menu }, I('ellipsis')) }),
    h('div', { className: 'body' },
      menu ? h(Card, null, x.mine ? [
          h('p', { key: 'l', className: 'sec' }, '谁能看（现在：' + toText(x) + '）'),
          h('div', { key: 'c', className: 'chips' }, [['friends', '好友'], ...circles.map((g) => ['circle:' + g.gid, '兴趣圈 · ' + g.name]), ['public', '公开']].map(([k, l]) => h('button', { key: k, className: 'chip', 'aria-pressed': x.to === k, disabled: x.to === k, onClick: () => (arm === k ? act(() => api('POST', '/api/social/moment-move', { id, to: k }), () => { setMsg('改好了：重新发给了新的人'); pop() }) : setArm(k)) }, arm === k ? '确认改成：' + l : l))),
          h(Hint, { key: 'h' }, '改谁能看 = 从原来能看的人那里删掉，再发给新的人（赞和评论会清空）。'),
          h(Btn, { key: 'd', kind: 'link', onClick: () => (arm === 'del' ? act(() => api('POST', '/api/social/moment-delete', { id }), pop) : setArm('del')) }, arm === 'del' ? '确认删除这条动态' : '删除这条动态')]
        : [h(Btn, { key: 'h', kind: 'sec', onClick: () => act(() => api('POST', '/api/social/hide-author', { pk: x.author.pk, on: true }), pop) }, '不看 TA 的动态'), h(Hint, { key: 'hh' }, '只在你手机上生效，TA 不会知道。以后想看了，在 设置 › 圈子 里恢复。'),
          h(Btn, { key: 'r', kind: 'link', onClick: () => (arm === 'rep' ? act(() => api('POST', '/api/social/report', { id, reason: '用户举报' }), pop) : setArm('rep')) }, arm === 'rep' ? '确认举报（会先从你这里藏起来）' : '举报')]) : null,
      h(MomentCard, { x, full: true, reload: load, push }),
      x.likes.length ? h(Card, { title: '赞（' + x.likes.length + '）' }, h('p', { className: 'mlikes' }, I('heart'), x.likes.join('、'))) : null,
      h(Card, { title: '评论（' + x.comments.length + '）' },
        h(Hint, null, x.mine ? '这些评论只有你看得到（各自只发给了你）。' : '你的评论只发给作者，别人看不到。'),
        x.comments.map((cm) => h('div', { key: cm.id, className: 'cmrow' }, h('span', { className: 'rowt' }, h('b', null, cm.who + (cm.replyTo ? ' 回复 ' + cm.replyTo : '')), h('span', null, cm.text), h('small', null, ago(cm.at))),
          !cm.mine && x.mine ? h('button', { className: 'link', onClick: () => { setTo({ name: cm.who }); box.current?.focus() } }, '回复') : null,
          cm.mine || x.mine ? h('button', { className: 'link' + (arm === cm.id ? ' bad' : ''), onClick: () => (arm === cm.id ? act(() => api('POST', '/api/social/moment-uncomment', { id, cid: cm.id })) : setArm(cm.id)) }, arm === cm.id ? '确认删除' : '删除') : null)),
        !x.comments.length ? h(Hint, null, '还没有评论。') : null),
      h(Err, { msg: err })),
    h('div', { className: 'composer' },
      to ? h('button', { className: 'chip', onClick: () => setTo(null), 'aria-label': '不回复' + to.name }, '回复 ' + to.name + ' ×') : null,
      h('textarea', { ref: box, value: c, rows: 1, maxLength: 300, placeholder: x.mine ? '回复…' : '评论（只有作者看得到）', onChange: (e) => setC(e.target.value), 'aria-label': '评论' }),
      h('button', { className: 'send', disabled: !c.trim(), onClick: send, 'aria-label': '发送评论' }, I('arrow-up'))))
}

/** 发动态页：写字、图片 / 附件、带上做完的活（证据可以去掉）、让助理起草、谁能看（公开要再确认一次）；有没发的内容时返回要确认 */
function PostPage({ pop, push }) {
  const { net } = useStore()
  const [text, setText] = useState(''), [pics, setPics] = useState([]), pic = pics[0] ?? null, setPic = (p) => setPics(p ? [p] : []), [file, setFile] = useState(null), [work, setWork] = useState(null), [ev, setEv] = useState(true), [rcp, setRcp] = useState(null)
  const [to, setTo] = useState('friends'), [armPub, setArmPub] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [by, setBy] = useState(null), [pickW, setPickW] = useState(false), [leave, setLeave] = useState(false), [circles, setCircles] = useState([])
  useEffect(() => { api('GET', '/api/social/moments').then((j) => setCircles(j.circles ?? [])).catch(() => {}) }, [])
  const dirty = text.trim() || pics.length || file || work
  const back = () => (dirty && !leave ? setLeave(true) : pop())
  const done = (net?.tasks ?? []).filter((t) => t.status === 'done').slice(-12).reverse()
  const plansDone = (net?.plans ?? []).filter((p) => p.status === 'done').slice(-6).reverse()
  const wk = work ? { ...work, files: ev ? work.files : [] } : null
  const draft = async () => { setBusy(true); setErr(''); try { const j = await api('POST', '/api/draft', { work: wk, text }); setText(j.text); setBy('assistant') } catch (e) { setErr(e.message) } setBusy(false) }
  const post = async () => {
    if (to === 'public' && !armPub) return setArmPub(true)
    setBusy(true); setErr('')
    try {
      const j = await api('POST', '/api/social/moment', { text, to, work: wk, recipe: rcp, by, images: pics.map((p) => ({ data: p.b64, type: p.type })), ...(file ? { file } : {}) })
      poll(); pop()
      if (j.downgraded) alert('这条没有公开，只发给了好友：' + j.downgraded + '。觉得判断错了，可以改改再发。')
      if (j.publicError) alert('发给了 ' + j.sent + ' 个人，但公开那份没发出去：' + j.publicError + '（服务器还没放行公开动态时会这样）')
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const audience = to === 'public' ? '所有人都能看到文字（图片和附件只发给好友）' : to.startsWith('circle:') ? '兴趣圈「' + (circles.find((g) => 'circle:' + g.gid === to)?.name ?? '') + '」里的人能看到' : (net?.social?.friends?.length ?? 0) + ' 个好友能看到'
  return h('div', { className: 'page' }, h(Top, { title: '发动态', onBack: back }),
    h('div', { className: 'body' },
      leave ? h(Card, { need: true }, h(Hint, null, '写的东西还没发，放弃吗？'), h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => setLeave(false) }, '接着写'), h(Btn, { onClick: pop }, '放弃'))) : null,
      h(Card, null,
        h('textarea', { className: 'in compose', rows: 6, value: text, maxLength: 2000, placeholder: '分享点什么…', onChange: (e) => { setText(e.target.value); if (by && !e.target.value) setBy(null) }, 'aria-label': '动态内容' }),
        h('div', { className: 'composeb' }, h('small', null, text.length + ' / 2000' + (by ? ' · Sho 酱起草的，可以改' : '')), h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: draft }, I('sparkles'), text ? '让助理改一改' : '让助理起草')),
        pics.length ? h('div', { className: 'picgrid' }, pics.map((p, i) => h('span', { key: i, className: 'picprev' }, h('img', { src: p.url, alt: '要发的第 ' + (i + 1) + ' 张图' }), h('button', { className: 'ib', onClick: () => setPics(pics.filter((_, j) => j !== i)), 'aria-label': '不要这张图' }, I('x'))))) : null,
        file ? h('div', { className: 'filemsg' }, h('span', { className: 'rowic' }, I('file-text')), h('span', { className: 'rowt' }, h('b', null, file.name), h('small', null, kb(file.size))), h('button', { className: 'ib', onClick: () => setFile(null), 'aria-label': '不要这个附件' }, I('x'))) : null,
        h('div', { className: 'chips' },
          h('button', { className: 'chip', disabled: pics.length >= 9, onClick: async () => { try { const ps = await pickImages(9 - pics.length); if (ps.length) { setPics([...pics, ...ps].slice(0, 9)); setFile(null) } } catch (e) { setErr(e.message) } } }, I('image'), pics.length ? '图片 ' + pics.length + '/9' : '图片'),
          h('button', { className: 'chip', onClick: async () => { try { const f = await pickFile(); if (f) { setFile(f); setPic(null) } } catch (e) { setErr(e.message) } } }, I('file-text'), '附件'),
          h('button', { className: 'chip', 'aria-pressed': !!work, onClick: () => setPickW(!pickW) }, I('circle-check'), work ? '换一件做完的活' : '带上做完的活'))),
      pickW ? h(Card, { title: '选一件做完的活' }, !done.length && !plansDone.length ? h(Hint, null, '还没有做完的活。') : null,
        plansDone.map((p) => h(Row, { key: p.id, icon: 'list-checks', title: p.title, sub: '计划 · ' + p.jobs.length + ' 件 · 可以作为“做法”分享', onClick: () => { const fs2 = p.jobs.flatMap((j) => (j.task?.artifacts ?? []).map((a) => a.name)); setWork({ title: p.title, agent: p.jobs[0]?.agent, seconds: p.startAt && p.endAt ? Math.round((p.endAt - p.startAt) / 1000) : null, files: fs2 }); setRcp({ title: p.title, jobs: p.jobs.map((j) => ({ agent: j.agent, title: j.title, instruction: j.instruction })) }); setPickW(false) } })),
        done.map((t) => h(Row, { key: t.id, av: h(AgentAv, { name: t.agent }), title: t.title, sub: agentName(t.agent) + ' · ' + (t.seconds ?? '?') + ' 秒' + ((t.artifacts ?? []).length ? ' · 交回 ' + t.artifacts.length + ' 个文件' : ''), onClick: () => { setWork({ title: t.title, agent: t.agent, seconds: t.seconds, files: (t.artifacts ?? []).map((a) => a.name) }); setRcp(null); setPickW(false) } }))) : null,
      work ? h(Card, { title: '带上的活' }, h('div', { className: 'workcard' }, h('span', { className: 'rowic' }, I('circle-check')), h('span', { className: 'rowt' }, h('b', null, work.title), h('small', null, agentName(work.agent) + (work.seconds ? ' · ' + work.seconds + ' 秒' : '') + (ev && work.files.length ? ' · 交回 ' + work.files.join('、') : ''))), h('button', { className: 'ib', onClick: () => { setWork(null); setRcp(null) }, 'aria-label': '不带这件活' }, I('x'))),
        work.files.length ? h(Toggle, { label: '带上证据', sub: '交回的文件名（只有名字，文件本身不发）', on: ev, onChange: setEv }) : null,
        rcp ? h(Toggle, { label: '作为“做法”分享', sub: '别人能一键拿去用：交给他们自己的 Agent 照着做（不带你的文件）', on: !!rcp, onChange: (v) => setRcp(v ? rcp : null) }) : null) : null,
      h('p', { className: 'sec' }, '谁能看'),
      h('div', { className: 'chips' }, [['friends', '好友'], ...circles.map((g) => ['circle:' + g.gid, '兴趣圈 · ' + g.name]), ['public', '公开']].map(([k, l]) => h('button', { key: k, className: 'chip', 'aria-pressed': to === k, onClick: () => { setTo(k); setArmPub(false) } }, l))),
      h(Hint, null, audience),
      armPub ? h(Card, { need: true }, h(Hint, null, '公开的文字所有人都能看到，发出去后就算删除，别人也可能已经存下了。确定公开吗？'), h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => { setArmPub(false); setTo('friends') } }, '改成只给好友'), h(Btn, { onClick: post }, '确定公开'))) : null,
      h(Err, { msg: err }),
      armPub ? null : h(Btn, { disabled: busy || !dirty, onClick: post }, busy ? '发送中…' : '发出去')))
}

/** 拿来用：动态里分享的做法。选每一步交给我的哪个 Agent，先试一次（变成计划卡放进工作秘书的对话）或者加到我的助理（变成一个技能） */
function RecipeSheet({ r, onClose, push }) {
  const { net } = useStore(), mine = [...new Set((net?.members ?? []).flatMap((m) => m.agents))]
  const [jobs, setJobs] = useState(() => r.jobs.map((j) => ({ ...j, agent: mine.includes(j.agent) ? j.agent : mine[0] ?? j.agent }))), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('')
  const tryIt = async () => { setBusy(true); setErr(''); try { await api('POST', '/api/recipe/try', { title: r.title, jobs }); await poll(); onClose(); push({ kind: 'assistant', lane: 'work' }) } catch (e) { setErr(e.message) } setBusy(false) }
  const keep = async () => { setBusy(true); setErr(''); try { await api('POST', '/api/recipe/keep', { title: r.title, jobs }); setMsg('加好了：任务 › 技能 里能看到，以后让助理做类似的事会照这个思路') } catch (e) { setErr(e.message) } setBusy(false) }
  return h(Card, { title: '拿来用：' + r.title },
    !mine.length ? h(Hint, null, '先接入电脑上的 Agent，才能照着做。') : null,
    jobs.map((j, i) => h('div', { key: i, className: 'rjob' }, h('b', null, (i + 1) + '. ' + (j.title || '一步')), h('small', { className: 'pre' }, String(j.instruction).slice(0, 160)),
      mine.length ? h('div', { className: 'chips' }, mine.map((a) => h('button', { key: a, className: 'chip', 'aria-pressed': j.agent === a, onClick: () => setJobs(jobs.map((x, k) => (k === i ? { ...x, agent: a } : x))) }, '交给 ' + agentName(a)))) : null)),
    h(Hint, null, '只带过来做法本身（每一步要做什么），不带别人的文件。会在你电脑上 Agent 自己的工作目录里做。'),
    msg ? h(Hint, null, msg) : null, h(Err, { msg: err }),
    h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: keep }, '加到我的助理'), h(Btn, { disabled: busy || !mine.length, onClick: tryIt }, '先试一次')),
    h('button', { className: 'link', onClick: onClose }, '先不用'))
}

/** 发现兴趣圈：搜索、分类、列表；点开预览，加入 / 申请加入 / 已申请 / 进入；还能看最近的公开动态 */
function DiscoverPage({ pop, push }) {
  const { net } = useStore()
  const [q, setQ] = useState(''), [cat, setCat] = useState('全部'), [d, setD] = useState(null), [err, setErr] = useState(''), [open, setOpen] = useState(null), [pub, setPub] = useState(null), [tab, setTab] = useState('circles')
  const load = () => { setErr(''); api('GET', '/api/social/discover?q=' + encodeURIComponent(q) + '&cat=' + encodeURIComponent(cat === '全部' ? '' : cat)).then(setD).catch((e) => setErr(e.message)) }
  useEffect(() => { const t = setTimeout(load, q ? 400 : 0); return () => clearTimeout(t) }, [cat, q]) // 边打边搜
  const cats = ['全部', ...(d?.categories ?? ['学习', '工作', '编程', '设计', '生活', '运动', '游戏', '其他'])]
  return h('div', { className: 'page' }, h(Top, { title: '发现群和兴趣圈', onBack: pop }),
    h('div', { className: 'body' },
      [
        h('div', { key: 's', className: 'search' }, I('search'), h('input', { className: 'in', value: q, placeholder: '搜名字、简介，或者输入群号', onChange: (e) => setQ(e.target.value), type: 'search', enterKeyHint: 'search', onKeyDown: (e) => { if (e.key === 'Enter') { e.target.blur(); load() } }, 'aria-label': '搜群和兴趣圈' }), q ? h('button', { className: 'ib', onClick: () => setQ(''), 'aria-label': '清空' }, I('x')) : null),
        h('div', { key: 'c', className: 'chips' }, cats.map((c) => h('button', { key: c, className: 'chip', 'aria-pressed': cat === c, onClick: () => setCat(c) }, c))),
        h(Err, { key: 'e', msg: err }),
        d?.mine?.length ? h('div', { key: 'mine', className: 'minecards' }, d.mine.map((g) => h('div', { key: g.gid, className: 'minecard' }, I(g.listed ? (g.note ? 'shield-check' : 'loader-circle') : 'lock'),
          h('span', null, h('b', null, '你建的「' + g.name + '」'), h('small', null, !g.listed ? (g.vis === 'number' ? '设的是“搜群号能找到”' + (g.number ? '（群号 ' + g.number + '）' : '') + '，所以这里不出现' : '设的是“不公开”，所以别人在这里看不到') : g.note ? '名片没通过审核：' + g.note : '正在公开，过一会儿就能搜到')),
          h(Btn, { kind: 'sec', small: true, onClick: () => push({ kind: 'groupinfo', gid: g.gid }) }, g.listed ? '看看' : '去公开')))) : null,
        !d ? h(Hint, { key: 'l' }, '读取中…') : d.byNumber?.error ? h(Card, { key: 'n' }, h(Hint, null, '群号 ' + d.byNumber.number + '：' + d.byNumber.error + '。群主可能把它设成了“不公开”，可以请对方发二维码给你。')) : !d.items.length ? h(Card, { key: 'n' }, h(Hint, null, '没找到。换个词，或者自己建一个：右上角回到圈子 → “+”→ 发起群聊 / 建兴趣圈。')) :
          h('div', { key: 'x', className: 'list' }, d.items.map((x) => h(Row, { key: x.gid, av: h(GroupAv, { g: cardAv(x) }), title: x.name, sub: (x.gno ? '群号 ' + x.gno + ' · ' : '') + (x.kind === 'group' ? '群聊' : x.category) + ' · ' + x.count + ' 个成员 · ' + (x.joined ? '已加入' : x.pending ? '已申请' : x.open ? '直接加入' : '要申请') + (x.intro ? ' · ' + x.intro : ''), onClick: () => setOpen(x) }))),
        open ? h(CirclePreview, { key: 'p', x: open, onClose: () => setOpen(null), push, reload: load }) : null]))
}
/** 公开名片上的头像：照片 > 颜色 > 成员名字拼图 */
const cardAv = (x) => ({ name: x.name, avatar: x.img ? { kind: 'img', sha: x.img } : x.color != null ? { kind: 'color', c: x.color } : null, faces: x.faces?.length ? x.faces : [x.name], count: Math.max(x.count, x.faces?.length ?? 1) })
function CirclePreview({ x, onClose, push, reload }) {
  const { net } = useStore(), comp = useCompanion(), mine = myAgents(net, comp).filter((a) => !a.phone)
  const [note, setNote] = useState(''), [bring, setBring] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [sent, setSent] = useState(x.pending)
  const join = async () => { setBusy(true); setErr(''); try { await api('POST', '/api/social/circle-join', { gid: x.gid, owner: x.owner, note }); if (bring) CIRCLE_BRING[x.gid] = mine; setSent(true); reload(); poll() } catch (e) { setErr(e.message) } setBusy(false) }
  return h('div', { className: 'sheet', role: 'dialog', 'aria-label': '兴趣圈：' + x.name },
    h('div', { className: 'scrim', onClick: onClose }),
    h('div', { className: 'sheetbody' },
      h('div', { className: 'hero sm' }, h(GroupAv, { g: cardAv(x), size: 64 }), h('b', null, x.name), h('small', null, (x.gno ? (x.kind === 'group' ? '群号 ' : '圈号 ') + x.gno + ' · ' : '') + (x.kind === 'group' ? '群聊' : x.category) + ' · ' + x.count + ' 个成员 · ' + (x.open ? '直接加入' : x.kind === 'group' ? '要群主同意' : '要圈主同意'))),
      h('p', { className: 'pre' }, x.intro || '圈主还没写简介。'),
      h(Hint, null, '圈里的消息端到端加密，只有圈里的人看得到；加入前看不到聊天内容。'),
      x.joined ? h(Btn, { onClick: () => { onClose(); push({ kind: 'group', gid: x.gid }) } }, '进入') : sent ? h(Btn, { disabled: true }, x.open ? '正在加入…' : '已申请，等圈主同意') : [
        !x.open ? h('input', { key: 'n', className: 'in', value: note, maxLength: 100, placeholder: '跟圈主说一句（可不填）', onChange: (e) => setNote(e.target.value), 'aria-label': '申请说明' }) : null,
        mine.length ? h(Toggle, { key: 'b', label: '带上我的 Agent', sub: '进圈后圈里的人 @ 它，由你的电脑去做', on: bring, onChange: setBring }) : null,
        h(Err, { key: 'e', msg: err }),
        h(Btn, { key: 'j', disabled: busy || x.mine, onClick: join }, x.mine ? '这是你的圈' : x.open ? '加入' : '申请加入')],
      h('button', { className: 'link', onClick: onClose }, '关闭')))
}
// 申请加入时选了“带上我的 Agent”：进圈后自动带上（进圈要等圈主那边拉，所以记在这里，看到进圈了再带）
const CIRCLE_BRING = {}
function useBringAgents() {
  const { net } = useStore()
  useEffect(() => {
    for (const [gid, ags] of Object.entries(CIRCLE_BRING)) if ((net?.social?.groups ?? []).some((g) => g.gid === gid)) { delete CIRCLE_BRING[gid]; api('POST', '/api/social/group-agents', { gid, agents: ags }).catch(() => {}) }
  }, [net?.social?.groups?.length])
}
