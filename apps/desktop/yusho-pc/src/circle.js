// ── 圈子（v6 §6）：左 300 列表（联系人 / 动态 / 发现）| 中间（聊天、Agent 页、动态、发现）| 右栏资料
// 这台电脑上的 Agent：DSH 自己，Codex / Claude Code 当 DSH 的子 Agent（v6：“这台电脑 · DSH，Codex 和 Claude Code 可当子 Agent”）
const DK_LOCAL = [['dsh', 'DSH 自己做，直接开一件任务'], ['codex', '当 DSH 的子 Agent：一次性的活，做完就关'], ['claude', '当 DSH 的子 Agent：一次性的活，做完就关']]
// 派活走哪条路（v6 ROUTES）
const DK_ROUTES = { self: ['DSH 自己做', '这台电脑上的 DSH 直接做，过程就在左栏这件任务里'], local: ['子 Agent', '一次性的、不用你批，交给 DSH 的子 Agent，做完就关'], acp: ['连接器会话', '要改文件、可能要你批、要多轮补充的活，走连接器会话'], relay: ['经中继', '别的电脑上的 Agent，消息端到端加密经中继过去'] }

// Agent 的整页 / 右栏卡片（v6 ccAgentCard）：它现在、派活走哪条路、哪些事先问你、每个群谁能叫它、最近做过的活
function DkAgentCard({ to, agent, compact }) {
  const { net } = useStore()
  const me = !!DK_CONN?.pk && to === DK_CONN.pk // 这台电脑自己（直接和它说话时用自己的接单公钥）
  const local = to === 'local' || me, m = local ? null : dkMember(to)
  const ts = to === 'local' ? [] : (net?.tasks ?? []).filter((t) => t.to === to && t.agent === agent)
  const run = ts.find((t) => !t.settled)
  const where = local ? tr('这台电脑') : m ? dkPcName(m) : tr('电脑')
  // 它在哪些群、群里谁能叫它（键是 设备公钥:Agent；这台电脑上的用这台电脑登录的设备身份）
  const key = (to === 'local' ? DK_CONN?.pk ?? net?.pcLogin?.deviceId : to) + ':' + agent
  const groups = (net?.social?.groups ?? []).filter((g) => g.agentPol?.[key])
  const routes = local ? (agent === 'dsh' ? ['self'] : ['local']) : ['relay']
  return h('div', { className: compact ? 'dk-agcard compact' : 'dk-agcard' },
    h('div', { className: 'dk-hero' }, h(DkAgAv, { a: agent, size: 'lg' }), h('h3', null, dkAgName(agent)), h('p', null, where + (local ? tr(' · 本机') : tr(' · 经中继，端到端加密')))),
    to !== 'local' ? (() => { const d0 = new Date(); d0.setHours(0, 0, 0, 0); const td = ts.filter((t) => (t.at ?? 0) >= d0.getTime()); const n = { all: td.length, ok: td.filter((t) => t.status === 'done').length, run: td.filter((t) => !t.settled).length, bad: td.filter((t) => t.settled && t.status !== 'done').length }
      return h('div', { className: 'dk-stats dk-agstats' }, [['今天派的', n.all, ''], ['做完', n.ok, 'ok'], ['在做', n.run, 'run'], ['没做成', n.bad, 'bad']].map(([k, v, c]) => h('div', { key: k, className: 'dk-stat ' + c + (Number(v) === 0 ? ' zero' : '') }, h('b', null, v), h('small', null, k)))) })() : null,
    h(DkSec, { title: '它现在' }, h(DkKv, { k: '在做', v: run ? String(run.q ?? run.title) : local ? (agent === 'dsh' ? tr('空闲 · 左栏“任务”里是 DSH 自己的活') : tr('空闲')) : tr('空闲') }),
      !local && m?.lastSeen ? h(DkKv, { k: '最近在线', v: ago(m.lastSeen) }) : null),
    h(DkSec, { title: '派活走哪条路' }, routes.map((r) => h(DkKv, { key: r, k: h('span', { className: 'dk-route ' + r }, tr(DK_ROUTES[r][0])), v: tr(DK_ROUTES[r][1]) }))),
    h(DkAgAsk, { local }),
    h(DkSec, { title: '每个群谁能叫它' }, groups.length ? groups.map((g) => h(DkKv, { key: g.gid, k: g.name, v: tr({ me: '只有我', ask: '别人叫要我批', members: '群里都能叫' }[g.agentPol[key]] ?? '别人叫要我批'), onClick: () => dkGo('yusho-chat', { kind: 'group', gid: g.gid }) })) : h('p', { className: 'dk-hint' }, '还没加进任何群。在群资料里“加 Agent”')),
    to !== 'local' ? h(DkSec, { title: '最近做过的活' }, ts.length ? ts.slice().reverse().slice(0, 8).map((t) => h(DkKv, { key: t.id, wide: true, k: h('span', { className: 'dk-file' }, h('span', null, h('b', null, String(t.q ?? t.title).slice(0, 40)), h('small', null, (t.group ? tr('群「') + t.group + tr('」里叫的') : tr('你派的')) + ' · ' + dkTime(t.at)))), v: null }, h(DkTag, { tone: !t.settled ? 'run' : t.status === 'done' ? 'ok' : 'dim' }, !t.settled ? '在做' : t.status === 'done' ? '做完了' : '没做成'))) : h('p', { className: 'dk-hint' }, '还没有')) : null)
}
// 它要权限时怎么办：读“设置 › 审批”里真实的那一项（电脑上的 Agent 要权限时），点了去改
function DkAgAsk({ local }) {
  const [p, setP] = useState(null)
  useEffect(() => { api('GET', '/api/approval-prefs').then(setP).catch(() => {}) }, [])
  const auto = p?.computer === 'auto'
  return h(DkSec, { title: '要权限时' },
    local ? h(DkKv, { k: '在这台电脑上做的任务', v: tr('看那件任务自己的权限（输入框下面）') }) : null,
    h(DkKv, { k: local ? '手机或群里派来的活' : '派给它的活', v: tr(auto ? '自动批准' : '每次问你，在“需要你”里批'), onClick: () => dkGo('yusho-account', { set: 'approvals' }) }))
}
function DkAgentPage({ to, agent }) {
  const local = to === 'local', m = local ? null : dkMember(to)
  const assign = () => { if (local) { pcCtx?.get('layout')?.selectPanel(null); return } dkGo('yusho-chat', { kind: 'agent', to, agent }) }
  return [h(DkHead, { key: 'h', av: h(DkAgAv, { a: agent, size: 'sm' }), title: dkAgName(agent), sub: local ? tr('这台电脑') : dkPcName(m), right: [h(DkBtn, { key: 'a', kind: 'pri', sm: true, onClick: assign }, local ? '新任务' : '派个活给它')] }),
    h('div', { key: 'b', className: 'dk-scroll' }, h('div', { className: 'dk-inner', style: { maxWidth: 640 } }, h(DkAgentCard, { to, agent })))]
}

// 左栏：联系人
// 好友标签（v6：同事、家人、爬山…）：常用的几个一直在，你加过的接在后面
const DK_TAGS0 = ['同事', '家人', '朋友']
function DkPeople({ sel, onSel }) {
  const { net } = useStore()
  const [q, setQ] = useState(''), [tag, setTag] = useState('全部')
  const S = net?.social, ql = q.trim().toLowerCase(), hit = (...xs) => !ql || xs.some((x) => String(x ?? '').toLowerCase().includes(ql))
  const friends = (S?.friends ?? []).filter((f) => !f.hidden && hit(dkFname(f), f.number, f.sig, ...(f.tags ?? [])))
  const tags = ['全部', ...new Set([...DK_TAGS0, ...(S?.friends ?? []).flatMap((f) => f.tags ?? [])])]
  useDkOrder()
  const groups = (S?.groups ?? []).filter((g) => !g.hidden && hit(g.name, g.number))
  const reqs = S?.requests ?? [], starred = friends.filter((f) => f.starred)
  const visL = { private: '不公开', number: '搜群号能找到', public: '在“发现”里公开' }
  const isSel = (s) => dkSameSel(s, sel)
  // 这台电脑接单的真实状态：哪几个 Agent 能用、手机派来的活在做哪件
  const [conn, setConn] = useState(null)
  useEffect(() => { const ld = () => api('GET', '/api/pc/connector').then(setConn).catch(() => setConn({ on: false })); ld(); const t = setInterval(ld, 10_000); return () => clearInterval(t) }, [])
  const localSub = (a) => { const t = (conn?.tasks ?? []).find((x) => x.agent === a); if (t) return (t.waiting ? tr('等你批：') : tr('在做：')) + t.title; if (conn?.on && !conn.agents.includes(a)) return tr('这台电脑上没装 / 没登录'); return a === 'dsh' ? tr('在线 · 手机也能派活给它') : tr(conn?.on ? '空闲 · 手机也能派活给它' : '可当子 Agent') }
  const agRow = (to, a, sub, status) => h(DkRow, { key: to + a, compact: true, on: isSel({ kind: 'agent', to, agent: a }), onClick: () => onSel({ kind: 'agent', to, agent: a }), av: h(DkAgAv, { a, size: 'sm', status }), title: dkAgName(a), sub })
  return h('div', { className: 'dk-rows' },
    h(DkSearch, { ph: '搜好友、群、Agent 或鱼Sho号', value: q, onChange: setQ }),
    h(DkGh, { right: h('button', { onClick: () => onSel({ kind: 'page', page: { kind: 'computers' } }) }, tr('+ 连一台电脑')) }, '我的 Agent'),
    hit('DSH', 'Codex', 'Claude Code', '这台电脑') ? [h('div', { key: 'lh', className: 'dk-gh sub' }, '这台电脑', h('span', { className: 'dk-gh-r' }, conn?.on ? (conn.online ? tr('接单中') : tr('连不上中继')) : conn?.why ? tr(conn.why) : '')), ...DK_LOCAL.map(([a]) => agRow('local', a, localSub(a), (conn?.tasks ?? []).some((x) => x.agent === a && x.waiting) ? 'need' : 'run'))] : null,
    dkLiveOthers(net).map((m) => [h(DkPcHead, { key: 'mh' + m.pk, m, right: [dkDupConn(net, conn)?.pk === m.pk ? h(DkIb, { key: 'dup', cls: 'dk-dupwarn', icon: 'triangle-alert', tip: '这台电脑上还连着旧的单独连接器，手机里会看到两台。点一下去“账号与设备”断开', onClick: () => dkGo('yusho-account', { set: 'account' }) }) : null, m.lastSeen && Date.now() - m.lastSeen > 600_000 ? h('span', { className: 'dk-gh-r' }, tr('最近在线 ') + ago(m.lastSeen)) : null] }),
      ...m.agents.filter((a) => hit(dkAgName(a), m.name)).map((a) => agRow(m.pk, a, agentStatus(net?.tasks ?? [], m.pk, a), Date.now() - (m.lastSeen ?? 0) < 600_000 ? 'run' : 'off'))]),
    starred.length ? [h(DkGh, { key: 'sh' }, '星标'), ...starred.map((f) => h(DkRow, { key: 's' + f.pk, menu: () => dkRowMenu('friend', f.pk, 'circle'), on: isSel({ kind: 'friend', pk: f.pk }), onClick: () => onSel({ kind: 'friend', pk: f.pk }), av: h(DkAv, { name: dkFname(f), sha: f.avatar }), title: dkFname(f), tags: h('span', { className: 'dk-star' }, I('star')), sub: f.sig || null }))] : null,
    groups.length ? [h(DkGh, { key: 'gh' }, tr('群 · ') + groups.length), ...dkApplyOrder('circle-groups', dkPinFirst(groups), (g) => g.gid).map((g, _i, gs) => h(DkRow, { key: g.gid, drag: { list: 'circle-groups', id: g.gid, ids: gs.map((x) => x.gid) }, menu: () => [...dkRowMenu('group', g.gid, 'circle'), ...(dkOrderOf('circle-groups') ? ['-', { label: '恢复默认排序', icon: 'clock', go: () => dkSetOrder('circle-groups', null) }] : [])], on: isSel({ kind: 'group', gid: g.gid }), onClick: () => onSel({ kind: 'group', gid: g.gid }), av: h(DkGroupAv, { g }), title: g.name, tags: [g.pinned ? h('span', { key: 'p', className: 'dk-pin' }, I('pin')) : null, g.circle ? h(DkTag, { key: 'c' }, '兴趣圈') : null],
      sub: ((g.number ?? dkGroupNo(g.gid)) ? tr('群号 ') + (g.number ?? dkGroupNo(g.gid)) + ' · ' : '') + tr(visL[visOfG(g)] ?? '') }))] : null,
    h(DkGh, null, tr('好友 · ') + friends.length),
    h('div', { className: 'dk-chips inrow' }, tags.map((t) => h('button', { key: t, className: tag === t ? 'on' : '', 'aria-pressed': tag === t, onClick: () => setTag(t) }, t))),
    dkApplyOrder('circle-friends', dkPinFirst(friends.filter((f) => tag === '全部' || (f.tags ?? []).includes(tag))), (f) => f.pk).map((f, _i, fs) => h(DkRow, { key: f.pk, drag: { list: 'circle-friends', id: f.pk, ids: fs.map((x) => x.pk) }, menu: () => [...dkRowMenu('friend', f.pk, 'circle'), ...(dkOrderOf('circle-friends') ? ['-', { label: '恢复默认排序', icon: 'clock', go: () => dkSetOrder('circle-friends', null) }] : [])], on: isSel({ kind: 'friend', pk: f.pk }), onClick: () => onSel({ kind: 'friend', pk: f.pk }), av: h(DkAv, { name: dkFname(f), sha: f.avatar }), title: dkFname(f), tags: [f.pinned ? h('span', { key: 'p', className: 'dk-pin' }, I('pin')) : null, f.starred ? h('span', { key: 's', className: 'dk-star' }, I('star')) : null], sub: f.sig || (f.number && (f.remark || f.name) ? tr('鱼Sho号 ') + f.number : null) })),
    !friends.length && !ql ? h('p', { className: 'dk-hint' }, tr('你的鱼Sho号是 ') + (net?.number ?? '—') + tr('，发给朋友就能互相加')) : null)
}
// 左栏：动态（看谁的）
const DkFeedNav = ({ sel, onSel }) => h('div', { className: 'dk-rows' },
  h(DkGh, null, '看谁的'),
  [['all', 'layout-grid', '全部', '好友和兴趣圈的'], ['friends', 'users-round', '好友', ''], ['circles', 'heart', '兴趣圈', '加入的兴趣圈'], ['public', 'globe', '公开广场', '所有人公开发的']].map(([k, ic, t, sub]) => h(DkRow, { key: k, compact: true, on: (sel.feed === 'people' ? 'all' : sel.feed) === k, onClick: () => onSel({ kind: 'feed', feed: k }), av: h('span', { className: 'dk-feedic' }, I(ic)), title: t, sub: sub || null })))
// 左栏：发现（分类）
let dkDiscCats = null // 主区拿到的分类，左栏用
const DK_DISC_CATS0 = ['学习', '工作', '编程', '设计', '生活', '运动', '游戏', '其他']
function DkDiscoverNav({ sel, onSel }) {
  useStore()
  const q = sel.q ?? '', cat = sel.cat ?? '全部'
  return [h('div', { key: 's', className: 'dk-search' }, I('search'), h('input', { value: q, placeholder: tr('搜名字、简介，或者输入群号'), 'aria-label': tr('搜群和兴趣圈'), onChange: (e) => onSel({ ...sel, kind: 'discover', q: e.target.value }) })),
    // 分类是十来个两三个字的词：一行一个太稀、要滚；排成一片可换行的小块，一眼看全，右边照旧列这一类的群和兴趣圈（pages.css .dk-catgrid）
    h('div', { key: 'l', className: 'dk-rows dk-catwrap' }, h(DkGh, null, '分类'),
      h('div', { className: 'dk-catgrid', role: 'radiogroup', 'aria-label': tr('分类') }, ['全部', ...(dkDiscCats ?? DK_DISC_CATS0)].map((c) => h('button', { key: c, role: 'radio', 'aria-checked': cat === c, className: 'dk-catchip' + (cat === c ? ' on' : ''), onClick: () => onSel({ ...sel, kind: 'discover', cat: c }) }, c))))]
}
// 发现的主区：v6 的群卡片
function DkDiscover({ q = '', cat = '全部', push }) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [open, setOpen] = useState(null)
  const load = () => { setErr(''); api('GET', '/api/social/discover?q=' + encodeURIComponent(q) + '&cat=' + encodeURIComponent(cat === '全部' ? '' : cat)).then((j) => { setD(j); if (j.categories?.length && JSON.stringify(j.categories) !== JSON.stringify(dkDiscCats)) { dkDiscCats = j.categories; setStore({ discRev: Date.now() }) } }).catch((e) => setErr(e.message)) }
  useEffect(() => { const t = setTimeout(load, q ? 400 : 0); return () => clearTimeout(t) }, [cat, q]) // 边打边搜
  const sub = (x) => [x.count + tr(' 人'), x.gno ? (x.kind === 'group' ? tr('群号 ') : tr('圈号 ')) + x.gno : null, x.kind === 'group' ? tr('群聊') : x.category].filter(Boolean).join(' · ')
  return h('div', { className: 'dk-scroll' }, h('div', { className: 'dk-inner dk-disc' },
    h(DkNote, { tone: 'plain', icon: 'info' }, '这里只出现设成“在发现里公开”的群和兴趣圈。设成“搜群号能找到”的，要输入完整群号才搜得到。聊天内容都是加密的，进了群才看得到。'),
    err ? h(DkNote, { tone: 'bad' }, err) : null,
    !d ? h('p', { className: 'dk-hint' }, tr('读取中…'))
      : d.byNumber?.error ? h(DkEmpty, { title: tr('群号 ') + d.byNumber.number + dkC() + d.byNumber.error, text: '群主可能把它设成了“不公开”，可以请对方发二维码给你。' })
      : !d.items.length ? h(DkEmpty, { title: q ? '没搜到' : '这一类还没有公开的群', text: q ? '换个说法，或者输入完整的群号。' : '在群资料里把“公开范围”设成“在发现里公开”，就会出现在这里。' })
      : h('div', { className: 'dk-gcards' }, d.items.map((x) => h('div', { key: x.gid, className: 'dk-gcard' },
          h('span', { className: 'dk-gcard-av' }, h(GroupAv, { g: cardAv(x), size: 44 })),
          h('span', { className: 'dk-gcard-tx' }, h('b', null, x.name), h('small', null, sub(x)), h('span', { className: 'dk-gcard-d' + (x.intro ? '' : ' none') }, x.intro || tr('还没写简介'))),
          x.joined ? h(DkBtn, { sm: true, kind: 'ghost', onClick: () => push({ kind: 'group', gid: x.gid }) }, '进入')
            : x.pending ? h(DkTag, { tone: 'dim' }, '等圈主同意')
            : h(DkBtn, { sm: true, kind: x.mine ? 'ghost' : 'pri', onClick: () => setOpen(x) }, x.mine ? '我建的' : x.open ? '加入' : '申请加入')))),
    // 你建的、没出现在这里的：放最下面一小组，不压在上面（12-01）
    (d?.mine ?? []).some((g) => !g.listed) ? h(DkSec, { title: '你建的、没出现在这里的' }, d.mine.filter((g) => !g.listed).map((g) => h(DkKv, { key: g.gid, k: g.name, small: tr(g.vis === 'number' ? '设的是“搜群号能找到”' : '设的是“不公开”') }, h(DkBtn, { kind: 'ghost', sm: true, onClick: () => push({ kind: 'groupinfo', gid: g.gid }) }, '去公开')))) : null,
    open ? onTop(h(CirclePreview, { x: open, onClose: () => setOpen(null), push, reload: load })) : null))
}

function DkCircle() {
  const [go] = useDkGo('yusho-circle', null)
  const [seg, setSeg] = useState('people'), [sel, setSel] = useState({ kind: 'none' })
  const [pane, flipPane] = useDkPane('circle', true)
  useDkPaneKey(flipPane)
  // 别处叫过来：打开某一页（加好友、连电脑…）、切到动态
  useEffect(() => { if (!go) return; if (go.agent) { setSeg('people'); setSel({ kind: 'agent', ...go.agent }) } else if (go.tab === 'feed') { setSeg('feed'); setSel({ kind: 'feed', feed: 'friends' }) } else if (go.page) setSel({ kind: 'page', page: go.page }); else if (go.add) setSel({ kind: 'page', page: { kind: go.add === 'group' ? 'newgroup' : go.add === 'pc' ? 'computers' : 'addfriend' } }) }, [go])
  const onSeg = (k) => { setSeg(k); setSel(k === 'feed' ? { kind: 'feed', feed: 'friends' } : k === 'discover' ? { kind: 'discover' } : { kind: 'none' }) }
  const push = (p) => { if (!p) return; if (p.kind === 'friend' || p.kind === 'contact') return setSel({ kind: 'friend', pk: p.pk }); if (p.kind === 'group' || p.kind === 'groupinfo') return setSel({ kind: 'group', gid: p.gid }); if (p.kind === 'agentchat') return dkGo('yusho-chat', { kind: 'agent', to: p.to, agent: p.agent }); setSel((cur) => ({ kind: 'page', page: p, back: cur })) }
  const pop = () => setSel((cur) => cur.back ?? { kind: 'none' })
  const conn = useDkConn(), selfSel = sel.kind === 'agent' && sel.to === 'local' && conn?.pk && (conn.agents ?? []).includes(sel.agent) ? { kind: 'agent', to: conn.pk, agent: sel.agent } : null
  const req = sel.kind === 'req' ? (store.net?.social?.requests ?? []).find((r) => r.pk === sel.pk) : null
  const main = sel.kind === 'friend' || sel.kind === 'group' ? [h(DkChatHead, { key: 'h', sel, pane, flipPane }), h(DkChatBody, { key: 'b', sel, onSel: setSel, onPane: () => flipPane(true) })]
    : sel.kind === 'agent' && (sel.to !== 'local' || selfSel) ? [h(DkChatHead, { key: 'h', sel: selfSel ?? sel, pane, flipPane }), h(DkChatBody, { key: 'b', sel: selfSel ?? sel, onSel: setSel, onPane: () => flipPane(true) })]
    : sel.kind === 'agent' ? h(DkAgentPage, { to: sel.to, agent: sel.agent })
    : sel.kind === 'req' && req ? h(DkEmpty, { title: (req.name || tr('鱼Sho号 ') + req.number) + tr('想加你'), text: req.text ? '“' + req.text + '”' : null }, h('div', { className: 'dk-ibf center' }, h(DkBtn, { kind: 'pri', onClick: () => api('POST', '/api/social/accept', { pk: req.pk }).then(() => { poll(); setSel({ kind: 'friend', pk: req.pk }) }) }, '通过'), h(DkBtn, { kind: 'ghost', onClick: () => api('POST', '/api/social/ignore', { pk: req.pk }).then(() => { poll(); pop() }) }, '忽略')))
    : sel.kind === 'feed' ? [h(DkHead, { key: 'h', title: { all: '全部动态', friends: '好友的动态', circles: '兴趣圈', public: '公开广场', people: '全部动态' }[sel.feed] ?? '动态',
        right: [sel.feed !== 'public' ? h(DkFeedHuman, { key: 'hu' }) : null, h(DkBtn, { key: 'post', kind: 'pri', sm: true, icon: 'square-pen', onClick: () => setSel({ kind: 'page', page: { kind: 'post' } }) }, '发动态')] }),
      h('div', { key: 'b', className: 'dk-legacy-body dk-feed' }, (feedFilter = ['public', 'circles', 'friends'].includes(sel.feed) ? sel.feed : 'all', h(FeedView, { key: sel.feed + (feedHumanOnly ? ':h' : ''), push })))]
    : sel.kind === 'discover' ? [h(DkHead, { key: 'h', title: '发现', sub: sel.cat && sel.cat !== '全部' ? sel.cat : '公开的群和兴趣圈' }), h(DkDiscover, { key: 'b', q: sel.q, cat: sel.cat, push })]
    : sel.kind === 'page' ? h('div', { className: 'dk-legacy-page' }, h(DkPageOf, { p: sel.page, pop, push }))
    : h(DkEmpty, { title: '从左边选一个', text: '好友、群、你电脑上的 Agent，都在左边' })
  const paneEl = !pane ? null : sel.kind === 'agent' && (sel.to !== 'local' || selfSel) ? h(DkAgentPane, { to: (selfSel ?? sel).to, agent: sel.agent, onClose: () => flipPane(false) }) : sel.kind === 'friend' ? h(DkFriendPane, { pk: sel.pk, onClose: () => flipPane(false) }) : sel.kind === 'group' ? h(DkGroupPane, { gid: sel.gid, onClose: () => flipPane(false), onMore: () => setSel({ kind: 'page', page: { kind: 'groupinfo', gid: sel.gid } }) }) : null
  return h(DkRoot, null, h(DkSplit, {
    list: [h(DkLh, { key: 'h', title: '圈子', right: [h('span', { key: 'n', className: 'dk-bell' }, h(DkIb, { icon: 'bell', tip: '通知：点赞、评论、鱼Sho 小助手的公告和新版本', onClick: () => setSel((cur) => ({ kind: 'page', page: { kind: 'notices' }, back: cur })) }), (store.net?.social?.noticesUnread ?? 0) && localStorage.getItem('yu-notice-quiet') !== '1' ? h('i', null, store.net.social.noticesUnread > 99 ? '99+' : store.net.social.noticesUnread) : null), h(DkIb, { key: 'q', icon: 'user-plus', tip: '加好友：搜鱼Sho号，或者扫对方的二维码', onClick: () => setSel({ kind: 'page', page: { kind: 'addfriend' } }) }), h(DkIb, { key: 'p', icon: 'plus', tip: '发起群聊', onClick: () => setSel({ kind: 'page', page: { kind: 'newgroup' } }) })] }),
      h(DkSeg, { key: 's', items: [['people', '联系人'], ['feed', '动态'], ['discover', '发现']], value: seg, onChange: onSeg, label: '圈子' }),
      seg === 'people' ? h(DkPeople, { key: 'l', sel, onSel: setSel }) : seg === 'feed' ? h(DkFeedNav, { key: 'l', sel, onSel: setSel }) : h(DkDiscoverNav, { key: 'l', sel, onSel: setSel })],
    main, pane: paneEl }))
}
// 手机里的某一页原样放进主区，作为三级页面（表在 kit.js 的 DK_LEGACY_PAGES）
const DkPageOf = DkLegacyPage

// 圈子里的群、好友：置顶的排在这一组最前面（星标的另外放在最上面的“星标”里）
const dkPinFirst = (xs) => [...xs].sort((a, b) => !!b.pinned - !!a.pinned)

// 动态页头：“只看真人写的”（不看助理代写的）——叠在当前这一类上，记在本机
function DkFeedHuman() {
  const [on, setOn] = useState(() => { feedHumanOnly = localStorage.getItem('yu-pc-feed-human') === '1'; return feedHumanOnly })
  const flip = () => { const v = !on; feedHumanOnly = v; localStorage.setItem('yu-pc-feed-human', v ? '1' : '0'); setOn(v); setStore({ feedHuman: Date.now() }) }
  return h('button', { className: 'dk-chipbtn' + (on ? ' on' : ''), 'aria-pressed': on, onClick: flip, title: tr('不看助理代你写的动态') }, I(on ? 'check' : 'user-round'), tr('只看真人写的'))
}
