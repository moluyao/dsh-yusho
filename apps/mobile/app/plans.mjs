// 计划：工作秘书想派活给电脑时，不直接派，先列一张“计划卡”（拆成几件、各交给谁），用户点“开始执行”才派。
//   开始后 3 秒内能撤销（还没真正发出去）；派出后能“全部叫停”；某一件出问题能重试、换别的 Agent 接手（带上进度）；
//   在做的时候用户又补充了要求，记下来，这件做完后接着让同一个 Agent 按补充改；全部做完由启动器转告一次总结。
// 计划存在 App 目录的 plans.json（最近 50 个）。任务本身（进度、审批、结果、产物）还是 net.mjs 管，这里只记“哪件对应哪个任务”。
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'

const HOLD_MS = 3000
const FINAL = new Set(['done', 'failed'])

export function createPlans({ dir, net, log = () => {}, changed = () => {} }) {
  const file = path.join(dir, 'plans.json')
  let plans = []; try { plans = JSON.parse(fs.readFileSync(file, 'utf8')) } catch {}
  const save = () => { fs.writeFileSync(file, JSON.stringify(plans.slice(-50))); changed() }
  const get = (id) => plans.find((p) => p.id === id)
  const task = (tid) => tid && net.tasks().find((t) => t.id === tid)
  const holds = new Map()

  // App 重启时还在“3 秒等待”里的：直接派出去（用户已经点了开始）
  for (const p of plans) if (p.status === 'starting') { p.status = 'proposed'; delete p.holdUntil }

  function propose({ title, jobs, lane = 'work' }) {
    const js = (jobs ?? []).map((j) => ({ agent: String(j.agent ?? '').trim().toLowerCase(), title: String(j.title ?? '').trim().slice(0, 40), instruction: String(j.instruction ?? '').trim().slice(0, 8000), ...(/^[\w-]{4,40}$/.test(String(j.continue_task ?? '')) ? { continueTask: String(j.continue_task) } : {}) })).filter((j) => j.agent && j.instruction).slice(0, 6)
    if (!js.length) throw new Error('计划里没有要做的事')
    const agents = new Set(net.members().flatMap((m) => m.agents))
    const bad = js.filter((j) => !agents.has(j.agent)).map((j) => j.agent)
    if (bad.length) throw new Error(`连上的电脑里没有：${[...new Set(bad)].join('、')}；能派给：${[...agents].join('、') || '（还没连上电脑）'}`)
    const p = { id: 'p_' + Date.now().toString(36) + randomBytes(2).toString('hex'), title: String(title ?? '').trim().slice(0, 40) || js[0].title || '一件活', lane, jobs: js.map((j) => ({ ...j, title: j.title || j.instruction.slice(0, 20), tasks: [], followups: [] })), status: 'proposed', at: Date.now() }
    plans.push(p); save(); return p
  }

  async function sendJob(p, j, instruction) {
    j.sending = true // 新任务记到计划里之前，别让“全部做完了没有”的检查看到上一个任务就判做完
    // 同一件活的补充、重试，以及助理说“接着之前那件改”的：都在电脑上同一个会话里接着做
    if (!j.thread) { const prev = j.continueTask ? net.tasks().find((x) => x.id === j.continueTask && x.agent === j.agent) : null; j.thread = prev?.thread ?? prev?.id ?? null }
    try { const t = await net.dispatch({ agent: j.agent, instruction, title: j.title, thread: j.thread ?? undefined }); t.planId = p.id; j.tasks.push(t.id); if (!j.thread) j.thread = t.thread }
    catch (e) { j.error = String(e?.message ?? e) }
    finally { delete j.sending }
  }
  async function launch(id) {
    const p = get(id); holds.delete(id)
    if (!p || p.status !== 'starting') return
    p.status = 'running'; p.startAt = Date.now(); delete p.holdUntil; save()
    for (const j of p.jobs) await sendJob(p, j, j.instruction)
    save(); log('计划派出去了：' + p.title)
  }
  function start(id) {
    const p = get(id); if (!p) throw new Error('没有这个计划')
    if (p.status !== 'proposed') throw new Error('这个计划已经' + (p.status === 'dropped' ? '不做了' : '开始了'))
    p.status = 'starting'; p.holdUntil = Date.now() + HOLD_MS; save()
    holds.set(id, setTimeout(() => launch(id).catch((e) => log('派计划出错：', e?.message)), HOLD_MS))
    return p
  }
  function undo(id) {
    const p = get(id); if (!p || p.status !== 'starting') throw new Error('已经派出去了，撤不回来；可以“全部叫停”')
    clearTimeout(holds.get(id)); holds.delete(id); p.status = 'proposed'; delete p.holdUntil; save(); return p
  }
  function drop(id) {
    const p = get(id); if (!p) throw new Error('没有这个计划')
    if (p.status === 'starting') undo(id)
    if (p.status !== 'proposed') throw new Error('已经开始了，要停就点“全部叫停”')
    p.status = 'dropped'; save(); return p
  }
  async function stop(id) {
    const p = get(id); if (!p) throw new Error('没有这个计划')
    if (p.status === 'starting') return undo(id)
    for (const j of p.jobs) { j.followups = []; const t = task(j.tasks.at(-1)); if (t && !FINAL.has(t.status)) await net.cancel(t.id).catch(() => {}) }
    p.stopped = Date.now(); save(); return p
  }
  /** 某一件重做：agent 不填就还交给原来的；换人时把上一个做到哪、说了什么带过去 */
  async function redo(id, i, agent) {
    const p = get(id), j = p?.jobs[i]; if (!j) throw new Error('没有这一件')
    j.sending = true; p.status = 'running'; delete p.reported; delete p.endAt // 先标“在重派”：取消旧任务引起的检查不会把计划判成做完
    const prev = task(j.tasks.at(-1))
    if (prev && !FINAL.has(prev.status)) await net.cancel(prev.id).catch(() => {})
    const to = String(agent || j.agent).toLowerCase()
    const ctx = prev ? [`[这件活之前交给过 ${prev.agent}，${prev.status === 'failed' ? '没做成：' + (prev.reason ?? '') : '没做完'}。`,
      prev.lines?.length ? '它做到的地方（最近几步）：\n' + prev.lines.slice(-8).join('\n') : '', prev.text ? '它最后说：' + String(prev.text).slice(0, 1500) : '',
      '请接着把它做完，已经做好的部分不用重做。]'].filter(Boolean).join('\n') : ''
    j.agent = to; delete j.error; p.status = 'running'; delete p.reported; delete p.endAt; delete p.stopped
    await sendJob(p, j, ctx ? j.instruction + '\n\n' + ctx : j.instruction); save(); return p
  }
  /** 在做的时候用户补充的要求：等这件做完，接着交给同一个 Agent 按补充改 */
  function addFollowup(id, i, text) {
    const p = get(id), j = p?.jobs[i]; if (!j) throw new Error('没有这一件')
    j.followups.push(String(text).trim().slice(0, 4000)); save(); return p
  }

  // 任务有变化：补充的要求接着派；全部到头了就把计划标成做完（启动器看到 done 且没 reported 就转告总结）
  let busy = false, again = false
  net.onChange(async function check() {
    if (busy) { again = true; return } busy = true; again = false
    let dirty = false
    try {
      for (const p of plans) {
        if (p.status !== 'running') continue
        for (const j of p.jobs) {
          const t = task(j.tasks.at(-1))
          if (t?.status === 'done' && t.settled && j.followups.length && !p.stopped) {
            const more = j.followups.splice(0); dirty = true; j.applied = [...(j.applied ?? []), ...more]
            await sendJob(p, j, `[接着你刚做完的「${j.title}」改。你上次交回的：${String(t.text ?? '').slice(0, 1500)}]\n\n用户补充的要求：\n${more.map((x) => '- ' + x).join('\n')}`)
          }
        }
        const last = p.jobs.map((j) => task(j.tasks.at(-1)))
        const over = p.jobs.every((j, k) => !j.sending && (j.error || (last[k] && FINAL.has(last[k].status) && last[k].settled && !j.followups.length)))
        if (over) { p.status = 'done'; p.endAt = Date.now(); dirty = true }
      }
      if (dirty) save()
    } finally { busy = false; if (again) check() } // 检查时又有变化：再查一遍，免得漏掉最后一次
  })

  /** 给界面看：计划加上每件的当前任务（状态、最近一步、多久没动静、交回的文件） */
  function view() {
    return plans.filter((p) => p.status !== 'dropped' || Date.now() - p.at < 86400000).map((p) => ({ ...p, jobs: p.jobs.map((j) => {
      const t = task(j.tasks.at(-1))
      return { agent: j.agent, title: j.title, instruction: j.instruction, error: j.error ?? null, followups: j.followups.length, tries: j.tasks.length, tasks: j.tasks, applied: j.applied ?? [],
        task: t ? { id: t.id, status: t.status, computer: t.computer, line: t.lines?.at(-1) ?? null, updated: t.updated, at: t.at, endAt: t.endAt ?? null, seconds: t.seconds ?? null, reason: t.reason ?? null, text: t.status === 'done' ? String(t.text ?? '').slice(0, 600) : null, approval: !!t.approval, artifacts: (t.artifacts ?? []).map(({ name, saved, size, type, error }) => ({ name, saved, size, type, error })) } : null }
    }) }))
  }
  /** 全部做完：给助理的总结材料 */
  function facts(p) { return p.jobs.map((j, k) => { const t = task(j.tasks.at(-1)); return `${k + 1}. ${j.title}（${j.agent}）：` + (j.applied?.length ? '（用户在做的过程中补充过要求，已经交给它按补充改了：' + j.applied.join('；') + '）' : '') + (j.error ? '没派出去：' + j.error : t ? net.report(t) : '没有任务') }).join('\n\n') }
  function markReported(id) { const p = get(id); if (p) { p.reported = true; save() } }

  return { propose, start, undo, drop, stop, redo, addFollowup, view, get, facts, markReported, list: () => plans }
}
