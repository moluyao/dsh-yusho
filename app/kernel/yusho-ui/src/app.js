// 鱼Sho 手机版界面（DSH 前端插件的主体）。由 build.mjs 包进 lib/client.js，运行时在 factory(require) 里：React 等从 DSH 前端外壳的共享模块拿。
// 结构照原型（prototype/app.html）的信息架构：底栏 会话 / 任务 / 圈子 / 助理；二级页从右边推进来，返回键回上一层。
// 数据全部经 DSH 的 /api/yusho（有 DSH 的登录保护）转到启动器的接口。

const React = require('react')
const h = React.createElement
const { useState, useEffect, useRef, useCallback, useMemo } = React

// ── 小工具
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const inl = (t) => esc(t).replace(/\[([^\]]+)\]\([^)\s]*\)/g, '$1').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
function md(src) {
  const parts = String(src ?? '').split(/```[a-z]*\n?/), out = []
  parts.forEach((p, i) => {
    if (i % 2) { out.push('<pre>' + esc(p.replace(/\n$/, '')) + '</pre>'); return }
    let tbl = null, list = null
    const flush = () => {
      if (tbl) { out.push('<table>' + tbl.map((r, j) => '<tr>' + r.map((c) => (j ? '<td>' : '<th>') + inl(c) + (j ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</table>'); tbl = null }
      if (list) { out.push('<ul>' + list.map((x) => '<li>' + inl(x) + '</li>').join('') + '</ul>'); list = null }
    }
    for (const l of p.split('\n')) {
      if (/^\s*\|.*\|\s*$/.test(l)) { if (/^\s*\|[\s:|-]+\|\s*$/.test(l)) continue; (tbl ??= []).push(l.trim().slice(1, -1).split('|').map((c) => c.trim())); continue }
      if (/^\s*([-*]|\d+\.) /.test(l)) { if (tbl) flush(); (list ??= []).push(l.replace(/^\s*([-*]|\d+\.) /, '')); continue }
      flush()
      if (/^#{1,4} /.test(l)) out.push('<p class="mdh">' + inl(l.replace(/^#+ /, '')) + '</p>')
      else if (l.trim()) out.push('<p>' + inl(l) + '</p>')
    }
    flush()
  })
  return out.join('')
}
const Md = ({ text }) => h('div', { className: 'md', dangerouslySetInnerHTML: { __html: md(text) } })
const I = (n, cls) => h('svg', { className: 'i' + (cls ? ' ' + cls : ''), 'aria-hidden': true }, h('use', { href: '#i-' + n }))
const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? '刚刚' : s < 3600 ? Math.round(s / 60) + ' 分钟前' : s < 86400 ? Math.round(s / 3600) + ' 小时前' : Math.round(s / 86400) + ' 天前' }
const hm = (t) => new Date(t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
const restartKernel = () => { location.href = 'shoal://restart' }

// ── 接口：一律经 DSH 的 /api/yusho
async function api(method, path, body) {
  const r = await fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, path, ...(body === undefined ? {} : { body }) }) })
  const t = await r.text()
  let j; try { j = JSON.parse(t) } catch { j = { error: t || ('HTTP ' + r.status) } }
  if (!r.ok) { const e = new Error(j.error || ('HTTP ' + r.status)); e.data = j; throw e }
  return j
}

// ── 全局数据：每 2 秒问一次内核（页面在后台时不问）
const listeners = new Set()
let store = { net: null, status: null, hist: [], histLen: -1, histLife: [], histLenLife: -1 }
const setStore = (p) => { store = { ...store, ...p }; for (const f of listeners) f(store) }
async function poll() {
  if (document.hidden) return
  try {
    const net = await api('GET', '/api/net'); setStore({ net })
    if (net.histLen !== store.histLen) { const h0 = await api('GET', '/api/history'); setStore({ hist: h0.items, histLen: h0.items.length }) }
    if ((net.histLenLife ?? 0) !== store.histLenLife) { const h1 = await api('GET', '/api/history?lane=life'); setStore({ histLife: h1.items, histLenLife: h1.items.length }) }
  } catch {}
}
async function pollStatus() { if (!document.hidden) { try { setStore({ status: await api('GET', '/api/status') }) } catch {} } }
function useStore() { const [s, set] = useState(store); useEffect(() => { listeners.add(set); return () => listeners.delete(set) }, []); return s }
setInterval(poll, 2000); setInterval(pollStatus, 5000); poll(); pollStatus()
document.addEventListener('visibilitychange', () => { if (!document.hidden) { poll(); pollStatus() } })

// ── 通用部件
const Btn = ({ kind = 'pri', onClick, disabled, children, small }) => h('button', { className: 'btn ' + kind + (small ? ' s' : ''), onClick, disabled }, children)
const Hint = ({ children, bad }) => h('p', { className: 'hint' + (bad ? ' bad' : '') }, children)
const Err = ({ msg }) => h('p', { className: 'err', role: 'alert' }, msg || '')
const Card = ({ children, need, title }) => h('section', { className: 'card' + (need ? ' need' : '') }, title ? h('h2', null, title) : null, children)
const Row = ({ icon, av, title, sub, onClick, right, badge }) => h(onClick ? 'button' : 'div', { className: 'row', onClick },
  av ?? (icon ? h('span', { className: 'rowic' }, I(icon)) : null),
  h('span', { className: 'rowt' }, h('b', null, title), sub ? h('small', null, sub) : null),
  badge ? h('i', { className: 'badge', 'aria-label': badge + ' 条未读' }, badge) : null,
  right ?? (onClick ? I('chevron-right', 'chev') : null))
// Sho 酱的状态图（随内核带：待机、眨眼、在听、在做、需要你、做完、干饭、头像），取一次缓存成 blob 地址
const SHO = {}, shoWait = {}
function shoImg(name) {
  if (SHO[name] || shoWait[name]) return SHO[name]
  shoWait[name] = fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/sho/' + name + '.webp' }) })
    .then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) { SHO[name] = URL.createObjectURL(new Blob([b], { type: 'image/webp' })); setStore({}) } }).catch(() => {})
  return null
}
let avatarRev = 0, avatarUrl = null, avatarAt = -1
function customAvatar(has) {
  if (!has) return null
  if (avatarAt !== avatarRev) { avatarAt = avatarRev; const want = avatarRev
    fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/companion/avatar' }) })
      .then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b && want === avatarRev) { if (avatarUrl) URL.revokeObjectURL(avatarUrl); avatarUrl = URL.createObjectURL(new Blob([b], { type: 'image/png' })); setStore({}) } }).catch(() => {}) }
  return avatarUrl
}
const Av = ({ name, kind }) => { const sho = kind === 'sho' ? shoImg('avatar') : null; useStore(); return h('span', { className: 'av ' + (kind || '') + (sho ? ' img' : ''), 'aria-hidden': true }, kind === 'sho' ? (sho ? h('img', { src: sho, alt: '' }) : I('bot')) : String(name || '?').slice(0, 1)) }
const Field = ({ id, label, ...p }) => h('label', { className: 'field', htmlFor: id }, h('span', null, label), h('input', { id, ...p }))
function Top({ title, onBack, right, left, wide }) {
  return h('header', { className: 'top' + (wide ? ' wide' : '') }, onBack ? h('button', { className: 'ib', onClick: onBack, 'aria-label': '返回' }, I('chevron-left')) : left ?? h('span', { className: 'ibsp' }), h('h1', null, title), right ?? h('span', { className: 'ibsp' }))
}

// ── 需要你：手机上的审批、助理的提问、电脑上 Agent 要的审批
function NeedCards() {
  const { net } = useStore(); if (!net) return null
  const asks = (net.tasks ?? []).filter((t) => t.approval)
  const n = (net.localQs?.length ?? 0) + (net.localAsks?.length ?? 0) + asks.length
  if (!n) return null
  return h('div', { className: 'needs', role: 'region', 'aria-label': '需要你' },
    (net.localQs ?? []).map((q) => h(QuestionCard, { key: q.id, q })),
    (net.localAsks ?? []).map((a) => h(ApprovalCard, { key: a.id, title: '手机上的助理想做这一步', action: a.tool + (a.reason ? '：' + a.reason : ''), at: a.at, onAnswer: (allow) => api('POST', '/api/local-approve', { id: a.id, allow }) })),
    asks.map((t) => {
      const o = t.approval.options, yes = o.find((x) => x.kind === 'allow_once') ?? o.find((x) => !x.kind?.startsWith('reject')), no = o.find((x) => x.kind?.startsWith('reject'))
      return h(ApprovalCard, { key: t.id + t.approval.request_id, agent: t.agent, title: `电脑上的 ${AGENT_NAME[agentKey(t.agent)] ?? t.agent} 想做这一步`, sub: `在做“${t.title}”`, action: t.approval.action, at: t.approval.at, onAnswer: (allow) => api('POST', '/api/approve', { task_id: t.id, option_id: (allow ? yes : no)?.id }) })
    }))
}
function ApprovalCard({ title, sub, action, at, onAnswer, agent }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const go = async (allow) => { setBusy(true); setErr(''); try { await onAnswer(allow); poll() } catch (e) { setErr(e.message); setBusy(false) } }
  return h(Card, { need: true }, h('p', { className: 'needt' }, agent ? h(AgentAv, { name: agent, size: 24 }) : I('hand'), '需要你：' + title),
    h(Hint, null, (sub ? sub + '，' : '') + ago(at) + '问的。不批的话，10 分钟后自动拒绝。'),
    h('div', { className: 'act' }, action), h(Err, { msg: err }),
    h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: () => go(false) }, '拒绝'), h(Btn, { disabled: busy, onClick: () => go(true) }, '允许这一次')))
}
function QuestionCard({ q }) {
  const [sel, setSel] = useState({}), [custom, setCustom] = useState({}), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const toggle = (x, label) => setSel((s) => { const cur = s[x.id] ?? []; return { ...s, [x.id]: x.multiSelect ? (cur.includes(label) ? cur.filter((l) => l !== label) : [...cur, label]) : [label] } })
  const send = async (cancel) => {
    const answers = q.questions.map((x) => ({ id: x.id, selected: sel[x.id] ?? [], custom: custom[x.id] ?? '' }))
    if (!cancel && answers.some((a) => !a.selected.length && !a.custom.trim())) { setErr('每个问题都选一个，或者自己写一句'); return }
    setBusy(true); try { await api('POST', '/api/local-answer', cancel ? { id: q.id, cancel: true } : { id: q.id, answers }); poll() } catch (e) { setErr(e.message); setBusy(false) }
  }
  return h(Card, { need: true }, h('p', { className: 'needt' }, I('message-square-text'), '需要你：助理问你'),
    h(Hint, null, ago(q.at) + '问的。30 分钟不回答，助理会自己判断。'),
    q.questions.map((x) => h('fieldset', { key: x.id, className: 'qa' },
      h('legend', null, x.header ? h('small', null, x.header) : null, x.question), x.detail ? h(Hint, null, x.detail) : null,
      (x.options ?? []).map((o) => h('label', { key: o.label, className: 'opt' + ((sel[x.id] ?? []).includes(o.label) ? ' on' : '') },
        h('input', { type: x.multiSelect ? 'checkbox' : 'radio', name: q.id + x.id, checked: (sel[x.id] ?? []).includes(o.label), onChange: () => toggle(x, o.label) }),
        h('span', null, o.label, o.description ? h('small', null, o.description) : null))),
      h('input', { className: 'in', placeholder: (x.options ?? []).length ? '其他（可不填）' : '你的回答', value: custom[x.id] ?? '', onChange: (e) => setCustom((c) => ({ ...c, [x.id]: e.target.value })), 'aria-label': x.question + '：自己写' }))),
    h(Err, { msg: err }),
    h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: () => send(true) }, '不回答'), h(Btn, { disabled: busy, onClick: () => send(false) }, '回答')))
}

// ── 会话标签：需要你 + 助理 + 好友 + 想加你的人
// 小应用图标：AI 按技能 app-icon 画的 SVG（当图片显示，不执行任何东西）；没有就用 emoji；都没有用通用的小应用图形
const AppIc = ({ a, cls = 'appic' }) => h('span', { className: cls + (a.iconSvg ? ' svg' : ''), 'aria-hidden': true },
  a.iconSvg ? h('img', { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(a.iconSvg), alt: '' }) : a.icon || I('layout-grid'))
// 置顶到会话页左上角的小应用（最多 3 个，按置顶先后）。记在模块里，切标签回来不闪
let pinCache = []
function usePinned() {
  const [pins, setPins] = useState(pinCache)
  useEffect(() => { let on = true; api('GET', '/api/apps').then((j) => { pinCache = j.apps.filter((a) => a.enabled && a.pinned).sort((x, y) => (x.pinnedAt ?? 0) - (y.pinnedAt ?? 0)).slice(0, 3); if (on) setPins(pinCache) }).catch(() => {}); return () => { on = false } }, [])
  return pins
}
function ChatTab({ push }) {
  const { net, hist } = useStore(), S = net?.social
  const last = hist.at(-1), pins = usePinned(), doing = net?.asking
  const left = pins.length ? h('div', { className: 'pins' }, pins.map((a) => h('button', { key: a.id, className: 'pin', onClick: () => push({ kind: 'app', id: a.id }), 'aria-label': '打开小应用 ' + a.title }, h(AppIc, { a, cls: '' })))) : null
  return h('div', { className: 'page' }, h(Top, { title: '会话', wide: !!left, left, right: h(PlusMenu, { items: [['users-round', '发起群聊', () => push({ kind: 'newgroup' })], ['user-plus', '加好友', () => push({ kind: 'addfriend' })], ['monitor', '接入电脑上的 Agent', () => push({ kind: 'computers' })]] }) }),
    h('div', { className: 'body' },
      h(NeedCards),
      h('div', { className: 'list' },
        h(Row, { av: h(Av, { kind: 'sho' }), title: 'Sho 酱 · 工作秘书', sub: doing ? h('span', { className: 'live' }, '正在做：' + String(doing.text).slice(0, 30)) : last ? (last.q && !last.kind ? '你：' + last.q : String(last.a || '').replace(/[*`#|>]/g, '').replace(/\s+/g, ' ')).slice(0, 40) : '有事交给我，手机上做不了的我交给电脑', onClick: () => push({ kind: 'assistant', lane: 'work' }) }),
        (net?.members ?? []).flatMap((m) => m.agents.map((a) => h(Row, { key: m.pk + a, av: h(AgentAv, { name: a, size: 44 }), title: agentName(a) + ' · ' + m.name, sub: agentStatus(net?.tasks ?? [], m.pk, a), onClick: () => push({ kind: 'agentchat', to: m.pk, agent: a }) }))),
        (S?.groups ?? []).map((g) => h(Row, { key: g.gid, av: h('span', { className: 'av grp', 'aria-hidden': true }, I('users')), title: g.name + '（' + g.count + '）', sub: g.last ? g.last.from + '：' + (STICKER.test(g.last.text) ? '[贴纸]' : g.last.text) : '新建的群，打个招呼吧', badge: g.unread || 0, onClick: () => push({ kind: 'group', gid: g.gid }) })),
        (S?.friends ?? []).map((f) => h(Row, { key: f.pk, av: h(Av, { name: f.remark || f.name || f.number }), title: f.remark || f.name || ('鱼Sho号 ' + f.number), sub: f.last ? (f.last.from === 'me' ? '我：' : '') + f.last.text : '还没聊过，打个招呼吧', badge: f.unread || 0, onClick: () => push({ kind: 'friend', pk: f.pk }) }))),
      (S?.requests ?? []).length ? h(Card, { title: `想加你的人（${S.requests.length}）` }, S.requests.map((r) => h(RequestRow, { key: r.pk, r }))) : null,
      (S?.outgoing ?? []).length ? h(Hint, null, '等对方通过：' + S.outgoing.map((o) => o.name || o.number).join('、')) : null,
      !(S?.friends ?? []).length ? h(Card, null, h(Hint, null, `还没有好友。把你的鱼Sho号 ${net?.number ?? ''} 告诉朋友，或者点右上角输入对方的号。`)) : null))
}
function RequestRow({ r }) {
  const [busy, setBusy] = useState(false)
  const act = async (op) => { setBusy(true); try { await api('POST', '/api/social/' + op, { pk: r.pk }); poll() } catch { setBusy(false) } }
  return h('div', { className: 'req' }, h('b', null, r.name || (r.number ? '鱼Sho号 ' + r.number : '没留名字的人')),
    r.number ? null : h(Hint, { bad: true }, '没有用鱼Sho号加你，是直接发来的消息，可能是陌生人。别点里面的链接。'),
    r.text ? h(Hint, null, '“' + r.text + '”') : null,
    h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: () => act('ignore') }, '忽略'), h(Btn, { kind: r.number ? 'pri' : 'sec', disabled: busy, onClick: () => act('accept') }, '通过')))
}

// ── 朗读：网页视图没有 speechSynthesis。先用在线朗读（内核从微软 Edge 朗读服务拿 mp3，这里播放；免费、不用装语音包），
//    没网或服务不行时，交给安卓外壳用手机的系统语音引擎（要装对应语言的语音包）。返回 { via: 'online' | 'system' }
let player = null
async function say(text, lang, appId) {
  const t = String(text ?? '').slice(0, 1000).trim(); if (!t) throw new Error('没有要读的字')
  const l = String(lang ?? '').slice(0, 20)
  try {
    const j = await api('POST', appId ? '/api/apps/call' : '/api/tts', appId ? { id: appId, op: 'speak', text: t, lang: l } : { text: t, lang: l })
    if (!player) player = new Audio()
    player.pause(); player.src = 'data:audio/mpeg;base64,' + j.mp3
    await player.play()
    return { via: 'online' }
  } catch (e) {
    if (e.data && !e.data.fallback) throw e // 没权限之类：不退回
    location.href = 'shoal://speak?lang=' + encodeURIComponent(l) + '&text=' + encodeURIComponent(t)
    return { via: 'system', why: e.message }
  }
}

// ── 贴纸：回答里单独一行的 [贴纸:名字] 或 [贴纸:包/名字]，换成图片（图从技能里来，取一次缓存）
const STK = {}, stkWait = {}
function stickerUrl(key) {
  if (STK[key] !== undefined || stkWait[key]) return STK[key]
  const [pack, name] = key.includes('/') ? key.split('/') : ['', key]
  stkWait[key] = fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/sticker?pack=' + encodeURIComponent(pack) + '&name=' + encodeURIComponent(name) }) })
    .then(async (r) => { STK[key] = r.ok ? URL.createObjectURL(await r.blob()) : null; setStore({}) }).catch(() => { STK[key] = null })
  return undefined
}
const STICKER = /^\s*\[贴纸[:：]\s*([^\]\n]{1,40})\]\s*$/
function Reply({ text }) {
  useStore()
  const lines = String(text || '').split('\n'), parts = []
  let buf = []
  for (const l of lines) { const m = STICKER.exec(l); if (m) { if (buf.join('').trim()) parts.push({ t: buf.join('\n') }); buf = []; parts.push({ s: m[1].trim() }) } else buf.push(l) }
  if (buf.join('').trim()) parts.push({ t: buf.join('\n') })
  if (!parts.length) parts.push({ t: '（没有文字回答）' })
  return parts.map((p, i) => p.s !== undefined
    ? (stickerUrl(p.s) ? h('img', { key: i, className: 'sticker', src: STK[p.s], alt: '贴纸：' + p.s }) : STK[p.s] === null ? h('div', { key: i, className: 'bub' }, '[' + p.s + ']') : h('span', { key: i, className: 'sticker ph' }))
    : h('div', { key: i, className: 'bub' }, h(Md, { text: p.t })))
}

// 对话里回答旁边的头像
function ChatAv({ life }) {
  const comp = useCompanion(), custom = life ? customAvatar(comp?.hasAvatar) : null
  return h('span', { className: 'chatav' }, custom ? h('span', { className: 'av img' }, h('img', { src: custom, alt: '' })) : h(Av, { kind: 'sho' }))
}

// ── 和助理对话
const TOOLN = { skill: '用技能', work_overview: '看工作记录', make_mini_app: '做小应用', dispatch_to_computer: '交给电脑', computer_task_status: '查电脑上的活', computer_members: '看连着的电脑', list_files: '列文件', read: '读文件', write: '写文件', edit: '改文件', web_fetch: '抓网页', web_search: '上网查', todo_write: '记待办', remind: '设提醒' }
const secs = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + ' 秒' : Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒' }
// 正在做：几秒了、已经用了哪些工具。离开页面不会停，做完会出现在对话里（切到后台还会弹通知）
function Doing({ d }) {
  return h('div', { className: 'turn' },
    d.kind === 'ask' ? h('div', { className: 'bub me' }, d.text) : h('p', { className: 'lab' }, I(d.kind === 'report' ? 'laptop' : 'bell'), d.text),
    h('div', { className: 'bub doing', role: 'status' },
      h('span', { className: 'typing' }, h('span', null), h('span', null), h('span', null)),
      h('small', null, '在做，' + secs(d.at) + (d.tools?.length ? ' · 用了：' + d.tools.map((t) => TOOLN[t] ?? t).join('、') : '') + (Date.now() - d.at > 15000 ? '。可以先离开，做完会告诉你' : ''))))
}
function AssistantPage({ pop, lane = 'work' }) {
  const st = useStore(), net = st.net, comp = useCompanion(), life = lane === 'life'
  const hist = life ? st.histLife : st.hist, name = life ? comp?.persona?.name ?? 'Sho 酱' : '工作秘书'
  const [text, setText] = useState(''), [sending, setSending] = useState(null), [err, setErr] = useState('')
  const end = useRef(null)
  // 正在做的这一轮以内核说的为准（net.asking）：离开对话页、切到后台再回来，都还看得到它在做什么
  const doing = (life ? net?.askingLife : net?.asking) ?? (sending ? { text: sending, kind: 'ask', at: Date.now(), tools: [] } : null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [hist.length, !!doing, doing?.tools?.length])
  const send = async (t) => {
    t = (t ?? text).trim(); if (!t || sending || (life ? net?.askingLife : net?.asking)) return
    setSending(t); setText(''); setErr('')
    try { await api('POST', '/api/ask', { text: t, lane }); await poll() } catch (e) { setErr(e.message); setText(t) }
    setSending(null)
  }
  const chips = life ? ['今天有点累', '陪我聊聊天', '明天早上 8 点提醒我喝水'] : ['帮我查一下今天的新闻要点', '把这周要做的事列个清单', '让电脑上的 codex 在它的工作目录里新建 hello.md，写一句“你好，鱼Sho”']
  return h('div', { className: 'page' }, h(Top, { title: name, onBack: pop }),
    h('div', { className: 'body chat' },
      h(NeedCards),
      !hist.length && !doing && life && comp?.persona?.opening ? h('div', { className: 'turn' }, h('div', { className: 'bub' }, comp.persona.opening)) : null,
      !hist.length && !doing ? h(Card, null, h(Hint, null, life ? '这里是我们俩聊天的地方，工作上的事交给会话页的工作秘书。' : '我是工作秘书：查资料、记待办、设提醒、管任务；写代码、改项目这类活我交给你电脑上的 Agent。'), h('div', { className: 'chips' }, chips.map((c) => h('button', { key: c, className: 'chip', onClick: () => setText(c) }, c)))) : null,
      hist.map((it, i) => h('div', { key: i, className: 'turn' },
        it.kind === 'report' ? h('p', { className: 'lab' }, I('laptop'), '电脑交回来了：' + (it.title || '')) : it.kind === 'reminder' ? h('p', { className: 'lab' }, I('bell'), '提醒') : it.kind === 'auto' ? h('p', { className: 'lab' }, '助理') : it.kind === 'reach' ? null : h('div', { className: 'bub me' }, it.q),
        it.error ? h('div', { className: 'bub bad' }, '出错：' + it.error) : h('div', { className: 'ans' }, h(ChatAv, { life }), h('div', { className: 'anscol' }, h(Reply, { text: it.a }), it.tools?.length ? h('small', { className: 'tools' }, '用了：' + it.tools.map((t) => TOOLN[t] ?? t).join('、')) : null)))),
      doing ? h(Doing, { d: doing }) : null,
      h(Err, { msg: err }), h('div', { ref: end })),
    h('div', { className: 'composer' },
      h('textarea', { value: text, rows: 1, placeholder: net?.status?.ready === false ? '先在“助理 → 设置 → 模型”里设置模型' : '对' + name + '说…', onChange: (e) => setText(e.target.value), 'aria-label': '对助理说的话' }),
      h('button', { className: 'send', disabled: !text.trim() || !!doing, onClick: () => send(), 'aria-label': doing ? name + '还在做上一件，做完才能发' : '发送' }, I('arrow-up'))))
}

// ── 和好友聊天
// ── 图片：选图后在手机上先缩小（长边最多 1600，转成 JPEG；GIF 保持原样），再交给内核加密上传
function pickImage() {
  return new Promise((ok, no) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'
    inp.onchange = async () => {
      const file = inp.files?.[0]; if (!file) return ok(null)
      try {
        if (file.type === 'image/gif' && file.size < 4_000_000) { const b = new Uint8Array(await file.arrayBuffer()); let s2 = ''; for (let i = 0; i < b.length; i += 0x8000) s2 += String.fromCharCode(...b.subarray(i, i + 0x8000)); return ok({ b64: btoa(s2), type: 'image/gif', url: URL.createObjectURL(file) }) }
        const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
        const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
        const url = c.toDataURL('image/jpeg', 0.85)
        ok({ b64: url.slice(url.indexOf(',') + 1), type: 'image/jpeg', url })
      } catch (e) { no(new Error('这张图读不了：' + e.message)) }
    }
    inp.click()
  })
}
// 收到 / 发出的图片：按哈希从内核取（对方的图在后台下载解密，好了就显示）
const MED = {}, medWait = {}
function mediaUrl(sha) {
  if (MED[sha] || medWait[sha]) return MED[sha]
  medWait[sha] = fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/social/media?sha=' + sha }) })
    .then(async (r) => { if (r.ok) { MED[sha] = URL.createObjectURL(await r.blob()); setStore({}) } else setTimeout(() => { delete medWait[sha]; setStore({}) }, 3000) }).catch(() => { setTimeout(() => { delete medWait[sha] }, 3000) })
  return null
}
function MediaImg({ img, cls = 'mimg' }) {
  useStore(); const [full, setFull] = useState(false)
  const url = mediaUrl(img.sha)
  return h('span', null, url ? h('button', { className: cls, onClick: () => setFull(true), 'aria-label': '看大图' }, h('img', { src: url, alt: '图片' })) : h('span', { className: cls + ' ph' }, '图片下载中…'),
    full && url ? h('div', { className: 'lightbox', role: 'dialog', onClick: () => setFull(false) }, h('img', { src: url, alt: '' }), h('span', { className: 'lbhint' }, '点任意处关闭')) : null)
}

// 聊天里的一条消息：整条是 [贴纸:名字] 就显示贴纸图
function Msg({ m, mine, who, time = true }) {
  useStore()
  if (m.img) return h('div', { className: 'msgst' + (mine ? ' me' : '') }, who ? h('small', { className: 'who' }, who) : null, h(MediaImg, { img: m.img }), time ? h('time', null, hm(m.at)) : null)
  const st = STICKER.exec(m.text ?? '')
  if (st) { const k = st[1].trim(); return h('div', { className: 'msgst' + (mine ? ' me' : '') }, who ? h('small', { className: 'who' }, who) : null, stickerUrl(k) ? h('img', { className: 'sticker', src: STK[k], alt: '贴纸：' + k }) : h('span', { className: 'sticker ph' }), time ? h('time', null, hm(m.at)) : null) }
  return h('div', { className: 'bub' + (mine ? ' me' : '') }, who ? h('small', { className: 'who' }, who) : null, m.text, time ? h('time', null, hm(m.at)) : null)
}
// 聊天输入框：文字 + 贴纸面板（贴纸来自启用的贴纸技能，对方 App 里有同一套贴纸就显示成图）
let packsCache = null
const lastOfRun = (list, i) => { const m = list[i], n = list[i + 1]; return !n || n.from !== m.from || n.at - m.at > 5 * 60_000 }
function Composer({ onSend, onImage, placeholder, label, stickers = true }) {
  const [sending, setSending] = useState(false)
  const image = async () => { try { const p = await pickImage(); if (!p) return; setSending(true); await onImage(p) } catch (e) { alert(e.message) } setSending(false) }
  const [text, setText] = useState(''), [tray, setTray] = useState(false), [packs, setPacks] = useState(packsCache)
  useStore()
  useEffect(() => { if (tray && !packs) api('GET', '/api/stickers').then((j) => { packsCache = j.packs; setPacks(j.packs) }).catch(() => setPacks([])) }, [tray])
  const send = async (t) => { t = (t ?? text).trim(); if (!t) return; if (t === text.trim()) setText(''); const ok = await onSend(t); if (ok === false) setText(t) }
  return h('div', { className: 'composerwrap' },
    tray ? h('div', { className: 'tray' }, !packs ? h(Hint, null, '读取中…') : !packs.length ? h(Hint, null, '还没有贴纸。到“任务 → 技能”里启用贴纸技能。') : packs.map((p) => h('div', { key: p.pack, className: 'traygrid' }, p.items.map((it) => h('button', { key: it.name, className: 'trayit', onClick: () => { setTray(false); send('[贴纸:' + it.name + ']') }, 'aria-label': '发贴纸：' + it.name }, stickerUrl(it.name) ? h('img', { src: STK[it.name], alt: '' }) : h('span', { className: 'sticker ph' })))))) : null,
    h('div', { className: 'composer' },
      onImage ? h('button', { className: 'ib tbtn', disabled: sending, onClick: image, 'aria-label': sending ? '图片发送中' : '发图片' }, I(sending ? 'loader-circle' : 'image')) : null,
      stickers ? h('button', { className: 'ib tbtn' + (tray ? ' on' : ''), onClick: () => setTray(!tray), 'aria-label': '贴纸', 'aria-expanded': tray }, I('sparkles')) : null,
      h('textarea', { value: text, rows: 1, placeholder, onChange: (e) => setText(e.target.value), 'aria-label': label }),
      h('button', { className: 'send', disabled: !text.trim(), onClick: () => send(), 'aria-label': '发送' }, I('arrow-up'))))
}
function FriendPage({ pk, pop, push }) {
  const { net } = useStore()
  const f = net?.social?.friends?.find((x) => x.pk === pk)
  const [msgs, setMsgs] = useState([]), [err, setErr] = useState('')
  const end = useRef(null)
  const load = useCallback(async () => { try { setMsgs((await api('GET', '/api/social/chat?pk=' + pk)).messages) } catch {} }, [pk])
  useEffect(() => { load() }, [load, f?.last?.at])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length])
  const send = async (t) => { setErr(''); try { await api('POST', '/api/social/send', { pk, text: t }); load(); poll() } catch (e) { setErr(e.message); return false } }
  return h('div', { className: 'page' }, h(Top, { title: f ? (f.remark || f.name || '鱼Sho号 ' + f.number) : '好友', onBack: pop, right: f && push ? h('button', { className: 'ib', onClick: () => push({ kind: 'contact', pk }), 'aria-label': '好友资料' }, I('ellipsis')) : null }),
    h('div', { className: 'body chat' },
      msgs.length ? msgs.map((m, i) => h(Msg, { key: i, m, mine: m.from === 'me', time: lastOfRun(msgs, i) })) : h(Hint, null, '还没有消息。消息是加密的，只有对方能看到。'),
      h(Err, { msg: err }), h('div', { ref: end })),
    h(Composer, { onSend: send, onImage: async (p) => { setErr(''); try { await api('POST', '/api/social/send-image', { pk, image: p.b64, imageType: p.type }); load(); poll() } catch (e) { setErr(e.message) } }, placeholder: '发消息（加密）', label: '发给好友的消息' }))
}
// ── 和电脑上的某个 Agent 直接说话：每句话就是交给它的一件活，回答就是它做完交回的结果（进度、要你批、文件都在里面）
function AgentChatPage({ to, agent, pop, push }) {
  const { net } = useStore(), m = (net?.members ?? []).find((x) => x.pk === to)
  const xs = (net?.tasks ?? []).filter((t) => t.to === to && t.agent === agent).slice().reverse()
  const [err, setErr] = useState(''), end = useRef(null)
  const run = xs.find((t) => !t.settled)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [xs.length, run?.lines?.length, run?.status])
  const send = async (t) => { setErr(''); try { await api('POST', '/api/agent/ask', { to, agent, text: t }); poll() } catch (e) { setErr(e.message); return false } }
  const ST = { sent: '已发出，等电脑接单…', running: '在做', need_approval: '等你批', done: '', failed: '没做成' }
  return h('div', { className: 'page' }, h(Top, { title: agentName(agent) + (m ? ' · ' + m.name : ''), onBack: pop }),
    h('div', { className: 'body chat' },
      h(NeedCards),
      !xs.length ? h(Card, null, h(Hint, null, '直接和电脑上的 ' + agentName(agent) + ' 说话，不经过 Sho 酱。每句话它都会在电脑上做完再回你；改文件这类操作会先问你。它记得你们最近几轮说过什么。')) : null,
      xs.map((t) => h('div', { key: t.id, className: 'turn' },
        t.direct ? h('div', { className: 'bub me' }, t.q ?? t.instruction) : h('p', { className: 'lab' }, I('bot'), 'Sho 酱交给它：' + (t.title || '')),
        h('div', { className: 'ans' }, h('span', { className: 'chatav' }, h(AgentAv, { name: agent, size: 32 })), h('div', { className: 'anscol' },
          t.status === 'done' ? h('div', { className: 'bub' }, h(Md, { text: t.text || '（做完了，没有文字回答）' })) : t.status === 'failed' ? h('div', { className: 'bub bad' }, '没做成：' + (t.reason ?? '')) :
            h('div', { className: 'bub doing' }, h('span', { className: 'typing' }, h('span', null), h('span', null), h('span', null)), h('small', null, (ST[t.status] ?? t.status) + (t.lines?.length ? ' · ' + String(t.lines.at(-1)).slice(0, 40) : ''))),
          (t.artifacts ?? []).map((a) => h(Artifact, { key: a.name, a })),
          t.status === 'done' ? h('small', { className: 'tools' }, '用了 ' + (t.seconds ?? '?') + ' 秒') : null)))),
      h(Err, { msg: err }), h('div', { ref: end })),
    h(Composer, { onSend: send, placeholder: run ? agentName(agent) + ' 还在做上一件，可以先打好字' : '对 ' + agentName(agent) + ' 说…', label: '对 ' + agentName(agent) + ' 说的话', stickers: false }))
}

// ── 群聊
function GroupPage({ gid, pop, push }) {
  const { net } = useStore(), g0 = (net?.social?.groups ?? []).find((x) => x.gid === gid)
  const [d, setD] = useState(null), [err, setErr] = useState('')
  const end = useRef(null)
  const load = useCallback(async () => { try { setD(await api('GET', '/api/social/group?gid=' + gid)) } catch (e) { setErr(e.message) } }, [gid])
  useEffect(() => { load() }, [load, g0?.last?.at])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [d?.messages?.length])
  const send = async (t) => { setErr(''); try { await api('POST', '/api/social/group-send', { gid, text: t }); load(); poll() } catch (e) { setErr(e.message); return false } }
  return h('div', { className: 'page' }, h(Top, { title: (d?.group?.name ?? g0?.name ?? '群聊') + (d ? '（' + d.group.members.length + '）' : ''), onBack: pop, right: h('button', { className: 'ib', onClick: () => push({ kind: 'groupinfo', gid }), 'aria-label': '群成员' }, I('users-round')) }),
    h('div', { className: 'body chat' },
      !d ? h(Hint, null, err || '读取中…') : d.messages.map((m, i) => m.from === 'system' ? h('p', { key: i, className: 'sys' }, m.text) : h(Msg, { key: i, m, mine: m.mine, who: m.mine || (i > 0 && d.messages[i - 1].from === m.from) ? null : m.who, time: lastOfRun(d.messages, i) })),
      h(Err, { msg: err }), h('div', { ref: end })),
    h(Composer, { onSend: send, onImage: async (p) => { setErr(''); try { await api('POST', '/api/social/group-send', { gid, image: p.b64, imageType: p.type }); load(); poll() } catch (e) { setErr(e.message) } }, placeholder: '发到群里（加密）', label: '群消息' }))
}
function GroupInfoPage({ gid, pop }) {
  const { net } = useStore(), [d, setD] = useState(null), [adding, setAdding] = useState(false), [sel, setSel] = useState([]), [err, setErr] = useState(''), [arm, setArm] = useState(false)
  const load = () => api('GET', '/api/social/group?gid=' + gid).then(setD).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [gid])
  if (!d) return h('div', { className: 'page' }, h(Top, { title: '群成员', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, err || '读取中…')))
  const can = (net?.social?.friends ?? []).filter((f) => !d.group.members.some((m) => m.pk === f.pk))
  const add = async () => { setErr(''); try { await api('POST', '/api/social/group-add', { gid, pks: sel }); setAdding(false); setSel([]); load() } catch (e) { setErr(e.message) } }
  const leave = async () => { if (!arm) return setArm(true); try { await api('POST', '/api/social/group-leave', { gid }); poll(); pop(); pop() } catch (e) { setErr(e.message) } }
  return h('div', { className: 'page' }, h(Top, { title: '群成员（' + d.group.members.length + '）', onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'list' }, d.group.members.map((m) => h(Row, { key: m.pk, av: h(Av, { name: m.name }), title: m.name + (m.me ? '（我）' : ''), sub: m.me ? (d.group.owner ? '群主' : '') : m.friend ? '好友' : '不是好友' }))),
      d.group.owner && can.length ? (adding ? h(Card, { title: '拉好友进群' }, can.map((f) => h('label', { key: f.pk, className: 'opt' + (sel.includes(f.pk) ? ' on' : '') }, h('input', { type: 'checkbox', checked: sel.includes(f.pk), onChange: () => setSel(sel.includes(f.pk) ? sel.filter((x) => x !== f.pk) : [...sel, f.pk]) }), h('span', null, fname(f)))), h(Btn, { disabled: !sel.length, onClick: add }, '拉进群')) : h(Btn, { kind: 'sec', onClick: () => setAdding(true) }, '拉好友进群')) : null,
      h(Err, { msg: err }),
      h(Btn, { kind: 'link', onClick: leave }, arm ? '再点一次：退出群聊' : '退出群聊')))
}
function NewGroupPage({ pop, push }) {
  const { net } = useStore(), fr = net?.social?.friends ?? []
  const [sel, setSel] = useState([]), [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const create = async () => { setBusy(true); setErr(''); try { const j = await api('POST', '/api/social/group-create', { name, pks: sel }); poll(); pop(); push({ kind: 'group', gid: j.gid }) } catch (e) { setErr(e.message) } setBusy(false) }
  return h('div', { className: 'page' }, h(Top, { title: '建群', onBack: pop }),
    h('div', { className: 'body' },
      fr.length < 2 ? h(Card, null, h(Hint, null, '至少要有两个好友才能建群。先去“联系人”加好友吧。')) : h(Card, null,
        h(Field, { id: 'gname', label: '群名（可不填）', value: name, maxLength: 32, onChange: (e) => setName(e.target.value) }),
        h(Hint, null, '选好友（' + sel.length + ' 个）：'),
        fr.map((f) => h('label', { key: f.pk, className: 'opt' + (sel.includes(f.pk) ? ' on' : '') }, h('input', { type: 'checkbox', checked: sel.includes(f.pk), onChange: () => setSel(sel.includes(f.pk) ? sel.filter((x) => x !== f.pk) : [...sel, f.pk]) }), h('span', null, fname(f)))),
        h(Err, { msg: err }),
        h(Btn, { disabled: busy || sel.length < 2, onClick: create }, busy ? '建群中…' : '建群'))))
}

// ── 加好友
function AddFriendPage({ pop }) {
  const { net } = useStore()
  const [num, setNum] = useState(''), [found, setFound] = useState(null), [note, setNote] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false)
  const find = async () => { setErr(''); setBusy(true); try { setFound(await api('GET', '/api/social/lookup?number=' + encodeURIComponent(num))) } catch (e) { setErr(e.message) } setBusy(false) }
  const add = async () => { setBusy(true); try { await api('POST', '/api/social/add', { number: found.number, note }); setDone(true); poll() } catch (e) { setErr(e.message) } setBusy(false) }
  return h('div', { className: 'page' }, h(Top, { title: '加好友', onBack: pop }),
    h('div', { className: 'body' }, h(Card, null,
      h(Hint, null, `你的鱼Sho号是 ${net?.number ?? '（联网后自动领）'}，告诉朋友就能互加。`),
      h(Field, { id: 'fnum', label: '对方的鱼Sho号', inputMode: 'numeric', maxLength: 15, value: num, onChange: (e) => { setNum(e.target.value.replace(/\D/g, '')); setFound(null); setDone(false) } }),
      h(Err, { msg: err }),
      !found ? h(Btn, { kind: 'sec', disabled: busy || num.length < 6, onClick: find }, busy ? '查找中…' : '查找')
        : done ? h(Hint, null, `已经向 ${found.name || found.number} 发了申请，等对方通过。`)
        : found.self ? h(Hint, null, '这是你自己的号。') : found.friend ? h(Hint, null, '已经是好友了。') : found.pending ? h(Hint, null, '已经发过申请，等对方通过。')
        : h('div', null, h('p', { className: 'found' }, h(Av, { name: found.name || found.number }), h('b', null, found.name || '没起昵称'), h('small', null, '鱼Sho号 ' + found.number)),
          h(Field, { id: 'fnote', label: '打个招呼（可不填）', maxLength: 200, value: note, onChange: (e) => setNote(e.target.value) }),
          h(Btn, { disabled: busy, onClick: add }, '加为好友')))))
}

// ── 任务标签：交给电脑的活
// ── 定时：提醒和定时任务（DSH 的 schedule）。把规则说成人话
const WD = { MO: '一', TU: '二', WE: '三', TH: '四', FR: '五', SA: '六', SU: '日' }
function ruleText(x) {
  const r = String(x.rrule ?? ''), g = (k) => (new RegExp(k + '=([^;\\n]+)').exec(r) ?? [])[1]
  const freq = g('FREQ'), count = g('COUNT'), by = g('BYDAY'), iv = Number(g('INTERVAL') || 1)
  if (count === '1' || x.kind === 'once') return '一次'
  if (freq === 'DAILY') return iv > 1 ? '每 ' + iv + ' 天' : '每天'
  if (freq === 'WEEKLY') return (iv > 1 ? '每 ' + iv + ' 周' : '每周') + (by ? by.split(',').map((d) => WD[d.slice(-2)] ?? d).join('、') : '')
  if (freq === 'MONTHLY') return '每月'
  if (freq === 'HOURLY') return iv > 1 ? '每 ' + iv + ' 小时' : '每小时'
  if (freq === 'MINUTELY') return '每 ' + iv + ' 分钟'
  if (freq === 'YEARLY') return '每年'
  return '定时'
}
const when = (iso) => { if (!iso) return '—'; const d = new Date(iso), n = new Date(), t = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }); const days = Math.round((new Date(d.toDateString()) - new Date(n.toDateString())) / 86400000); return (days === 0 ? '今天 ' : days === 1 ? '明天 ' : days === 2 ? '后天 ' : (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ') + t }
let schedCache = null
function useSchedules() {
  const [x, setX] = useState(schedCache)
  const load = useCallback(() => api('GET', '/api/schedules').then((j) => { schedCache = j.items; setX(j.items) }).catch(() => {}), [])
  useEffect(() => { load() }, [load])
  return [x, load]
}
function TaskBlocks({ push }) {
  const [sch] = useSchedules(), [outs, setOuts] = useState(null), [sk, setSk] = useState(null)
  useEffect(() => { api('GET', '/api/outputs').then(setOuts).catch(() => {}); api('GET', '/api/skills').then((j) => setSk(j.skills)).catch(() => {}) }, [])
  const active = (sch ?? []).filter((x) => x.status === 'active')
  const tile = (icon, title, n, sub, kind) => h('button', { className: 'tile', onClick: () => push({ kind }) }, h('span', { className: 'tilei' }, I(icon)), h('b', null, title), h('small', null, n == null ? '…' : sub(n)))
  return h('div', { className: 'tiles' },
    tile('calendar-clock', '定时', sch && active.length, (n) => (n ? n + ' 个在等' : '还没有'), 'schedules'),
    tile('archive', '成果', outs && outs.total, (n) => (n ? n + ' 个文件' : '还没有'), 'outputs'),
    tile('library', '技能', sk && sk.filter((x) => x.enabled).length, (n) => n + ' 个在用', 'skills'))
}
function SchedulesPage({ pop }) {
  const [sch, load] = useSchedules(), [err, setErr] = useState(''), [arm, setArm] = useState(null)
  const act = async (fn) => { setErr(''); try { await fn(); await load() } catch (e) { setErr(e.message) } }
  const groups = [['active', '在等'], ['paused', '暂停了'], ['ended', '结束了']]
  return h('div', { className: 'page' }, h(Top, { title: '定时', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      !sch ? h(Hint, null, '读取中…') : !sch.length ? h(Card, null, h(Hint, null, '还没有定时的事。对 Sho 酱说“明天早上 8 点提醒我喝水”“每周一 10 点提醒我开周会”就会出现在这里。')) :
      groups.map(([st, label]) => { const xs = sch.filter((x) => x.status === st); return xs.length ? h(Card, { key: st, title: label + '（' + xs.length + '）' }, xs.map((x) => h('div', { key: x.id, className: 'sched' },
        h('div', { className: 'schedt' }, h('b', null, x.title), h('small', null, ruleText(x) + (st === 'active' ? ' · 下次 ' + when(x.scheduledAt) : ''))),
        h('div', { className: 'schedacts' },
          st !== 'ended' ? h('button', { className: 'link', onClick: () => act(() => api('PATCH', '/api/schedules', { id: x.id, patch: { active: st !== 'active' } })) }, st === 'active' ? '暂停' : '恢复') : null,
          h('button', { className: 'link' + (arm === x.id ? ' bad' : ''), onClick: () => (arm === x.id ? act(() => api('DELETE', '/api/schedules', { id: x.id })) : setArm(x.id)) }, arm === x.id ? '确认删除' : '删除'))))) : null })))
}
// ── 成果：所有文件，新的在前。图片排成九宫格，其他列表
function OutputsPage({ pop, push }) {
  const [o, setO] = useState(null), [err, setErr] = useState(''), [full, setFull] = useState(null)
  useEffect(() => { api('GET', '/api/outputs').then(setO).catch((e) => setErr(e.message)) }, [])
  const imgs = (o?.items ?? []).filter((x) => IMG.test(x.name)).slice(0, 60), rest = (o?.items ?? []).filter((x) => !IMG.test(x.name))
  const size = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
  return h('div', { className: 'page' }, h(Top, { title: '成果', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }), !o ? h(Hint, null, '读取中…') : !o.total ? h(Card, null, h(Hint, null, '还没有成果。让 Sho 酱写篇笔记、或者让电脑做点东西交回来，都会出现在这里。')) : [
      imgs.length ? h(Card, { key: 'i', title: '图片（' + imgs.length + '）' }, h('div', { className: 'gallery' }, imgs.map((x) => h(Thumb, { key: x.path, x, onOpen: setFull })))) : null,
      rest.length ? h('div', { key: 'r', className: 'list' }, rest.slice(0, 120).map((x) => h(Row, { key: x.path, icon: VID.test(x.name) ? 'image' : 'file-text', title: x.name, sub: (x.path.includes('/') ? x.path.slice(0, x.path.lastIndexOf('/')) + ' · ' : '') + size(x.size) + ' · ' + ago(x.mtime), onClick: () => push({ kind: 'file', p: x.path, name: x.name }) }))) : null,
      full ? h('div', { key: 'lb', className: 'lightbox', role: 'dialog', onClick: () => setFull(null) }, h('img', { src: full, alt: '' }), h('span', { className: 'lbhint' }, '点任意处关闭')) : null]))
}
function Thumb({ x, onOpen }) {
  const [url, setUrl] = useState(null)
  useEffect(() => { let u, on = true; fileBlob(x.path, x.name).then((b) => { u = URL.createObjectURL(b); if (on) setUrl(u) }).catch(() => {}); return () => { on = false; if (u) URL.revokeObjectURL(u) } }, [x.path])
  return h('button', { className: 'gthumb', onClick: () => url && onOpen(url), 'aria-label': '看 ' + x.name }, url ? h('img', { src: url, alt: x.name }) : null)
}

// ── 技能：DSH 的技能（一个 SKILL.md 加资料），装上助理就会用。随 App 带的 + 你装的；手机上只装纯文字技能
function SkillsRowInner({ push }) {
  const [n, setN] = useState(null)
  useEffect(() => { api('GET', '/api/skills').then((j) => setN(j.skills)).catch(() => {}) }, [])
  const on = (n ?? []).filter((x) => x.enabled).length
  return (h(Row, { icon: 'library', title: '技能', sub: n ? on + ' 个在用' + (n.length > on ? '，' + (n.length - on) + ' 个停用' : '') + ' · 装上之后 Sho 酱就会用' : '读取中…', onClick: () => push({ kind: 'skills' }) }))
}
function SkillsPage({ pop, push }) {
  const [list, setList] = useState(null), [url, setUrl] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [msg, setMsg] = useState('')
  const [cat, setCat] = useState(null), [catErr, setCatErr] = useState(''), [doing, setDoing] = useState(null)
  const load = () => api('GET', '/api/skills').then((j) => setList(j.skills)).catch((e) => setErr(e.message))
  const loadCat = (force) => api('GET', '/api/skills/catalog' + (force ? '?force=1' : '')).then(setCat).catch((e) => setCatErr(e.message))
  useEffect(() => { load(); loadCat() }, [])
  const fromCat = async (id) => { setDoing(id); setCatErr(''); try { await api('POST', '/api/skills/install-catalog', { id }); await Promise.all([load(), loadCat(true)]) } catch (e) { setCatErr(e.message) } setDoing(null) }
  const install = async () => { setBusy(true); setErr(''); setMsg(''); try { const j = await api('POST', '/api/skills/install', { url }); setMsg('装好了：' + j.name + (j.skipped?.length ? '（跳过了 ' + j.skipped.length + ' 个手机上用不到的文件）' : '')); setUrl(''); load() } catch (e) { setErr(e.message) } setBusy(false) }
  const KIND = { bundled: '随 App 带', user: '你装的' }
  return h('div', { className: 'page' }, h(Top, { title: '技能', onBack: pop }),
    h('div', { className: 'body' },
      h(Card, { title: '技能清单' }, h(Hint, null, '鱼Sho 收录的常用技能，从我们自己的服务器下载，不用翻墙；每个文件下载后都会核对。'),
        h(Err, { msg: catErr }),
        !cat ? (catErr ? null : h(Hint, null, '读取中…')) : h('div', { className: 'catlist' }, cat.skills.map((x) => h('div', { key: x.id, className: 'catrow' },
          h('div', { className: 'catt' }, h('b', null, x.title || x.name), h('small', null, (x.category ? x.category + ' · ' : '') + x.description)),
          x.installed ? h('span', { className: 'st ok' }, x.installed === 'on' ? '已装' : '已停用') : h(Btn, { kind: 'sec', small: true, disabled: !!doing, onClick: () => fromCat(x.id) }, doing === x.id ? '安装中…' : '安装'))))),
      h(Card, { title: '从链接装' }, h(Hint, null, '粘贴 GitHub 上技能文件夹的链接（里面有 SKILL.md），或者 SKILL.md 的直接链接。手机上只能装纯文字的技能，带脚本的要在电脑上装。也可以直接让 Sho 酱帮你写一个。'),
        h('input', { className: 'in', value: url, placeholder: 'https://github.com/作者/仓库/tree/main/技能名', onChange: (e) => setUrl(e.target.value), 'aria-label': '技能链接', inputMode: 'url' }),
        h(Err, { msg: err }), msg ? h(Hint, null, msg) : null,
        h(Btn, { disabled: busy || !/^https?:\/\//.test(url.trim()), onClick: install }, busy ? '正在下载…' : '安装')),
      list ? h('div', { className: 'list' }, list.map((x) => h(Row, { key: x.id, icon: x.stickers ? 'image' : 'library', title: x.name, sub: (x.enabled ? '' : '已停用 · ') + KIND[x.kind] + (x.description ? ' · ' + x.description : ''), onClick: () => push({ kind: 'skill', id: x.id }) }))) : h(Hint, null, err || '读取中…')))
}
function SkillPage({ id, pop }) {
  const [x, setX] = useState(null), [err, setErr] = useState(''), [arm, setArm] = useState(false)
  const load = () => api('GET', '/api/skills/get?id=' + encodeURIComponent(id)).then(setX).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [id])
  const toggle = async () => { try { await api('POST', '/api/skills/toggle', { id, enabled: !x.enabled }); load() } catch (e) { setErr(e.message) } }
  const del = async () => { if (!arm) return setArm(true); try { await api('DELETE', '/api/skills', { id }); pop() } catch (e) { setErr(e.message) } }
  const body = x ? String(x.skillMd).replace(/^---[\s\S]*?---\s*/, '') : ''
  return h('div', { className: 'page' }, h(Top, { title: x?.name ?? '技能', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }), !x ? h(Hint, null, '读取中…') : [
      h(Card, { key: 'a' }, h(Hint, null, (x.kind === 'bundled' ? '随 App 带的技能。' : '你装的技能' + (x.source?.url ? '，来自 ' + x.source.url : '') + '。') + (x.enabled ? '在用。' : '停用了，Sho 酱现在不会用它。')),
        x.description ? h('p', null, x.description) : null,
        x.stickers ? h(StickerGrid, { id: x.id }) : null,
        x.kind === 'user' ? h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: toggle }, x.enabled ? '停用' : '启用'), h(Btn, { kind: 'sec', onClick: del }, arm ? '再点一次删除' : '删除')) : null),
      h(Card, { key: 'b', title: '内容' }, h(Md, { text: body.slice(0, 20000) }), h(Hint, null, '文件：' + x.files.join('、')))]))
}
function StickerGrid() {
  const names = ['你好', '收到', '马上办', '疑惑', '耶', '干饭']
  useStore()
  return h('div', { className: 'stkgrid' }, names.map((n) => h('figure', { key: n }, stickerUrl(n) ? h('img', { src: STK[n], alt: n }) : h('span', { className: 'sticker ph' }), h('figcaption', null, n))))
}

function TaskTab({ push }) {
  const { net } = useStore()
  const tasks = net?.tasks ?? [], members = net?.members ?? []
  const [open, setOpen] = useState(null)
  const ST = { sent: ['已发出', ''], running: ['在做', 'run'], need_approval: ['等你批', 'ask'], done: ['做完了', 'ok'], failed: ['没做成', 'bad'] }
  return h('div', { className: 'page' }, h(Top, { title: '任务' }),
    h('div', { className: 'body' },
      h(NeedCards),
      h(TaskBlocks, { push }),
      h('div', { className: 'list' }, h(Row, { icon: 'laptop', title: members.length ? members.map((m) => m.name).join('、') : '还没连上电脑', sub: members.length ? (net?.online ? '连着 · ' : '手机连不上中继 · ') + '能派给 ' + [...new Set(members.flatMap((m) => m.agents))].join('、') : '连上之后，写代码、改项目这类活交给电脑上的 Agent', onClick: () => push({ kind: 'computers' }) })),
      tasks.length ? [['在做', tasks.filter((t) => !t.settled)], ['做完了', tasks.filter((t) => t.settled)]].filter(([, xs]) => xs.length).map(([label, xs]) => [h('p', { key: 'l' + label, className: 'sec' }, label), h('div', { key: label, className: 'list' }, xs.map((t) => {
        const [label, cls] = ST[t.status] ?? [t.status, '']
        const isOpen = open === t.id
        return h('div', { key: t.id, className: 'task' },
          h('button', { className: 'row', onClick: () => setOpen(isOpen ? null : t.id), 'aria-expanded': isOpen },
            h(AgentAv, { name: t.agent }),
            h('span', { className: 'rowt' }, h('b', null, t.title), h('small', null, (AGENT_NAME[agentKey(t.agent)] ?? t.agent) + ' · ' + (t.status === 'done' ? '用了 ' + (t.seconds ?? '?') + ' 秒' : t.status === 'failed' ? (t.reason ?? '') : ago(t.at) + '交出去' + (t.lines?.length ? ' · ' + String(t.lines.at(-1)).slice(0, 40) : '')))),
            h('span', { className: 'st ' + cls }, label)),
          isOpen ? h('div', { className: 'tdet' },
            t.text ? h(Md, { text: t.text }) : null,
            (t.artifacts ?? []).map((a) => h(Artifact, { key: a.name, a })),
            t.lines?.length ? h('pre', { className: 'lines' }, t.lines.join('\n')) : null,
            h(Hint, null, '交给它的话：' + t.instruction)) : null)
      }))]) : h(Card, null, h(Hint, null, '还没有交给电脑的活。对 Sho 酱说“让电脑上的 codex 做……”就会交过去。'))))
}
// 电脑交回的文件：图片直接显示缩略图（点开全屏），视频直接能播，文字和 Markdown 点“打开”再看
const IMG = /\.(png|jpe?g|gif|webp|bmp|svg)$/i, VID = /\.(mp4|webm|mov|m4v)$/i, AUD = /\.(mp3|m4a|wav|ogg)$/i
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg' }
async function fileBlob(p, name) {
  const r = await fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/file?p=' + encodeURIComponent(p) }) })
  if (!r.ok) throw new Error('读不到这个文件')
  return new Blob([await r.arrayBuffer()], { type: MIME[name.split('.').pop().toLowerCase()] || 'application/octet-stream' })
}
function Artifact({ a }) {
  const media = IMG.test(a.name) ? 'img' : VID.test(a.name) ? 'video' : AUD.test(a.name) ? 'audio' : null
  const [view, setView] = useState(null), [full, setFull] = useState(false), [err, setErr] = useState('')
  useEffect(() => { // 图片、视频、声音：一出现就加载
    if (!a.saved || !media) return
    let url, on = true
    fileBlob(a.saved, a.name).then((bl) => { url = URL.createObjectURL(bl); if (on) setView({ url }) }).catch((e) => on && setErr(e.message))
    return () => { on = false; if (url) URL.revokeObjectURL(url) }
  }, [a.saved])
  if (!a.saved) return h(Hint, null, a.name + '：' + (a.error || '正在下载…'))
  const open = async () => {
    if (view) return setView(null)
    try { setView({ text: (await (await fileBlob(a.saved, a.name)).text()).slice(0, 200000) }) } catch (e) { setErr(e.message) }
  }
  const bar = h('div', { className: 'artbar' },
    media ? h('span', { className: 'artname' }, I(media === 'img' ? 'image' : 'file-text'), a.name) : h('button', { className: 'link', onClick: open }, I('file-text'), (view ? '收起 ' : '打开 ') + a.name),
    h('button', { className: 'link', onClick: () => shareFile(a.saved, 'share') }, '分享'), h('button', { className: 'link', onClick: () => shareFile(a.saved, 'save') }, '存到“下载”'))
  return h('div', { className: 'art' }, bar, h(Err, { msg: err }),
    media === 'img' && view ? h('button', { className: 'thumb', onClick: () => setFull(true), 'aria-label': '全屏看 ' + a.name }, h('img', { src: view.url, alt: a.name })) : null,
    media === 'video' && view ? h('video', { src: view.url, controls: true, playsInline: true, preload: 'metadata' }) : null,
    media === 'audio' && view ? h('audio', { src: view.url, controls: true }) : null,
    media && !view && !err ? h(Hint, null, '加载中…') : null,
    !media && view ? (/\.md$/i.test(a.name) ? h(Md, { text: view.text }) : h('pre', null, view.text)) : null,
    full && view ? h('div', { className: 'lightbox', role: 'dialog', 'aria-label': a.name, onClick: () => setFull(false) }, h('img', { src: view.url, alt: a.name }), h('span', { className: 'lbhint' }, '点任意处关闭')) : null)
}

// ── 圈子标签（还没做：老实说）
// 圈子：好友的动态（像朋友圈）。发一条就给每个好友各发一份加密私信；点赞、评论只有作者看得到全部
// 弹出菜单（右上角“+”）：只放这一页能马上开始的新建动作
function PlusMenu({ items, label = '新建' }) {
  const [open, setOpen] = useState(false)
  return h('span', { className: 'plusm' },
    h('button', { className: 'ib', onClick: () => setOpen(!open), 'aria-label': label, 'aria-expanded': open }, I('plus')),
    open ? [h('div', { key: 's', className: 'menuscrim', onClick: () => setOpen(false) }), h('div', { key: 'm', className: 'menu', role: 'menu' }, items.map(([ic, t, fn]) => h('button', { key: t, role: 'menuitem', onClick: () => { setOpen(false); fn() } }, I(ic), t)))] : null)
}
let circleSeg = 'people'
function CircleTab({ push }) {
  const [seg, setSeg] = useState(circleSeg), compose = useRef(null)
  const set = (x) => { circleSeg = x; setSeg(x) }
  const menu = [['square-pen', '发动态', () => { set('feed'); setTimeout(() => compose.current?.focus(), 80) }], ['user-plus', '加好友', () => push({ kind: 'addfriend' })], ['users-round', '发起群聊', () => push({ kind: 'newgroup' })], ['monitor', '接入电脑上的 Agent', () => push({ kind: 'computers' })]]
  return h('div', { className: 'page' }, h(Top, { title: '圈子', right: h(PlusMenu, { items: menu }) }),
    h('div', { className: 'body' },
      h('div', { className: 'seg', role: 'group', 'aria-label': '圈子分类' }, h('button', { 'aria-pressed': seg === 'people', onClick: () => set('people') }, '联系人'), h('button', { 'aria-pressed': seg === 'feed', onClick: () => set('feed') }, '动态')),
      seg === 'people' ? h(PeopleView, { push }) : h(FeedView, { push, compose })))
}
// 联系人：我的 Agent（按电脑分组）、好友、群
function agentStatus(tasks, to, agent) {
  const xs = tasks.filter((t) => t.to === to && t.agent === agent)
  const run = xs.find((t) => !t.settled), last = xs[0]
  return run ? (run.approval ? '等你批：' : '在做：') + String(run.q ?? run.title).slice(0, 20) : last ? '上次：' + String(last.q ?? last.title).slice(0, 20) + ' · ' + ago(last.endAt ?? last.at) : '空闲 · 点开直接和它说'
}
function PeopleView({ push }) {
  const { net } = useStore(), S = net?.social, ms = net?.members ?? [], tasks = net?.tasks ?? []
  const fr = [...(S?.friends ?? [])].sort((a, b) => fname(a).localeCompare(fname(b), 'zh-CN')), gs = S?.groups ?? []
  return [
    ms.length ? ms.map((m) => [h('p', { key: 'h' + m.pk, className: 'sec' }, m.name + ' · 我的 Agent · ' + m.agents.length), h('div', { key: m.pk, className: 'list' }, m.agents.map((a) => h(Row, { key: a, av: h(AgentAv, { name: a, size: 44 }), title: agentName(a), sub: agentStatus(tasks, m.pk, a), onClick: () => push({ kind: 'agentchat', to: m.pk, agent: a }) })))])
      : h(Card, { key: 'noc', title: '连上电脑，你的 Agent 会出现在这里' }, h(Hint, null, '电脑上的 Codex、Claude Code、DSH 都能加进来，像好友一样直接和它们说话，也能让 Sho 酱替你派活。'), h('ol', { className: 'steps' }, h('li', null, '电脑上装好鱼Sho 连接器（DSH 插件，或运行 npx yusho-connect），会出现二维码'), h('li', null, '点下面的按钮 → 扫一扫'), h('li', null, '在电脑上核对指纹、确认')), h(Btn, { onClick: () => push({ kind: 'computers' }) }, '接入电脑上的 Agent')),
    h('p', { key: 'hf', className: 'sec' }, '好友 · ' + fr.length),
    fr.length ? h('div', { key: 'fr', className: 'list' }, fr.map((f) => h(Row, { key: f.pk, av: h(Av, { name: fname(f) }), title: fname(f), sub: (f.remark && f.name ? f.name + ' · ' : '') + '鱼Sho号 ' + (f.number ?? '—'), onClick: () => push({ kind: 'contact', pk: f.pk }) }))) : h(Card, { key: 'nf' }, h(Hint, null, '还没有好友。点右上角“+”→ 加好友，输入对方的鱼Sho号。我的鱼Sho号：' + (net?.number ?? '还在领'))),
    (S?.requests ?? []).length ? h(Card, { key: 'rq', title: '想加你的人（' + S.requests.length + '）' }, S.requests.map((r) => h(RequestRow, { key: r.pk, r }))) : null,
    h('p', { key: 'hg', className: 'sec' }, '群 · ' + gs.length),
    gs.length ? h('div', { key: 'gs', className: 'list' }, gs.map((g) => h(Row, { key: g.gid, av: h('span', { className: 'av grp', 'aria-hidden': true }, I('users')), title: g.name + '（' + g.count + '）', sub: g.last ? g.last.from + '：' + (STICKER.test(g.last.text) ? '[贴纸]' : g.last.text) : '新建的群', badge: g.unread || 0, onClick: () => push({ kind: 'group', gid: g.gid }) }))) : h(Hint, { key: 'ng' }, '还没有群。右上角“+”→ 发起群聊。')]
}
function FeedView({ push, compose }) {
  const { net } = useStore(), friends = net?.social?.friends ?? []
  const [mo, setMo] = useState(null), [text, setText] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [pic, setPic] = useState(null)
  const load = () => api('GET', '/api/social/moments').then(setMo).catch((e) => setErr(e.message))
  const unread = net?.social?.momentsUnread ?? 0
  useEffect(() => { load(); api('POST', '/api/social/moments-seen').catch(() => {}) }, [unread])
  const post = async () => { setBusy(true); setErr(''); setMsg(''); try { const j = await api('POST', '/api/social/moment', { text, ...(pic ? { image: pic.b64, imageType: pic.type } : {}) }); setPic(null); setText(''); setMsg(j.friends ? '发给了 ' + j.sent + ' 个好友' : '发好了'); setTimeout(() => setMsg(''), 2500); load() } catch (e) { setErr(e.message) } setBusy(false) }
  return [
      h(Card, { key: 'c' },
        h('textarea', { ref: compose, className: 'in compose', rows: 3, value: text, maxLength: 1000, placeholder: '分享点什么…', onChange: (e) => setText(e.target.value), 'aria-label': '写动态' }),
        pic ? h('div', { className: 'picprev' }, h('img', { src: pic.url, alt: '要发的图' }), h('button', { className: 'ib', onClick: () => setPic(null), 'aria-label': '不要这张图' }, I('x'))) : null,
        h(Err, { msg: err }), msg ? h(Hint, null, msg) : null,
        h('div', { className: 'composeb' },
          h('button', { className: 'ib', onClick: async () => { try { const p = await pickImage(); if (p) setPic(p) } catch (e) { setErr(e.message) } }, 'aria-label': '加一张图' }, I('image')), h('small', null, friends.length ? friends.length + ' 个好友能看到' : '还没有好友，现在只有你看得到'), h(Btn, { small: true, disabled: busy || (!text.trim() && !pic), onClick: post }, busy ? '发送中…' : '发布'))),
      !mo ? h(Hint, null, '读取中…') : !mo.items.length ? h('div', { className: 'empty' }, I('users', 'big'), h('b', null, '还没有动态'), h(Hint, null, '发第一条吧。好友发的动态也会出现在这里。')) :
        mo.items.map((x) => h(Moment, { key: x.id, x, reload: load }))]
}
function Moment({ x, reload }) {
  const [c, setC] = useState(''), [open, setOpen] = useState(false), [arm, setArm] = useState(false), [err, setErr] = useState('')
  const act = async (fn) => { setErr(''); try { await fn(); reload() } catch (e) { setErr(e.message) } }
  return h('article', { className: 'moment' },
    h('div', { className: 'mhead' }, h(Av, { name: x.author.name }), h('div', { className: 'mwho' }, h('b', null, x.author.name), h('small', null, ago(x.at))),
      x.mine ? h('button', { className: 'link mdel' + (arm ? ' bad' : ''), onClick: () => (arm ? act(() => api('POST', '/api/social/moment-delete', { id: x.id })) : setArm(true)), 'aria-label': '删除这条动态' }, arm ? '确认删除' : I('ellipsis')) : null),
    x.text ? h('p', { className: 'mtext' }, x.text) : null,
    x.img ? h(MediaImg, { img: x.img, cls: 'mimg big' }) : null,
    h('div', { className: 'mbar' },
      h('button', { className: 'link' + (x.liked ? ' on' : ''), onClick: () => act(() => api('POST', '/api/social/moment-like', { id: x.id, on: !x.liked })), 'aria-pressed': x.liked }, I('heart'), x.liked ? '已赞' : '赞'),
      h('button', { className: 'link', onClick: () => setOpen(!open) }, I('message-circle'), '评论'),
),
    x.likes.length || x.comments.length ? h('div', { className: 'mfeed' },
      x.likes.length ? h('p', { className: 'mlikes' }, I('heart'), x.likes.join('、')) : null,
      x.comments.map((cm) => h('p', { key: cm.id, className: 'mcmt' }, h('b', null, cm.from.name + '：'), cm.text))) : null,
    open ? h('div', { className: 'mreply' }, h('input', { className: 'in', value: c, maxLength: 300, placeholder: x.mine ? '回复…' : '评论（只有作者看得到）', onChange: (e) => setC(e.target.value), 'aria-label': '评论' }),
      h(Btn, { small: true, disabled: !c.trim(), onClick: () => act(async () => { await api('POST', '/api/social/moment-comment', { id: x.id, text: c }); setC(''); setOpen(false) }) }, '发送')) : null,
    h(Err, { msg: err }))
}

// ── 助理标签：Sho 酱的主页 + 设置
// 助理标签：Sho 酱的家。陪伴和养成：她的样子随状态变（待机会眨眼、在做、干饭、做完……），心情只用一句话说，
// 好感靠一起做事涨，摸摸、喂小鱼干是轻互动（有冷却）。每天一篇她自己写的日记。设置都收进右上角的齿轮
let compCache = null
// 人设、形象、头像改了：清掉缓存，让用到她状态的页面（主页、对话、副屏）重新取
function bumpComp() { compCache = null; setStore({ compRev: (store.compRev ?? 0) + 1 }) }
function useCompanion() {
  const [c, setC] = useState(compCache)
  const { histLenLife, compRev } = useStore()
  useEffect(() => { api('GET', '/api/companion').then((j) => { compCache = j; setC(j) }).catch(() => {}) }, [histLenLife, compRev])
  return c
}
function MeTab({ push }) {
  const { status, net } = useStore(), c0 = useCompanion()
  const [c, setC] = useState(null), [bubble, setBubble] = useState(null), [act, setAct] = useState(null), [blink, setBlink] = useState(false), [more, setMore] = useState(false)
  const comp = c0 ?? c
  const doing = net?.askingLife, needs = (net?.localQs?.length ?? 0) + (net?.localAsks?.length ?? 0) + (net?.tasks ?? []).filter((t) => t.approval).length
  const lastAt = useRef(0)
  useEffect(() => { const t = setInterval(() => { setBlink(true); setTimeout(() => setBlink(false), 180) }, 4200); return () => clearInterval(t) }, [])
  useEffect(() => { if (!doing && lastAt.current) { setAct('done'); setTimeout(() => setAct(null), 6000) } lastAt.current = doing ? 1 : 0 }, [!!doing])
  const say = (t) => { setBubble(t); clearTimeout(say.t); say.t = setTimeout(() => setBubble(null), 3500) }
  const poke = async (what) => {
    try { const j = await api('POST', '/api/companion/' + what); setC(j.state); bumpComp(); say(j.say); if (j.ok) { setAct(what === 'feed' ? 'eat' : 'listen'); setTimeout(() => setAct(null), what === 'feed' ? 2600 : 1600) } } catch (e) { say(e.message) }
  }
  const face = doing ? 'work' : needs ? 'need' : act ?? (comp?.mood?.face === 'hungry' ? 'eat' : blink ? 'idle-blink' : 'idle')
  const custom = customAvatar(comp?.hasAvatar)
  const img = custom ?? shoImg(face) ?? shoImg('idle')
  for (const n of ['idle', 'idle-blink', 'listen', 'work', 'need', 'done', 'eat']) shoImg(n) // 预先取好，切换时不闪
  const bd = comp?.bond, name = comp?.persona?.name ?? 'Sho 酱'
  const pct = bd ? (bd.next ? Math.round(((bd.points - bd.from) / (bd.next - bd.from)) * 100) : 100) : 0
  const line = doing ? '正在做：' + String(doing.text).slice(0, 22) : needs ? '有事要你看一眼' : !status ? '…' : !status.ready ? '还没设置模型，先去右上角设置' : comp?.mood?.line ?? '在你的手机里待着'
  return h('div', { className: 'page' }, h(Top, { title: name, right: h('button', { className: 'ib', onClick: () => push({ kind: 'settings' }), 'aria-label': '设置' }, I('settings')) }),
    h('div', { className: 'body home' },
      h('div', { className: 'stage' },
        bubble ? h('p', { className: 'say', role: 'status' }, bubble) : null,
        h('button', { className: 'shoimg' + (custom && comp?.prefs?.look !== 'dafeiyu' ? ' custom' : ''), onClick: () => poke('pet'), 'aria-label': '摸摸 ' + name }, img ? h('img', { src: img, alt: '' }) : h('span', { className: 'shohero' }, I('bot')))),
      h('p', { className: 'mood' }, line),
      bd ? h('div', { className: 'bond', 'aria-label': '和你的关系：' + bd.title }, h('div', { className: 'bondt' }, h('b', null, I('heart'), bd.title), h('small', null, bd.next ? '再 ' + (bd.next - bd.points) + ' 点成为“' + bd.nextTitle + '”' : '已经是最亲近的了')), h('div', { className: 'bar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: Math.max(pct, 3) + '%' } }))) : null,
      h('div', { className: 'acts' },
        h(Btn, { kind: 'sec', onClick: () => poke('pet') }, I('hand'), '摸摸'),
        h(Btn, { kind: 'sec', disabled: bd && !bd.treats, onClick: () => poke('feed') }, h('span', { 'aria-hidden': true }, '🐟'), '喂小鱼干' + (bd ? '（' + bd.treats + '）' : ''))),
      h(Btn, { onClick: () => push({ kind: 'assistant', lane: 'life' }) }, '和 ' + name + ' 说话'),
      comp?.diary?.length ? h(Card, { title: '日记' }, (more ? comp.diary : comp.diary.slice(0, 1)).map((d) => h('div', { key: d.date, className: 'diary' }, h('small', null, d.date + ' · ' + (d.who || 'Sho 酱')), h('p', null, d.text))),
        comp.diary.length > 1 ? h(Btn, { kind: 'link', onClick: () => setMore(!more) }, more ? '收起' : '看以前的') : null) : h(Card, null, h(Hint, null, '每天 ' + name + ' 会写一篇小日记，记她自己的一天。明天来看看。')),
      h('div', { className: 'list' },
        h(Row, { icon: 'bell', title: '主动找你', sub: comp?.prefs?.reachOut === false ? '关着：' + name + '不会主动发消息' : '开着：隔几个小时可能发一句，夜里不打扰，一天最多 3 次', right: h('button', { className: 'link', onClick: async () => { const j = await api('POST', '/api/companion/prefs', { reachOut: comp?.prefs?.reachOut === false }); const st = { ...comp, prefs: j.prefs }; compCache = st; setC(st) } }, comp?.prefs?.reachOut === false ? '打开' : '关掉') }),
        h(Row, { icon: 'user-round-pen', title: '人设', sub: name + (comp?.isDefault ? '（默认）' : '（你改过）') + ' · 性格、开场白、说话方式、设定', onClick: () => push({ kind: 'persona' }) }))))
}

// 酒馆（SillyTavern）角色卡：PNG 卡把 JSON 用 base64 放在 tEXt 块里（V3 关键字 ccv3，V2 关键字 chara）
async function readCard(file) {
  const buf = new Uint8Array(await file.arrayBuffer())
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
  if (!isPng) return { card: JSON.parse(new TextDecoder().decode(buf)) }
  const dv = new DataView(buf.buffer), found = {}
  for (let i = 8; i + 8 <= buf.length;) {
    const len = dv.getUint32(i), type = String.fromCharCode(...buf.subarray(i + 4, i + 8))
    if (type === 'tEXt' || type === 'iTXt') {
      const data = buf.subarray(i + 8, i + 8 + len), z = data.indexOf(0), key = new TextDecoder().decode(data.subarray(0, z))
      if (key === 'chara' || key === 'ccv3') { let txt = data.subarray(z + 1); if (type === 'iTXt') { let k = 2, n = 0; while (n < 2 && k < txt.length) { if (txt[k] === 0) n++; k++ } txt = txt.subarray(k) } found[key] = new TextDecoder().decode(txt) }
    }
    if (type === 'IEND') break
    i += 12 + len
  }
  const raw = found.ccv3 ?? found.chara
  if (!raw) throw new Error('这张图里没有角色卡信息（不是酒馆导出的 PNG 卡）')
  const bin = atob(raw.trim()), bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  let b64 = ''; for (let i = 0; i < buf.length; i += 0x8000) b64 += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { card: JSON.parse(new TextDecoder().decode(bytes)), avatar: btoa(b64) }
}

// 形象：Sho 酱（默认）、自己上传一张图；大肥鱼还在画。导入酒馆卡时卡上的图也会成为形象
const LKI = {}, lkWait = {}
function lookImg(name) {
  if (LKI[name] || lkWait[name]) return LKI[name]
  lkWait[name] = fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/asset/looks/' + name + '.webp' }) })
    .then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) { LKI[name] = URL.createObjectURL(new Blob([b], { type: 'image/webp' })); setStore({}) } }).catch(() => {})
  return null
}
function LookCard({ onMsg }) {
  const comp = useCompanion(), [has, setHas] = useState(null), [err, setErr] = useState(''), ref = useRef(null)
  const cur = has ?? comp?.hasAvatar ?? false
  const upload = async (e) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return
    setErr('')
    try { const buf = new Uint8Array(await file.arrayBuffer()); let b = ''; for (let i = 0; i < buf.length; i += 0x8000) b += String.fromCharCode(...buf.subarray(i, i + 0x8000)); await api('POST', '/api/companion/avatar', { image: btoa(b) }); avatarRev++; bumpComp(); setHas(true); setLook('custom'); onMsg('形象换好了') } catch (x) { setErr(x.message) }
  }
  const sho = async () => { await api('DELETE', '/api/companion/avatar'); avatarRev++; bumpComp(); setHas(false); setLook('sho'); onMsg('换回了 Sho 酱') }
  const [look, setLook] = useState(null), curLook = look ?? comp?.prefs?.look ?? (cur ? 'custom' : 'sho')
  const fish = async () => { await api('POST', '/api/companion/look', { look: 'dafeiyu' }); avatarRev++; bumpComp(); setHas(true); setLook('dafeiyu'); onMsg('换成了大肥鱼') }
  const fishUrl = lookImg('dafeiyu')
  const shoUrl = shoImg('avatar'), custom = customAvatar(cur)
  return h(Card, { title: '形象' },
    h('div', { className: 'looks' },
      h('button', { className: 'look' + (curLook === 'sho' ? ' on' : ''), onClick: sho, 'aria-pressed': curLook === 'sho' }, shoUrl ? h('img', { src: shoUrl, alt: '' }) : null, h('small', null, 'Sho 酱')),
      h('button', { className: 'look' + (curLook === 'dafeiyu' ? ' on' : ''), onClick: fish, 'aria-pressed': curLook === 'dafeiyu' }, fishUrl ? h('img', { src: fishUrl, alt: '' }) : h('span', { className: 'lookph' }), h('small', null, '大肥鱼')),
      h('button', { className: 'look' + (curLook === 'custom' ? ' on' : ''), onClick: () => ref.current?.click(), 'aria-pressed': curLook === 'custom' }, curLook === 'custom' && custom ? h('img', { src: custom, alt: '' }) : h('span', { className: 'lookph' }, I('plus')), h('small', null, curLook === 'custom' ? '自己的图（点换一张）' : '上传一张图'))),
    h('input', { ref, type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onChange: upload }),
    h(Err, { msg: err }))
}

// 人设：四段。改完下一句话就生效，不用重启
function PersonaPage({ pop }) {
  const [p, setP] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [arm, setArm] = useState(false)
  useEffect(() => { api('GET', '/api/companion').then((j) => setP(j.persona)).catch((e) => setErr(e.message)) }, [])
  const set = (k) => (e) => setP({ ...p, [k]: e.target.value })
  const save = async () => { setBusy(true); setErr(''); try { const j = await api('POST', '/api/companion/persona', p); setP(j.persona); bumpComp(); setMsg('存好了，下一句话就按这个说'); } catch (e) { setErr(e.message) } setBusy(false) }
  const reset = async () => { if (!arm) return setArm(true); const j = await api('DELETE', '/api/companion/persona'); setP(j.persona); setArm(false); bumpComp(); avatarRev++; setMsg('恢复成默认的 Sho 酱了') }
  const fileRef = useRef(null)
  const doImport = async (e) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return
    setBusy(true); setErr(''); setMsg('')
    try { const c = await readCard(file); const j = await api('POST', '/api/companion/import', c); setP(j.persona); bumpComp(); avatarRev++; setMsg('导入了「' + j.persona.name + '」' + (j.worldbook ? '，设定 ' + j.worldbook + ' 条' : '') + (j.avatar ? '，形象换成了卡上的图' : '') + '。下一句话就按她说。') } catch (x) { setErr('没导入成：' + x.message) }
    setBusy(false)
  }
  const TA = (k, label, hint, rows) => h('label', { className: 'field' }, h('span', null, label), hint ? h('small', null, hint) : null, h('textarea', { className: 'in', rows, value: p[k] ?? '', onChange: set(k) }))
  return h('div', { className: 'page' }, h(Top, { title: '人设', onBack: pop }),
    h('div', { className: 'body' }, !p ? h(Hint, null, err || '读取中…') : [
      h(LookCard, { key: 'look', onMsg: setMsg }),
      h(Card, { key: 'imp', title: '从酒馆导入' }, h(Hint, null, '导入酒馆（SillyTavern）的角色卡（PNG 或 JSON），会替换现在的人设。'),
        h('input', { ref: fileRef, type: 'file', accept: '.png,.json,image/png,application/json', hidden: true, onChange: doImport }),
        h(Btn, { kind: 'sec', disabled: busy, onClick: () => fileRef.current?.click() }, '选角色卡'),
        p.source?.kind === 'sillytavern' ? h(Hint, null, '现在的人设来自酒馆角色卡' + (p.source.creator ? '（作者：' + p.source.creator + '）' : '') + '。卡里的“系统提示”和“历史后指令”没有启用。') : null),
      h(Card, { key: 'edit' },
      h(Field, { id: 'pn', label: '名字', value: p.name, onChange: set('name'), maxLength: 40 }),
      TA('personality', '性格', '她是谁、说话什么样、在意什么。写给她看的，用“你”。', 6),
      TA('scenario', '场景', '你们在什么情境里（可不填）。', 3),
      TA('opening', '开场白', '对话还空着时她说的第一句。', 2),
      TA('examples', '说话示例', '几段“用户：… / ' + (p.name || 'Sho 酱') + '：…”，她会学语气，不会照抄。', 6),
      TA('worldbook', '设定（世界书）', '一行一条：触发词 | 内容。聊到触发词时她才会想起这条，多个触发词用顿号隔开。', 4),
      h(Err, { msg: err }), msg ? h(Hint, null, msg) : null,
      h(Btn, { disabled: busy, onClick: save }, busy ? '保存中…' : '保存'),
      h(Btn, { kind: 'link', onClick: reset }, arm ? '再点一次：恢复默认' : '恢复默认的 Sho 酱'))]))
}

// 设置：小应用、文件、身份、模型、电脑、外部工具、内核状态（从助理页右上角进）
function SettingsPage({ pop, push }) {
  const { net, status } = useStore()
  const [apps, setApps] = useState([])
  useEffect(() => { api('GET', '/api/apps').then((j) => setApps(j.apps)).catch(() => {}) }, [])
  return h('div', { className: 'page' }, h(Top, { title: '设置', onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'list' },
        h(Row, { icon: 'user-round', title: '我的资料', sub: (net?.social?.name || '还没起昵称') + ' · 鱼Sho号 ' + (net?.number ?? '—'), onClick: () => push({ kind: 'profile' }) }),
        h(Row, { icon: 'fingerprint', title: '身份与找回', sub: net?.recoveryAt ? '已设恢复密码' : '还没设恢复密码，换手机会找不回', onClick: () => push({ kind: 'identity' }) }),
        h(Row, { icon: 'users-round', title: '联系人', sub: (net?.social?.friends ?? []).length + ' 个好友', onClick: () => push({ kind: 'contacts' }) })),
      h('div', { className: 'list' },
        h(Row, { icon: 'sparkles', title: '模型', sub: status?.model ?? '还没设置', onClick: () => push({ kind: 'model' }) }),
        h(Row, { icon: 'laptop', title: '电脑', sub: (net?.members ?? []).length ? (net.members.length + ' 台连着') : '还没连上', onClick: () => push({ kind: 'computers' }) }),
        h(Row, { icon: 'link', title: '外部工具（MCP）', sub: '给助理接网络上的工具服务', onClick: () => push({ kind: 'mcp' }) }),
        h(Row, { icon: 'layout-grid', title: '小应用', sub: apps.length ? apps.length + ' 个，' + apps.filter((a) => a.enabled).length + ' 个已启用' : '让 Sho 酱给你做：学日语、记账、番茄钟…', onClick: () => push({ kind: 'apps' }) }),
        h(Row, { icon: 'folder', title: '文件', sub: '助理写的笔记、电脑交回的文件', onClick: () => push({ kind: 'files' }) })),
      h('div', { className: 'list' },
        h(Row, { icon: 'bell', title: '通知', sub: '在系统设置里管哪些通知要响', onClick: () => { location.href = 'shoal://notif-settings' } })),
      h('div', { className: 'list danger' },
        h(Row, { icon: 'rotate-ccw', title: '清空对话', sub: '工作秘书、助理分开清', onClick: () => push({ kind: 'clear' }) })),
      h('div', { className: 'list' },
        h(Row, { icon: 'info', title: '关于鱼Sho', sub: status?.appVersion ? '版本 ' + status.appVersion : '社区项目 · 开源', onClick: () => push({ kind: 'aboutapp' }) }))))
}

// ── 设置页：身份与找回
function IdentityPage({ pop, push }) {
  const { net } = useStore()
  const [mode, setMode] = useState(null), [p1, setP1] = useState(''), [p2, setP2] = useState(''), [show, setShow] = useState(false), [num, setNum] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  const strength = (p) => { const k = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length, n = [...p].length; return !n ? '' : n < 8 ? '还差 ' + (8 - n) + ' 位' : n >= 14 && k >= 2 ? '强度：强' : n >= 10 && k >= 2 ? '强度：中' : '强度：弱，建议更长、混用字母和数字' }
  const save = async () => { if (p1 !== p2) return setErr('两次输的不一样'); setBusy(true); setErr(''); try { await api('POST', '/api/recovery', { password: p1 }); setMode(null); setP1(''); setP2(''); setMsg('恢复密码设好了'); poll() } catch (e) { setErr(e.message) } setBusy(false) }
  const recover = async () => { setBusy(true); setErr(''); try { const j = await api('POST', '/api/recover', { number: num, password: p1 }); setMsg(`找回了鱼Sho号 ${j.number}，正在重启…`); setTimeout(restartKernel, 800) } catch (e) { setErr(e.message); setBusy(false) } }
  return h('div', { className: 'page' }, h(Top, { title: '身份与找回', onBack: pop }),
    h('div', { className: 'body' },
      h(Card, null, h('p', { className: 'big' }, '鱼Sho号 ', h('b', null, net?.number ?? '联网后自动领')), h(Hint, null, '指纹 ' + (net?.fingerprint ?? '')), msg ? h(Hint, null, msg) : null),
      mode === 'set' ? h(Card, { title: net?.recoveryAt ? '改恢复密码' : '设恢复密码' },
        h(Hint, null, '换手机、重装时，输入鱼Sho号和恢复密码就能找回身份和连着的电脑。密码只在这部手机上算，服务器存的是加密后的身份，我们也解不开。号码和恢复密码都忘了，就真的找不回了。'),
        h(Field, { id: 'p1', label: '恢复密码（至少 8 位）', type: show ? 'text' : 'password', autoComplete: 'new-password', value: p1, onChange: (e) => setP1(e.target.value) }), h(Hint, null, strength(p1)),
        h(Field, { id: 'p2', label: '再输一次', type: show ? 'text' : 'password', autoComplete: 'new-password', value: p2, onChange: (e) => setP2(e.target.value) }),
        h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: show, onChange: (e) => setShow(e.target.checked) }), '显示密码'),
        h(Err, { msg: err }), h(Btn, { disabled: busy || [...p1].length < 8, onClick: save }, busy ? '正在加密并保存…' : '保存'), h(Btn, { kind: 'link', onClick: () => setMode(null) }, '先不设'))
      : mode === 'recover' ? h(Card, { title: '用鱼Sho号和恢复密码找回' },
        h(Hint, null, '把以前的身份和连着的电脑找回到这部手机上。这部手机现在的身份会被换掉。错 5 次锁 15 分钟。'),
        h(Field, { id: 'rn', label: '原来的鱼Sho号', inputMode: 'numeric', value: num, onChange: (e) => setNum(e.target.value.replace(/\D/g, '')) }),
        h(Field, { id: 'rp', label: '恢复密码', type: 'password', autoComplete: 'current-password', value: p1, onChange: (e) => setP1(e.target.value) }),
        h(Err, { msg: err }), h(Btn, { disabled: busy || num.length < 6 || !p1, onClick: recover }, busy ? '正在找回…' : '找回'), h(Btn, { kind: 'link', onClick: () => setMode(null) }, '返回'))
      : h('div', { className: 'list' },
        h(Row, { icon: 'key-round', title: net?.recoveryAt ? '改恢复密码' : '设恢复密码', sub: net?.recoveryAt ? '已设（' + new Date(net.recoveryAt).toLocaleDateString('zh-CN') + '）' : '还没设：设了以后换手机、重装都能找回', onClick: () => { setMode('set'); setErr('') } }),
        h(Row, { icon: 'rotate-ccw', title: '用鱼Sho号和恢复密码找回', sub: '换了手机、重装过时用', onClick: () => { setMode('recover'); setErr(''); setP1('') } }),
        h(Row, { icon: 'laptop', title: '从电脑找回', sub: '用电脑上的连接码（电脑上存着这部手机的身份备份）', onClick: () => push({ kind: 'computers', mode: 'restore' }) }))))
}

// ── 设置页：模型
function ModelPage({ pop }) {
  const [mv, setMv] = useState(null), [sel, setSel] = useState(null), [url, setUrl] = useState(''), [model, setModel] = useState(''), [key, setKey] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { api('GET', '/api/model').then((j) => { setMv(j); pick(j, j.current?.preset ?? 'deepseek') }) }, [])
  const pick = (j, id) => { const p = j.presets.find((x) => x.id === id), same = j.current?.preset === id; setSel(id); setUrl(same ? j.current.baseURL : p.baseURL); setModel(same ? j.current.model : p.model); setKey(''); setErr('') }
  if (!mv) return h('div', { className: 'page' }, h(Top, { title: '模型', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, '读取中…')))
  const p = mv.presets.find((x) => x.id === sel), same = mv.current?.preset === sel
  const save = async () => { setBusy(true); setErr(''); try { await api('POST', '/api/model', { preset: sel, baseURL: url, model, key }); restartKernel() } catch (e) { setErr(e.message); setBusy(false) } }
  return h('div', { className: 'page' }, h(Top, { title: '模型', onBack: pop }),
    h('div', { className: 'body' }, h(Card, null,
      h(Hint, null, '官方的选了就自动填好链接和模型名；用中转就选“自定义”。密钥只存在这部手机里，不上传、不显示。'),
      h('div', { className: 'presets', role: 'radiogroup', 'aria-label': '模型服务' }, mv.presets.map((x) => h('button', { key: x.id, role: 'radio', 'aria-checked': x.id === sel, className: 'preset', onClick: () => pick(mv, x.id) }, x.label, x.id === sel ? I('check') : null))),
      h(Field, { id: 'mu', label: '接口链接（OpenAI 兼容）', inputMode: 'url', value: url, onChange: (e) => setUrl(e.target.value) }),
      p?.urls ? h('div', { className: 'chips' }, p.urls.map((u) => h('button', { key: u, className: 'chip', onClick: () => setUrl(u) }, ({ cn: '中国', sgp: '新加坡', ams: '阿姆斯特丹' })[(/token-plan-(\w+)\./.exec(u) || [])[1]] ?? u))) : null,
      h(Field, { id: 'mm', label: '模型名', value: model, onChange: (e) => setModel(e.target.value) }),
      p?.models ? h('div', { className: 'chips' }, p.models.map((m) => h('button', { key: m, className: 'chip', onClick: () => setModel(m) }, m))) : null,
      h(Field, { id: 'mk', label: '密钥', type: 'password', autoComplete: 'off', placeholder: mv.hasKey && same ? '不改就留空（现在末 4 位 ' + mv.keyTail + '）' : '粘贴密钥', value: key, onChange: (e) => setKey(e.target.value) }),
      h(Hint, null, p?.keyHint), h(Err, { msg: err }),
      h(Btn, { disabled: busy, onClick: save }, busy ? '已保存，正在重启内核…' : '保存，并重启内核'))))
}

// ── 设置页：电脑（连接码配对、从电脑找回、连着的电脑）
// ── 扫码：摄像头取画面，jsQR 认二维码（jsQR 用到时才从内核取，不打进界面包）。认到 yusho:pair?c=<码>&k=<电脑公钥> 就交出去
let jsQRP = null
const loadJsQR = () => (jsQRP ??= fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/asset/lib/jsqr.js' }) })
  .then((r) => r.text()).then((code) => { const m = { exports: {} }; new Function('module', 'exports', code)(m, m.exports); return m.exports }))
const parsePairQR = (t) => { const m = /^yusho:pair\?(.+)$/.exec(String(t || '').trim()); if (!m) return null; const q = new URLSearchParams(m[1]); const c = q.get('c'), k = q.get('k'); return /^\d{6}$/.test(c ?? '') && /^[0-9a-f]{64}$/.test(k ?? '') ? { code: c, pk: k } : null }
function Scanner({ onFound, onClose }) {
  const video = useRef(null), [err, setErr] = useState(''), [hint, setHint] = useState('对准电脑上鱼Sho 连接器的二维码'), [live, setLive] = useState(false)
  useEffect(() => {
    let stream = null, timer = null, stop = false
    ;(async () => {
      try {
        const jsQR = await loadJsQR()
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false })
        if (stop) return
        video.current.srcObject = stream; await video.current.play()
        const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })
        timer = setInterval(() => {
          const v = video.current; if (!v || !v.videoWidth) return
          const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight)); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k)
          g.drawImage(v, 0, 0, c.width, c.height)
          const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' })
          if (!r) return
          const p = parsePairQR(r.data)
          if (p) { stop = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); onFound(p) } else setHint('这不是鱼Sho 连接器的二维码')
        }, 250)
      } catch (e) { setErr(e?.name === 'NotAllowedError' ? '没有相机权限。在系统设置里允许鱼Sho 使用相机，或者改用下面的连接码。' : '打不开相机：' + (e?.message ?? e)) }
    })()
    return () => { stop = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()) }
  }, [])
  return h('div', { className: 'scanner', role: 'dialog', 'aria-label': '扫电脑上的二维码' },
    h('video', { ref: video, playsInline: true, muted: true, poster: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', className: live ? 'on' : '', onPlaying: () => setLive(true) }),
    h('div', { className: 'scanframe', 'aria-hidden': true }),
    h('p', { className: 'scanhint' }, err || hint),
    h('button', { className: 'scanclose', onClick: onClose }, '取消'))
}

// ── 接入电脑上的 Agent：扫电脑上鱼Sho 连接器的二维码（或输入 6 位码），电脑上核对指纹确认，这台电脑的 Agent 就出现在联系人里
function ComputersPage({ pop, mode: startMode }) {
  const { net } = useStore()
  const [mode, setMode] = useState(startMode || 'pair'), [code, setCode] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [arm, setArm] = useState(null), [scan, setScan] = useState(false), [help, setHelp] = useState(false), [copied, setCopied] = useState(false)
  const go = async (c = code, pk) => {
    setBusy(true); setErr('')
    try { const j = await api('POST', mode === 'restore' ? '/api/restore' : '/api/pair', { code: c, ...(pk ? { pk } : {}) }); if (j.restart) return restartKernel(); setCode(''); poll() } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const forget = async (pk) => { if (arm !== pk) return setArm(pk); await api('DELETE', '/api/members', { pk }); setArm(null); poll() }
  const ms = net?.members ?? []
  return h('div', { className: 'page' }, h(Top, { title: mode === 'restore' ? '从电脑找回身份' : '接入电脑上的 Agent', onBack: pop }),
    h('div', { className: 'body' },
      ms.length && mode !== 'restore' ? [h('p', { key: 'l', className: 'sec' }, '已经连着'), h('div', { key: 'ms', className: 'list' }, ms.map((m) => h(Row, { key: m.pk, icon: 'laptop', title: m.name, sub: (net.online ? '连着' : '手机连不上中继') + ' · ' + m.agents.map(agentName).join('、') + (m.backupAt ? ' · 身份已备份在这台电脑' : ''), right: h('button', { className: 'link' + (arm === m.pk ? ' bad' : ''), onClick: () => forget(m.pk) }, arm === m.pk ? '确认断开' : '断开') })))] : null,
      h(Card, null,
        h('p', { className: 'lead' }, mode === 'restore' ? '在电脑的鱼Sho 连接器里选“换手机恢复”，再扫它显示的二维码。' : '在电脑上打开鱼Sho 连接器，扫它显示的二维码。'),
        h(Btn, { disabled: busy, onClick: () => setScan(true) }, I('scan'), busy ? '等电脑上确认…' : '扫一扫'),
        busy ? h(Hint, null, '在电脑上核对指纹：这部手机的指纹是 ' + (net?.fingerprint ?? '') + '，一样就确认。') : null,
        h(Err, { msg: err }),
        h('div', { className: 'orcode' }, h('span', null, '或者输入电脑上显示的 6 位连接码')),
        h('div', { className: 'coderow' }, h('input', { className: 'in code', inputMode: 'numeric', maxLength: 6, value: code, placeholder: '000000', onChange: (e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6)), 'aria-label': '连接码' }), h(Btn, { kind: 'sec', disabled: busy || code.length !== 6, onClick: () => go() }, '连接'))),
      h(Card, { title: '电脑上还没装连接器？' }, !help ? h(Btn, { kind: 'link', onClick: () => setHelp(true) }, '看怎么装') : [
        h(Hint, { key: 'a' }, '连接器是开源的小程序，装在你的电脑上，让电脑上已经登录的 Codex、Claude Code、DSH 出现在这里。它只听你这部手机的，只在它自己的工作目录里干活，不碰你的账号。'),
        h('p', { key: 'b', className: 'how' }, h('b', null, '最省事：'), '在电脑上对 Claude Code 或 Codex 说这句话，它会自己装好、打开连接页面：'),
        h('div', { key: 'c', className: 'saythis' }, h('span', null, SAY_CONNECT), h('button', { className: 'link', onClick: () => copyText(SAY_CONNECT).then((ok) => setCopied(ok)) }, copied ? '已复制' : '复制')),
        h('p', { key: 'd', className: 'how' }, h('b', null, '用 DSH 网页版的：'), '装插件 yusho-connect，侧栏点“🐟 鱼Sho”。'),
        h(Hint, { key: 'e' }, '装好后电脑上会打开一个网页，上面有二维码；回到这里点“扫一扫”。')]),
      h(Btn, { kind: 'link', onClick: () => { setMode(mode === 'restore' ? 'pair' : 'restore'); setErr('') } }, mode === 'restore' ? '回到“接入电脑”' : '重装过或换了手机？从电脑找回原来的身份'),
      scan ? h(Scanner, { onClose: () => setScan(false), onFound: (p) => { setScan(false); setCode(p.code); go(p.code, p.pk) } }) : null))
}

// ── 设置页：外部工具（MCP）
const SAY_CONNECT = '按 yusho.chat/connect.md 的步骤，帮我把这台电脑连上鱼Sho'
/** 复制文字：网页视图里剪贴板接口不一定能用，退回老办法 */
async function copyText(t) { try { await navigator.clipboard.writeText(t); return true } catch {} try { const x = document.createElement('textarea'); x.value = t; x.style.position = 'fixed'; x.style.opacity = '0'; document.body.appendChild(x); x.select(); const ok = document.execCommand('copy'); x.remove(); return ok } catch { return false } }

function McpPage({ pop }) {
  const [list, setList] = useState(null), [name, setName] = useState(''), [url, setUrl] = useState(''), [token, setToken] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [arm, setArm] = useState(null)
  const load = () => api('GET', '/api/mcp').then((j) => setList(j.servers)).catch(() => {})
  useEffect(() => { load() }, [])
  const add = async () => { setBusy(true); setErr(''); try { await api('POST', '/api/mcp', { name, url, token }); restartKernel() } catch (e) { setErr(e.message); setBusy(false) } }
  const del = async (n) => { if (arm !== n) return setArm(n); await api('DELETE', '/api/mcp', { name: n }); restartKernel() }
  return h('div', { className: 'page' }, h(Top, { title: '外部工具（MCP）', onBack: pop }),
    h('div', { className: 'body' },
      list?.length ? h('div', { className: 'list' }, list.map((s) => h(Row, { key: s.name, icon: 'link', title: s.name, sub: s.url + (s.hasToken ? ' · 有密钥' : ''), right: h('button', { className: 'link' + (arm === s.name ? ' bad' : ''), onClick: () => del(s.name) }, arm === s.name ? '再点一次删除' : '删除') }))) : null,
      h(Card, { title: '加一个' },
        h(Hint, null, 'MCP 是给 AI 用的“外部工具”标准。很多服务提供网络版地址（https://…/mcp），加上以后助理就能直接用那个服务的工具。手机上只能连网络版；要在电脑上跑程序的那种请装在电脑的 DSH 里。'),
        h(Field, { id: 'mn', label: '名字（英文，用来区分）', placeholder: '例如 deepwiki', value: name, onChange: (e) => setName(e.target.value) }),
        h(Field, { id: 'mu2', label: '地址', inputMode: 'url', placeholder: 'https://…/mcp', value: url, onChange: (e) => setUrl(e.target.value) }),
        h(Field, { id: 'mt', label: '密钥（没有就留空）', type: 'password', autoComplete: 'off', value: token, onChange: (e) => setToken(e.target.value) }),
        h(Err, { msg: err }), h(Btn, { disabled: busy || !name || !url, onClick: add }, busy ? '已保存，正在重启内核…' : '加上，并重启内核'))))
}

// ── 小应用：AI 写的单文件网页。跑在隔离的 iframe 里：
//    sandbox 不给 allow-same-origin → 它是“无名来源”，拿不到 App 的登录 cookie、调不了 App 的接口；
//    内容安全策略禁掉一切网络（default-src 'none'）→ 不能把数据发出去；
//    唯一的出口是 postMessage 给这个页面，这里按 iframe 认人（不信消息里自称是谁），只办它声明过、用户同意了的事
const PERM = { ai: '问 AI（不能用工具，只拿文字回答）', storage: '存它自己的数据', speak: '朗读出声', card: '在副屏放一张小卡片' }
const BRIDGE = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:"><meta name="viewport" content="width=device-width, initial-scale=1"><script>(()=>{let n=0;const w=new Map();addEventListener('message',(e)=>{const d=e.data;if(!d||d.__yu!==1||!w.has(d.n))return;const p=w.get(d.n);w.delete(d.n);d.error?p[1](new Error(d.error)):p[0](d.value)});const call=(op,a)=>new Promise((ok,no)=>{const i=++n;w.set(i,[ok,no]);parent.postMessage(Object.assign({__yu:1,n:i,op},a),'*')});window.yusho={ai:(prompt)=>call('ai',{prompt:String(prompt)}),storage:{get:(key)=>call('get',{key:String(key)}),set:(key,value)=>call('set',{key:String(key),value:value})},speak:(text,lang)=>call('speak',{text:String(text),lang:String(lang||'')}),card:{set:(card)=>call('card',{card:card==null?null:JSON.parse(JSON.stringify(card))})}}})()<\/script>`
function AppRunPage({ id, pop }) {
  const [meta, setMeta] = useState(null), [html, setHtml] = useState(null), [err, setErr] = useState('')
  const frame = useRef(null)
  const load = useCallback(async () => { try { const j = await api('GET', '/api/apps'); setMeta(j.apps.find((a) => a.id === id) ?? null); const r = await fetch(new URL('api/yusho', document.baseURI), { method: 'POST', body: JSON.stringify({ method: 'GET', path: '/api/apps/html?id=' + encodeURIComponent(id) }) }); setHtml(await r.text()) } catch (e) { setErr(e.message) } }, [id])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    let busyAi = false
    const onMsg = async (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return // 只认这个 iframe
      const d = e.data; if (!d || d.__yu !== 1) return
      const reply = (x) => frame.current?.contentWindow?.postMessage({ __yu: 1, n: d.n, ...x }, '*')
      try {
        if (d.op === 'ai') { if (busyAi) return reply({ error: '上一个问题还没答完' }); busyAi = true; try { reply({ value: (await api('POST', '/api/apps/call', { id, op: 'ai', prompt: d.prompt })).text }) } finally { busyAi = false } }
        else if (d.op === 'get') reply({ value: (await api('POST', '/api/apps/call', { id, op: 'get', key: d.key })).value })
        else if (d.op === 'set') { await api('POST', '/api/apps/call', { id, op: 'set', key: d.key, value: d.value }); reply({ value: true }) }
        else if (d.op === 'card') { await api('POST', '/api/apps/call', { id, op: 'card', card: d.card }); reply({ value: true }) }
        else if (d.op === 'speak') reply({ value: (await say(d.text, d.lang, id)).via }) // 权限由内核核对
        else reply({ error: '不支持' })
      } catch (x) { reply({ error: x.message }) }
    }
    addEventListener('message', onMsg); return () => removeEventListener('message', onMsg)
  }, [id])
  const enable = async (on) => { await api('POST', '/api/apps/enable', { id, enabled: on }); load() }
  const pin = async () => { setErr(''); try { await api('POST', '/api/apps/pin', { id, pinned: !meta.pinned }); load() } catch (e) { setErr(e.message) } }
  return h('div', { className: 'page' }, h(Top, { title: meta?.title ?? '小应用', onBack: pop, right: meta?.enabled ? h('button', { className: 'ib' + (meta.pinned ? ' on' : ''), onClick: pin, 'aria-label': meta.pinned ? '取消置顶' : '置顶到会话页', 'aria-pressed': !!meta.pinned }, I('pin')) : null }),
    meta && !meta.enabled ? h('div', { className: 'trial' }, h('p', null, h('b', null, '试用中'), meta.permissions.length ? ' · 它会用到：' + meta.permissions.map((p) => PERM[p]).join('、') : ' · 它不需要任何权限'), h('div', { className: 'row2' }, h(Btn, { kind: 'sec', small: true, onClick: pop }, '先不用'), h(Btn, { small: true, onClick: () => enable(true) }, '启用'))) : null,
    h(Err, { msg: err }),
    html != null ? h('iframe', { ref: frame, className: 'appframe', title: meta?.title ?? '小应用', sandbox: 'allow-scripts allow-forms', srcDoc: BRIDGE + html }) : h(Hint, null, '读取中…'))
}
function AppsPage({ pop, push }) {
  const [apps, setApps] = useState(null), [arm, setArm] = useState(null)
  const load = () => api('GET', '/api/apps').then((j) => setApps(j.apps)).catch(() => setApps([]))
  useEffect(() => { load() }, [])
  const del = async (id) => { if (arm !== id) return setArm(id); await api('DELETE', '/api/apps', { id }); setArm(null); load() }
  const [err, setErr] = useState('')
  const pin = async (a) => { setErr(''); try { await api('POST', '/api/apps/pin', { id: a.id, pinned: !a.pinned }); load() } catch (e) { setErr(e.message) } }
  const pinned = (apps ?? []).filter((a) => a.enabled && a.pinned).length
  return h('div', { className: 'page' }, h(Top, { title: '小应用', onBack: pop }),
    h('div', { className: 'body' },
      h(Card, null, h(Hint, null, '对 Sho 酱说“做一个学日语的小应用”“做个记账本”，它会写好放在这里。先试一下，满意了再启用；小应用不能联网，也看不到你的对话和钥匙，只能用你同意的能力。'), h(Btn, { kind: 'sec', onClick: () => push({ kind: 'assistant' }) }, '去跟 Sho 酱说')),
      h(Err, { msg: err }),
      apps?.length ? h('div', { className: 'list' }, apps.map((a) => h(Row, { key: a.id, av: h(AppIc, { a }), title: a.title, sub: (a.enabled ? (a.pinned ? '已置顶' : '已启用') : '试用中') + (a.description ? ' · ' + a.description : '') + ' · 第 ' + a.version + ' 版', onClick: () => push({ kind: 'app', id: a.id }),
        right: h('span', { className: 'rowacts' },
          a.enabled ? h('button', { className: 'link', onClick: (e) => { e.stopPropagation(); pin(a) } }, a.pinned ? '取消置顶' : '置顶') : null,
          h('button', { className: 'link' + (arm === a.id ? ' bad' : ''), onClick: (e) => { e.stopPropagation(); del(a.id) } }, arm === a.id ? '再点一次删除' : '删除')) }))) : apps ? h(Hint, null, '还没有小应用。') : null,
      apps?.length ? h(Hint, null, '启用了的可以置顶到“会话”页左上角，最多 3 个（现在 ' + pinned + ' 个）。') : null))
}

// ── 文件：App 工作目录（助理写的笔记、电脑交回的文件……）。打开看，分享出去，或者存到手机的“下载”
const shareFile = (p, mode) => { location.href = 'shoal://share?mode=' + mode + '&p=' + encodeURIComponent(p) }
function FilesPage({ pop, push, dir = '.' }) {
  const [list, setList] = useState(null), [err, setErr] = useState('')
  useEffect(() => { api('GET', '/api/files?dir=' + encodeURIComponent(dir)).then(setList).catch((e) => setErr(e.message)) }, [dir])
  const size = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
  return h('div', { className: 'page' }, h(Top, { title: dir === '.' ? '文件' : dir.split('/').pop(), onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      list ? (list.items.length ? h('div', { className: 'list' }, list.items.map((f) => h(Row, { key: f.path, icon: f.dir ? 'folder' : 'file-text', title: f.name, sub: f.dir ? '文件夹' : size(f.size) + ' · ' + ago(f.mtime), onClick: () => push(f.dir ? { kind: 'files', dir: f.path } : { kind: 'file', p: f.path, name: f.name }) }))) : h(Hint, null, '这里还是空的。助理写的笔记、电脑交回的文件都会放在这里。')) : h(Hint, null, '读取中…')))
}
function FilePage({ p, name, pop }) {
  const [view, setView] = useState(null)
  useEffect(() => { (async () => {
    const r = await fetch(new URL('api/yusho', document.baseURI), { method: 'POST', body: JSON.stringify({ method: 'GET', path: '/api/file?p=' + encodeURIComponent(p) }) })
    if (!r.ok) return setView({ err: '打不开' })
    if (/\.(png|jpe?g|gif|webp)$/i.test(name)) setView({ img: URL.createObjectURL(await r.blob()) })
    else if (/\.(md|txt|json|csv|js|mjs|py|html|css|ya?ml|log)$/i.test(name) || !/\.[a-z0-9]+$/i.test(name)) setView({ text: (await r.text()).slice(0, 300000) })
    else setView({ other: true })
  })() }, [p])
  return h('div', { className: 'page' }, h(Top, { title: name, onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => shareFile(p, 'share') }, '分享'), h(Btn, { kind: 'sec', onClick: () => shareFile(p, 'save') }, '存到“下载”')),
      h(Card, null, !view ? h(Hint, null, '读取中…') : view.img ? h('img', { src: view.img, alt: name, className: 'fullimg' }) : view.text != null ? (/\.md$/i.test(name) ? h(Md, { text: view.text }) : h('pre', null, view.text)) : view.other ? h(Hint, null, '这种文件在这里看不了，可以分享给别的 App 打开，或者存到“下载”。') : h(Hint, { bad: true }, view.err))))
}

// ── 设置页：内核状态
function AboutPage({ pop }) {
  const { status, net } = useStore()
  const rows = status ? [['Node', status.node + (status.mobile ? '（手机版 ' + status.mobile + '）' : '')], ['平台', status.platform], ['内核', status.bootErr ? '启动失败：' + status.bootErr : status.bootMs ? '就绪，用了 ' + (status.bootMs / 1000).toFixed(1) + ' 秒' : '准备中'], ['内存', status.rssMB + ' MB（JS 堆 ' + status.heapMB + ' MB）'], ['模型', status.model ?? '还没设置'], ['已运行', status.uptimeS + ' 秒'], ['中继', net?.online ? '连着' : '没连上']] : []
  const [tts, setTts] = useState(''), [busy, setBusy] = useState(false)
  const tryTts = async (text, lang, name) => { setBusy(true); setTts('正在读' + name + '…'); try { const r = await say(text, lang); setTts(r.via === 'online' ? name + '：用在线朗读读的。听到了就说明小应用的喇叭也能响。' : name + '：在线朗读没成（' + r.why + '），交给了手机的系统语音引擎。没声音的话，在手机设置里搜“文字转语音”，给引擎装' + name + '语音包。') } catch (e) { setTts('没成：' + e.message) } setBusy(false) }
  return h('div', { className: 'page' }, h(Top, { title: '内核状态', onBack: pop }), h('div', { className: 'body' }, h(Card, null, h('dl', { className: 'kv' }, rows.map(([k, v]) => [h('dt', { key: k }, k), h('dd', { key: k + 'v' }, v)]))),
    h(Card, { title: '试一下朗读' }, h(Hint, null, '小应用里的喇叭用的就是这个。先走在线朗读（免费，不用装语音包），没网时退回手机的系统语音引擎。'),
      h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: () => tryTts('你好，我是 Sho 酱。', 'zh-CN', '中文') }, '读中文'), h(Btn, { kind: 'sec', disabled: busy, onClick: () => tryTts('こんにちは、ねこです。', 'ja-JP', '日语') }, '读日语')),
      tts ? h(Hint, null, tts) : null)))
}

// ── 副屏（左侧栏）：放小应用和卡片。卡片先有三张：Sho 酱、今天（接下来的定时）、工作
function SidePanel({ open, onClose, push, go }) {
  const { net } = useStore(), comp = useCompanion(), [sch, loadSch] = useSchedules(), [apps, setApps] = useState(null)
  const touch = useRef(null)
  useEffect(() => { if (open) { api('GET', '/api/apps').then((j) => setApps(j.apps.filter((a) => a.enabled))).catch(() => setApps([])); loadSch() } }, [open])
  const next = (sch ?? []).filter((x) => x.status === 'active').sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt))).slice(0, 3)
  const name = comp?.persona?.name ?? 'Sho 酱', bd = comp?.bond
  const running = (net?.tasks ?? []).filter((t) => !t.settled).length, w = net?.asking
  const open_ = (p) => { onClose(); push(p) }
  const d = new Date()
  return h('div', { className: 'side' + (open ? ' on' : ''), 'aria-hidden': !open },
    h('div', { className: 'scrim', onClick: onClose }),
    h('aside', { className: 'sidep', role: 'dialog', 'aria-label': '小应用和卡片',
      onTouchStart: (e) => { touch.current = e.touches[0].clientX }, onTouchEnd: (e) => { if (touch.current != null && touch.current - e.changedTouches[0].clientX > 60) onClose(); touch.current = null } },
      h('div', { className: 'sideh' }, h('b', null, d.getMonth() + 1 + ' 月 ' + d.getDate() + ' 日 · 星期' + '日一二三四五六'[d.getDay()]), h('button', { className: 'ib', onClick: onClose, 'aria-label': '收起' }, I('chevron-left'))),
      h('div', { className: 'sideb' },
        h('button', { className: 'pcard sho', onClick: () => { onClose(); go('me') } }, h('span', { className: 'pav' }, h(Av, { kind: 'sho' })), h('span', { className: 'pct' }, h('b', null, name), h('small', null, (comp?.mood?.line ?? '在你的手机里待着') + (bd ? ' · ' + bd.title : '')))),
        h('button', { className: 'pcard', onClick: () => open_({ kind: 'schedules' }) }, h('span', { className: 'pci' }, I('calendar-clock')), h('span', { className: 'pct' }, h('b', null, '接下来'), next.length ? next.map((x) => h('small', { key: x.id }, when(x.scheduledAt) + '  ' + x.title)) : h('small', null, '没有定时的事'))),
        h('button', { className: 'pcard', onClick: () => { onClose(); go('task') } }, h('span', { className: 'pci' }, I('list-checks')), h('span', { className: 'pct' }, h('b', null, '工作'), h('small', null, w ? '在做：' + String(w.text).slice(0, 18) : running ? running + ' 件活在电脑上做' : '没有在做的活'))),
        (apps ?? []).filter((a) => a.card).map((a) => h('button', { key: 'c' + a.id, className: 'pcard', onClick: () => open_({ kind: 'app', id: a.id }) }, h(AppIc, { a }), h('span', { className: 'pct' }, h('b', null, a.card.title || a.title), a.card.lines.map((l, i) => h('small', { key: i }, l)), h('small', { className: 'pcfrom' }, a.title + ' · ' + ago(a.card.at))))),
        h('p', { className: 'sidel' }, '小应用'),
        h('div', { className: 'pgrid' },
          (apps ?? []).map((a) => h('button', { key: a.id, className: 'papp', onClick: () => open_({ kind: 'app', id: a.id }) }, h(AppIc, { a }), h('small', null, a.title))),
          h('button', { className: 'papp', onClick: () => open_({ kind: 'apps' }) }, h('span', { className: 'appic more' }, I('app-window')), h('small', null, '全部'))),
        apps && !apps.length ? h(Hint, null, '还没有启用的小应用。对 Sho 酱说“做一个番茄钟”试试。') : null)))
}

// ── 联系人：好友（可以写备注，只有你看得到）、想加你的人、等对方通过的
const fname = (f) => f.remark || f.name || ('鱼Sho号 ' + f.number)
function ContactsPage({ pop, push }) {
  const { net } = useStore(), S = net?.social
  const fr = [...(S?.friends ?? [])].sort((a, b) => fname(a).localeCompare(fname(b), 'zh-CN'))
  return h('div', { className: 'page' }, h(Top, { title: '联系人', onBack: pop, right: h('button', { className: 'ib', onClick: () => push({ kind: 'addfriend' }), 'aria-label': '加好友' }, I('user-plus')) }),
    h('div', { className: 'body' },
      h(Card, null, h(Hint, null, '我的鱼Sho号：' + (net?.number ?? '还在领') + (S?.name ? ' · 昵称：' + S.name : ' · 还没起昵称')), h(Btn, { kind: 'sec', onClick: () => push({ kind: 'profile' }) }, S?.name ? '改昵称' : '起个昵称')),
      (S?.requests ?? []).length ? h(Card, { title: '想加你的人（' + S.requests.length + '）' }, S.requests.map((r) => h(RequestRow, { key: r.pk, r }))) : null,
      fr.length ? h('div', { className: 'list' }, fr.map((f) => h(Row, { key: f.pk, av: h(Av, { name: fname(f) }), title: fname(f), sub: (f.remark && f.name ? f.name + ' · ' : '') + '鱼Sho号 ' + (f.number ?? '—'), onClick: () => push({ kind: 'contact', pk: f.pk }) }))) : h(Card, null, h(Hint, null, '还没有好友。点右上角，输入对方的鱼Sho号加好友。')),
      (S?.outgoing ?? []).length ? h(Hint, null, '等对方通过：' + S.outgoing.map((o) => o.name || o.number).join('、')) : null))
}
function ContactPage({ pk, pop, push }) {
  const { net } = useStore(), f = (net?.social?.friends ?? []).find((x) => x.pk === pk)
  const [remark, setRemark] = useState(f?.remark ?? ''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [arm, setArm] = useState(false)
  if (!f) return h('div', { className: 'page' }, h(Top, { title: '联系人', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, '已经不是好友了。')))
  const save = async () => { setErr(''); try { await api('POST', '/api/social/remark', { pk, remark }); setMsg('备注存好了'); poll() } catch (e) { setErr(e.message) } }
  const del = async () => { if (!arm) return setArm(true); try { await api('POST', '/api/social/remove', { pk }); poll(); pop() } catch (e) { setErr(e.message) } }
  return h('div', { className: 'page' }, h(Top, { title: fname(f), onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'hero' }, h(Av, { name: fname(f) }), h('b', null, fname(f)), h('small', null, (f.name ? '昵称：' + f.name + ' · ' : '') + '鱼Sho号 ' + (f.number ?? '—'))),
      h(Btn, { onClick: () => push({ kind: 'friend', pk }) }, '发消息'),
      h(Card, { title: '备注' }, h(Hint, null, '只存在你手机上，对方看不到。'), h('input', { className: 'in', value: remark, maxLength: 32, onChange: (e) => setRemark(e.target.value), 'aria-label': '备注' }), msg ? h(Hint, null, msg) : null, h(Btn, { kind: 'sec', onClick: save }, '保存备注')),
      h(Err, { msg: err }),
      h(Btn, { kind: 'link', onClick: del }, arm ? '再点一次：删除好友（聊天记录留在手机上）' : '删除好友')))
}
// 我的资料：昵称（别人查你的号能看到）
function ProfilePage({ pop }) {
  const { net } = useStore(), [name, setName] = useState(net?.social?.name ?? ''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const save = async () => { setBusy(true); setErr(''); setMsg(''); try { await api('POST', '/api/social/name', { name }); setMsg('存好了，别人查你的鱼Sho号会看到这个昵称'); poll() } catch (e) { setErr(e.message) } setBusy(false) }
  return h('div', { className: 'page' }, h(Top, { title: '我的资料', onBack: pop }),
    h('div', { className: 'body' }, h(Card, null,
      h(Hint, null, '鱼Sho号：' + (net?.number ?? '还在领')),
      h(Field, { id: 'nick', label: '昵称', value: name, maxLength: 32, onChange: (e) => setName(e.target.value) }),
      h(Err, { msg: err }), msg ? h(Hint, null, msg) : null,
      h(Btn, { disabled: busy || !name.trim(), onClick: save }, busy ? '保存中…' : '保存'))))
}
// 清空对话：工作秘书、助理分开清
function ClearPage({ pop }) {
  const [arm, setArm] = useState(null), [msg, setMsg] = useState('')
  const clear = async (lane) => { if (arm !== lane) return setArm(lane); await api('DELETE', '/api/history?lane=' + lane); setArm(null); setMsg(lane === 'life' ? '助理的对话清空了' : '工作秘书的对话清空了'); poll() }
  return h('div', { className: 'page' }, h(Top, { title: '清空对话', onBack: pop }),
    h('div', { className: 'body' }, h(Card, null, h(Hint, null, '清空后，她也不记得这段对话里说过的事了（定时、成果、人设、亲密度都不受影响）。'),
      h(Btn, { kind: 'sec', onClick: () => clear('work') }, arm === 'work' ? '再点一次：清空工作秘书的对话' : '清空工作秘书的对话'),
      h(Btn, { kind: 'sec', onClick: () => clear('life') }, arm === 'life' ? '再点一次：清空助理的对话' : '清空助理的对话'),
      msg ? h(Hint, null, msg) : null)))
}
// 关于鱼Sho
function AboutAppPage({ pop, push }) {
  const { status } = useStore()
  return h('div', { className: 'page' }, h(Top, { title: '关于鱼Sho', onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'hero' }, h(Av, { kind: 'sho' }), h('b', null, '鱼Sho'), h('small', null, status?.appVersion ? '版本 ' + status.appVersion : '测试版')),
      h(Card, null, h(Hint, null, '鱼Sho 是开源的社区项目：你的个人助理 Sho 酱住在手机里，能把活交给你电脑上的 Agent，也能和朋友聊天。'),
        h(Hint, null, '与 DeepSeek 没有关联，也不代表 DeepSeek。底座用的是开源的 DeepSeek Harness（DSH）。'),
        h(Hint, null, '你的对话、身份钥匙都存在你自己的手机上；和电脑、朋友之间的消息是端到端加密的，服务器只转发看不懂的密文。')),
      h('div', { className: 'list' }, h(Row, { icon: 'info', title: '运行状态', sub: '给开发者看的技术信息', onClick: () => push({ kind: 'about' }) }))))
}

// ── 外框：底栏四个标签 + 二级页的栈（安卓返回键回上一层）
const TABS = [['chat', '会话', 'message-circle'], ['task', '任务', 'list-checks'], ['circle', '圈子', 'users'], ['me', '助理', 'bot']]
function MobileFrame() {
  const { net, status } = useStore()
  // 地址里的 #标签名 或 #页面名 决定一开始显示哪里（通知点进来、截图检查都用它）：#chat #task #circle #me #assistant #model …
  const start = location.hash.slice(1)
  const [tab, setTab] = useState(() => (['chat', 'task', 'circle', 'me'].includes(start) ? start : 'chat')), [stack, setStack] = useState(() => (['newgroup', 'contacts', 'profile', 'clear', 'aboutapp', 'schedules', 'outputs', 'skills', 'persona', 'settings', 'assistant', 'addfriend', 'identity', 'model', 'computers', 'mcp', 'about', 'apps', 'files'].includes(start) ? [{ kind: start }] : start.startsWith('app:') ? [{ kind: 'app', id: start.slice(4) }] : []))
  // 页面栈自己管，不用浏览器的历史：小应用 iframe 里的跳转、DSH 的登录地址都会混进浏览器历史，系统返回键退到那些地方就白屏。
  // 安卓返回键调 window.__yuBack()：栈里有页面就退一层（返回 true），在别的标签就回“会话”，否则返回 false 交给系统（退出 App）
  const push = useCallback((p) => setStack((s) => [...s, p]), [])
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), [])
  const backRef = useRef(null)
  const [side, setSide] = useState(false), lastChat = useRef(0)
  backRef.current = () => { if (side) { setSide(false); return true } if (stack.length) { pop(); return true } if (tab !== 'chat') { setTab('chat'); return true } return false }
  useEffect(() => { window.__yuBack = () => backRef.current(); return () => { delete window.__yuBack } }, [])
  // 点通知进来：安卓外壳调 window.__yuOpen({ to, ... })，跳到对应的页面
  useEffect(() => {
    window.__yuOpen = (raw) => {
      let o = raw; try { if (typeof raw === 'string') o = JSON.parse(raw) } catch { return }
      if (!o || !o.to) return
      setSide(false)
      const go = (t, st) => { setTab(t); setStack(st) }
      if (o.to === 'friend' && o.pk) go('chat', [{ kind: 'friend', pk: o.pk }])
      else if (o.to === 'group' && o.gid) go('chat', [{ kind: 'group', gid: o.gid }])
      else if (o.to === 'assistant') go(o.lane === 'life' ? 'me' : 'chat', [{ kind: 'assistant', lane: o.lane === 'life' ? 'life' : 'work' }])
      else if (o.to === 'contacts') go('chat', [{ kind: 'contacts' }])
      else if (['chat', 'task', 'circle', 'me'].includes(o.to)) go(o.to, [])
      poll()
    }
    return () => { delete window.__yuOpen }
  }, [])
  // 界面画出来了：告诉安卓外壳揭开开屏（只在 App 的网页视图里；电脑浏览器里不跳）
  useEffect(() => { if (navigator.userAgent.includes('; wv)')) requestAnimationFrame(() => setTimeout(() => { location.href = 'shoal://ready' }, 60)) }, [])
  useEffect(() => { if (status && !status.ready && !stack.length) push({ kind: 'model' }) }, [status?.ready]) // 第一次用：先设模型
  const needs = (net?.localQs?.length ?? 0) + (net?.localAsks?.length ?? 0) + (net?.tasks ?? []).filter((t) => t.approval).length
  const unread = (net?.social?.friends ?? []).reduce((s, f) => s + (f.unread || 0), 0) + (net?.social?.requests?.length ?? 0)
  const top = stack.at(-1)
  const PAGES = { agentchat: AgentChatPage, group: GroupPage, groupinfo: GroupInfoPage, newgroup: NewGroupPage, contacts: ContactsPage, contact: ContactPage, profile: ProfilePage, clear: ClearPage, aboutapp: AboutAppPage, schedules: SchedulesPage, outputs: OutputsPage, skills: SkillsPage, skill: SkillPage, persona: PersonaPage, settings: SettingsPage, app: AppRunPage, apps: AppsPage, files: FilesPage, file: FilePage, assistant: AssistantPage, friend: FriendPage, addfriend: AddFriendPage, identity: IdentityPage, model: ModelPage, computers: ComputersPage, mcp: McpPage, about: AboutPage }
  const TabPage = { chat: ChatTab, task: TaskTab, circle: CircleTab, me: MeTab }[tab]
  return h('div', { className: 'yu' },
    h('div', { className: 'tabpage', hidden: !!top }, h(TabPage, { push })),
    top ? h('div', { className: 'stackpage', key: stack.length }, h(PAGES[top.kind], { ...top, pop, push })) : null,
    h(SidePanel, { open: side, onClose: () => setSide(false), push, go: setTab }),
    top ? null : h('nav', { className: 'tabbar', 'aria-label': '主导航' }, TABS.map(([id, label, icon]) => h('button', { key: id, 'aria-current': tab === id ? 'page' : undefined, onClick: () => { const now = Date.now(); if (id === 'chat' && now - lastChat.current < 350) { setSide(true); lastChat.current = 0 } else if (id === 'chat') lastChat.current = now; setTab(id) }, onDoubleClick: id === 'chat' ? () => setSide(true) : undefined },
      h('span', { className: 'tbi' }, I(icon), id === 'chat' && (needs || unread) ? h('i', { className: needs ? 'dot need' : 'dot' }, needs || unread) : null, id === 'circle' && tab !== 'circle' && net?.social?.momentsUnread ? h('i', { className: 'dot' }, net.social.momentsUnread) : null), label))))
}

function apply(ctx) {
  // DSH 的渲染器把 root 放在“可能有会话”的作用域里渲染，要求先装好 session 作用域的适配器（平时由 dsh-client-ui-session 装，它会拉一串会话控制器）。
  // 我们的界面在前端不用 DSH 会话，所以装一个永远“没有会话”的适配器——和 dsh-client-ui-session 在没有会话时给出的结构一样
  const absent = { key: undefined, hooks: {}, keyedHooks: {}, props: {} }
  const source = (value) => { const s = { value, listeners: new Set(), getSnapshot: () => s.value, subscribe: (l) => { s.listeners.add(l); return () => s.listeners.delete(l) } }; return s }
  const absentSource = source(absent)
  ctx.slots.installScope('session', { current: source(absent), bindingSource: () => absentSource, renderArea: (binding, { empty, children }) => (binding.key === undefined ? (empty?.() ?? null) : children) })
  ctx.slots.register({ name: 'root' }, MobileFrame)
}
