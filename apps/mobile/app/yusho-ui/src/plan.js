// ── 计划卡：工作秘书要派活时先列计划（拆成几件、各交给谁），你点“开始执行”才派；3 秒内能撤销；在做时能全部叫停；
//   某一件出问题（没做成、几分钟没动静）能重试、换别的 Agent 接手；全部做完显示交回的文件
const PST = { sent: '等电脑接单', running: '在做', need_approval: '等你批（在上面“需要你”里）', done: '做完了', failed: '没做成' }
const STALE_MS = 3 * 60 * 1000
const jobFin = (j) => !!j.error || j.task?.status === 'done' || j.task?.status === 'failed'
/** 交回的文件：两个以内直接列出；多了合成一行“交回 N 个文件”，点开再看 */
function FilesFold({ files }) {
  const [open, setOpen] = useState(files.length <= 2)
  if (open) return h('div', { className: 'pfiles' }, files.map((a) => h(Artifact, { key: a.key, a })), files.length > 2 ? h('button', { className: 'link', onClick: () => setOpen(false) }, '收起') : null)
  const names = files.map((a) => a.name), shown = names.slice(0, 2).join('、') + (names.length > 2 ? ' 等' : '')
  return h('button', { className: 'filesfold', onClick: () => setOpen(true), 'aria-expanded': false }, h('span', { className: 'rowic' }, I('folder')), h('span', { className: 'rowt' }, h('b', null, '交回 ' + files.length + ' 个文件'), h('small', null, shown)), I('chevron-down'))
}
function PlanCard({ p, onEdit, compact }) {
  const { net } = useStore()
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [open, setOpen] = useState(null), [arm, setArm] = useState(false), [waited, setWaited] = useState({}), [, tick] = useState(0)
  useEffect(() => { if (p.status !== 'starting' && p.status !== 'running') return; const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t) }, [p.status])
  const act = async (a, b) => { setBusy(true); setErr(''); try { await api('POST', '/api/plans/' + p.id + '/' + a, b ?? {}); await poll() } catch (e) { setErr(e.message) } setBusy(false) }
  const agents = [...new Set((net?.members ?? []).flatMap((m) => m.agents))]
  const jobs = p.jobs, n = jobs.length, okN = jobs.filter((j) => j.task?.status === 'done').length
  const files = jobs.flatMap((j) => (j.task?.status === 'done' ? j.task.artifacts : []).map((a) => ({ ...a, key: j.task.id + a.name })))
  const mins = p.startAt && p.endAt ? Math.max(1, Math.round((p.endAt - p.startAt) / 60000)) : null
  const head = p.status === 'proposed' ? '计划 · ' + n + ' 件' : p.status === 'starting' ? '马上派出' : p.status === 'running' ? (p.stopped ? '叫停了' : '在做 · 完成 ' + jobs.filter(jobFin).length + '/' + n) : p.status === 'done' ? (okN === n ? '全部做完了' : '做完 ' + okN + '/' + n + ' 件') + (mins ? ' · 用了 ' + mins + ' 分钟' : '') : '不做了'
  const doneFoot = h('div', { className: 'pfoot' },
    files.length ? h(FilesFold, { files }) : null,
    h('div', { className: 'pacts' }, h('button', { className: 'link', onClick: () => onEdit?.(p, 'more') }, I('square-pen'), '接着改'), h('button', { className: 'link', onClick: () => window.__yuOpen?.({ to: 'task' }) }, I('list-checks'), '在任务里看')))
  if (compact) return p.status === 'done' ? h('div', { className: 'plan compact' }, doneFoot) : null // 总结下面只放交回的文件和后续按钮，每件的结果看上面那张卡
  const row = (j, i) => {
    const t = j.task, st = j.error ? 'failed' : t?.status ?? (p.status === 'proposed' || p.status === 'starting' || p.status === 'dropped' ? 'todo' : 'sent')
    const quiet = t ? Date.now() - Math.max(t.updated ?? t.at, waited[i] ?? 0) : 0
    const stale = (st === 'running' || st === 'sent') && quiet > STALE_MS && !p.stopped
    const sub = st === 'todo' ? '交给 ' + agentName(j.agent) : st === 'failed' ? '没做成：' + (j.error ?? t?.reason ?? '') : st === 'done' ? '做完了 · ' + (t.seconds ?? '?') + ' 秒' + (t.artifacts.length ? ' · 交回 ' + t.artifacts.length + ' 个文件' : '')
      : stale ? Math.floor(quiet / 60000) + ' 分钟没动静了' : (PST[st] ?? st) + (t?.line ? ' · ' + String(t.line).slice(0, 40) : '')
    const others = agents.filter((a) => a !== j.agent)
    return h('div', { key: i, className: 'pjob ' + st + (stale ? ' stale' : '') },
      h('button', { className: 'pjrow', onClick: () => setOpen(open === i ? null : i), 'aria-expanded': open === i },
        h(AgentAv, { name: j.agent, size: 28 }),
        h('span', { className: 'pjt' }, h('b', null, j.title), h('small', null, sub + (j.followups ? ' · 还有 ' + j.followups + ' 条补充，做完接着改' : '') + (j.tries > 1 ? ' · 第 ' + j.tries + ' 次' : ''))),
        h('span', { className: 'pjs', 'aria-hidden': true }, st === 'done' ? I('check') : st === 'failed' ? I('x') : st === 'todo' ? null : h('span', { className: 'spin' }))),
      open === i ? h('div', { className: 'pjins' }, j.instruction) : null,
      (st === 'failed' || stale) && p.status === 'running' && !p.stopped ? h('div', { className: 'pjact' },
        stale ? h('button', { className: 'chip', onClick: () => setWaited({ ...waited, [i]: Date.now() }) }, '再等等') : null,
        h('button', { className: 'chip', disabled: busy, onClick: () => act('redo', { i }) }, st === 'failed' ? '重试' : '重新开始'),
        others.map((a) => h('button', { key: a, className: 'chip', disabled: busy, onClick: () => act('redo', { i, agent: a }) }, '换给 ' + agentName(a))),
        stale && t ? h('button', { className: 'chip bad', disabled: busy, onClick: () => api('POST', '/api/cancel', { task_id: t.id }).then(poll) }, '叫停这件') : null) : null)
  }
  const left = p.holdUntil ? Math.max(0, Math.ceil((p.holdUntil - Date.now()) / 1000)) : 0
  return h('div', { className: 'plan ' + p.status, role: 'group', 'aria-label': '计划：' + p.title },
    h('p', { className: 'phead' }, I(p.status === 'done' ? 'check' : 'list-checks'), h('b', null, p.title), h('small', null, head)),
    h('div', { className: 'pjobs' }, jobs.map(row)),
    p.status === 'proposed' ? h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: () => onEdit?.(p, 'edit') }, '修改'), h(Btn, { disabled: busy, onClick: () => act('start') }, '开始执行')) : null,
    p.status === 'proposed' ? h('button', { className: 'link', disabled: busy, onClick: () => act('drop') }, '不做了') : null,
    p.status === 'starting' ? h('div', { className: 'phold', role: 'status' }, h('span', null, left + ' 秒后派出'), h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: () => act('undo') }, '撤销')) : null,
    p.status === 'running' && !p.stopped ? h('button', { className: 'link bad', disabled: busy, onClick: () => (arm ? (setArm(false), act('stop')) : setArm(true)) }, arm ? '确认全部叫停（已经做了的改动不会撤回）' : '全部叫停') : null,
    h(Err, { msg: err }))
}
/** 有在做的计划时又说话：问这是补充给它，还是另起一件 */
function AddOrNew({ text, plan, onNew, onDone }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const open = plan.jobs.map((j, i) => [j, i]).filter(([j]) => !jobFin(j))
  const add = async (i) => { setBusy(true); try { await api('POST', '/api/plans/' + plan.id + '/followup', { i, text }); await poll(); onDone() } catch (e) { setErr(e.message); setBusy(false) } }
  return h(Card, { need: true }, h('p', { className: 'needt' }, I('message-circle'), '“' + text.slice(0, 40) + '”'),
    h(Hint, null, '「' + plan.title + '」还在做。这句话是补充给它（做完接着按这句改），还是另起一件？'),
    h('div', { className: 'chips' }, open.map(([j, i]) => h('button', { key: i, className: 'chip', disabled: busy, onClick: () => add(i) }, '补充给' + (open.length > 1 ? '「' + j.title + '」' : agentName(j.agent)))),
      h('button', { className: 'chip', disabled: busy, onClick: onNew }, '另起一件')), h(Err, { msg: err }))
}
