// ── 任务页（进行中 / 定时 / 成果）、任务详情（接力时间线）、交接卡和转交、审批卡、记忆、加定时
// 和 app.js 拼在同一个作用域里（yusho-ui/build.mjs）。注意：这里定义的函数名不要和 app.js 里的重复（后定义的会悄悄盖掉前面的）

// 审批的风险：按要做的事粗分三档（只是提醒你多看一眼，决定还是你）
const RISK_HI = /\brm\b|\bdel\b|rmdir|删除|删掉|delete|remove|format|drop\s|reset\s+--hard|force|push\b|deploy|发布|上线|付款|支付|转账|sudo|chmod|chown|curl[^|]*\|\s*(ba)?sh|注册表|regedit|shutdown|kill/i
const RISK_MID = /write|edit|修改|改动|创建|新建|写入|apply|patch|move|\bmv\b|rename|重命名|install|安装|npm|pip|git\b|下载|download|网络|fetch|http/i
const riskOf = (a) => (RISK_HI.test(a) ? ['hi', '高', '可能删东西、发出去或改系统，看清楚再批'] : RISK_MID.test(a) ? ['mid', '中', '会改文件或装东西'] : ['lo', '低', '只是看看、读读'])
const ASK_MS = 10 * 60 * 1000

/** 需要你批的一步。options：电脑上的 Agent 给的选项（只这一次 / 这件活里都允许 / 拒绝）；没有就是手机上的助理要的（允许 / 拒绝） */
function ApprovalCard({ title, sub, action, at, onAnswer, agent, options }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ok, setOk] = useState(false), [hold, setHold] = useState(null), [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t) }, [])
  const [lv, lvName, lvWhy] = riskOf(String(action ?? ''))
  const left = Math.max(0, Math.ceil((at + ASK_MS - Date.now()) / 60000))
  const once = options?.find((o) => o.kind === 'allow_once') ?? options?.find((o) => !o.kind?.startsWith('reject') && o.kind !== 'allow_always')
  const always = options?.find((o) => o.kind === 'allow_always')
  const no = options?.find((o) => o.kind?.startsWith('reject'))
  const go = async (choice) => { setBusy(true); setErr(''); try { await onAnswer(choice); poll() } catch (e) { setErr(e.message); setBusy(false) } }
  // 拒绝先等 5 秒，可以撤销（点错了不至于把活搞砸）
  useEffect(() => { if (hold == null) return; if (hold <= 0) { setHold(null); go(options ? no?.id ?? false : false); return } const t = setTimeout(() => setHold(hold - 1), 1000); return () => clearTimeout(t) }, [hold])
  const needOk = lv === 'hi' && !ok
  return h(Card, { need: true }, h('p', { className: 'needt' }, agent ? h(AgentAv, { name: agent, size: 24 }) : I('hand'), '需要你：' + title),
    h('div', { className: 'risk ' + lv }, h('b', null, '风险' + lvName), h('span', null, lvWhy)),
    h(Hint, null, (sub ? sub + '，' : '') + ago(at) + '问的。还剩 ' + left + ' 分钟，不批就算拒绝。'),
    h('div', { className: 'act' }, action),
    lv === 'hi' ? h('label', { className: 'ack' }, h('input', { type: 'checkbox', checked: ok, onChange: (e) => setOk(e.target.checked) }), '我知道这件事的后果') : null,
    h(Err, { msg: err }),
    hold != null ? h('div', { className: 'phold', role: 'status' }, h('span', null, hold + ' 秒后拒绝'), h(Btn, { kind: 'sec', small: true, onClick: () => setHold(null) }, '撤销'))
      : h('div', { className: 'apb' },
        h(Btn, { kind: 'sec', disabled: busy, onClick: () => setHold(5) }, '拒绝'),
        h(Btn, { disabled: busy || needOk, onClick: () => go(options ? once?.id : true) }, '只这一次'),
        always ? h(Btn, { kind: 'sec', disabled: busy || needOk, onClick: () => go(always.id) }, '这件活里都允许') : null))
}

/** 助理想记住的事：记住 / 不用（一条条点，或者全部） */
function MemoryCards() {
  const comp0 = useCompanion(), who0 = comp0?.persona?.name || '助理' // 用她的名字（电脑版“需要你”里那张一样）
  const { net } = useStore(), xs = net?.memoryPending ?? []
  const [busy, setBusy] = useState(false)
  if (!xs.length) return null
  const ans = async (ids, keep) => { setBusy(true); try { await api('POST', '/api/memory/answer', { ids, keep }); await poll() } catch {} setBusy(false) }
  return h(Card, { need: true }, h('p', { className: 'needt' }, I('brain'), who0 + '想记住 ' + xs.length + ' 件事'),
    h(Hint, null, '记住的以后聊天、派活都会用上；随时能在“助理 → 记忆”里删。'),
    xs.map((x) => h('div', { key: x.id, className: 'memrow' }, h('span', null, String(x.text ?? '').split('用户').join('你')),
      h('button', { className: 'link', disabled: busy, onClick: () => ans([x.id], false) }, '不用'),
      h('button', { className: 'link', disabled: busy, onClick: () => ans([x.id], true) }, '记住'))),
    xs.length > 1 ? h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: () => ans(xs.map((x) => x.id), false) }, '都不用'), h(Btn, { disabled: busy, onClick: () => ans(xs.map((x) => x.id), true) }, '全部记住')) : null)
}
function MemoryPage({ pop }) {
  const [m, setM] = useState(null), [err, setErr] = useState(''), [arm, setArm] = useState(null)
  const load = () => api('GET', '/api/memory').then(setM).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const del = async (id) => { if (arm !== id) return setArm(id); setArm(null); try { setM(await api('DELETE', '/api/memory', { id })); poll() } catch (e) { setErr(e.message) } }
  return h('div', { className: 'page' }, h(Top, { title: '记忆', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      h(MemoryCards),
      !m ? h(Hint, null, '读取中…') : !m.kept.length ? h(Empty, { pose: 'listen', title: '还没有记住的事', text: '聊天时她觉得值得记的（你的喜好、习惯、重要的日子），会先问你要不要记。' })
        : h(Card, { title: '记住的（' + m.kept.length + '）' }, h(Hint, null, '只存在这部手机上，每一轮都会附给助理。'), m.kept.map((x) => h('div', { key: x.id, className: 'memrow' }, h('span', null, x.text, h('small', null, ago(x.keptAt ?? x.at))), h('button', { className: 'link' + (arm === x.id ? ' bad' : ''), onClick: () => del(x.id) }, arm === x.id ? '确认删除' : '删除')))),
      m?.episodes?.length ? h(Card, { title: '最近发生的事' }, h(Hint, null, '每天她会把前一天的对话整理成几句话，之后几天聊天时用得上。只存在这部手机上。'), m.episodes.map((e) => h('div', { key: e.date, className: 'memrow' }, h('span', null, e.text, h('small', null, e.date)), h('button', { className: 'link bad', onClick: async () => { if (arm !== 'e' + e.date) return setArm('e' + e.date); setArm(null); try { setM(await api('DELETE', '/api/memory/episode', { date: e.date })) } catch (x) { setErr(x.message) } } }, arm === 'e' + e.date ? '确定删' : '删')))) : null))
}

/** 加定时：用一句话说，交给工作秘书去设（它会用定时工具，设好会出现在列表里） */
function AddSchedule({ onDone }) {
  const [t, setT] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('')
  const go = async () => { setBusy(true); setErr(''); setMsg(''); try { const r = await api('POST', '/api/ask', { text: '帮我设一个定时：' + t.trim(), lane: 'work' }); setMsg(r.error || r.a || '好了'); setT(''); onDone?.() } catch (e) { setErr(e.message) } setBusy(false) }
  return h(Card, { title: '加定时' },
    h('textarea', { className: 'in', rows: 2, value: t, placeholder: '比如：每周一早上 9 点提醒我交周报', onChange: (e) => setT(e.target.value), 'aria-label': '要定时做的事' }),
    h('div', { className: 'chips' }, ['明天早上 8 点提醒我喝水', '每个工作日 18:00 提醒我写日报', '每周五下午 4 点让电脑上的 codex 整理本周改动'].map((c) => h('button', { key: c, className: 'chip', onClick: () => setT(c) }, c))),
    h(Btn, { disabled: busy || !t.trim(), onClick: go }, busy ? '工作秘书在设…' : '交给工作秘书设'),
    msg ? h('div', { className: 'bub', style: { marginTop: 8 } }, h(Md, { text: msg })) : null, h(Err, { msg: err }))
}

// ── 任务页：分段“进行中 / 定时 / 成果”
const TST = { sent: ['已发出', ''], running: ['在做', 'run'], need_approval: ['等你批', 'ask'], done: ['做完了', 'ok'], failed: ['没做成', 'bad'] }
const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() }
function TaskRow({ t, push, onLong }) {
  const [label, cls] = t.status === 'sent' && t.noAck ? ['电脑没接单', 'bad'] : TST[t.status] ?? [t.status, '']
  const sub = agentName(t.agent) + ' · ' + (t.status === 'done' ? '用了 ' + (t.seconds ?? '?') + ' 秒' : t.status === 'failed' ? (t.reason ?? '') : t.lines?.length ? String(t.lines.at(-1)).slice(0, 30) : ago(t.at)) + (t.forwardOf ? ' · 转交来的' : '') + (t.session === 'continued' ? ' · 接着上次的会话' : '')
  return h(LP, { onLong: () => onLong?.(t) }, h('button', { className: 'row', onClick: () => push({ kind: 'task', id: t.id }) }, h(AgentAv, { name: t.agent }), h('span', { className: 'rowt' }, h('b', { className: 'rtitle' }, t.title, t.pinned ? I('pin', 'flag') : null), h('small', null, sub)), h('span', { className: 'st ' + cls }, label)))
}
function TaskTab({ push }) {
  const { net } = useStore()
  const [seg, setSeg] = useState('now'), [more, setMore] = useState(false), [addOpen, setAdd] = useState(false), [skn, setSkn] = useState(null), [menu, setMenu] = useState(null), [arch, setArch] = useState(false)
  const flag = async (t, b) => { try { await api('POST', '/api/tasks/' + t.id + '/flags', b); poll() } catch (e) { alert(e.message) } }
  const del = async (t) => { try { await api('DELETE', '/api/tasks/' + t.id); poll() } catch (e) { alert(e.message) } }
  const onLong = (t) => setMenu(t)
  useEffect(() => { api('GET', '/api/skills').then((j) => setSkn(j.skills.filter((x) => x.enabled).length)).catch(() => {}) }, [])
  // 排序：按最近一次动静（结束 / 更新 / 派出）从新到旧。置顶的在最上；在做的单独一组；做完的按天分组；归档的放最底下的归档区
  const when = (t) => t.endAt ?? t.updated ?? t.at ?? 0
  const all = (net?.tasks ?? []).slice().sort((a, b) => when(b) - when(a)), members = net?.members ?? []
  const tasks = all.filter((t) => !t.archived), archived = all.filter((t) => t.archived)
  const pinned = tasks.filter((t) => t.pinned), doing = tasks.filter((t) => !t.pinned && !t.settled), done = tasks.filter((t) => !t.pinned && t.settled)
  const shown = more ? done : done.slice(0, 20)
  const byDay = []; for (const t of shown) { const k2 = dayLabel(when(t)); const g = byDay.at(-1); if (g?.k === k2) g.xs.push(t); else byDay.push({ k: k2, xs: [t] }) }
  const segs = [['now', '进行中'], ['sched', '定时'], ['out', '成果']]
  return h('div', { className: 'page' }, h(Top, { title: '任务', right: seg === 'sched' ? h('button', { className: 'ib', onClick: () => setAdd(!addOpen), 'aria-label': '加定时', 'aria-expanded': addOpen }, I('calendar-plus')) : h('span', { className: 'topbtns' },
      h('button', { className: 'ib dotted', onClick: () => push({ kind: 'computers' }), 'aria-label': members.length ? '电脑：' + members.map((m) => m.name).join('、') + (net?.online ? '，连着' : '，连不上') : '接入电脑' }, I('laptop'), members.length ? h('i', { className: 'pdot' + (net?.online ? ' on' : '') }) : null),
      h('button', { className: 'ib', onClick: () => push({ kind: 'skills' }), 'aria-label': '插件与技能' + (skn != null ? '：' + skn + ' 个技能在用' : '') }, I('sparkles'))) }),
    h('div', { className: 'body' },
      h('div', { className: 'seg seg3', role: 'group', 'aria-label': '任务分类' }, segs.map(([id, l]) => h('button', { key: id, 'aria-pressed': seg === id, onClick: () => setSeg(id) }, l))),
      seg === 'now' ? [
        h(NeedCards, { key: 'n' }),
        h(LongTasks, { key: 'lt' }),
        !members.length ? h('button', { key: 'm', className: 'connectbar', onClick: () => push({ kind: 'computers' }) }, I('laptop'), h('span', null, '还没连上电脑：接入后能把活派给电脑上的 Agent'), I('chevron-right')) : null,
        pinned.length ? [h('p', { key: 'pl', className: 'sec' }, '置顶'), h('div', { key: 'p', className: 'list' }, pinned.map((t) => h(TaskRow, { key: t.id, t, push, onLong })))] : null,
        doing.length ? [h('p', { key: 'dl', className: 'sec' }, '在做（' + doing.length + '）'), h('div', { key: 'd', className: 'list' }, doing.map((t) => h(TaskRow, { key: t.id, t, push, onLong })))] : null,
        ...byDay.map((g) => [h('p', { key: 'h' + g.k, className: 'sec' }, g.k), h('div', { key: 'g' + g.k, className: 'list' }, g.xs.map((t) => h(TaskRow, { key: t.id, t, push, onLong })))]),
        done.length > 20 ? h(Btn, { key: 'more', kind: 'link', onClick: () => setMore(!more) }, more ? '收起' : '更早的 ' + (done.length - 20) + ' 件') : null,
        archived.length ? h('section', { key: 'arch', className: 'archzone' }, h('button', { className: 'secbtn', onClick: () => setArch(!arch), 'aria-expanded': arch }, I('archive'), '归档区 · ' + archived.length + ' 件', I(arch ? 'chevron-down' : 'chevron-right')), arch ? h('div', { className: 'list dim' }, archived.map((t) => h(TaskRow, { key: t.id, t, push, onLong }))) : null) : null,
        !tasks.length ? h(Empty, { key: 'e', pose: 'work', title: '电脑上的活会出现在这里', text: '对工作秘书说“让电脑上的 Codex 做……”，它会先列个计划给你确认。', action: '去和工作秘书说', onAction: () => push({ kind: 'assistant', lane: 'work' }) }) : null]
      : seg === 'sched' ? [addOpen ? h(AddSchedule, { key: 'a', onDone: () => { schedCache = null; setAdd(false); setSeg('now'); setTimeout(() => setSeg('sched'), 0) } }) : null, h(SchedulesPage, { key: 's', embed: true })]
      : h(OutputsPage, { embed: true, push })),
    menu ? h(ActionSheet, { title: menu.title, onClose: () => setMenu(null), items: [menu.settled ? ['转给…', () => push({ kind: 'task', id: menu.id, handoff: true })] : null, [menu.pinned ? '取消置顶' : '置顶', () => flag(menu, { pinned: !menu.pinned })], [menu.archived ? '取消归档' : '归档（收起来）', () => flag(menu, { archived: !menu.archived })], menu.settled || menu.status === 'done' || menu.status === 'failed' ? ['删除', () => del(menu), true, '确认删除（只删本机）'] : null] }) : null)
}

// ── 任务详情：负责人、进度、接力时间线（派出 → 接单 → 你批的 → 每一步 → 结果；转交、换人、重试连成一条）
const hmT = (t) => t ? new Date(t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }) : ''
function chainOf(id, tasks, plans) {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  let root = byId.get(id); const seen = new Set()
  while (root?.forwardOf && byId.get(root.forwardOf) && !seen.has(root.id)) { seen.add(root.id); root = byId.get(root.forwardOf) }
  // 同一件计划里的重试 / 换人：按顺序接上
  const job = plans.flatMap((p) => p.jobs.map((j) => ({ p, j }))).find(({ j }) => (j.tasks ?? []).includes(id))
  const ids = job ? [...job.j.tasks] : [root?.id].filter(Boolean)
  // 再接上从这些任务转交出去的
  for (let i = 0; i < ids.length; i++) for (const t of tasks) if (t.forwardOf === ids[i] && !ids.includes(t.id)) ids.push(t.id)
  return { list: ids.map((x) => byId.get(x)).filter(Boolean), plan: job?.p ?? null }
}
function TaskPage({ id, pop, push, handoff }) {
  const { net } = useStore()
  const tasks = net?.tasks ?? [], t = tasks.find((x) => x.id === id)
  const [hand, setHand] = useState(!!handoff), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  if (!t) return h('div', { className: 'page' }, h(Top, { title: '任务', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, '找不到这件活（可能太早，已经清掉了）。')))
  const { list, plan } = chainOf(id, tasks, net?.plans ?? [])
  const [label, cls] = t.status === 'sent' && t.noAck ? ['电脑没接单', 'bad'] : TST[t.status] ?? [t.status, '']
  const live = !t.settled && t.status !== 'done' && t.status !== 'failed'
  const pct = t.status === 'done' ? 100 : t.status === 'failed' ? 100 : null
  const steps = (x) => [
    { at: x.at, text: (x.forwardOf ? (x.mode === 'review' ? '转给 ' : '接力给 ') : '交给 ') + agentName(x.agent) + (x.computer ? '（' + x.computer + '）' : '') },
    x.ackAt ? { at: x.ackAt, text: UI_LANG === 'en' ? agentName(x.agent) + ' picked it up' : agentName(x.agent) + ' 接单了' } : null,
    ...(x.decisions ?? []).map((d) => ({ at: d.at, text: (d.allowed ? '你允许了：' : '你拒绝了：') + d.action, cls: d.allowed ? 'ok' : 'bad' })),
    x.endAt ? { at: x.endAt, text: x.status === 'done' ? '做完了，用了 ' + (x.seconds ?? '?') + ' 秒' + ((x.artifacts ?? []).length ? '，交回 ' + x.artifacts.length + ' 个文件' : '') : '没做成：' + (x.reason ?? ''), cls: x.status === 'done' ? 'ok' : 'bad' } : x.status === 'need_approval' ? { at: x.approval?.at, text: '等你批：' + (x.approval?.action ?? ''), cls: 'ask' } : x.status === 'sent' ? { at: x.updated, text: x.noAck ? '电脑没接单' : '等电脑接单', cls: x.noAck ? 'bad' : '' } : { at: x.updated, text: x.lines?.length ? '在做：' + String(x.lines.at(-1)).slice(0, 60) : '在做', cls: 'run' },
  ].filter(Boolean)
  const stop = async () => { setBusy(true); setErr(''); try { await api('POST', '/api/cancel', { task_id: t.id }); await poll() } catch (e) { setErr(e.message) } setBusy(false) }
  return h('div', { className: 'page' }, h(Top, { title: '任务详情', onBack: pop }),
    h('div', { className: 'body' },
      h(Card, null,
        h('div', { className: 'thead' }, h(AgentAv, { name: t.agent, size: 44 }), h('span', null, h('b', null, t.title), h('small', null, '负责：' + agentName(t.agent) + (t.computer ? ' · ' + t.computer : '') + (plan ? ' · 计划「' + plan.title + '」' : ''))), h('span', { className: 'st ' + cls }, label)),
        h('div', { className: 'bar' + (pct == null ? ' busy' : '') + (t.status === 'failed' ? ' bad' : '') }, h('i', { style: pct == null ? null : { width: pct + '%' } })),
        t.status === 'sent' && t.noAck ? h('div', { className: 'noack' }, h('p', null, '电脑一直没接这件活。' + (t.noAck.lastSeen ? (t.computer ?? '电脑') + ' 最近一次在线是 ' + ago(t.noAck.lastSeen) + '。' : '这部手机还没联系上过' + (t.computer ?? '这台电脑') + '。') + '看看电脑开着没、鱼Sho 连接器开着没（电脑右下角托盘，或命令行 yusho-connect serve）；连的是不是这台电脑。'),
          h('div', { className: 'row2' }, h(Btn, { disabled: busy, onClick: async () => { setBusy(true); setErr(''); try { await api('POST', '/api/resend', { task_id: t.id }); await poll() } catch (e) { setErr(e.message) } setBusy(false) } }, '重发'), h(Btn, { kind: 'sec', disabled: busy, onClick: stop }, '取消这件'))) : null,
        live && !(t.status === 'sent' && t.noAck) ? h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: stop }, '叫停'), h(Btn, { kind: 'sec', onClick: () => push(t.direct ? { kind: 'agentchat', to: t.to, agent: t.agent } : { kind: 'assistant', lane: 'work' }) }, '去对话里看')) : null,
        h(Err, { msg: err })),
      h(Card, { title: '接力' + (list.length > 1 ? '（' + list.length + ' 段）' : '') }, h('ol', { className: 'tline' }, list.flatMap((x, k) => steps(x).map((s, i) => h('li', { key: x.id + i, className: (s.cls ?? '') + (x.id === id ? ' cur' : '') }, h('time', null, hmT(s.at)), h('span', null, s.text)))))),
      t.text ? h(Card, { title: '它交回的话' }, h(Md, { text: t.text })) : null,
      (t.artifacts ?? []).length ? h(Card, { title: '交回的文件' }, h(FilesFold, { files: t.artifacts.map((a) => ({ ...a, key: a.name })) })) : null,
      t.lines?.length ? h('details', { className: 'card' }, h('summary', null, '每一步（' + t.lines.length + '）'), h('pre', { className: 'lines' }, t.lines.join('\n'))) : null,
      h('details', { className: 'card' }, h('summary', null, '交给它的话'), h('p', { className: 'pre' }, t.instruction)),
      t.settled ? (hand ? h(Handoff, { t, plan, onDone: () => setHand(false) }) : h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => setHand(true) }, '转给…'), h(Btn, { kind: 'sec', onClick: () => push(t.direct ? { kind: 'agentchat', to: t.to, agent: t.agent } : { kind: 'assistant', lane: 'work' }) }, '在对话里看'))) : null))
}

/** 交接卡：背景、要求、做了什么、结果——可以改；然后选交给谁、审查还是接着做。点了 5 秒内可以撤回 */
function Handoff({ t, plan, onDone }) {
  const { net } = useStore()
  const targets = (net?.members ?? []).flatMap((m) => m.agents.map((a) => ({ key: m.pk + a, to: m.pk, agent: a, label: agentName(a) + ((net?.members ?? []).length > 1 ? ' · ' + m.name : '') })))
  const init = ['背景：' + (plan ? '计划「' + plan.title + '」里的一件：' : '') + t.title, '要求：' + String(t.instruction).slice(0, 1200), t.lines?.length ? '做了什么：\n' + t.lines.slice(-8).join('\n') : '', '结果：' + (t.status === 'done' ? String(t.text ?? '').slice(0, 1500) || '做完了' : '没做成：' + (t.reason ?? '')) + ((t.artifacts ?? []).length ? '\n交回的文件：' + t.artifacts.map((a) => a.name).join('、') : '')].filter(Boolean).join('\n\n')
  const [note, setNote] = useState(''), [card, setCard] = useState(init), [mode, setMode] = useState(t.status === 'failed' ? 'continue' : 'review'), [who, setWho] = useState(targets.find((x) => x.agent !== t.agent)?.key ?? targets[0]?.key), [hold, setHold] = useState(null), [err, setErr] = useState(''), [sent, setSent] = useState(null)
  useEffect(() => {
    if (hold == null) return
    if (hold <= 0) { setHold(null); const x = targets.find((y) => y.key === who); api('POST', '/api/tasks/' + t.id + '/forward', { agent: x.agent, to: x.to, mode, card, note }).then((r) => { setSent(r.id); poll() }).catch((e) => setErr(e.message)); return }
    const k = setTimeout(() => setHold(hold - 1), 1000); return () => clearTimeout(k)
  }, [hold])
  if (sent) return h(Card, null, h(Hint, null, '交出去了。进度在“任务 → 进行中”，接力也会接在这件后面。'), h(Btn, { kind: 'sec', onClick: onDone }, '好'))
  return h(Card, { title: '交接卡' },
    h(Hint, null, '下面这些会原样交给对方，可以改。'),
    h('textarea', { className: 'in handoff', rows: 9, value: card, onChange: (e) => setCard(e.target.value), 'aria-label': '交接卡' }),
    h('textarea', { className: 'in', rows: 2, value: note, maxLength: 1000, placeholder: '附上要说的话（可不填）：比如“重点看看第 3 步”', onChange: (e) => setNote(e.target.value), 'aria-label': '附上要说的话' }),
    h('p', { className: 'sec' }, '交给谁'), h('div', { className: 'chips' }, targets.map((x) => h('button', { key: x.key, className: 'chip' + (who === x.key ? ' on' : ''), 'aria-pressed': who === x.key, onClick: () => setWho(x.key) }, x.label))),
    h('p', { className: 'sec' }, '让它'), h('div', { className: 'chips' }, [['review', '审查（先不改）'], ['continue', '接着做']].map(([k, l]) => h('button', { key: k, className: 'chip' + (mode === k ? ' on' : ''), 'aria-pressed': mode === k, onClick: () => setMode(k) }, l))),
    h(Err, { msg: err }),
    hold != null ? h('div', { className: 'phold', role: 'status' }, h('span', null, hold + ' 秒后交出去'), h(Btn, { kind: 'sec', small: true, onClick: () => setHold(null) }, '撤回'))
      : h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: onDone }, '取消'), h(Btn, { disabled: !who || !card.trim(), onClick: () => setHold(5) }, '交出去')))
}

// ── 任务页 › 进行中：长任务（工作秘书替你开的、要花几小时几天的事）。点开看每一步的进展；能马上做一步、暂停、结束
function LongTasks() {
  const [xs, setXs] = useState(null), [open, setOpen] = useState(null), [busy, setBusy] = useState(false)
  const load = () => api('GET', '/api/longtasks').then((j) => setXs(j.tasks)).catch(() => setXs([]))
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [])
  const op = async (id, o) => { setBusy(true); try { setXs((await api('POST', '/api/longtasks', { id, op: o })).tasks) } catch (e) { alert(e.message) } setBusy(false) }
  const live = (xs ?? []).filter((x) => x.status === 'active' || x.status === 'paused'), ended = (xs ?? []).filter((x) => x.status === 'done' || x.status === 'stopped').slice(0, 3)
  if (!live.length && !ended.length) return null
  const when = (ms) => whenLabel(ms, { tomorrow: false })
  const card = (t) => { const isOpen = open === t.id, lastReal = [...t.steps].reverse().find((s) => !s.quiet)
    return h('div', { key: t.id, className: 'ltcard' + (t.status === 'active' ? ' on' : '') },
      h('button', { className: 'lthead', onClick: () => setOpen(isOpen ? null : t.id), 'aria-expanded': isOpen },
        h('span', { className: 'ltic' }, I(t.status === 'done' ? 'circle-check' : t.status === 'paused' ? 'pause' : t.status === 'stopped' ? 'circle-x' : 'refresh-cw')),
        h('span', { className: 'ltmain' }, h('b', null, t.goal), h('small', null, (UI_LANG === 'en' ? { active: 'Every ' + t.every + ' h · next ' + when(t.nextAt) + ' · until ' + when(t.until), paused: 'Paused · ' + t.steps.length + ' steps done', done: 'Done · ' + when(t.doneAt ?? t.until), stopped: 'Ended · ' + t.steps.length + ' steps done' } : { active: '每 ' + t.every + ' 小时做一次 · 下一步 ' + when(t.nextAt) + ' · 到 ' + when(t.until), paused: '暂停了 · 做了 ' + t.steps.length + ' 步', done: '做完了 · ' + when(t.doneAt ?? t.until), stopped: '结束了 · 做了 ' + t.steps.length + ' 步' })[t.status])),
        I('chevron-down')),
      !isOpen && lastReal ? h('p', { className: 'ltlast' }, lastReal.text.replace(/[*#`]/g, '').slice(0, 90)) : null,
      isOpen ? h('div', { className: 'ltbody' },
        t.steps.length ? h('ol', { className: 'steplist' }, t.steps.slice().reverse().map((s, i) => h('li', { key: i, className: s.quiet ? 'think' : 'tool' }, h('span', { className: 'sdot' }, s.quiet ? null : I('check')), h('span', null, h('small', null, when(s.at)), s.quiet ? h('p', null, '没有新进展') : h(Md, { text: s.text }))))) : h(Hint, null, '第一步马上开始。'),
        t.status === 'active' || t.status === 'paused' ? h('div', { className: 'row2' },
          h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: () => op(t.id, 'now') }, '马上做一步'),
          t.status === 'active' ? h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: () => op(t.id, 'pause') }, '暂停') : h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: () => op(t.id, 'resume') }, '继续'),
          h(Btn, { kind: 'link', small: true, disabled: busy, onClick: () => op(t.id, 'stop') }, '结束')) : h(Btn, { kind: 'link', small: true, disabled: busy, onClick: () => op(t.id, 'delete') }, '删掉记录')) : null) }
  return [h('p', { key: 'lth', className: 'sec' }, '长任务' + (live.length ? '（' + live.length + '）' : '')), h('div', { key: 'lt', className: 'ltlist' }, [...live, ...ended].map(card))]
}
