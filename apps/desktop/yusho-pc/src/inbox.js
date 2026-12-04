// ── 需要你（v6 §4）：所有设备、所有群、所有工作流里等你的事，一张张统一的卡，在这里就能处理完。
//    每张卡：头像 | 谁要什么 + 来历一行（任务 · 哪台电脑 · 几点，或者 群 · 为什么先问你）| 右边标签
//            引用框 / 命令框（缩进到头像右边）
//            一排按钮 …… 右边“打开任务 / 去群里”
// DSH 任务（左栏“任务”）的标题：从 DSH 的会话列表里取
function dkSessionTitle(sid) {
  try { const s = pcCtx?.get('sessions')?.list; const v = s?.getSnapshot ? s.getSnapshot() : s?.value; return v?.byId?.[sid]?.displayTitle || v?.byId?.[sid]?.title || '' } catch { return '' }
}
const dkAgName = (a) => AGENT_NAME[agentKey(a)] ?? a
const dkMember = (pk) => (store.net?.members ?? []).find((m) => m.pk === pk)
// 处理完一件：记进“刚处理的”，再刷新
// （“刚处理的”由桌面通知那边记：哪件从“等你的事”里消失了就记下，手机上处理的也算）
// 在这里点掉的，用这句（“允许了 阿青 叫 DSH”）记进“刚处理的”；能反悔的带上 undo，10 分钟内能撤回
function dkDone(done, undo) { PC_HANDLED.unshift({ t: done, at: Date.now(), local: true, undo }); if (PC_HANDLED.length > 20) PC_HANDLED.pop(); poll() }
async function dkAct(fn, done, setBusy, undo) { setBusy?.(true); try { await fn(); if (done) dkDone(done, undo) } catch (e) { pcToast(e.message, true) } setBusy?.(false) }
function DkHandled() {
  const [, bump] = useState(0)
  useEffect(() => { const t = setInterval(() => bump((n) => n + 1), 30000); return () => clearInterval(t) }, [])
  const back = async (x) => { try { await x.undo(); x.undo = null; x.t = tr('撤回了：') + x.t; pcToast(tr('撤回了')); poll(); bump((n) => n + 1) } catch (e) { pcToast(e.message, true) } }
  return PC_HANDLED.length ? [h(DkGh, { key: 'hh' }, '刚处理的'), h(DkSec, { key: 'hl' }, PC_HANDLED.slice(0, 8).map((x, i) => h(DkKv, { key: i, wide: true, k: h('span', { className: 'dk-done' }, I('check'), x.t), v: dkTime(x.at) }, x.undo && Date.now() - x.at < 10 * 60_000 ? h(DkBtn, { kind: 'ghost', sm: true, onClick: () => back(x) }, '撤回') : null)))] : null
}

// DSH 任务里等你批的一步（审批）或问你的话（提问）
function DkDshNeed({ x }) {
  const [busy, setBusy] = useState(false)
  const title = dkSessionTitle(x.sessionId)
  if (x.kind !== 'approval') return h(DkCard, { need: true, av: h(DkAgAv, { a: 'dsh', size: 'sm' }), title: 'DSH 在问你', small: (title ? title + ' · ' : '') + '这台电脑', tag: h(DkTag, { tone: 'need' }, '有 Agent 停着等你') },
    h(DkQuote, null, pcDshText(x)),
    h(DkActs, { right: null }, h(DkBtn, { kind: 'need', onClick: () => pcOpenSession(x.sessionId) }, '去回答')))
  const ans = (o, t) => dkAct(() => x.answer(o), t, setBusy)
  return h(DkCard, { need: true, av: h(DkAgAv, { a: 'dsh', size: 'sm' }), title: 'DSH 想做一步：' + (x.toolName || '操作'), small: (title ? title + ' · ' : '') + '这台电脑', tag: h(DkTag, { tone: 'need' }, '有 Agent 停着等你') },
    h(DkCmd, null, pcDshText(x)),
    h(DkActs, { right: h('button', { className: 'dk-link', onClick: () => pcOpenSession(x.sessionId) }, '打开任务', I('chevron-right')) },
      h(DkBtn, { kind: 'need', disabled: busy || !x.answerable, onClick: () => ans('allowed-once', '允许了 DSH：' + (x.toolName || '')) }, '允许这一次'),
      h(DkBtn, { kind: 'ghost', disabled: busy || !x.answerable, onClick: () => ans('rejected', '拒绝了 DSH：' + (x.toolName || '')) }, '拒绝')))
}
// 电脑上的 Codex / Claude Code / DSH（经连接器）想做一步
function DkTaskAsk({ t }) {
  const [busy, setBusy] = useState(false)
  const o = t.approval.options, once = o.find((x) => x.kind === 'allow_once') ?? o.find((x) => !x.kind?.startsWith('reject')), always = o.find((x) => x.kind === 'allow_always'), no = o.find((x) => x.kind?.startsWith('reject')) ?? o[o.length - 1]
  const m = dkMember(t.to), go = (opt, txt) => dkAct(() => api('POST', '/api/approve', { task_id: t.id, option_id: opt.id }), txt, setBusy)
  return h(DkCard, { need: true, av: h(DkAgAv, { a: t.agent, size: 'sm' }), title: dkAgName(t.agent) + ' 想做一步', small: t.title + ' · ' + (m?.name ?? '电脑') + ' · ' + dkTime(t.approval.at), tag: h(DkTag, { tone: 'need' }, '有 Agent 停着等你') },
    h(DkCmd, null, t.approval.action),
    h(DkActs, { right: h('button', { className: 'dk-link', onClick: () => dkGo('yusho-chat', { kind: 'agent', to: t.to, agent: t.agent }) }, '打开对话', I('chevron-right')) },
      once ? h(DkBtn, { kind: 'need', disabled: busy, onClick: () => go(once, '允许了 ' + dkAgName(t.agent) + dkC() + t.title) }, '允许这一次') : null,
      always ? h(DkBtn, { disabled: busy, onClick: () => go(always, '这件事里都允许 ' + dkAgName(t.agent)) }, '这件事里都允许') : null,
      no ? h(DkBtn, { kind: 'ghost', disabled: busy, onClick: () => go(no, '拒绝了 ' + dkAgName(t.agent)) }, '拒绝') : null))
}
// 手机 / 这台电脑上的助理、工作秘书想做一步（本机的审批）
function DkLocalAsk({ a }) {
  const [busy, setBusy] = useState(false)
  const go = (allow) => dkAct(() => api('POST', '/api/local-approve', { id: a.id, allow }), (allow ? '允许了' : '拒绝了') + dkC() + a.tool, setBusy)
  return h(DkCard, { need: true, av: h(DkShoAv, { size: 'sm' }), title: (a.lane === 'life' ? '助理' : '工作秘书') + '想做一步：' + a.tool, small: dkTime(a.at), tag: h(DkTag, { tone: 'need' }, '等你批') },
    a.reason ? h(DkCmd, null, a.reason) : null,
    h(DkActs, null, h(DkBtn, { kind: 'need', disabled: busy, onClick: () => go(true) }, '允许这一次'), h(DkBtn, { kind: 'ghost', disabled: busy, onClick: () => go(false) }, '拒绝')))
}
// 群里别人叫你的 Agent
function DkGroupAsk({ q }) {
  const [busy, setBusy] = useState(false)
  const answer = (ok) => api('POST', '/api/social/group-ask', { id: q.id, ok })
  // 这个群以后都允许：同意这一次，再把这个 Agent 在这个群里改成“群里的人都能叫”（公开的群照规矩还是先问）
  const always = () => dkAct(async () => {
    await answer(true)
    const d = await api('GET', '/api/social/group?gid=' + q.gid)
    const gg = d?.group ?? {}; if (gg.vis ? gg.vis !== 'private' : !!gg.searchable) { pcToast('公开的群里，别人叫你电脑上的 Agent 一律先问你'); return }
    const mine = (d?.group?.agents ?? []).filter((a) => a.mine).map((a) => (a.key === q.key ? { ...a, policy: 'members' } : a))
    await api('POST', '/api/social/group-agents', { gid: q.gid, agents: mine })
  }, '这个群以后都允许叫 ' + q.name, setBusy, async () => { // 撤回：这个 Agent 在这个群里改回“群里的人叫，先问我”（这一次已经同意了，不收回）
    const d = await api('GET', '/api/social/group?gid=' + q.gid)
    await api('POST', '/api/social/group-agents', { gid: q.gid, agents: (d?.group?.agents ?? []).filter((a) => a.mine).map((a) => (a.key === q.key ? { ...a, policy: 'ask' } : a)) })
  })
  return h(DkCard, { av: h(DkAv, { name: q.caller, size: 'sm' }), title: dkN(q.caller) + '想叫你的 ' + q.name, small: q.group + ' · ' + dkTime(q.at) + ' · 不是你叫的，所以先问你' },
    h(DkQuote, null, '“' + q.text + '”'),
    h(DkActs, { right: h('button', { className: 'dk-link', onClick: () => dkGo('yusho-chat', { kind: 'group', gid: q.gid }) }, '去群里', I('chevron-right')) },
      h(DkBtn, { kind: 'need', disabled: busy, onClick: () => dkAct(() => answer(true), '允许了 ' + q.caller + ' 叫 ' + q.name, setBusy) }, '只这一次'),
      h(DkBtn, { disabled: busy, onClick: always }, '这个群以后都允许'),
      h(DkBtn, { kind: 'ghost', disabled: busy, onClick: () => dkAct(() => answer(false), '拒绝了 ' + q.caller, setBusy) }, '拒绝')))
}
// 好友想和你的 Agent 聊（陪聊，不碰你的东西）
function DkFriendAgentAsk({ x }) {
  const [busy, setBusy] = useState(false)
  const f = dkFriend(x.from), name = f ? dkFname(f) : x.who || '好友'
  const go = (how, txt) => dkAct(() => api('POST', '/api/social/agent-request', { id: x.id, how }), txt, setBusy)
  return h(DkCard, { av: h(DkAv, { name, sha: f?.avatar, size: 'sm' }), title: dkN(name) + '想和你的 Agent 聊', small: dkTime(x.at) + ' · 它只用人设陪聊，看不到你的记忆、聊天和文件，也不能做任何操作' },
    h(DkQuote, null, '“' + x.text + '”'),
    h(DkActs, { right: f ? h('button', { className: 'dk-link', onClick: () => dkGo('yusho-chat', { kind: 'friend', pk: f.pk }) }, '去聊天', I('chevron-right')) : null },
      h(DkBtn, { kind: 'need', disabled: busy, onClick: () => go('once', '这次让 ' + name + ' 和你的 Agent 聊') }, '这次可以'),
      h(DkBtn, { disabled: busy, onClick: () => go('always', '以后都让 ' + name + ' 和你的 Agent 聊') }, '总是允许 TA'),
      h(DkBtn, { kind: 'ghost', disabled: busy, onClick: () => go('deny', '拒绝了 ' + name) }, '拒绝')))
}
// 想加你的人
function DkRequest({ r }) {
  const [busy, setBusy] = useState(false)
  const name = r.name || (r.number ? '鱼Sho号 ' + r.number : '有人')
  return h(DkCard, { av: h(DkAv, { name, size: 'sm' }), title: dkN(name) + '想加你', small: (r.number ? '鱼Sho号 ' + r.number + ' · ' : '') + dkTime(r.at) },
    r.text ? h(DkQuote, null, '“' + r.text + '”') : null,
    h(DkActs, null,
      h(DkBtn, { kind: 'pri', disabled: busy, onClick: () => dkAct(() => api('POST', '/api/social/accept', { pk: r.pk }), '通过了 ' + name, setBusy) }, '通过'),
      h(DkBtn, { kind: 'ghost', disabled: busy, onClick: () => dkAct(() => api('POST', '/api/social/ignore', { pk: r.pk }), '忽略了 ' + name, setBusy) }, '忽略')))
}
// 工作秘书列的计划：每件交给谁；“开始执行”后倒数几秒才派出去（这几秒能撤销），时间按内核给的走
function DkPlan({ p }) {
  const [busy, setBusy] = useState(false), [, tick] = useState(0)
  useEffect(() => { if (p.status !== 'starting') return; const t = setInterval(() => tick((x) => x + 1), 250); return () => clearInterval(t) }, [p.status])
  const act = (a, txt) => dkAct(() => api('POST', '/api/plans/' + p.id + '/' + a, {}), txt, setBusy)
  const left = p.status === 'starting' && p.holdUntil ? Math.max(0, Math.ceil((p.holdUntil - Date.now()) / 1000)) : null
  const who = (j) => (j.agent === 'self' || j.agent === 'dsh' ? 'DSH' : dkAgName(j.agent)) + (j.computer ? ' · ' + j.computer : '')
  return h(DkCard, { need: true, av: h(DkShoAv, { size: 'sm' }), title: '工作秘书列了一个计划：' + p.title, small: (UI_LANG === 'en' ? p.jobs.length + (p.jobs.length > 1 ? ' tasks' : ' task') : p.jobs.length + ' 件') + ' · ' + dkTime(p.at ?? p.created), tag: left != null ? h(DkTag, { tone: 'brand' }, left + ' 秒后开始') : h(DkTag, { tone: 'need' }, '等你确认') },
    p.jobs.map((j, i) => h(DkKv, { key: i, k: j.title, v: tr('交给 ') + who(j) })),
    h(DkActs, { right: h('button', { className: 'dk-link', onClick: () => dkGo('yusho-chat', { kind: 'work' }) }, '在会话里看', I('chevron-right')) },
      left != null ? h(DkBtn, { kind: 'pri', disabled: busy, onClick: () => act('undo', '撤销了计划：' + p.title) }, I('rotate-ccw'), '撤销')
        : [h(DkBtn, { key: 's', kind: 'need', disabled: busy, onClick: () => act('start', '开始执行：' + p.title) }, '开始执行'),
          h(DkBtn, { key: 'd', kind: 'ghost', disabled: busy, onClick: () => act('drop', '不做了：' + p.title) }, '不做了')]))
}
// Sho 酱想记住的事
function DkMemory({ xs }) {
  const [busy, setBusy] = useState(false), comp = useCompanion(), who = comp?.persona?.name || 'Sho 酱'
  const ans = (ids, keep) => dkAct(() => api('POST', '/api/memory/answer', { ids, keep }), keep ? '记住了 ' + ids.length + ' 件事' : '没记 ' + ids.length + ' 件事', setBusy)
  return h(DkCard, { av: h(DkShoAv, { size: 'sm' }), title: who + '想记住 ' + xs.length + ' 件事', small: '从你们最近的对话里挑的 · 记住的事每次对话都会带上' },
    xs.map((x) => h(DkKv, { key: x.id, k: String(x.text ?? '').split('用户').join('你') }, h(DkBtn, { kind: 'ghost', sm: true, disabled: busy, onClick: () => ans([x.id], false) }, '不用'), h(DkBtn, { sm: true, disabled: busy, onClick: () => ans([x.id], true) }, '记住'))),
    xs.length > 1 ? h(DkActs, null, h(DkBtn, { sm: true, kind: 'ghost', disabled: busy, onClick: () => ans(xs.map((x) => x.id), false) }, '都不用'), h(DkBtn, { sm: true, kind: 'pri', disabled: busy, onClick: () => ans(xs.map((x) => x.id), true) }, '全部记住')) : null)
}
// 工作流连续 3 次没做成，暂停了
function DkWfBad({ w, reload }) {
  const [busy, setBusy] = useState(false)
  return h(DkCard, { av: h('span', { className: 'dk-av ag sm', style: { background: 'var(--danger-soft)', color: 'var(--danger)' } }, I('calendar-clock')), title: '工作流“' + w.name + '”连续 3 次没做成，先暂停了', small: '最后一次：' + (w.lastError || '没说原因') },
    h(DkActs, null,
      h(DkBtn, { disabled: busy, onClick: () => dkAct(() => api('POST', '/api/pc/workflows/toggle?id=' + w.id, { on: true }).then(reload), '重新打开了工作流“' + w.name + '”', setBusy, () => api('POST', '/api/pc/workflows/toggle?id=' + w.id, { on: false }).then(reload)) }, '重新打开'),
      h(DkBtn, { kind: 'ghost', onClick: () => dkGo('yusho-work', { wf: w.id }) }, '去工作台看看')))
}

// ── 需要你（v6 + 工作秘书先判断）：两种模式——人工（全部留给你）/ 工作秘书辅助（简单没风险的她直接办，有风险、拿不准的留给你）。
//    中间：今天的统计 → 要你来的（她拿不准的带上她的理由）→ 她今天替你办的（每条能说“这条不对”）→ 刚处理的。
//    右栏：跟她说（纠正她、教她规矩，她记住以后照着判断）/ 她的规矩
let dkJudgeCache = null
function useJudge() {
  const [j, setJ] = useState(dkJudgeCache)
  const load = () => api('GET', '/api/judge').then((x) => { dkJudgeCache = x; setJ(x) }).catch(() => {})
  useEffect(() => { load(); const t = setInterval(load, 10_000); return () => clearInterval(t) }, [])
  return [j, load]
}
const DK_JKIND = { friend: '加好友', group: '群里叫 Agent', agent: '好友找你的 Agent' }
const DK_RISK = { low: ['ok', '没风险'], mid: ['need', '有点风险'], high: ['bad', '风险高'] }
let dkJudgeAsk = null // 中间“这条不对” → 右栏带上这条
// “需要你”清空了（12-01 用户：这里放 App 的大头像太突兀）：DSH 空状态的样子——浅主色圆底里一个线条“已完成”图标 + 标题 + 一句话，居中、安静。
// 清空是好消息，用“勾”而不是“空盒子”；勾放在浅色圆底里（不用带圈的勾，免得圈套圈）。图标 20 / 圆底 40，比标题只大一号，不抢眼
function DkCalmEmpty({ title, text, icon = 'check' }) {
  return h('div', { className: 'dk-empty yu-calm-empty', role: 'status' }, h('span', { className: 'yu-calm-ic', 'aria-hidden': true }, I(icon)), h('h3', null, title), text ? h('p', null, text) : null)
}
function DkInbox() {
  const { net, pcDsh } = useStore()
  const [wfs, setWfs] = useState([])
  const [jd, reloadJ] = useJudge()
  const [pane, flipPane] = useDkPane('inbox', true)
  const [cat, setCat] = useState(() => localStorage.getItem('yu-pc-inbox-cat') || 'todo')
  const pickCat = (k) => { localStorage.setItem('yu-pc-inbox-cat', k); setCat(k) }
  useDkPaneKey(flipPane)
  const loadWf = () => api('GET', '/api/pc/workflows').then((j) => setWfs(j.items ?? [])).catch(() => {})
  useEffect(() => { loadWf(); const t = setInterval(loadWf, 30_000); return () => clearInterval(t) }, [])
  const asks = (net?.tasks ?? []).filter(liveAsk), plans = (net?.plans ?? []).filter((p) => p.status === 'proposed' || p.status === 'starting')
  const bad = wfs.filter((w) => w.fails >= 3)
  const assist = jd?.prefs?.mode === 'assist'
  const jlog = jd?.log ?? [], jOf = (key) => jlog.find((x) => x.key === key)
  // 她判断过、留给你的：卡片下面带一行她的理由
  const why = (key, card) => { const r = jOf(key); return r && r.decision === 'ask' ? h('div', { key: card.key, className: 'dk-jwrap' }, card, h('p', { className: 'dk-jwhy' }, I('bot'), tr('工作秘书：拿不准，留给你——') + r.reason)) : card }
  const cards = [
    ...(pcDsh ?? []).map((x) => h(DkDshNeed, { key: 'd' + x.key, x })),
    ...asks.map((t) => h(DkTaskAsk, { key: 't' + t.id + t.approval.request_id, t })),
    ...(net?.localAsks ?? []).map((a) => h(DkLocalAsk, { key: 'l' + a.id, a })),
    ...(net?.localQs ?? []).map((q) => h('div', { key: 'q' + q.id, className: 'dk-legacy' }, h(QuestionCard, { q }))),
    ...plans.map((p) => h(DkPlan, { key: 'p' + p.id, p })),
    ...(net?.groupAsks ?? []).map((q) => why('group:' + q.id, h(DkGroupAsk, { key: 'g' + q.id, q }))),
    ...(net?.social?.agentAsks ?? []).map((x) => why('agent:' + x.id, h(DkFriendAgentAsk, { key: 'f' + x.id, x }))),
    ...(net?.social?.requests ?? []).map((r) => why('friend:' + r.pk + ':' + (r.at ?? 0), h(DkRequest, { key: 'r' + r.pk, r }))),
    ...((net?.memoryPending ?? []).length ? [h(DkMemory, { key: 'm', xs: net.memoryPending })] : []),
    ...bad.map((w) => h(DkWfBad, { key: 'w' + w.id, w, reload: loadWf })),
    ...pcWfWait.map((w) => h('div', { key: 'ww' + w.id, className: 'dk-ibc need' }, h('div', { className: 'dk-ibt' }, I('list-checks'), h('b', null, tr('工作流「') + w.name + tr('」停在一步，等你确认'))),
      h('div', { className: 'dk-ibf flush' }, h(DkBtn, { kind: 'need', sm: true, onClick: () => dkGo('yusho-work', { wf: w.id }) }, '去看看')))),
  ]
  const d0 = new Date(); d0.setHours(0, 0, 0, 0)
  const doneToday = jlog.filter((x) => x.decision !== 'ask' && x.at >= d0.getTime()), doneOld = jlog.filter((x) => x.decision !== 'ask' && x.at < d0.getTime()).slice(0, 20)
  const st = jd?.stats ?? { total: 0, allow: 0, deny: 0, ask: 0, risky: 0 }
  const wrong = (x) => { flipPane(true); setTimeout(() => dkJudgeAsk?.(x), 50) }
  const row = (x) => h('div', { key: x.key, className: 'dk-jrow' },
    h('span', { className: 'dk-jic ' + x.decision }, I(x.decision === 'allow' ? 'check' : 'x')),
    h('span', { className: 'dk-jtx' }, h('b', null, tr(x.decision === 'allow' ? '同意了 · ' : '拒绝了 · ') + tr(DK_JKIND[x.kind] ?? '') + dkC() + x.title), h('small', null, x.reason + (x.remark ? tr(' · 备注“') + x.remark + '”' : '') + (x.tags?.length ? tr(' · 标签 ') + x.tags.join(dkL()) : ''))),
    h(DkTag, { tone: (DK_RISK[x.risk] ?? DK_RISK.mid)[0] }, (DK_RISK[x.risk] ?? DK_RISK.mid)[1]),
    h('span', { className: 'dk-tm' }, dkTime(x.at)),
    h(DkBtn, { kind: 'ghost', sm: true, onClick: () => wrong(x) }, '这条判断不对'))
  const doneN = doneToday.length
  return h(DkRoot, null, h(DkSplit, {
    main: [h(DkHead, { key: 'h', title: '需要你', sub: cat === 'todo' ? (assist ? '只放要你来定的事；简单、没风险的工作秘书已经替你办了' : '所有设备、所有群、所有工作流里等你来定的事') : '工作秘书替你判断、已经办了的事。哪条不对，点“这条判断不对”告诉她', right: [
        h(DkIb, { key: 'p', icon: 'app-window', tip: '纠正她的判断  Ctrl+\\', on: pane, onClick: () => flipPane() })] }),
      h('div', { key: 'cat', className: 'dk-inbox-cat' }, h(DkTabs, { items: [['todo', '等你处理', cards.length || ''], ['done', '工作秘书办过的', doneN || '']], value: cat, onChange: pickCat })),
      h('div', { key: 'b', className: 'dk-scroll' }, h('div', { className: 'dk-inner' },
        cat === 'todo' ? [
          cards.length ? cards : h(DkCalmEmpty, { key: 'e', title: '没有等你的事了', text: assist ? '工作秘书拿不准、或者有风险的才会到这里。新的也会弹桌面通知。' : '新的会在这里出现，也会弹桌面通知。' }),
          h(DkHandled, { key: 'handled' })]
        : [h('div', { key: 's', className: 'dk-stats dk-jstats' }, [['今天判断', st.total, ''], ['直接通过', st.allow, 'ok'], ['挡掉的', st.deny, ''], ['留给你', st.ask, 'need'], ['有风险', st.risky, 'bad']].map(([t, n, c]) => h('div', { key: t, className: 'dk-stat ' + c + (Number(n) === 0 ? ' zero' : '') }, h('b', null, n), h('small', null, t)))),
          !assist ? h(DkNote, { key: 'off', tone: 'plain', icon: 'info' }, h('span', null, tr('现在是“全部人工”：加好友、拉群这类事她不替你办。要她帮忙，到 设置 › 权限与审批 里打开；任务里的事看那件任务的权限有没有选“让工作秘书判断”。'))) : null,
          h(DkGh, { key: 'jh' }, '今天'),
          doneN ? h('div', { key: 'jl', className: 'dk-jlist' }, doneToday.map(row)) : h('p', { key: 'je', className: 'dk-hint' }, '今天她还没替你办事。'),
          doneOld.length ? h('details', { key: 'old', className: 'dk-jold' }, h('summary', null, tr('更早的 ') + doneOld.length + tr(' 件')), h('div', { className: 'dk-jlist' }, doneOld.map(row))) : null]))],
    pane: pane ? h(DkJudgePane, { jd, reload: reloadJ, onClose: () => flipPane(false) }) : null,
  }))
}
// 右栏：跟工作秘书说（纠正她 / 教她规矩）+ 她的规矩
function DkJudgePane({ jd, reload, onClose }) {
  const [tab, setTab] = useState('chat'), [text, setText] = useState(''), [ref, setRef] = useState(null), [busy, setBusy] = useState(false), box = useRef(null), end = useRef(null)
  useEffect(() => { dkJudgeAsk = (x) => { setTab('chat'); setRef(x); setText(''); setTimeout(() => box.current?.focus(), 30) }; return () => { dkJudgeAsk = null } }, [])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [jd?.chat?.length, tab])
  const send = async () => {
    const t = text.trim(); if (!t || busy) return
    setBusy(true)
    try { await api('POST', '/api/judge/teach', { text: t, ref: ref?.key ?? null }); setText(''); setRef(null); reload() } catch (e) { pcToast(e.message, true) }
    setBusy(false)
  }
  const rules = jd?.rules ?? []
  const delRule = (i) => api('POST', '/api/judge/rules', { rules: rules.filter((_, k) => k !== i) }).then(reload).catch((e) => pcToast(e.message, true))
  return [h('div', { key: 'h', className: 'dk-ptabs' }, h(DkTabs, { items: [['chat', '纠正她的判断'], ['rules', '她判断时会注意的', rules.length || '']], value: tab, onChange: setTab }), h('span', { className: 'dk-sp' }), h(DkIb, { icon: 'x', tip: '收起  Ctrl+\\', onClick: onClose })),
    tab === 'chat' ? h('div', { key: 'c', className: 'dk-jchat' },
      h('div', { className: 'dk-jmsgs' },
        (jd?.chat ?? []).length ? jd.chat.map((m, i) => h('div', { key: i, className: 'dk-jmsg ' + m.from }, h('p', null, m.text), h('small', null, dkTime(m.at))))
          : h('div', { className: 'dk-hint' }, h('p', null, '她做判断前，会先看懂上下文：这件事是谁、从哪来、在哪个任务或群里，你以前怎么批过类似的事，再决定直接办还是留给你。'), h('p', null, '哪条判断不对，或者你有自己的习惯，直接告诉她，最好说清为什么。比如：“同事拉我进的群，里面的人加我可以直接通过”“群里有人叫我的 Codex 改代码，一律先问我”。她会整理成一条要注意的事，以后照着判断。')),
        h('div', { ref: end })),
      h('div', { className: 'dk-jask' },
        ref ? h('div', { className: 'dk-jref' }, I('corner-down-right'), h('span', null, tr('说的是：') + tr(DK_JKIND[ref.kind] ?? '') + dkC() + ref.title + tr('（她') + tr(ref.decision === 'allow' ? '同意了' : ref.decision === 'deny' ? '拒绝了' : '留给你') + '）'), h(DkIb, { icon: 'x', tip: '不说这条了', onClick: () => setRef(null) })) : null,
        h('textarea', { ref: box, rows: 3, value: text, disabled: busy, placeholder: trx(ref ? '这条哪里判断错了？以后遇到这种情况该怎么办？' : '告诉她你的习惯，或者纠正一条判断'), onChange: (e) => setText(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send() } } }),
        h('div', { className: 'dk-jbar' }, h('small', null, 'Enter 发送'), h('span', { className: 'dk-sp' }), h(DkBtn, { kind: 'pri', sm: true, disabled: busy || !text.trim(), onClick: send }, busy ? '她在记…' : '告诉她'))))
    : h('div', { key: 'r', className: 'dk-pbody' }, rules.length ? h(DkSec, null, rules.map((r, i) => h(DkKv, { key: i, wide: true, k: h('span', { className: 'dk-file' }, h('span', { className: 'dk-jn' }, i + 1), h('span', null, r)) }, h(DkIb, { icon: 'x', tip: '删掉这条', onClick: () => delRule(i) }))))
      : h('p', { className: 'dk-hint' }, '还没有。你在“纠正她的判断”里说过的话，她会整理成一条条要注意的事放在这里，每次判断前都会先看一遍；不对的可以删掉。'))]
}
