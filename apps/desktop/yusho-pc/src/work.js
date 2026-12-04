// 除了按时间还能怎么叫它：“ · 手机、群里也能叫”
const dkWfCalls = (w) => { const p = w.call?.phone !== false, g = !!w.call?.group; return p || g ? tr(p && g ? ' · 手机、群里也能叫' : p ? ' · 手机上也能叫' : ' · 群里也能叫') : '' }
// “在跑：第 2 / 3 步”“等你：第 3 步”：英文整句写，不按段翻
const dkStepOf = (lab, i, n) => UI_LANG === 'en' ? (lab === '在跑' ? 'Running: ' : lab === '等你' ? 'Waiting on you: ' : '') + 'step ' + i + (n ? ' of ' + n : '') : (lab ? lab + '：' : '') + '第 ' + i + (n ? ' / ' + n : '') + ' 步'
// ── 工作台（v6 §9）：工作流（反复做的多步流程，自动化也在这）+ 网站和工具（Agent 在这台电脑上做的网页）
const DK_RUNTAG = { stale: ['dim', '没跑完'], run: ['run', '在跑'], wait: ['need', '等你'], ok: ['ok', '做完了'], bad: ['danger', '没做成'], done: ['ok', '做完了'], gone: ['dim', '找不到了'] } // 状态词只有这几种（不再“成功”“做完了”混用）
// 运行结果是模型写的 markdown：列表、卡片里只要一句干净的话（去掉 **、`、#、列表符号和 emoji）
const dkRunState = (r) => ((r.state === 'ok' || r.state === 'done') && /需要你(来)?(确认|批|回答|决定|选|处理|授权)|等你(来)?(确认|回复|处理)|要你确认|待你确认/.test(String(r.text ?? '')) ? 'wait' : r.state === 'run' && Date.now() - (r.at ?? 0) > 60 * 60_000 ? 'stale' : r.state)
const dkPlain = (t) => String(t ?? '').replace(/[*_`#>]+/g, '').replace(/[：:]?[ \t]*\n+\s*(?:\d+[.、)]|[-•])\s+/g, '；').replace(/^；/, '').replace(/^\s*[-•]\s*/gm, '').replace(/\p{Extended_Pictographic}️?/gu, '').replace(/\s+/g, ' ').replace(/[：:]?\s+\d+[.、)]\s+/g, '；').replace(/[：:]\s*(?=$|[，。；])/g, '').replace(/；{2,}/g, '；').replace(/([：:])\s+/g, '：').trim()
const dkWhoName = (k) => (k === 'me' ? tr('你自己') : String(k).startsWith('device:') ? k.slice(7) : k === 'self' ? tr('这台电脑的 DSH') : dkAgName(k))
const DkWhoAv = ({ k }) => (k === 'me' ? h('span', { className: 'dk-av xs', style: { background: 'var(--need)' } }, I('user-round')) : String(k).startsWith('device:') ? h('span', { className: 'dk-av ag xs', style: { background: '#5B3FB0' } }, I('laptop')) : h(DkAgAv, { a: k === 'self' ? 'dsh' : k, size: 'xs' }))
// 列表里“上次 / 现在”那一格
function dkWfLast(w) {
  const r = w.run, n = w.steps.length
  if (w.fails >= 3) return [h('span', { key: 'b', className: 'dk-bad' }, tr('连续 3 次没做成 · 已暂停'))]
  if (r?.state === 'run' && dkRunState({ ...r, at: r.at ?? w.last }) === 'stale') return [h('span', { key: 'x', className: 'dk-dimt' }, dkTime(r.at ?? w.last) + tr(' 开始的那次没跑完'))]
  if (r?.state === 'run') return [h('span', { key: 's', className: 'dk-spin' }), dkStepOf('在跑', Math.min(r.step + 1, n), n)]
  if (r?.state === 'wait') return [h('span', { key: 'w', className: 'dk-needt' }, dkStepOf('等你', Math.min(r.step + 1, n)))]
  if (r?.state === 'bad') return [h('span', { key: 'b', className: 'dk-bad' }, dkTime(w.last) + tr(' 没做成') + (r.why ? ' · ' + r.why : ''))]
  if (r && dkRunState({ ...r, at: w.last }) === 'wait') return [h('span', { key: 'w', className: 'dk-needt' }, tr('停在一步，等你确认'))]
  if (w.last) return [dkTime(w.last) + ' ' + tr(r?.state === 'ok' ? '做完了' : '跑过') + (r?.text ? ' · ' + dkPlain(r.text) : '')]
  return [tr('还没跑过')]
}
function DkWfList({ items, onOpen, onRun, onToggle }) {
  return h('div', { className: 'dk-wfl' }, items.map((w) => {
    const manual = w.trig.kind === 'manual', on = w.status === 'active', bad = w.fails >= 3, who = [...new Set(w.steps.map((s) => s.who))], running = w.run?.state === 'run' && dkRunState({ ...w.run, at: w.run.at ?? w.last }) !== 'stale'
    return h('div', { key: w.id, className: 'dk-wfr', role: 'button', tabIndex: 0, onClick: () => onOpen(w.id), onKeyDown: (e) => { if (e.key === 'Enter') onOpen(w.id) } },
      h('span', { className: 'dk-wfi' + (bad ? ' bad' : '') }, I(w.trig.kind === 'every' ? 'repeat' : 'list-checks')),
      // 步骤排成一条横的流水线（要你来的那步标橙色）；放不下的往右渐隐，名字悬停能看全
      h('span', { className: 'dk-wft' }, h('b', null, w.name), h('small', { className: 'dk-wfpipe', title: w.steps.map((s) => s.n).join(' → ') }, w.steps.map((s, i) => [i ? h('i', { key: 'a' + i, 'aria-hidden': true }, '›') : null, h('span', { key: 's' + i, className: s.who === 'me' ? 'me' : '' }, s.n)]))),
      h('span', { className: 'dk-wfe' }, who.slice(0, 4).map((k) => h(DkWhoAv, { key: k, k }))),
      h('span', { className: 'dk-wfg' }, I(manual ? 'hand' : on ? 'clock' : 'pause'), manual ? tr('手动') : on ? pcWfTrig(w.trig) : tr('已暂停')),
      h('span', { className: 'dk-wfla' }, dkWfLast(w)),
      h(DkBtn, { sm: true, disabled: running, onClick: (e) => { e.stopPropagation(); onRun(w) }, icon: 'zap' }, '跑一次'),
      manual ? h('span', { className: 'dk-wfsp' }) : h('span', { onClick: (e) => e.stopPropagation() }, h(DkSw, { checked: on, onChange: (v) => onToggle(w, v), label: '按时间自动跑' })))
  }))
}
// 详情：左步骤（跑的时候每步打勾 / 转圈 / 等你），右运行记录、最近的产出、最近一次的过程
function DkWfDetail({ w, onBack, onEdit, onRun, onGone }) {
  const { pcDsh } = useStore()
  const [runs, setRuns] = useState(null)
  const load = () => api('GET', '/api/pc/workflows/runs?id=' + w.id).then((j) => setRuns(j.runs)).catch(() => setRuns([]))
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t) }, [w.id])
  const cur = runs?.[0], n = w.steps.length, live = cur && (cur.state === 'run' || cur.state === 'wait') && dkRunState({ ...cur, at: cur.at ?? w.last }) !== 'stale' // 一小时前开始、到现在还“在跑”的算没跑完：可以再跑
  const ask = cur ? (pcDsh ?? []).find((x) => x.sessionId === cur.sid) : null
  // 等你在哪一步：模型照规矩写了进度标记就用它；没写、又是在问你（不是要批），就算在第一个“要你来”的步骤
  const meAt = w.steps.findIndex((x, i) => x.who === 'me' && i >= (cur?.step ?? 0))
  const at = cur?.state === 'wait' && ask?.kind !== 'approval' && meAt >= 0 ? meAt : cur?.step ?? 0
  const st = (i) => (!cur ? '' : i < at ? 'done' : i === at ? (cur.state === 'run' ? 'run' : cur.state === 'wait' ? 'wait' : cur.state === 'bad' ? 'bad' : '') : (cur.state === 'ok' || cur.state === 'done') ? 'done' : '')
  const del = async () => { if (!await dkConfirm(trx('删掉这条工作流？跑过的任务还留在左栏“任务”里。'), { danger: true, ok: trx('删掉') })) return; api('DELETE', '/api/pc/workflows?id=' + w.id).then(onGone).catch((x) => pcToast(x.message, true)) }
  const manual = w.trig.kind === 'manual'
  return [h(DkHead, { key: 'h', back: { onClick: onBack, tip: '回工作台' }, title: w.name, tags: h(DkTag, { tone: 'brand' }, '工作流'), sub: [I('clock', null), manual ? tr('手动') : w.status === 'active' ? pcWfTrig(w.trig) : tr('已暂停'), dkWfCalls(w)],
      right: [h(DkBtn, { key: 'd', kind: 'danger-o', sm: true, icon: 'trash-2', onClick: del }, '删掉'), h(DkBtn, { key: 'a', kind: 'ghost', sm: true, icon: 'sparkles', onClick: () => onEdit(true) }, '让工作秘书改'), h(DkBtn, { key: 'e', kind: 'ghost', sm: true, icon: 'calendar-clock', onClick: () => onEdit(false) }, '改步骤和时间'), h(DkBtn, { key: 'r', kind: 'pri', sm: true, icon: 'zap', disabled: live, onClick: onRun }, '跑一次')] }),
    h('div', { key: 'b', className: 'dk-scroll' }, h('div', { className: 'dk-wfd' },
      h('div', null,
        w.fails >= 3 ? h(DkNote, { tone: 'need', icon: 'circle-alert' }, tr('连续 3 次没做成，先暂停了：') + (w.lastError || '')) : null,
        h('h4', { className: 'dk-h4' }, '步骤'),
        live ? h('div', { className: 'dk-wfprog' }, h('span', { className: 'dk-bar' }, h('i', { style: { width: Math.round((at / n) * 100) + '%' } })), h('span', null, cur.state === 'wait' ? dkStepOf('等你', at + 1) : dkStepOf('', Math.min(at + 1, n), n))) : null,
        h('div', { className: 'dk-wfsteps' }, w.steps.map((s, i) => [
          h('div', { key: 's' + i, className: 'dk-wfst ' + st(i) }, h('span', { className: 'num' }, st(i) === 'done' ? I('check') : st(i) === 'run' ? h('span', { className: 'dk-spin' }) : i + 1),
            h('span', { className: 'tx' }, h('b', null, s.n), h('small', null, h(DkWhoAv, { k: s.who }), dkWhoName(s.who), String(s.who).startsWith('device:') ? h('span', { className: 'dk-route relay' }, I('globe'), tr('经中继')) : s.who === 'me' ? h(DkTag, { tone: 'need' }, '要你来') : null))),
          st(i) === 'wait' ? h('div', { key: 'w' + i, className: 'dk-ibc need dk-wfask' }, h('div', { className: 'dk-ibt' }, h('b', null, ask ? (ask.kind === 'approval' ? tr('要你批：') : tr('在问你：')) + pcDshText(ask) : tr('这一步要你来'))),
            h('div', { className: 'dk-ibf flush' }, ask?.kind === 'approval' ? [h(DkBtn, { key: 'y', kind: 'need', sm: true, onClick: () => ask.answer('allowed-once').catch(() => {}) }, '允许这一次'), h(DkBtn, { key: 'n', kind: 'ghost', sm: true, onClick: () => ask.answer('rejected').catch(() => {}) }, '拒绝')] : null,
              h(DkBtn, { kind: ask?.kind === 'approval' ? 'ghost' : 'need', sm: true, onClick: () => pcOpenSession(cur.sid) }, ask?.kind === 'approval' ? '看那件任务' : '去回答'))) : null])),
        h('p', { className: 'dk-wfhint' }, '每一步可以交给这台电脑的 DSH、Codex / Claude Code（子 Agent）、别的电脑，或者你自己。每次跑都在左栏“任务”里开一件任务。')),
      h('div', null,
        h('h4', { className: 'dk-h4' }, '运行记录'),
        runs == null ? h('p', { className: 'dk-hint' }, '读取中…') : runs.length ? h(DkSec, null, runs.map((r) => h(DkKv, { key: r.sid + r.at, k: (new Date(r.at).toDateString() === new Date().toDateString() ? '' : dkTime(r.at) + ' ') + new Date(r.at).toTimeString().slice(0, 5), v: h('span', { className: 'dk-clamp2' }, dkPlain(r.why || r.text) || tr(dkRunState(r) === 'stale' ? '开始后一直没跑完，可以再跑一次' : r.state === 'run' ? '正在跑…' : r.state === 'wait' ? '停在一步，等你来' : '')) }, h(DkTag, { tone: DK_RUNTAG[dkRunState(r)]?.[0] }, DK_RUNTAG[dkRunState(r)]?.[1] ?? r.state)))) : h('p', { className: 'dk-hint' }, '还没跑过。点“跑一次”试试。'),
        cur?.outputs?.length ? [h('h4', { key: 'oh', className: 'dk-h4' }, '最近的产出'), h(DkSec, { key: 'os' }, cur.outputs.map((f) => h(DkKv, { key: f, k: h('span', { className: 'dk-file' }, I('file-text'), f.split(/[\\/]/).pop()), v: h('span', { className: 'dk-mono dim' }, f) })))] : null,
        cur ? [h('h4', { key: 'ph', className: 'dk-h4' }, '最近一次的过程'), h(DkBtn, { key: 'pb', icon: 'list-checks', onClick: () => pcOpenSession(cur.sid) }, '打开那次任务')] : null)))]
}

// 网站和工具：工作区里带 index.html 的文件夹（Agent 做的网页），在一个单独的本机地址上预览
function DkToolThumb({ src }) {
  return h('div', { className: 'dk-tthumb' }, h('iframe', { src, title: '', tabIndex: -1, 'aria-hidden': true, sandbox: 'allow-scripts allow-same-origin', loading: 'lazy' }))
}
function DkTools({ data, onOpen }) {
  const make = () => dkNewTask(tr('帮我做一个网页工具：') + '\n' + tr('（在工作区里新建一个文件夹放它，入口是 index.html，用本地文件，不连外网）'))
  return [h(DkNote, { key: 'n', tone: 'plain' }, '这台电脑上的 Agent 给你做的网页和工具都在这里（工作区里带 index.html 的文件夹），只在这台电脑上打开。'),
    h('div', { key: 'g', className: 'dk-tgrid' },
      (data?.items ?? []).map((t) => h('button', { key: t.id, className: 'dk-tcard', onClick: () => onOpen(t) },
        h(DkToolThumb, { src: data.base + encodeURI(t.id) + '/' }),
        h('span', { className: 'dk-tmeta' }, h('b', null, t.name), h(DkTag, null, '网页')),
        h('small', null, t.desc || tr('工作区 / ') + t.id),
        h('span', { className: 'dk-tfoot' }, h(DkTag, { tone: 'dim', icon: 'laptop' }, '只在本机'), h('span', { className: 'dk-sp' }), dkTime(t.at) + ' ' + tr('更新')))),
      h('button', { className: 'dk-tcard dk-tnew', onClick: make }, I('plus'), h('b', null, '做一个新的'), h('small', null, '说一句想要什么，Agent 写好放这里')))]
}
function DkToolView({ t, base, onBack }) {
  const url = base + encodeURI(t.id) + '/'
  const [k, setK] = useState(0)
  return [h(DkHead, { key: 'h', back: { onClick: onBack, tip: '回工作台' }, title: t.name, tags: h(DkTag, null, '网页'), sub: tr('工作区 / ') + t.id,
      right: [h(DkBtn, { key: 'a', kind: 'ghost', sm: true, icon: 'sparkles', onClick: () => dkNewTask(tr('改一下工作区里的 ') + t.id + '/index.html：') }, '让工作秘书改'),
        h(DkIb, { key: 'r', icon: 'refresh-cw', tip: '刷新', onClick: () => setK((x) => x + 1) }),
        h(DkIb, { key: 'o', icon: 'app-window', tip: '在新窗口打开', onClick: () => window.open(url, '_blank', 'noopener') })] }),
    h('div', { key: 'b', className: 'dk-scroll' }, h('div', { className: 'dk-inner w1000' },
      h('div', { className: 'dk-browser' }, h('div', { className: 'dk-bbar' }, h('i'), h('i'), h('i'), h('span', null, url)),
        h('iframe', { key: k, src: url, title: t.name, sandbox: 'allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads' }) /* allow-same-origin：它自己的来源是 127.0.0.1:8778，和 DSH、内核都不是同一个，碰不到它们；有了才能用本地存储 */),
      h('p', { className: 'dk-wfhint' }, '这是 Agent 写的页面，只在这台电脑上能看。它在一个单独的本机地址上打开，碰不到鱼Sho 和 DSH 的数据。')))]
}

function DkWork() {
  const [go] = useDkGo('yusho-work', null)
  const [q, setQ] = useState(''), setTab = () => {}, [items, setItems] = useState(null), [tools, setTools] = useState(null), [open, setOpen] = useState(null), [tool, setTool] = useState(null), [err, setErr] = useState('')
  const load = () => api('GET', '/api/pc/workflows').then((j) => { setItems(j.items); setErr('') }).catch((e) => { setItems((x) => x ?? []); setErr(e.message) })
  const loadTools = () => api('GET', '/api/pc/tools').then(setTools).catch(() => setTools({ items: [] }))
  useEffect(() => { load(); loadTools(); const t = setInterval(load, 8000); const t2 = setInterval(loadTools, 30000); return () => { clearInterval(t); clearInterval(t2) } }, [])
  useEffect(() => { if (go?.wf) { setTab('wf'); setOpen(go.wf) } else if (go?.tab) setTab(go.tab) }, [go])
  useEffect(() => { if (pcWfOpen) { setOpen(pcWfOpen); pcWfOpen = null } }, [])
  const run = (w) => api('POST', '/api/pc/workflows/run?id=' + w.id, {}).then(() => { pcToast(tr('开始跑了：') + w.name); setTimeout(load, 1500) }).catch((x) => pcToast(x.message, true))
  const toggle = (w, on) => api('POST', '/api/pc/workflows/toggle?id=' + w.id, { on }).then(load).catch((x) => pcToast(x.message, true))
  const cur = open && typeof open === 'string' ? items?.find((w) => w.id === open) : null
  if (open === 'new' || open?.edit) return h(DkRoot, null, h('div', { className: 'dk-scroll' }, h('div', { className: 'dk-inner w960 yu-pc' }, h(PcFlowEdit, { w: open === 'new' ? null : open.edit, ai: open === 'new' || !!open.ai, onDone: (saved) => { load(); setOpen(saved ? saved.id : open?.edit?.id ?? null) } }))))
  if (cur) return h(DkRoot, null, h(DkWfDetail, { w: cur, onBack: () => setOpen(null), onEdit: (ai) => setOpen({ edit: cur, ai }), onRun: () => run(cur), onGone: () => { setOpen(null); load() } }))
  if (tool && tools) return h(DkRoot, null, h(DkToolView, { t: tool, base: tools.base, onBack: () => setTool(null) }))
  const ql = q.trim().toLowerCase(), hitQ = (...xs) => !ql || xs.some((x) => String(x ?? '').toLowerCase().includes(ql))
  const itemsF = items == null ? null : items.filter((w) => hitQ(w.name, ...w.steps.map((x) => x.n)))
  const toolsF = tools == null ? null : { ...tools, items: (tools.items ?? []).filter((t) => hitQ(t.name, t.title, t.dir)) }
  const makeTool = () => dkNewTask(tr('帮我做一个网页工具：') + '\n' + tr('（在工作区里新建一个文件夹放它，入口是 index.html，用本地文件，不连外网）'))
  return h(DkRoot, null,
    h(DkHead, { title: '工作台', sub: '今天做了什么、Agent 给你做的网站和工具、反复做的流程', right: [h('label', { key: 'q', className: 'dk-wbq' }, I('search'), h('input', { value: q, onChange: (e) => setQ(e.target.value), placeholder: trx('搜任务、工具、工作流'), 'aria-label': trx('搜索工作台') })), ] }),
    // 12-01 用户：三栏并排太挤。上面 2/3 两栏（今天 | 网站和工具），下面 1/3 整宽一条放工作流（流程是横着走的，整宽才放得下一行步骤）；每块自己滚
    h('div', { className: 'dk-wbx' },
      h('section', { className: 'dk-wbcol dk-wbx-today', 'aria-label': trx('今天') }, h('div', { className: 'dk-wbh' }, h('b', null, '今天'), h('span', { className: 'dk-sp' }), h('button', { className: 'dk-link', onClick: () => pcCtx?.get('layout')?.selectPanel(null) }, I('plus'), tr('新任务'))), h(DkWorkToday, { q: ql })),
      h('section', { className: 'dk-wbcol dk-wbx-tools', 'aria-label': trx('网站和工具') }, h('div', { className: 'dk-wbh' }, h('b', null, '网站和工具'), h('small', null, String(toolsF?.items?.length ?? '')), h('span', { className: 'dk-sp' }), h('button', { className: 'dk-link', onClick: makeTool }, I('plus'), tr('做一个'))), h('div', { className: 'dk-scroll' }, h(DkTools, { data: toolsF, onOpen: setTool }))),
      h('section', { className: 'dk-wbcol dk-wbx-flow', 'aria-label': trx('工作流') }, h('div', { className: 'dk-wbh' }, h('b', null, '工作流'), h('small', null, String(itemsF?.length ?? '')),
          h(DkIb, { icon: 'info', tip: '原来的“自动化”也在这里：给工作流设一个时间，它就会自己跑。连续 3 次没做成会暂停，并进“需要你”。' }),
          h('span', { className: 'dk-sp' }),
          h('button', { className: 'dk-link', onClick: () => pcCtx?.get('layout')?.selectPanel('schedules') }, I('calendar-clock'), tr('在 DSH 的“自动化任务”里看（同一份）')),
          h('button', { className: 'dk-link', onClick: () => setOpen('new') }, I('plus'), tr('新工作流'))),
        h('div', { className: 'dk-scroll' }, err ? h(DkNote, { tone: 'need' }, err) : null,
          itemsF == null ? h('p', { className: 'dk-hint' }, '读取中…') : itemsF.length ? h(DkWfList, { items: itemsF, onOpen: setOpen, onRun: run, onToggle: toggle }) : h('p', { className: 'dk-hint dk-wbempty' }, ql ? '没有符合的工作流' : '还没有工作流。把反复做的事拆成几步，每步交给谁做，可以到点自己跑。')))))
}

// ── 工作台 › 今天（App 的“今天的工作”，电脑版按这台电脑上的 DSH 任务算）：今天做了几件、在做 / 等你 / 做完，
//    一件件列出来（点了打开那件任务），工作秘书写的今日总结（能回看前几天）
function DkWorkToday({ q = '' }) {
  const v = useDkSessions(), { pcDsh } = useStore()
  const [d, setD] = useState(null), [busy, setBusy] = useState(false), [past, setPast] = useState(null), [more, setMore] = useState(false)
  const load = () => api('GET', '/api/work-summary').then(setD).catch(() => setD({}))
  useEffect(() => { load() }, [])
  const ts = (s) => (typeof s.updatedAt === 'number' ? s.updatedAt : Date.parse(s.updatedAt ?? 0) || 0)
  const day0 = new Date(); day0.setHours(0, 0, 0, 0)
  const all = (v?.ids ?? []).map((i) => v.byId[i]).filter((x) => x && !x.blank && !x.parentId && ts(x) >= day0.getTime()).sort((a, b) => ts(b) - ts(a))
  const list = q ? all.filter((x) => String(x.displayTitle || x.title || '').toLowerCase().includes(q)) : all
  const st = (s) => { const p = (pcDsh ?? []).find((x) => x.sessionId === s.id); return p ? 'need' : s.running ? 'run' : 'ok' }
  const n = { need: 0, run: 0, ok: 0 }; for (const s of list) n[st(s)]++
  const fromOf = (s) => ({ phone: '从手机派来的', workflow: '工作流', secretary: '交给工作秘书的' })[PC_ORIGIN[s.id]?.kind] ?? ''
  const gen = async () => { setBusy(true); try { await api('POST', '/api/work-summary', { dsh: list.map((s) => ({ at: ts(s), title: s.displayTitle || s.title || '', state: { need: '等你', run: '在做', ok: '结束了' }[st(s)], from: fromOf(s) })) }); await load() } catch (e) { pcToast(e.message, true) } setBusy(false) }
  const sum = d?.summary
  return h('div', { className: 'dk-scroll' }, h('div', { className: 'dk-today' },
    h('div', { className: 'dk-stats' }, [['今天任务', list.length, ''], ['在做', n.run, 'run'], ['等你', n.need, 'need'], ['结束了', n.ok, 'ok'], ['手机派的', d?.tasks ?? 0, '']].map(([t, x, c]) => h('div', { key: t, className: 'dk-stat ' + c + (Number(x) === 0 ? ' zero' : '') }, h('b', null, x), h('small', null, t)))),
    h(DkSec, { title: '工作秘书写的今日总结' },
      sum ? [h('div', { key: 's', className: 'dk-sum' + (more ? '' : ' clip') }, h(Md, { text: sum.text })), h('button', { key: 'm', className: 'dk-link dk-summore', onClick: () => setMore(!more) }, tr(more ? '收起' : '展开全文'))] : h('p', { className: 'dk-hint' }, list.length ? '还没写。点下面让工作秘书按今天的任务写一份：做成了什么、还卡着什么、明天接着做什么。' : '有了任务以后，工作秘书可以按今天做的写一份总结。'),
      h('div', { className: 'dk-ibf' }, h(DkBtn, { kind: sum ? 'ghost' : 'pri', sm: true, icon: 'sparkles', disabled: busy || !list.length, onClick: gen }, busy ? '正在写…' : sum ? '重新写' : '写今天的总结'), h('span', { className: 'dk-sp' }), (d?.past ?? []).length ? h('button', { className: 'dk-link', onClick: () => setPast(past ? null : d.past) }, past ? tr('收起前几天') : tr('看前几天')) : null),
      past ? past.map((x) => h('div', { key: x.day, className: 'dk-sum old' }, h('b', null, x.day), h(Md, { text: x.text }))) : null),
    h(DkGh, null, '今天的任务'),
    list.length ? h(DkSec, null, list.map((s) => { const k = st(s); return h(DkKv, { key: s.id, wide: true, k: h('span', { className: 'dk-file' }, I('list-checks'), h('span', null, h('b', null, s.displayTitle || s.title || tr('（没有标题）')), h('small', null, new Date(ts(s)).toTimeString().slice(0, 5) + (fromOf(s) ? ' · ' + tr(fromOf(s)) : '')))), onClick: () => pcOpenSession(s.id) }, h(DkTag, { tone: k === 'need' ? 'need' : k === 'run' ? 'run' : 'dim' }, { need: '等你', run: '在做', ok: '结束了' }[k])) })) : h('div', { className: 'dk-wtoday' }, h(DkCalmEmpty, { icon: 'list-checks', title: '今天还没有任务', text: '新任务、交给工作秘书的、手机派来的、工作流跑的，都会列在这里' }))))
  // 12-03 用户：这里不放 App 的大头像（和“需要你”清空时一样，用浅色圆底里一个线条图标）；它在页面中间一节里，上下留白比整页空状态收一些（pages.css .dk-wtoday）
}

// ── 工作台右上角“源”（11-29 用户：像群晖套件中心的“套件来源”，加一个地址，就把那个插件 / 技能市场整个接进来）。
// 用的是 DSH 自己的“自定义插件索引”：地址可以是直接给 JSON 的网址，也可以是 Git 仓库（GitHub 上开源的插件市场）。
// 浏览、安装在 DSH 插件页的“发现”里（装的时候有进度、兼容检查、能取消，都是 DSH 的）；这里管有哪些源、每个源读得到读不到
const DK_SRC_EX = [['git+https://github.com/<用户>/<仓库>.git', 'GitHub 上的插件市场仓库（默认读仓库根目录的 index.json）'], ['https://example.com/index.json', '直接给 JSON 的网址']]
const dkMkTitle = (t) => (t && typeof t === 'object' ? t[UI_LANG === 'en' ? 'en' : 'zh-CN'] ?? t.zh ?? t.en ?? Object.values(t)[0] : t) || ''
function DkSources({ onBack }) {
  const { dkR: rev } = useStore()
  const pm = dkR.pluginMarket
  const [xs, setXs] = useState(null), [url, setUrl] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [counts, setCounts] = useState({})
  const load = async () => { if (!pm) return; try { const l = await dkUnwrap(await pm.listIndexes()); setXs(l ?? []) } catch (e) { setErr(e.message); setXs([]) } }
  useEffect(() => { load() }, [!!pm, rev])
  // 每个源读一次：有多少个插件（顺便让“标题、描述”有值；读失败的会在列表里标出来）
  useEffect(() => { if (!pm || !xs) return; for (const x of xs) if (counts[x.url] === undefined) { setCounts((c) => ({ ...c, [x.url]: null })); dkUnwrap(pm.search(x.url, { text: '', limit: 1 })).then((r) => { setCounts((c) => ({ ...c, [x.url]: r?.total ?? 0 })); load() }).catch((e) => setCounts((c) => ({ ...c, [x.url]: { error: e.message } }))) } }, [xs?.length])
  const save = async (urls) => { setBusy(true); setErr(''); try { await dkUnwrap(await pm.setIndexes(urls)); await load() } catch (e) { setErr(e.message) } setBusy(false) }
  const add = () => { const u = url.trim(); if (!u) return; if ((xs ?? []).some((x) => x.url === u)) { setErr(tr('这个源已经加过了')); return } save([...(xs ?? []).map((x) => x.url), u]).then(() => setUrl('')) }
  const del = async (u) => { if (await dkConfirm(trx('不再用这个源？已经装上的插件不受影响。'), { ok: trx('不再用') })) save((xs ?? []).map((x) => x.url).filter((x) => x !== u)) }
  const browse = () => pcCtx?.get('layout')?.selectPanel('plugins')
  return [h(DkHead, { key: 'h', title: '源', sub: '插件和技能从哪里来：加一个市场的地址，里面的插件就能在 DSH 插件页的“发现”里浏览、一键安装', back: onBack, right: [h(DkBtn, { key: 'b', kind: 'pri', sm: true, icon: 'layout-grid', onClick: browse }, '去浏览、安装')] }),
    h('div', { key: 'b', className: 'dk-scroll' }, h('div', { className: 'dk-inner', style: { maxWidth: 760 } },
      !pm ? h(DkNote, { tone: 'plain', icon: 'info' }, h('span', null, tr('DSH 的“自定义插件索引”还没准备好（刚启动时等几秒）。'))) : null,
      h(DkSec, { title: '加一个源' },
        h('div', { className: 'dk-srcadd' },
          h('input', { value: url, disabled: busy || !pm, placeholder: 'git+https://github.com/…/….git  或  https://…/index.json', onChange: (e) => { setUrl(e.target.value); setErr('') }, onKeyDown: (e) => { if (e.key === 'Enter') add() } }),
          h(DkBtn, { kind: 'pri', disabled: busy || !pm || !url.trim(), onClick: add }, busy ? '在加…' : '加上')),
        err ? h('p', { className: 'dk-hint bad' }, err) : null,
        h('div', { className: 'dk-srcex' }, DK_SRC_EX.map(([u, d]) => h('p', { key: u }, h('code', null, u), h('small', null, tr(d))))),
        h('p', { className: 'dk-hint' }, tr('Git 仓库里不在根目录：在地址后面加 ?path=market%2Findex.json&ref=main。私有仓库要先在这台机器上配好 Git 的访问权限。'))),
      h(DkSec, { title: tr('在用的源') + (xs?.length ? ' · ' + xs.length : '') },
        xs == null ? h('p', { className: 'dk-hint' }, '读取中…')
          : !xs.length ? h('p', { className: 'dk-hint' }, tr('还没有。DSH 目前没有官方的插件市场，加上你信得过的开源市场就能用。'))
            : xs.map((x) => { const c = counts[x.url], bad = x.error || c?.error
              return h(DkKv, { key: x.url, wide: true, k: h('span', { className: 'dk-file' }, I('link'), h('span', null, h('b', null, dkMkTitle(x.title) || x.url), h('small', null, (dkMkTitle(x.title) ? x.url + ' · ' : '') + (bad ? tr('读不到：') + String(bad).slice(0, 80) : typeof c === 'number' ? tr('有 ') + c + tr(' 个插件') : tr('正在读…')) + (dkMkTitle(x.description) ? ' · ' + dkMkTitle(x.description) : '')))) },
                h(DkTag, { tone: bad ? 'need' : c > 0 ? 'ok' : 'dim' }, bad ? '读不到' : c > 0 ? '能用' : c === 0 ? '没有插件' : '在读'),
                h(DkIb, { icon: 'x', tip: '不用这个源', onClick: () => del(x.url) })) })),
      h(DkNote, { tone: 'plain', icon: 'info' }, h('span', null, tr('装之前看清楚来源：插件能在这台电脑上跑代码。只加你信得过的市场。')))))]
}
