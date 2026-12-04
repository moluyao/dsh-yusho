// 鱼Sho 手机版界面（DSH 前端插件的主体）。由 build.mjs 包进 lib/client.js，运行时在 factory(require) 里：React 等从 DSH 前端外壳的共享模块拿。
// 结构照原型（prototype/app.html）的信息架构：底栏 会话 / 任务 / 圈子 / 助理；二级页从右边推进来，返回键回上一层。
// 数据全部经 DSH 的 /api/yusho（有 DSH 的登录保护）转到启动器的接口。

const React = require('react')
// ── 语言：中文 / English（存在这部手机上；第一次打开和 设置 › 语言 里选）。英文时渲染前按词典把中文换掉
const LANG_K = 'yu-lang'
let UI_LANG = localStorage.getItem(LANG_K) || (localStorage.getItem('yu-onboarded') || localStorage.length > 3 || (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en') // 用过的（升级上来的）默认中文；新装的跟手机系统语言
const HAN = /[\u4e00-\u9fff]/
function tr(s) {
  if (UI_LANG !== 'en' || typeof s !== 'string') return s
  // 拼出来的“：”“、”（'文件：' + 'a.txt' 翻完、或者单独一个分隔符）：没有中文的地方换成英文标点
  if (!HAN.test(s)) return /[：、]/.test(s) ? s.replace(/：\s*/g, ': ').replace(/、\s*/g, ', ') : s
  const d = I18N_EN; if (d[s] != null) return d[s]
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s); if (d[m[2]] != null) return m[1] + d[m[2]] + m[3]
  // 拼出来的句子（“助理想记住 ” + 4 + “ 件事”）：按数字和分隔符拆开；每一段中文都翻得了才换，有一段翻不了（多半是用户自己写的内容）就整句不动，免得半中半英
  const look = (p) => { if (!HAN.test(p)) return p; if (d[p] != null) return d[p]; const q = /^(\s*)([\s\S]*?)(\s*)$/.exec(p); if (d[q[2]] != null) return q[1] + d[q[2]] + q[3]; const sp = /^(\s*)([^\s]*[\u4e00-\u9fff][^\s]*)(\s+)([^\u4e00-\u9fff]+)$/.exec(p); return sp && d[sp[2]] != null ? sp[1] + d[sp[2]] + sp[3] + sp[4] : null }
  const parts = s.split(/(\d[\d,.:/-]*| · |：|，|、|。|（|）|\n)/); if (parts.length > 1) { const sep = { '：': ': ', '，': ', ', '、': ', ', '。': '. ', '（': ' (', '）': ')' }; const out = parts.map((p) => sep[p] ?? look(p)); if (!out.includes(null)) return out.join('') }
  // “界面上的标签 + 用户自己的内容”（“计划等你确认：整理周报”“打开小应用 学日语”）：标签认得就只翻标签，后面用户写的原样留着
  const k = s.search(/：| |「/); if (k > 1) { /* 一个字的“标签”（对、把、在……）离开上下文常常翻错，不当标签用 */ const lab = look(s.slice(0, k)); if (lab != null) return lab + (s[k] === '：' ? ': ' : s[k] === '「' ? ' “' : ' ') + (s[k] === '「' ? s.slice(k + 1).replace(/」/, '”') : s.slice(k + 1)) }
  return s
}
const TR_PROPS = ['placeholder', 'aria-label', 'title', 'label', 'sub', 'alt', 'hint0', 'wrong']
// 电脑版：同一套界面，个别“手机”的说法换成电脑的（表在 spike/dsh-pc/yusho-pc/src/pc.js，电脑版启动时填）。手机上一直是 null
let PC_TEXT = null
let IS_PC = false // 电脑版（DSH 网页版里的 @local/yusho-pc）启动时设成 true
// 电脑版跑在服务器上时（服务器版），“这台电脑”再换成“这台服务器”：翻译之后再换，中英文都管（pc.js 设；手机上一直是 null）
let PC_FIX = null
const trx = (s) => { const t = tr(PC_TEXT && PC_TEXT[s] != null ? PC_TEXT[s] : s); return PC_FIX && typeof t === 'string' ? PC_FIX(t) : t }
const h = (type, props, ...kids) => {
  if (type == null) { console.error('[鱼Sho] 组件是空的：' + new Error().stack.split('\n').slice(2, 5).join(' | '), props ? Object.keys(props).join(',') : ''); return null } // 老网页视图上某个组件拿不到时，不让整个界面白屏，并记下是哪里
  if (UI_LANG === 'en' || PC_TEXT) {
    if (props) { let p2 = null; for (const k of TR_PROPS) if (typeof props[k] === 'string' && HAN.test(props[k])) (p2 ??= { ...props })[k] = trx(props[k]); if (p2) props = p2 }
    for (let i = 0; i < kids.length; i++) if (typeof kids[i] === 'string') kids[i] = trx(kids[i]); else if (Array.isArray(kids[i])) kids[i] = kids[i].map((k) => (typeof k === 'string' ? trx(k) : k))
  }
  return React.createElement(type, props, ...kids)
}
const setLang = (l) => { const at = Date.now(); localStorage.setItem(LANG_K, l); localStorage.setItem(LANG_K + '-at', String(at)); UI_LANG = l; document.documentElement.lang = l === 'en' ? 'en' : 'zh-CN'; api('POST', '/api/settings', { lang: l, langAt: at }).catch(() => {}).finally(() => { if (IN_APP()) restartKernel(); else setTimeout(() => location.reload(), 50) }) } // 手机上要重启内核：助理的人设按语言换
document.documentElement.lang = UI_LANG === 'en' ? 'en' : 'zh-CN'
// 匿名使用统计的前台时长：界面在前台时每分钟告诉内核一次（只记在手机上，第二天打卡时报一个取整的总数）
setInterval(() => { if (document.visibilityState === 'visible') api('POST', '/api/usage-tick').catch(() => {}) }, 60_000)
// 语言存两处：界面（这里）和内核（写日记、聊天附注、打电话的提示用）。助理用工具改了内核的、或者两边不知怎么不一样了，
// 开 App 时对一下：谁后改的听谁的（内核后改 → 界面换过去重开；界面后改或内核没记 → 告诉内核）
setTimeout(async function syncLang(n = 0) {
  let s; try { s = await api('GET', '/api/settings') } catch { if (n < 5) setTimeout(() => syncLang(n + 1), 3000); return }
  const localAt = Number(localStorage.getItem(LANG_K + '-at')) || 0
  if (s.lang && s.lang !== UI_LANG && (Number(s.langAt) || 0) > localAt) { localStorage.setItem(LANG_K, s.lang); localStorage.setItem(LANG_K + '-at', String(s.langAt)); location.reload(); return }
  if (s.lang !== UI_LANG) api('POST', '/api/settings', { lang: UI_LANG, langAt: localAt || Date.now() }).catch(() => {})
}, 1500)
// 英文版的日期：Mon, Nov 23 / Nov 23 18:44（中文版照旧）
const EN_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], EN_DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const hhmm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
/** 今天 18:44 / 明天 08:00 / 11 月 26 日 18:44（英文：today 18:44 / tomorrow 08:00 / Nov 26 18:44） */
function whenLabel(ms, { tomorrow = true } = {}) {
  const d = new Date(ms), t = new Date(), same = d.toDateString() === t.toDateString(), tm = tomorrow && new Date(t.getTime() + 864e5).toDateString() === d.toDateString()
  if (UI_LANG === 'en') return (same ? 'today ' : tm ? 'tomorrow ' : EN_MON[d.getMonth()] + ' ' + d.getDate() + ' ') + hhmm(d)
  return (same ? '今天 ' : tm ? '明天 ' : (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ') + hhmm(d)
}
const { useState, useEffect, useRef, useCallback, useMemo, useLayoutEffect } = React
// 浮层（文件夹、改名）画到 App 最外层：副屏有滑入动画（transform），浮层放在副屏里面会被裁掉、跑偏、点不到
const ReactDOM = (() => { try { return require('react-dom') } catch { return null } })()
const onTop = (el) => { const root = document.querySelector('.yu'); return el && root && ReactDOM?.createPortal ? ReactDOM.createPortal(el, root) : el }

// ── 小工具
// esc、Md（Markdown、代码块、dsh-ui 卡片）在 rich.js
const I = (n, cls) => h('svg', { className: 'i' + (cls ? ' ' + cls : ''), 'aria-hidden': true }, h('use', { href: '#i-' + n }))
const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? '刚刚' : s < 3600 ? Math.round(s / 60) + ' 分钟前' : s < 86400 ? Math.round(s / 3600) + ' 小时前' : Math.round(s / 86400) + ' 天前' }
const hm = (t) => new Date(t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
/** 版本：0.0.3 · 内测版 / 正式版 */
const verLabel = (s) => '版本 ' + String(s.appVersion).replace(/[（(].*$/, '') + ' · ' + (s.appChannel === 'release' ? '正式版' : '内测版')
const restartKernel = () => { if (typeof window.__yuPcRestart === 'function') return window.__yuPcRestart(); location.href = 'shoal://restart' } // 电脑版（12-01）：没有 App 外壳，挂自己的重启（见 yusho-pc pc.js）
const openUrl = (u) => { if (!/^https?:\/\//i.test(u)) return; if (IN_APP()) location.href = 'shoal://open-url?u=' + encodeURIComponent(u); else window.open(u, '_blank', 'noopener') }
document.addEventListener('click', (e) => { const a = e.target.closest?.('a[href^="http"]'); if (!a || a.closest('.mock')) return; e.preventDefault(); openUrl(a.href) }, true)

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
// ── 断网时先存着：发给助理、好友、群的话存在这部手机上（localStorage），连上中继后按顺序自动发出
const OUTBOX = 'yu-outbox'
const outbox = () => { try { return JSON.parse(localStorage.getItem(OUTBOX) || '[]') } catch { return [] } }
const setOutbox = (a) => { localStorage.setItem(OUTBOX, JSON.stringify(a)); setStore({ outRev: Date.now() }) }
function queueOut(path, body, where) { setOutbox([...outbox(), { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), path, body, where, at: Date.now() }]) }
const pendingFor = (where) => outbox().filter((x) => x.where === where)
let flushing = false
async function flushOut() {
  if (flushing || !store.net?.online || navigator.onLine === false || !outbox().length) return
  flushing = true
  try { for (const it of outbox()) { try { await api('POST', it.path, it.body) } catch (e) { if (!store.net?.online) break } setOutbox(outbox().filter((x) => x.id !== it.id)); poll() } }
  finally { flushing = false }
}
const isOffline = () => store.net && store.net.online === false
/** 断网提示条：手机连不上中继时显示在页面顶上 */
const OfflineBar = () => { const { net } = useStore(); return net && net.online === false ? h('div', { className: 'offline', role: 'status' }, I('wifi-off'), '没有网络 · 连上后自动同步' + (outbox().length ? '，' + outbox().length + ' 条消息等着发出' : '')) : null }
/** 对话里还没发出去的话 */
const Pending = ({ where }) => pendingFor(where).map((x) => h('div', { key: x.id, className: 'turn' }, h('div', { className: 'bub me pending' }, x.body.text), h('small', { className: 'pendt' }, I('clock'), '联网后自动发出')))
// 同一时间只问一次，0.7 秒内不重复问：页面上好几处会在操作后各自调 poll()，以前一齐打过去（12-01 审计：空闲时每秒 3 次）
let pollBusy = false, pollLast = 0
async function poll() {
  if (document.hidden || pollBusy || Date.now() - pollLast < 700) return
  pollBusy = true; pollLast = Date.now()
  try {
    const net = await api('GET', '/api/net'); setStore({ net }); flushOut()
    if (net.histLen !== store.histLen) { const h0 = await api('GET', '/api/history'); setStore({ hist: h0.items, histLen: h0.items.length }) }
    if ((net.histLenLife ?? 0) !== store.histLenLife) { const h1 = await api('GET', '/api/history?lane=life'); setStore({ histLife: h1.items, histLenLife: h1.items.length }) }
  } catch {} finally { pollBusy = false }
}
async function pollStatus() { if (!document.hidden) { try { setStore({ status: await api('GET', '/api/status') }) } catch {} } }
function useStore() { const [s, set] = useState(store); useEffect(() => { listeners.add(set); return () => listeners.delete(set) }, []); return s }
setInterval(poll, 2000); setInterval(pollStatus, 5000); poll(); pollStatus()
document.addEventListener('visibilitychange', () => { if (!document.hidden) { poll(); pollStatus() } })

// ── 通用部件
const Btn = ({ kind = 'pri', onClick, disabled, children, small }) => h('button', { className: 'btn ' + kind + (small ? ' s' : ''), onClick, disabled }, children)
const Hint = ({ children, bad }) => h('p', { className: 'hint' + (bad ? ' bad' : '') }, children)
const Err = ({ msg }) => h('p', { className: 'err', role: 'alert' }, msg || '')
/** 空状态：Sho 酱的小形象 + 一句标题 + 一句说明 + 至多一个主按钮。文案说“能做什么”，不指路（不写“点右上角”） */
const Empty = ({ pose = 'idle', title, text, action, onAction }) => h('div', { className: 'emptyst' }, h('img', { className: 'emptyimg', src: shoImg(pose) ?? shoImg('idle') ?? '', alt: '' }), h('b', null, title), text ? h('p', null, text) : null, action ? h(Btn, { small: true, onClick: onAction }, action) : null)
const Card = ({ children, need, title, sec }) => h('section', { className: 'card' + (need ? ' need' : ''), 'data-sec': sec }, title ? h('h2', null, title) : null, children)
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
let avatarBroken = -1 // 哪一版自定义形象图打不开（坏文件）：这一版退回 Sho 酱的图，重新上传后再试
function customAvatar(has) {
  if (!has || avatarBroken === avatarRev) return null
  if (avatarAt !== avatarRev) { avatarAt = avatarRev; const want = avatarRev
    fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/companion/avatar' }) })
      .then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b && want === avatarRev) { if (avatarUrl) URL.revokeObjectURL(avatarUrl); avatarUrl = URL.createObjectURL(new Blob([b], { type: 'image/png' })); setStore({}) } }).catch(() => {}) }
  return avatarUrl
}
// 角色自己上传的状态图：按“角色#状态#版本”取一次缓存成 blob 地址
const STI = {}, stiWait = {}
function stateImg(charId, st, rev) {
  if (!rev) return null
  const k = charId + '#' + st + '#' + rev
  if (STI[k] || stiWait[k]) return STI[k] ?? null
  stiWait[k] = fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/companion/state-img?state=' + encodeURIComponent(st) + '&char=' + encodeURIComponent(charId) }) })
    .then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) { STI[k] = URL.createObjectURL(b); setStore({}) } }).catch(() => {})
  return null
}
/** 角色在某个状态下用哪张图：它自己的这张状态图 > 它自己的待机图 > null（交给原来的逻辑） */
function charStateImg(comp, face) {
  const c = comp?.chars?.find((x) => x.id === comp.char), sts = c?.states ?? {}
  const pick = sts[face] ? face : face === 'idle-blink' ? null : sts.idle ? 'idle' : null
  return pick ? stateImg(c.id, pick, sts[pick]) : null
}
const STATE_NAMES = [['idle', '待机'], ['idle-blink', '眨眼'], ['listen', '在听'], ['work', '在做'], ['need', '等你'], ['done', '做完'], ['eat', '吃饭']]
const Field = ({ id, label, ...p }) => h('label', { className: 'field', htmlFor: id }, h('span', null, label), h('input', { id, ...p }))
const NOBACK = () => {}
function Top({ title, onBack, right, left, wide }) {
  return h('header', { className: 'top' + (wide ? ' wide' : '') }, onBack && onBack !== NOBACK ? h('button', { className: 'ib', onClick: onBack, 'aria-label': '返回' }, I('chevron-left')) : left ?? h('span', { className: 'ibsp' }), h('h1', null, title), right ?? h('span', { className: 'ibsp' }))
}

// ── 需要你：手机上的审批、助理的提问、电脑上 Agent 要的审批
// 电脑那边 10 分钟没人批就自动拒绝了：超过 11 分钟的审批不再显示
const liveAsk = (t) => t.approval && Date.now() - (t.approval.at ?? 0) < 11 * 60 * 1000
function NeedCards() {
  const { net } = useStore(); if (!net) return null
  const asks = (net.tasks ?? []).filter(liveAsk)
  const fa = net.social?.agentAsks ?? []
  const n = (net.localQs?.length ?? 0) + (net.localAsks?.length ?? 0) + asks.length + (net.memoryPending?.length ?? 0) + (net.groupAsks?.length ?? 0) + fa.length
  if (!n) return null
  return h('div', { className: 'needs', role: 'region', 'aria-label': '需要你' },
    h(MemoryCards),
    fa.map((x) => h(FriendAgentAskCard, { key: x.id, x })),
    (net.groupAsks ?? []).map((q) => h(ApprovalCard, { key: q.id, title: q.caller + ' 在群「' + q.group + '」里叫你的 ' + q.name, sub: '不是你叫的，同意了才会做', action: q.text, at: q.at, onAnswer: (allow) => api('POST', '/api/social/group-ask', { id: q.id, ok: allow }) })),
    (net.localQs ?? []).map((q) => h(QuestionCard, { key: q.id, q })),
    (net.localAsks ?? []).map((a) => h(ApprovalCard, { key: a.id, title: '手机上的助理想做这一步', action: a.tool + (a.reason ? '：' + a.reason : ''), at: a.at, onAnswer: (allow) => api('POST', '/api/local-approve', { id: a.id, allow }) })),
    asks.map((t) => {
      const o = t.approval.options, yes = o.find((x) => x.kind === 'allow_once') ?? o.find((x) => !x.kind?.startsWith('reject')), no = o.find((x) => x.kind?.startsWith('reject'))
      return h(ApprovalCard, { key: t.id + t.approval.request_id, agent: t.agent, options: o, title: `电脑上的 ${AGENT_NAME[agentKey(t.agent)] ?? t.agent} 想做这一步`, sub: `在做“${t.title}”`, action: t.approval.action, at: t.approval.at, onAnswer: (choice) => api('POST', '/api/approve', { task_id: t.id, option_id: choice ?? (no ?? o[o.length - 1]).id }) })
    }))
}
function QuestionCard({ q }) {
  const [sel, setSel] = useState({}), [custom, setCustom] = useState({}), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [extra, setExtra] = useState('')
  const toggle = (x, label) => setSel((s) => { const cur = s[x.id] ?? []; return { ...s, [x.id]: x.multiSelect ? (cur.includes(label) ? cur.filter((l) => l !== label) : [...cur, label]) : [label] } })
  const send = async (cancel) => {
    const answers = q.questions.map((x, i) => ({ id: x.id, selected: sel[x.id] ?? [], custom: (custom[x.id] ?? '') + (i === q.questions.length - 1 && extra.trim() ? (custom[x.id] ? '\n' : '') + '（还有要说的：' + extra.trim() + '）' : '') }))
    if (!cancel && answers.some((a) => !a.selected.length && !a.custom.trim())) { setErr('每个问题都选一个，或者自己写一句'); return }
    setBusy(true); try { await api('POST', '/api/local-answer', cancel ? { id: q.id, cancel: true } : { id: q.id, answers }); poll() } catch (e) { setErr(e.message); setBusy(false) }
  }
  return h(Card, { need: true }, h('p', { className: 'needt' }, I('message-square-text'), '需要你：助理问你'),
    h(Hint, null, ago(q.at) + '问的。' + (q.questions.length > 1 ? '一共 ' + q.questions.length + ' 个问题，一次答完。' : '') + '30 分钟不回答，助理会按最稳妥的做。'),
    q.questions.map((x) => h('fieldset', { key: x.id, className: 'qa' },
      h('legend', null, x.header ? h('small', null, x.header) : null, x.question), x.detail ? h(Hint, null, x.detail) : null,
      (x.options ?? []).map((o) => h('label', { key: o.label, className: 'opt' + ((sel[x.id] ?? []).includes(o.label) ? ' on' : '') },
        h('input', { type: x.multiSelect ? 'checkbox' : 'radio', name: q.id + x.id, checked: (sel[x.id] ?? []).includes(o.label), onChange: () => toggle(x, o.label) }),
        h('span', null, o.label, o.description ? h('small', null, o.description) : null))),
      h('input', { className: 'in', placeholder: (x.options ?? []).length ? '其他（可不填）' : '你的回答', value: custom[x.id] ?? '', onChange: (e) => setCustom((c) => ({ ...c, [x.id]: e.target.value })), 'aria-label': x.question + '：自己写' }))),
    h('textarea', { className: 'in', rows: 2, placeholder: '还有要说的（可不填）', value: extra, onChange: (e) => setExtra(e.target.value), 'aria-label': '还有要说的' }),
    h(Err, { msg: err }),
    h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: () => send(true) }, '不回答'), h(Btn, { disabled: busy, onClick: () => send(false) }, '回答')))
}

// ── 会话标签：需要你 + 助理 + 好友 + 想加你的人
// 小应用图标：AI 按技能 app-icon 画的 SVG（当图片显示，不执行任何东西）；没有就用 emoji；都没有用通用的小应用图形
const appGlyph = (a) => a?.glyph && document.getElementById('g-' + a.glyph) ? a.glyph : null
const AppIc = ({ a, cls = 'appic' }) => appGlyph(a) ? h('span', { className: cls + ' gl t-' + (a.tone || 'blue'), 'aria-hidden': true }, h('svg', { className: 'i' }, h('use', { href: '#g-' + a.glyph })))
  : h('span', { className: cls + (a.iconSvg ? ' svg' : ''), 'aria-hidden': true },
  a.iconSvg ? h('img', { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(a.iconSvg), alt: '' }) : a.icon || I('layout-grid'))
// 置顶到会话页左上角的小应用（最多 2 个，按置顶先后；第一个位置是负一屏）。记在模块里，切标签回来不闪
let pinCache = []
function usePinned() {
  const [pins, setPins] = useState(pinCache)
  useEffect(() => { let on = true; const load = () => api('GET', '/api/apps').then((j) => { pinCache = j.apps.filter((a) => a.enabled && a.pinned).sort((x, y) => (x.pinnedAt ?? 0) - (y.pinnedAt ?? 0)).slice(0, 2); if (on) setPins(pinCache) }).catch(() => {}); load(); addEventListener('yusho-pins', load); return () => { on = false; removeEventListener('yusho-pins', load) } }, [])
  return pins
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
let audioWait = null
let audioStart = null
window.__yuAudio = (e) => { if (e.type === 'start' || e.type === 'error') { const st = audioStart; audioStart = null; st?.() } if (e.type === 'end' || e.type === 'error') { const w = audioWait; audioWait = null; w?.(e.type) } }
let lastSayWhy = ''
/** 拿一段声音：{ j }（在线的 mp3）或 { sysWhy }（拿不到，只能用手机自带的声音） */
async function ttsFetch(t, l, appId) {
  try { return { j: await api('POST', appId ? '/api/apps/call' : '/api/tts', appId ? { id: appId, op: 'speak', text: t, lang: l } : { text: t, lang: l }) } }
  catch (e) { if (e.data && !e.data.fallback) throw e; return { sysWhy: e.message, local: e.data?.local ?? null } }
}
// 每次新的朗读把 sayGen 加一：还没拿到声音的旧朗读拿到后不放（连点几次只读最后一次，不会排队）
let sayGen = 0
function stopSay() { sayGen++; try { player?.pause() } catch {} ; if (IN_APP()) location.href = 'shoal://speak-stop'; window.__yuAudio?.({ type: 'end' }) }
/** 读出来之前去掉不该念的：emoji、颜文字、贴纸、markdown 符号、括号里全是符号的东西 */
const STK_ANY = /\[贴纸[:：][^\]]*\]/g
function speakable(text) {
  return String(text ?? '').replace(STK_ANY, '').replace(/```[\s\S]*?```/g, '')
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0E\uFE0F\u200D\u20E3]/gu, '')
    .replace(/[（(][^（）()\p{Script=Han}A-Za-z0-9]{1,16}[）)]/gu, '') // (｡•̀ᴗ-)、(＾▽＾) 这类颜文字
    .replace(/[*_#>|`~～]+/g, '').replace(/[ \t]+/g, ' ').trim()
}
async function say(text, lang, appId) {
  const t = speakable(text).slice(0, 1000); if (!t) throw new Error('没有要读的字')
  const l = String(lang ?? '').slice(0, 20), gen = ++sayGen
  const r = await ttsFetch(t, l, appId)
  if (gen !== sayGen) return { via: 'skipped', done: Promise.resolve() }
  return playFetched(r, t, l)
}
// 打电话时她的嘴跟着真实的声音大小动：给网页播放器接一个分析器读音量（只在通话页接；接不上就算了，嘴按假的动）
let sayAC = null, sayAn = null, sayBuf = null
function sayLevelHook() {
  if (sayAn) return
  try { if (!player) player = new Audio(); const AC = window.AudioContext || window.webkitAudioContext; sayAC = new AC(); const src = sayAC.createMediaElementSource(player); sayAn = sayAC.createAnalyser(); sayAn.fftSize = 512; src.connect(sayAn); sayAn.connect(sayAC.destination); sayBuf = new Uint8Array(sayAn.fftSize) } catch { sayAn = null }
}
window.__yuLip = () => ({ hooked: !!sayAn, ctx: sayAC?.state ?? null, level: sayLevel(), paused: player?.paused ?? null }) // 调试用：看嘴型音量拿不拿得到
function sayLevel() { const st = window.__yuStreamLevel?.(); if (st != null) return st; if (!sayAn || !player || player.paused) return null; sayAn.getByteTimeDomainData(sayBuf); let s = 0; for (const v of sayBuf) { const d = (v - 128) / 128; s += d * d } return Math.sqrt(s / sayBuf.length) }
// 助理页里她说的短句（摸摸、喂饭、戳脸……）：合成过的声音存在内存里，同一句再说直接放；开了“互动时出声”就先把台词都合成好，点了马上出声
const roomAudio = new Map()
function roomAudioOf(t) {
  let p = roomAudio.get(t)
  if (!p) { p = ttsFetch(t, '').catch((e) => ({ sysWhy: e.message })); roomAudio.set(t, p); p.then((r) => { if (r?.sysWhy) roomAudio.delete(t) }); if (roomAudio.size > 80) roomAudio.delete(roomAudio.keys().next().value) }
  return p
}
async function sayAloud(text) { // 助理页里 say 是同名的局部函数，用这个名字调全局的朗读
  const t = speakable(text).slice(0, 200); if (!t) return
  const gen = ++sayGen, r = await roomAudioOf(t); if (gen !== sayGen) return
  return playFetched(r, t, '')
}
let roomPrefetching = false
async function sayPrefetch(list) { if (roomPrefetching) return; roomPrefetching = true; try { for (const x of list) { const t = speakable(x).slice(0, 200); if (t && !roomAudio.has(t)) await roomAudioOf(t) } } finally { roomPrefetching = false } }
/** 放一段已经拿到的声音 */
async function playFetched(r, t, l) {
  const sys = (why) => { lastSayWhy = r.local ? '' : why; location.href = 'shoal://speak?lang=' + encodeURIComponent(l) + '&text=' + encodeURIComponent(t) + (r.local ? '&sid=' + r.local.sid : ''); return { via: 'system', why, done: new Promise((ok) => setTimeout(ok, Math.min(30000, 600 + t.length * 230))) } }
  if (r.sysWhy) { const x = sys(r.sysWhy); return r.local ? { ...x, via: 'local' } : x } // 在线声音拿不到（没网、服务连不上，或者选了离线声音）：有离线模型用它，没有才用手机的系统语音
  const j = r.j
  if (!player) player = new Audio()
  try {
    player.pause(); player.src = 'data:' + (j.type || 'audio/mpeg') + ';base64,' + j.mp3
    if (sayAC && sayAC.state !== 'running') await sayAC.resume().catch(() => {})
    await player.play()
    lastSayWhy = ''
    return { via: 'online', done: new Promise((ok) => { player.onended = ok; player.onerror = ok; player.onpause = ok }) }
  } catch (e) {
    // 网页播放器被拦（小米等）：交给安卓自己的播放器放同一段声音
    if (IN_APP() && j.file) { lastSayWhy = '网页播放器放不出来（' + (e?.name || e?.message || e) + '），改用手机的播放器放'; const started = new Promise((ok) => { audioStart = ok; setTimeout(ok, 3000) }); location.href = 'shoal://play-audio?p=' + encodeURIComponent(j.file); await started; return { via: 'native', why: lastSayWhy, done: new Promise((ok) => { audioWait = ok; setTimeout(() => { if (audioWait === ok) { audioWait = null; ok() } }, 60000) }) } }
    return sys('播放不了：' + (e?.message ?? e))
  }
}
/** 长段话一句一句读：先合成第一句马上开口，读的同时合成下一句（打电话时等声音从几秒缩到一秒左右） */
function splitSay(text) {
  const raw = speakable(text).slice(0, 1000).split(/(?<=[。！？!?；;\n])/).map((x) => x.trim()).filter(Boolean), out = []
  // 第一段要短（先开口）：往第一段里并句子时按 36 字算，后面的段按 90
  for (const s of raw) { const cap = out.length > 1 ? 90 : 36; if (out.length && (out.at(-1) + s).length <= cap) out[out.length - 1] += s; else out.push(s) }
  return out
}
async function sayLong(text) {
  const parts = splitSay(text); if (!parts.length) throw new Error('没有要读的字')
  const gen = ++sayGen, got = [], get = (i) => (got[i] ??= ttsFetch(parts[i], '').catch((e) => ({ sysWhy: e.message })))
  const r0 = await get(0); if (gen !== sayGen) return { via: 'skipped', done: Promise.resolve() }
  if (r0.sysWhy) return playFetched(r0, parts.join('').slice(0, 1000), '') // 在线的不行：整段交给手机自带的声音
  if (parts.length > 1) get(1)
  const p0 = await playFetched(r0, parts[0], '')
  const done = (async () => {
    await p0.done
    for (let i = 1; i < parts.length; i++) {
      if (gen !== sayGen) return
      const r = await get(i); if (i + 1 < parts.length) get(i + 1)
      if (gen !== sayGen) return
      const p = await playFetched(r.sysWhy ? r : r, parts[i], ''); await p.done
    }
  })()
  return { via: p0.via, why: p0.why, done }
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
// onPick：回答里 dsh-ui 选项被点了，当成用户说的话发出去（只在和助理的对话里给）
function Reply({ text, onPick }) {
  useStore()
  const lines = String(text || '').split('\n'), parts = []
  let buf = []
  for (const l of lines) { const m = STICKER.exec(l); if (m) { if (buf.join('').trim()) parts.push({ t: buf.join('\n') }); buf = []; parts.push({ s: m[1].trim() }) } else buf.push(l) }
  if (buf.join('').trim()) parts.push({ t: buf.join('\n') })
  if (!parts.length) parts.push({ t: '（没有文字回答）' })
  return parts.map((p, i) => p.s !== undefined
    ? (stickerUrl(p.s) ? h('img', { key: i, className: 'sticker', src: STK[p.s], alt: '贴纸：' + p.s }) : STK[p.s] === null ? h('div', { key: i, className: 'bub' }, '[' + p.s + ']') : h('span', { key: i, className: 'sticker ph' }))
    : h('div', { key: i, className: 'bub' }, h(Md, { text: p.t, onPick })))
}

// 对话里回答旁边的头像
function ChatAv({ life }) {
  const comp = useCompanion(), custom = life ? customAvatar(comp?.hasAvatar) : null
  return h('span', { className: 'chatav' }, custom ? h('span', { className: 'av img' }, h('img', { src: custom, alt: '' })) : h(Av, { kind: 'sho' }))
}

// ── 和助理对话
const TOOLN = { skill: '用技能', work_overview: '看工作记录', make_mini_app: '做小应用', dispatch_to_computer: '列计划', remember_about_user: '想记住一件事', computer_task_status: '查电脑上的活', computer_members: '看连着的电脑', list_files: '列文件', read: '读文件', write: '写文件', edit: '改文件', web_fetch: '抓网页', web_search: '上网查', todo_write: '记待办', remind: '设提醒', schedule_create: '设定时', schedule_list: '看定时', schedule_update: '改定时', schedule_delete: '删定时', ask_user_question: '问你', glob: '找文件', grep: '搜内容', view_image: '看图片', subagent: '派子 Agent', task: '派子 Agent', goal: '定目标', memory: '记忆' }
const secs = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + ' 秒' : Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒' }
/** 一轮没做成：一句人话 + 去处理的按钮；原始信息折叠在“详情”里（不把 JSON、英文报错直接摊在对话里） */
function errKind(s) {
  s = String(s || '')
  return /\b401\b|invalid[ _]?(api[ _]?)?key|unauthori[sz]ed|authentication|密钥/i.test(s) ? 'key' : /\b402\b|insufficient|balance|余额|quota|额度/i.test(s) ? 'money'
    : /\b429\b|rate.?limit|too many requests/i.test(s) ? 'busy' : /timeout|timed out|ECONN|ENOTFOUND|EAI_AGAIN|fetch failed|network|socket hang up|连不上/i.test(s) ? 'net'
      : /model[^.]{0,40}(not[ _]?(found|exist)|does not exist)|\b404\b/i.test(s) ? 'model' : /context|too long|maximum.*tokens/i.test(s) ? 'long' : 'other'
}
const ERR_SAY = { key: ['模型的密钥不对或过期了，这一轮没回上', '检查模型设置'], money: ['模型账户的余额或额度不够了', '检查模型设置'], busy: ['模型那边正忙，过一会儿再试', null], net: ['连不上模型服务，看看网络', null], model: ['找不到这个模型，可能名字填错了', '检查模型设置'], long: ['这段对话太长了，模型装不下', null], other: ['这一轮没做完', null] }
function ErrNote({ error, push }) {
  const [open, setOpen] = useState(false), [t, act] = ERR_SAY[errKind(error)]
  return h('div', { className: 'errnote', role: 'alert' },
    h('p', null, I('circle-alert'), h('span', null, t)),
    h('div', { className: 'errnoteacts' }, act && push ? h(Btn, { small: true, kind: 'sec', onClick: () => push({ kind: 'model' }) }, act) : null, h('button', { className: 'link', onClick: () => setOpen(!open), 'aria-expanded': open }, open ? '收起详情' : '详情')),
    open ? h('pre', { className: 'errdetail' }, String(error).replace(/^这一轮没做完：/, '')) : null)
}
// 正在做：几秒了、已经用了哪些工具。离开页面不会停，做完会出现在对话里（切到后台还会弹通知）
// 边写边显示：等回答时每 0.3 秒取一次正在写的字（/api/live）。还没开始写时显示最后两行思考，开始写了就显示一个跟着长的回答气泡
function Doing({ d, lane = 'work' }) {
  const [lv, setLv] = useState(null), rev = useRef(-1), box = useRef(null)
  useEffect(() => {
    let on = true
    const tick = async () => { try { const r = await api('GET', '/api/live?lane=' + lane + '&rev=' + rev.current); if (on && r.on && !r.same) { rev.current = r.rev; setLv(r) } } catch {} }
    tick(); const t = setInterval(tick, 300); return () => { on = false; clearInterval(t) }
  }, [lane])
  const text = String(lv?.text ?? ''), think = String(lv?.think ?? '').trim()
  // 跟着长：你在看最底下就跟着滚，往上翻着看时不打扰
  useEffect(() => { const b = box.current?.closest('.body'); if (b && b.scrollHeight - b.scrollTop - b.clientHeight < 260) b.scrollTop = b.scrollHeight }, [text.length, !!think])
  const tools = (lv?.tools?.length ? lv.tools : d.tools) ?? []
  const status = (text.trim() ? '在写，' : tools.length ? '在做，' : '思考中，') + secs(d.at) + (tools.length ? ' · 用了：' + tools.map((t) => TOOLN[t] ?? t).join('、') : '') + (Date.now() - d.at > 15000 ? '。可以先离开，做完会告诉你' : '')
  return h('div', { className: 'turn', ref: box },
    d.kind === 'ask' ? h('div', { className: 'bub me' }, d.text) : h('p', { className: 'lab' }, I(d.kind === 'report' ? 'laptop' : 'bell'), d.text),
    text.trim() ? h('div', { className: 'ans' }, h(ChatAv, { life: lane === 'life' }), h('div', { className: 'anscol' }, h(Reply, { text }), h('small', { className: 'livest', role: 'status' }, status)))
      : h('div', { className: 'bub doing', role: 'status' },
        h('span', { className: 'typing' }, h('span', null), h('span', null), h('span', null)),
        think ? h('p', { className: 'livethink' }, think.split('\n').filter((l) => l.trim()).slice(-2).join('\n')) : null,
        h('small', null, status)))
}
/** 对话页跟着最新消息滚：你在看最底下就自动滚；往上翻着看时不打断你，改成浮出“有新消息”，点了再滚下去 */
function useFollow(deps) {
  const end = useRef(null), near = useRef(true), [more, setMore] = useState(false)
  useEffect(() => {
    const box = end.current?.closest('.body'); if (!box) return
    const on = () => { near.current = box.scrollHeight - box.scrollTop - box.clientHeight < 160; if (near.current) setMore(false) }
    box.addEventListener('scroll', on, { passive: true }); return () => box.removeEventListener('scroll', on)
  }, [])
  useEffect(() => { if (near.current) end.current?.scrollIntoView({ block: 'end' }); else setMore(true) }, deps)
  const jump = more ? h('button', { className: 'newmsg', onClick: () => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); setMore(false) } }, I('chevron-down'), '有新消息') : null
  return [end, jump]
}
function AssistantPage({ pop, push, lane = 'work' }) {
  const st = useStore(), net = st.net, comp = useCompanion(), life = lane === 'life'
  const hist = life ? st.histLife : st.hist, name = life ? comp?.persona?.name ?? 'Sho 酱' : workName()
  const [alias, setAlias] = useState(false)
  const [text, setText] = useState(() => { const d = DRAFT['a:' + lane] ?? ''; delete DRAFT['a:' + lane]; return d }), [sending, setSending] = useState(null), [err, setErr] = useState(''), [pend, setPend] = useState(null)
  const box = useRef(null)
  const plans = life ? [] : net?.plans ?? [], planOf = (id) => plans.find((p) => p.id === id)
  const live = plans.filter((p) => p.status === 'running' && !p.stopped && p.jobs.some((j) => !jobFin(j))).at(-1)
  const onEdit = (p, mode) => { setText(mode === 'more' ? '在「' + p.title + '」的基础上改：' : '计划「' + p.title + '」要改：'); setTimeout(() => box.current?.focus(), 0) }
  // 正在做的这一轮以内核说的为准（net.asking）：离开对话页、切到后台再回来，都还看得到它在做什么
  const doing = (life ? net?.askingLife : net?.asking) ?? (sending ? { text: sending, kind: 'ask', at: Date.now(), tools: [] } : null)
  const talk = useHoldTalk({ onText: (t) => send(t), disabled: !!doing, long: true }) // 长按输入框说话
  const [end, jump] = useFollow([hist.length, !!doing, doing?.tools?.length, !!pend, plans.length])
  const send = async (t, force) => {
    t = (t ?? text).trim(); if (!t || sending || (life ? net?.askingLife : net?.asking)) return
    if (live && !force) { setPend(t); setText(''); return } // 有计划在做：先问是补充还是另起
    if (navigator.onLine === false) { queueOut('/api/ask', { text: t, lane }, 'a:' + lane); setText(''); setPend(null); return } // 助理直接问模型、不经过中继：手机真没网才先存
    setPend(null); setSending(t); setText(''); setErr('')
    try { await api('POST', '/api/ask', { text: t, lane }); await poll() } catch (e) { setErr(e.message); setText(t) }
    setSending(null)
  }
  // 发文件给助理：存进 App 的工作目录“收到的/”，再告诉助理存在哪（它用读文件工具看）
  const attach = async () => { try { const f = await pickFile(); if (!f) return; setErr(''); const r = await api('POST', '/api/upload', { name: f.name, data: f.data }); await send('我发了一个文件「' + f.name + '」（' + kb(r.size) + '），存在 ' + r.path + (text.trim() ? '。\n' + text.trim() : '。先看一下里面是什么。'), true) } catch (e) { setErr(e.message) } }
  const chips = life ? ['今天有点累', '陪我聊聊天', '明天早上 8 点提醒我喝水'] : ['帮我查一下今天的新闻要点', '把这周要做的事列个清单', '让电脑上的 codex 在它的工作目录里新建 hello.md，写一句“你好，鱼Sho”']
  return h('div', { className: 'page' }, h(Top, { title: h('span', { className: 'ttl2' }, h('span', null, name), h(ModelChip, { lane })), onBack: pop, right: h('span', { className: 'topbtns' }, h('button', { className: 'ib', onClick: () => push?.({ kind: 'call', lane }), 'aria-label': '和' + name + '语音通话' }, I('phone')), life ? null : h('button', { className: 'ib', onClick: () => push?.({ kind: 'secretaries' }), 'aria-label': '工作秘书：换一个、改名字和头像' }, I('ellipsis'))) }),
    alias ? h(AliasSheet, { k: 'work', def: '工作秘书', onClose: () => setAlias(false), onClear: () => api('DELETE', '/api/history?lane=work'), clearNote: '清空后它也不记得这段对话里说过的事了；定时、成果、记忆不受影响。' }) : null,
    h('div', { className: 'body chat' },
      h(OfflineBar),
      IS_PC ? null : h(NeedCards), // 电脑版放在最下面（挨着输入框、最新的消息旁边），放顶上翻不到
      !hist.length && !doing && life && comp?.persona?.opening ? h('div', { className: 'turn' }, h('div', { className: 'bub' }, comp.persona.opening)) : null,
      !hist.length && !doing ? h(Card, null, h(Hint, null, life ? '这里是我们俩聊天的地方，工作上的事交给会话页的工作秘书。' : '我是工作秘书：查资料、记待办、设提醒、管任务；写代码、改项目这类活我交给你电脑上的 Agent。'), h('div', { className: 'chips' }, chips.map((c) => h('button', { key: c, className: 'chip', onClick: () => setText(c) }, c)))) : null,
      hist.map((it, i) => h('div', { key: i, className: 'turn' },
        it.kind === 'report' ? h('p', { className: 'lab' }, I(it.plan ? 'list-checks' : 'laptop'), (it.plan ? '计划有结果了：' : '电脑交回来了：') + (it.title || '')) : it.kind === 'reminder' ? h('p', { className: 'lab' }, I('bell'), '提醒') : it.kind === 'auto' ? h('p', { className: 'lab' }, '助理') : it.kind === 'reach' ? null : h('div', { className: 'bub me' }, it.q),
        it.error ? h(ErrNote, { error: it.error, push }) : h('div', { className: 'ans' }, h(ChatAv, { life }), h('div', { className: 'anscol' }, h(Steps, { it }), h(Reply, { text: it.a, onPick: doing || sending ? null : (t) => send(t, true) }), it.a && !it.error ? h(AnsActs, { text: it.a }) : null)),
        (it.plans ?? []).map((id) => planOf(id) ? h(PlanCard, { key: id, p: planOf(id), onEdit }) : null),
        it.plan && planOf(it.plan) ? h(PlanCard, { p: planOf(it.plan), onEdit, compact: true }) : null)),
      doing ? h(Doing, { d: doing, lane }) : null,
      h(Pending, { where: 'a:' + lane }),
      pend && live ? h(AddOrNew, { text: pend, plan: live, onNew: () => send(pend, true), onDone: () => setPend(null) }) : null,
      h(Err, { msg: err }), IS_PC ? h(NeedCards) : null, h('div', { ref: end }), jump),
    IS_PC ? h('div', { className: 'composer pcc' }, // 电脑版（v6）：上面写字，下面一排工具（发文件、按住说话），右边 Enter 发送
      h('textarea', { ref: box, value: text, rows: 2, placeholder: net?.status?.ready === false ? '先在“设置 › 模型”里设置模型' : (UI_LANG === 'en' ? 'Say something to ' + tr(name) : '和' + (/^[A-Za-z0-9]/.test(name) ? ' ' : '') + name + '说点什么'), onChange: (e) => setText(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (text.trim() && !doing) send() } }, 'aria-label': '对助理说的话' }),
      h('div', { className: 'pcc-bar' },
        h('button', { className: 'ib', disabled: !!doing || !!sending, onClick: attach, 'aria-label': '发文件或照片给' + name, title: tr('发文件或照片') }, I('image')),
        h('button', { className: 'ib', ...talk.handlers, 'aria-label': '按住说话', title: tr('按住说话') }, I('mic')),
        h('span', { className: 'pcc-sp' }),
        h('span', { className: 'pcc-tip' }, doing ? name + tr(' 还在做上一件') : 'Enter 发送，Shift + Enter 换行'),
        h('button', { className: 'btn pri s pcc-send', disabled: !text.trim() || !!doing, onClick: () => send() }, I('send'), '发送')))
    : h('div', { className: 'composer' },
      h('button', { className: 'ib tbtn', disabled: !!doing || !!sending, onClick: attach, 'aria-label': '发文件或照片给' + name }, I('plus')),
      // 长按输入框说话（松开发给她），不再单独放麦克风按钮；打了字右边出现发送
      h('textarea', { ref: box, value: text, rows: 1, placeholder: net?.status?.ready === false ? '先在“助理 → 设置 → 模型”里设置模型' : '对' + name + '说…（长按说话）', onChange: (e) => setText(e.target.value), 'aria-label': '对助理说的话，长按可以说话', ...talk.handlers }),
      text.trim() ? h('button', { className: 'send', disabled: !!doing, onClick: () => send(), 'aria-label': doing ? name + '还在做上一件，做完才能发' : '发送' }, I('arrow-up')) : null),
    talk.overlay)
}

// ── 和好友聊天
// ── 图片：选图后在手机上先缩小（长边最多 1600，转成 JPEG；GIF 保持原样），再交给内核加密上传
/** 读一张图：长边最多 1600，转成 JPEG；GIF（4 MB 以内）保持原样会动 */
async function readImage(file) {
  try {
    if (file.type === 'image/gif' && file.size < 4_000_000) { const b = new Uint8Array(await file.arrayBuffer()); let s2 = ''; for (let i = 0; i < b.length; i += 0x8000) s2 += String.fromCharCode(...b.subarray(i, i + 0x8000)); return { b64: btoa(s2), type: 'image/gif', url: URL.createObjectURL(file) } }
    const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
    const url = c.toDataURL('image/jpeg', 0.85)
    return { b64: url.slice(url.indexOf(',') + 1), type: 'image/jpeg', url }
  } catch (e) { throw new Error('这张图读不了：' + e.message) }
}
/** 选图：max > 1 时可以一次多选（手机上弹系统的照片选择器，最多 9 张）。返回数组，没选就是空数组 */
function pickImages(max = 9) {
  return new Promise((ok, no) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; if (max > 1) inp.multiple = true
    inp.onchange = async () => { try { const fs2 = [...(inp.files ?? [])].slice(0, max), out = []; for (const f of fs2) out.push(await readImage(f)); ok(out) } catch (e) { no(e) } }
    inp.click()
  })
}
const pickImage = () => pickImages(1).then((a) => a[0] ?? null)
// 收到 / 发出的图片：按哈希从内核取（对方的图在后台下载解密，好了就显示）
const MED = {}, medWait = {}, MED_GONE = {}
function mediaUrl(sha) {
  if (MED[sha] || medWait[sha] || MED_GONE[sha]) return MED[sha]
  medWait[sha] = fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/social/media?sha=' + sha }) })
    .then(async (r) => { if (r.ok) { MED[sha] = URL.createObjectURL(await r.blob()); setStore({}) } else if (r.status === 410) { MED_GONE[sha] = 'expired'; setStore({}) } else { const j = await r.json().catch(() => ({})); if (j.error === 'missing') MED_GONE[sha] = 'missing'; setTimeout(() => { delete medWait[sha]; delete MED_GONE[sha]; setStore({}) }, j.error === 'missing' ? 30000 : 3000) } }).catch(() => { setTimeout(() => { delete medWait[sha] }, 3000) })
  return null
}
function MediaImg({ img, cls = 'mimg' }) {
  useStore(); const [full, setFull] = useState(false)
  const url = mediaUrl(img.sha)
  return h('span', null, url ? h('button', { className: cls, onClick: () => setFull(true), 'aria-label': '看大图' }, h('img', { src: url, alt: '图片' })) : h('span', { className: cls + ' ph' + (MED_GONE[img.sha] ? ' gone' : '') }, MED_GONE[img.sha] === 'expired' ? '图片已过期（超过 30 天）' : MED_GONE[img.sha] === 'missing' ? '这张图在别的设备上' : '图片下载中…'),
    full && url ? h('div', { className: 'lightbox', role: 'dialog', onClick: () => setFull(false) }, h('img', { src: url, alt: '' }), h('button', { className: 'lbadd', onClick: (e) => { e.stopPropagation(); saveToMine(url).then(() => alert('加到“我的表情”了'), (er) => alert(er.message)) } }, I('plus'), '添加到表情'), h('span', { className: 'lbhint' }, '点任意处关闭')) : null)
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
// 电脑 Agent 的模型、思考等级、快速模式：电脑上的连接器读来报给手机；这里选了就记住（按 Agent 记），以后派给它的活都用这个
const THOUGHT_ZH = { minimal: '最少', low: '低', medium: '中', high: '高', xhigh: '很高', max: '最高', ultra: '极限（会自动分派子任务）', off: '关', on: '开' }
const OPT_LABEL = { model: '模型', thought_level: '思考', speed: '快速模式' }, OPT_KEY = { model: 'model', thought_level: 'thought', speed: 'speed' }
const optName = (o, cat) => (cat === 'model' ? o.name : (UI_LANG === 'en' ? o.name : THOUGHT_ZH[o.value] ?? o.name))
function AgentOptsBar({ m, agent }) {
  const { net } = useStore(), xs = m?.agentOpts?.[agent] ?? [], pref = net?.agentPrefs?.[agent] ?? {}
  const [open, setOpen] = useState(null), [busy, setBusy] = useState(false)
  if (!xs.length) return null
  const cur = (x) => pref[OPT_KEY[x.category]] || x.current
  const pick = async (x, v) => { setBusy(true); try { await api('POST', '/api/agent/prefs', { agent, [OPT_KEY[x.category]]: v }); await poll() } catch (e) { alert(e.message) } setBusy(false); setOpen(null) }
  const ox = open && xs.find((x) => x.category === open)
  return h(React.Fragment, null,
    h('div', { className: 'agopts', role: 'group', 'aria-label': agentName(agent) + ' 的设置' }, xs.map((x) => { const o = x.options.find((y) => y.value === cur(x)); return h('button', { key: x.category, className: 'agopt', onClick: () => setOpen(x.category) }, h('small', null, OPT_LABEL[x.category] ?? x.name), h('b', null, o ? optName(o, x.category) : cur(x) || '默认'), I('chevron-down')) })),
    ox ? onTop(h('div', { className: 'sheet', role: 'dialog', 'aria-label': OPT_LABEL[ox.category] ?? ox.name }, h('div', { className: 'scrim', onClick: () => setOpen(null) }),
      h('div', { className: 'sheetbody' }, h('div', { className: 'grab' }), h('h3', null, agentName(agent) + ' · ' + (OPT_LABEL[ox.category] ?? ox.name)),
        h(Hint, null, '以后派给它的活都用这个，在电脑上的 ' + agentName(agent) + ' 里生效。选项是电脑那边报上来的。'),
        h('div', { className: 'list', role: 'radiogroup' }, ox.options.map((o) => h('button', { key: o.value, className: 'mpick', role: 'radio', 'aria-checked': cur(ox) === o.value, disabled: busy, onClick: () => pick(ox, o.value) }, h('span', { className: 'radio' + (cur(ox) === o.value ? ' on' : '') }), h('span', { className: 'rowt' }, h('b', null, optName(o, ox.category)), o.description ? h('small', null, o.description) : null)))),
        h('button', { className: 'link', onClick: () => setOpen(null) }, '完成')))) : null)
}
let SELF_MEMBER = null // 电脑版：这台电脑自己的接单身份 { pk, name, agentOpts }（pc.js 填），和这台电脑上的 Agent 说话时用
function AgentChatPage({ to, agent, pop, push }) {
  const { net } = useStore(), m = (net?.members ?? []).find((x) => x.pk === to) ?? (SELF_MEMBER?.pk === to ? SELF_MEMBER : null)
  const xs = (net?.tasks ?? []).filter((t) => t.to === to && t.agent === agent).slice().reverse()
  const [err, setErr] = useState('')
  const run = xs.find((t) => !t.settled)
  const [end, jump] = useFollow([xs.length, run?.lines?.length, run?.status])
  const send = async (t) => { setErr(''); try { await api('POST', '/api/agent/ask', { to, agent, text: t }); poll() } catch (e) { setErr(e.message); return false } }
  const ST = { sent: '已发出，等电脑接单…', running: '在做', need_approval: '等你批', done: '', failed: '没做成' }
  const [alias, setAlias] = useState(false)
  return h('div', { className: 'page' }, alias ? h(AliasSheet, { k: 'agent:' + agentKey(agent), def: AGENT_NAME[agentKey(agent)] ?? agent, onClose: () => setAlias(false), onClear: () => api('POST', '/api/agent/clear', { to, agent }), clearNote: '只清掉已经做完的活，正在做的留着；电脑上改过的文件不受影响。' }) : null, h(Top, { right: h('button', { className: 'ib', onClick: () => setAlias(true), 'aria-label': '改名字和头像' }, I('ellipsis')), title: agentTitle(agent, m?.name), onBack: pop }),
    h('div', { className: 'body chat' },
      IS_PC ? null : h(NeedCards), // 电脑版：要批的、她想记的都在“需要你”里，和某个 Agent 的对话里不再放
      !xs.length ? h(Card, null, h(Hint, null, '直接和电脑上的 ' + agentName(agent) + ' 说话，不经过 Sho 酱。每句话它都会在电脑上做完再回你；改文件这类操作会先问你。它记得你们最近几轮说过什么。')) : null,
      xs.map((t) => h('div', { key: t.id, className: 'turn' },
        t.direct ? h('div', { className: 'bub me' }, t.q ?? t.instruction) : h('p', { className: 'lab' }, I('bot'), 'Sho 酱交给它：' + (t.title || '')),
        h('div', { className: 'ans' }, h('span', { className: 'chatav' }, h(AgentAv, { name: agent, size: 32 })), h('div', { className: 'anscol' },
          t.status === 'done' ? h('div', { className: 'bub' }, h(Md, { text: t.text || '（做完了，没有文字回答）' })) : t.status === 'failed' ? h('div', { className: 'bub bad' }, '没做成：' + (t.reason ?? '')) :
            h('div', { className: 'bub doing' }, h('span', { className: 'typing' }, h('span', null), h('span', null), h('span', null)), h('small', null, (ST[t.status] ?? t.status) + (t.lines?.length ? ' · ' + String(t.lines.at(-1)).slice(0, 40) : ''))),
          (t.artifacts ?? []).length ? h(FilesFold, { files: t.artifacts.map((a) => ({ ...a, key: a.name })) }) : null,
          t.status === 'done' ? h('small', { className: 'tools' }, '用了 ' + (t.seconds ?? '?') + ' 秒') : null)))),
      h(Err, { msg: err }), h('div', { ref: end }), jump),
    h(AgentOptsBar, { m, agent }),
    h(Composer, { onSend: send, placeholder: run ? agentName(agent) + ' 还在做上一件，可以先打好字' : '对 ' + agentName(agent) + ' 说…', label: '对 ' + agentName(agent) + ' 说的话', stickers: false }))
}

// ── 群聊
// ── 加好友
function AddFriendPage({ pop, push, scan: scan0, number: number0 }) {
  const { net } = useStore()
  const [scan, setScan] = useState(!!scan0)
  const [num, setNum] = useState(''), [found, setFound] = useState(null), [note, setNote] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false)
  const find = async () => { setErr(''); setBusy(true); try { setFound(await api('GET', '/api/social/lookup?number=' + encodeURIComponent(num))) } catch (e) { setErr(e.message) } setBusy(false) }
  const add = async () => { setBusy(true); try { await api('POST', '/api/social/add', { number: found.number, note }); setDone(true); poll() } catch (e) { setErr(e.message) } setBusy(false) }
  const found2 = async (x) => { if (x.login) { setScan(false); return push?.({ kind: 'logincomputer', ...x.login }) } if (x.group) { setScan(false); return push?.({ kind: 'groupjoin', ...x.group }) } setScan(false); setNum(x.number); setErr(''); setBusy(true); try { setFound(await api('GET', '/api/social/lookup?number=' + x.number)) } catch (e) { setErr(e.message) } setBusy(false) }
  useEffect(() => { if (number0) found2({ number: String(number0) }) }, [number0]) // 从官网落地页“在鱼Sho 里打开”进来：直接查好这个号
  return h('div', { className: 'page' }, h(Top, { title: '加好友', onBack: pop, right: push ? h('button', { className: 'ib', onClick: () => push({ kind: 'myqr' }), 'aria-label': '我的二维码' }, I('qr-code')) : null }),
    scan ? h(Scanner, { parse: parseFriendQR, hint0: '对准朋友鱼Sho 里的二维码（我的 › 我的二维码）', wrong: '这不是鱼Sho 的二维码，换一个试试', onClose: () => setScan(false), onFound: found2 }) : null,
    h('div', { className: 'body' }, h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => setScan(true) }, I('scan'), '扫一扫'), push ? h(Btn, { kind: 'sec', onClick: () => push({ kind: 'myqr' }) }, I('qr-code'), '我的二维码') : null), h(Card, null,
      h(Hint, null, UI_LANG === 'en' ? 'Your YuSho ID is ' + (net?.number ?? '(assigned once you are online)') + '. Share it with friends so you can add each other.' : `你的鱼Sho号是 ${net?.number ?? '（联网后自动领）'}，告诉朋友就能互加。`),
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
function SchedulesPage({ pop, embed }) {
  const [sch, load] = useSchedules(), [err, setErr] = useState(''), [arm, setArm] = useState(null)
  const act = async (fn) => { setErr(''); try { await fn(); await load() } catch (e) { setErr(e.message) } }
  const groups = [['active', '在等'], ['paused', '暂停了'], ['ended', '结束了']]
  const wrap = (...kids) => (embed ? h('div', { className: 'embed' }, ...kids) : h('div', { className: 'page' }, h(Top, { title: '定时', onBack: pop }), h('div', { className: 'body' }, ...kids)))
  return wrap(h(Err, { msg: err }),
      !sch ? h(Hint, null, '读取中…') : !sch.length ? h(Empty, { pose: 'listen', title: '还没有定时的事', text: '对 Sho 酱说“明天早上 8 点提醒我喝水”“每周一 10 点提醒我开周会”，就会出现在这里。' }) :
      groups.map(([st, label]) => { const xs = sch.filter((x) => x.status === st); return xs.length ? h(Card, { key: st, title: label + '（' + xs.length + '）' }, xs.map((x) => h('div', { key: x.id, className: 'sched' },
        h('div', { className: 'schedt' }, h('b', null, x.title), h('small', null, ruleText(x) + (st === 'active' ? ' · 下次 ' + when(x.scheduledAt) : '')), x.autoPaused ? h('small', { className: 'warnt' }, '连续 ' + x.fails + ' 次没做成，自动暂停了：' + (x.lastError ?? '')) : x.fails ? h('small', { className: 'warnt' }, '上次没做成：' + (x.lastError ?? '')) : null),
        h('div', { className: 'schedacts' },
          st !== 'ended' ? h('button', { className: 'link', onClick: () => act(() => api('PATCH', '/api/schedules', { id: x.id, patch: { active: st !== 'active' } })) }, st === 'active' ? '暂停' : '恢复') : null,
          x.fails ? h('button', { className: 'link', onClick: () => window.__yuOpen?.({ to: 'assistant', lane: 'work' }) }, '改一下') : null,
          h('button', { className: 'link' + (arm === x.id ? ' bad' : ''), onClick: () => (arm === x.id ? act(() => api('DELETE', '/api/schedules', { id: x.id })) : setArm(x.id)) }, arm === x.id ? '确认删除' : '删除'))))) : null }))
}
// ── 成果：所有文件，新的在前。图片排成九宫格，其他列表
// 成果的分类：按扩展名，像手机的文件管理（有才显示）
const OUT_CATS = [['img', '图片', 'image', /.(png|jpe?g|gif|webp|bmp|svg|heic)$/i], ['vid', '视频', 'camera', /.(mp4|webm|mov|m4v|mkv)$/i], ['doc', '文档', 'file-text', /\.(md|txt|docx?|rtf|odt)$/i], ['sheet', '表格', 'table', /\.(xlsx?|csv|ods)$/i], ['pdf', 'PDF', 'file-text', /\.pdf$/i], ['ppt', '演示', 'presentation', /\.(pptx?|key|odp)$/i], ['zip', '压缩包', 'archive', /\.(zip|rar|7z|tar|gz|tgz)$/i], ['apk', '安装包', 'archive', /\.apk$/i], ['aud', '音频', 'audio-lines', /.(mp3|m4a|wav|ogg|aac)$/i]]
const catOf = (name) => (OUT_CATS.find((c) => c[3].test(name)) ?? ['other'])[0]
const RECENT_DAYS = 14
/** 成果：上面是分类（点进去看全部），下面是“最近”——没标完成、两周内的。标了完成或放久了就只在分类里 */
function OutputsPage({ pop, push, embed, cat: cat0 }) {
  const [o, setO] = useState(null), [err, setErr] = useState(''), [full, setFull] = useState(null), [act, setAct] = useState(null), [cat, setCat] = useState(cat0 ?? null), [send, setSend] = useState(null), [msg, setMsg] = useState('')
  const load = () => api('GET', '/api/outputs').then(setO).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const items = o?.items ?? [], cats = OUT_CATS.map((c) => [c, items.filter((x) => catOf(x.name) === c[0])]).filter(([, xs]) => xs.length), other = items.filter((x) => catOf(x.name) === 'other')
  const recent = items.filter((x) => !x.done && Date.now() - x.mtime < RECENT_DAYS * 864e5)
  const view = cat ? items.filter((x) => (cat === 'other' ? catOf(x.name) === 'other' : catOf(x.name) === cat)) : recent
  const imgs = view.filter((x) => IMG.test(x.name)).slice(0, 90), rest = view.filter((x) => !IMG.test(x.name)).slice(0, 200)
  const size = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
  const flash = (t) => { setMsg(t); clearTimeout(flash.t); flash.t = setTimeout(() => setMsg(''), 2600) }
  const op = async (x, what) => { setAct(null); setFull(null); try { await api('POST', '/api/outputs', { op: what, path: x.path }); flash(what === 'done' ? '标好了：不在“最近”里了，分类里还找得到' : what === 'delete' ? '删掉了' : '放回“最近”了'); load() } catch (e) { setErr(e.message) } }
  const title = cat ? (OUT_CATS.find((c) => c[0] === cat)?.[1] ?? '其他') : '成果'
  const wrap = (...kids) => (embed && !cat ? h('div', { className: 'embed' }, ...kids) : h('div', { className: 'page' }, h(Top, { title, onBack: cat && embed ? () => setCat(null) : pop }), h('div', { className: 'body' }, ...kids)))
  return wrap(h(Err, { msg: err }), msg ? h('p', { className: 'okmsg', role: 'status' }, I('check'), msg) : null,
    !o ? h(Hint, null, '读取中…') : !o.total ? h(Empty, { pose: 'done', title: '还没有成果', text: '让 Sho 酱写篇笔记、做张图，或者让电脑做点东西交回来，都会放在这里。', action: '去和工作秘书说', onAction: () => push?.({ kind: 'assistant', lane: 'work' }) }) : [
      !cat ? h('div', { key: 'c', className: 'outcats', role: 'list', 'aria-label': '分类' }, [...cats, ...(other.length ? [[['other', '其他', 'folder'], other]] : [])].map(([c, xs]) => h('button', { key: c[0], role: 'listitem', className: 'outcat', onClick: () => setCat(c[0]) }, h('span', { className: 'ocic' }, I(c[2])), h('b', null, c[1]), h('small', null, xs.length)))) : null,
      !cat ? h('p', { key: 'rh', className: 'sec' }, '最近' + (recent.length ? '（' + recent.length + '）' : '')) : null,
      !cat && !recent.length ? h(Hint, { key: 'rn' }, '最近的都处理完了。全部成果按分类放在上面。') : null,
      imgs.length ? h('div', { key: 'i', className: 'gallery' }, imgs.map((x) => h(Thumb, { key: x.path, x, onOpen: (url) => setFull({ url, x }), onMore: () => setAct(x) }))) : null,
      rest.length ? h('div', { key: 'r', className: 'list' }, rest.map((x) => h('div', { key: x.path, className: 'outrow' + (x.done ? ' done' : '') },
        h(Row, { icon: VID.test(x.name) ? 'camera' : 'file-text', title: x.name, sub: (x.done ? '已完成 · ' : '') + size(x.size) + ' · ' + ago(x.mtime), onClick: () => push({ kind: 'file', p: x.path, name: x.name }) }),
        h('button', { className: 'ib outmore', onClick: () => setAct(x), 'aria-label': x.name + ' 的更多操作' }, I('ellipsis'))))) : null,
      cat && !view.length ? h(Hint, { key: 'cn' }, '这一类没有了。') : null,
      full ? onTop(h('div', { key: 'lb', className: 'lightbox', role: 'dialog', onClick: () => setFull(null) }, h('img', { src: full.url, alt: full.x.name }),
        h('div', { className: 'lbbar', onClick: (e) => e.stopPropagation() }, h('button', { onClick: () => saveImg(full.x) }, I('download'), '存相册'), h('button', { onClick: () => shareFile(full.x.path, 'share') }, I('forward'), '分享'), h('button', { onClick: () => { setSend(full.x); setFull(null) } }, I('send'), '发给…'), h('button', { onClick: () => setAct(full.x) }, I('ellipsis'), '更多')))) : null,
      act ? h(OutActions, { key: 'a', x: act, onClose: () => setAct(null), onOp: (w) => op(act, w), onSend: () => { setSend(act); setAct(null) }, push }) : null,
      send ? h(SendToSheet, { key: 's', x: send, onClose: () => setSend(null), onSent: (to) => { setSend(null); flash('发给' + to + '了') } }) : null])
}
const saveImg = (x) => { location.href = 'shoal://save-image?p=' + encodeURIComponent(x.path) + '&name=' + encodeURIComponent(x.name) }
/** 一个成果能做的事 */
function OutActions({ x, onClose, onOp, onSend, push }) {
  const [arm, setArm] = useState(false), img = IMG.test(x.name)
  const it = (icon, t, f, bad) => h('button', { className: 'actit' + (bad ? ' bad' : ''), onClick: f }, I(icon), t)
  return onTop(h('div', { className: 'sheet msheet', role: 'dialog', 'aria-label': x.name },
    h('div', { className: 'scrim', onClick: onClose }),
    h('div', { className: 'sheetbody' }, h('div', { className: 'grab' }), h('h3', { className: 'acttitle' }, x.name),
      h('div', { className: 'actlist' },
        img ? it('download', IN_APP() ? '存到相册' : '下载', () => { saveImg(x); onClose() }) : it('eye', '打开', () => { onClose(); push({ kind: 'file', p: x.path, name: x.name }) }),
        it('forward', '分享到别的 App', () => { shareFile(x.path, 'share'); onClose() }),
        it('send', '发给好友或群', onSend),
        !img ? it('download', '存到手机的“下载”', () => { shareFile(x.path, 'save'); onClose() }) : null,
        x.done ? it('rotate-ccw', '放回“最近”', () => onOp('undone')) : it('circle-check', '标记完成（不在“最近”里显示）', () => onOp('done')),
        it('circle-x', arm ? '再点一次：删掉这个文件' : '删除', () => (arm ? onOp('delete') : setArm(true)), true)))))
}
/** 发给好友或群：列出好友和群，点一个就发 */
function SendToSheet({ x, onClose, onSent }) {
  const { net } = useStore(), S = net?.social, [busy, setBusy] = useState(null), [err, setErr] = useState('')
  const go = async (to, id, name) => { setBusy(id); setErr(''); try { await api('POST', '/api/outputs/send', { path: x.path, to, id }); onSent(name) } catch (e) { setErr(e.message); setBusy(null) } }
  const fs2 = (S?.friends ?? []).filter((f) => !f.blocked), gs = (S?.groups ?? []).filter((g) => !g.blocked)
  return onTop(h('div', { className: 'sheet msheet', role: 'dialog', 'aria-label': '发给谁' },
    h('div', { className: 'scrim', onClick: onClose }),
    h('div', { className: 'sheetbody' }, h('div', { className: 'grab' }), h('h3', null, '发给谁'), h('small', { className: 'mmhint' }, x.name),
      h(Err, { msg: err }),
      !fs2.length && !gs.length ? h(Hint, null, '还没有好友或群。') : h('div', { className: 'list sendlist' },
        gs.map((g) => h(Row, { key: g.gid, av: h(GroupAv, { g }), title: g.name, sub: busy === g.gid ? '正在发…' : '群聊', onClick: () => !busy && go('group', g.gid, g.name) })),
        fs2.map((f) => h(Row, { key: f.pk, av: h(Av, { name: fname(f), sha: f.avatar }), title: fname(f), sub: busy === f.pk ? '正在发…' : '好友', onClick: () => !busy && go('friend', f.pk, fname(f)) }))))))
}
function Thumb({ x, onOpen, onMore }) {
  const [url, setUrl] = useState(null), t = useRef(0), fired = useRef(false)
  useEffect(() => { let u, on = true; fileBlob(x.path, x.name).then((b) => { u = URL.createObjectURL(b); if (on) setUrl(u) }).catch(() => {}); return () => { on = false; if (u) URL.revokeObjectURL(u) } }, [x.path])
  // 按住半秒：弹出操作（存相册、分享、发给…、完成、删除）
  const down = () => { fired.current = false; clearTimeout(t.current); t.current = setTimeout(() => { fired.current = true; navigator.vibrate?.(12); onMore?.() }, 450) }, up = () => clearTimeout(t.current)
  return h('button', { className: 'gthumb' + (x.done ? ' done' : ''), onPointerDown: down, onPointerUp: up, onPointerLeave: up, onPointerCancel: up, onContextMenu: (e) => { e.preventDefault(); onMore?.() }, onClick: () => { if (fired.current) return; url && onOpen(url) }, 'aria-label': '看 ' + x.name + '（按住有更多操作）' }, url ? h('img', { src: url, alt: x.name, draggable: false }) : null)
}

// ── 技能：DSH 的技能（一个 SKILL.md 加资料），装上助理就会用。随 App 带的 + 你装的；手机上只装纯文字技能
function SkillsRowInner({ push }) {
  const [n, setN] = useState(null)
  useEffect(() => { api('GET', '/api/skills').then((j) => setN(j.skills)).catch(() => {}) }, [])
  const on = (n ?? []).filter((x) => x.enabled).length
  return (h(Row, { icon: 'library', title: '插件与技能', sub: n ? on + ' 个在用' + (n.length > on ? '，' + (n.length - on) + ' 个停用' : '') + ' · 装上之后 Sho 酱就会用' : '读取中…', onClick: () => push({ kind: 'skills' }) }))
}
let skillTab = 'featured'
function SkillsPage({ pop, push }) {
  const [tab, setTab0] = useState(skillTab), setTab = (t) => { skillTab = t; setTab0(t) }
  const [list, setList] = useState(null), [cats, setCats] = useState({}), [catErr, setCatErr] = useState({}), [doing, setDoing] = useState(null), [q, setQ] = useState('')
  const [url, setUrl] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [adv, setAdv] = useState(false)
  const load = () => api('GET', '/api/skills').then((j) => setList(j.skills)).catch((e) => setErr(e.message))
  const loadCat = (src, force) => api('GET', '/api/skills/catalog?src=' + src + (force ? '&force=1' : '')).then((c) => setCats((x) => ({ ...x, [src]: c }))).catch((e) => setCatErr((x) => ({ ...x, [src]: e.message })))
  useEffect(() => { load() }, [])
  useEffect(() => { if (tab !== 'mine' && tab !== 'plugins' && !cats[tab]) loadCat(tab) }, [tab])
  const fromCat = async (id, src) => { setDoing(id); setCatErr((x) => ({ ...x, [src]: '' })); try { const r = await api('POST', '/api/skills/install-catalog', { id, src }); setMsg('装好了：' + r.name + '。助理用得上时会自己用。'); await Promise.all([load(), loadCat(src, true)]) } catch (e) { setCatErr((x) => ({ ...x, [src]: e.message })) } setDoing(null) }
  const install = async () => { setBusy(true); setErr(''); setMsg(''); try { const j = await api('POST', '/api/skills/install', { url }); setMsg('装好了：' + j.name + (j.skipped?.length ? '（跳过了 ' + j.skipped.length + ' 个手机上用不了的文件）' : '')); setUrl(''); load() } catch (e) { setErr(e.message) } setBusy(false) }
  const KIND = { bundled: '随 App 带', user: '你装的' }
  const ql = q.trim().toLowerCase(), hit = (x) => !ql || [x.title, x.name, x.description, x.category].some((v) => String(v ?? '').toLowerCase().includes(ql))
  const catView = (src) => {
    const c = cats[src], e = catErr[src]
    if (!c) return e ? h(Card, null, h(Hint, null, src === 'community' ? '社区清单还在准备：我们会从 GitHub 等地方挑质量好、能在手机上用的技能，审过、存到鱼Sho 自己的服务器上再放出来。' : '读不到清单：' + e), h(Btn, { kind: 'sec', onClick: () => { setCatErr((x) => ({ ...x, [src]: '' })); loadCat(src, true) } }, '再试一次')) : h(Hint, null, '读取中…')
    const xs = c.skills.filter(hit), groups = [...new Set(xs.map((x) => x.category || '其他'))]
    return [e ? h(Err, { key: 'e', msg: e }) : null, !xs.length ? h(Hint, { key: 'n' }, q ? '没找到“' + q.trim() + '”。' : '这里还没有技能。') : null,
      ...groups.map((g) => [h('p', { key: 'g' + g, className: 'sec' }, g), h('div', { key: 'l' + g, className: 'list' }, xs.filter((x) => (x.category || '其他') === g).map((x) => h('div', { key: x.id, className: 'skrow' },
        h('span', { className: 'rowic' }, I('library')),
        h('span', { className: 'rowt' }, h('b', null, x.title || x.name), h('small', null, x.description), h('small', { className: 'skmeta' }, [x.license, x.source ? '来源：' + String(x.source).replace(/^https?:\/\/(www\.)?/, '').slice(0, 40) : null, x.reviewedAt ? '审核于 ' + new Date(x.reviewedAt).toLocaleDateString('zh-CN') : null].filter(Boolean).join(' · '))),
        x.installed ? h('span', { className: 'st ok' }, x.installed === 'on' ? '已装' : '已停用') : h(Btn, { kind: 'sec', small: true, disabled: !!doing, onClick: () => fromCat(x.id, src) }, doing === x.id ? '安装中…' : '安装'))))])]
  }
  return h('div', { className: 'page' }, h(Top, { title: '插件与技能', onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'seg seg4', role: 'group', 'aria-label': '技能来源' }, [['featured', '精选'], ['community', '社区'], ['mine', '已装' + (list ? ' ' + list.length : '')], ['plugins', '插件']].map(([k, l]) => h('button', { key: k, 'aria-pressed': tab === k, onClick: () => setTab(k) }, l))),
      tab === 'plugins' ? h(PluginsTab, { push }) : null,
      tab === 'plugins' ? null : h(Hint, null, tab === 'featured' ? '鱼Sho 写的和官方出的技能。从我们自己的服务器下载，不用翻墙；每个文件下载后都会核对。' : tab === 'community' ? '别人做的好技能，我们挑过、审过（不带脚本、许可允许）才放进来。' : '装了的技能，助理觉得用得上时会自己用。点开能停用、删除。'),
      tab !== 'mine' && tab !== 'plugins' ? h('div', { className: 'search' }, I('search'), h('input', { className: 'in', type: 'search', value: q, placeholder: '找技能：翻译、写作、旅行…', onChange: (e) => setQ(e.target.value), 'aria-label': '找技能' }), q ? h('button', { className: 'ib', onClick: () => setQ(''), 'aria-label': '清空' }, I('x')) : null) : null,
      msg ? h('p', { className: 'okmsg', role: 'status' }, I('circle-check'), msg) : null,
      tab === 'featured' ? h('div', { className: 'advwrap' }, h(Btn, { key: 'adv', kind: 'link', onClick: () => setAdv(!adv) }, adv ? '收起' : '从链接装（GitHub 上的技能，没审核过）'),
        adv ? h(Card, { key: 'url', title: '从链接装' }, h(Hint, null, '粘贴 GitHub 上技能文件夹的链接（里面有 SKILL.md），或者 SKILL.md 的直接链接。这类技能没经过我们审核，装之前看一眼内容。带脚本的装不了。'),
          h('input', { className: 'in', value: url, placeholder: 'https://github.com/作者/仓库/tree/main/技能名', onChange: (e) => setUrl(e.target.value), 'aria-label': '技能链接', inputMode: 'url' }),
          h(Err, { msg: err }), h(Btn, { disabled: busy || !/^https?:\/\//.test(url.trim()), onClick: install }, busy ? '正在下载…' : '安装')) : null) : null,
      tab === 'plugins' ? null : tab === 'mine' ? [list ? h('div', { key: 'l', className: 'list' }, list.map((x) => h(Row, { key: x.id, icon: x.stickers ? 'image' : 'library', title: x.name, sub: (x.enabled ? '' : '已停用 · ') + KIND[x.kind] + (x.description ? ' · ' + x.description : ''), onClick: () => push({ kind: 'skill', id: x.id }) }))) : h(Hint, { key: 'r' }, err || '读取中…')
]
        : catView(tab)))
}
/** 插件：DSH 的插件是助理的“零件”（模型、工具、记忆、定时、界面……）。随 App 带的按类别列出来；也能装第三方插件（用内置 Linux 里的 npm，装完重启生效） */
function PluginsTab({ push }) {
  const [v, setV] = useState(null), [err, setErr] = useState(''), [spec, setSpec] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [open, setOpen] = useState(null), [arm, setArm] = useState(null)
  const load = () => api('GET', '/api/plugins').then(setV).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const act = async (b, done) => { setBusy(true); setErr(''); setMsg(''); try { const r = await api('POST', '/api/plugins', b); await load(); setMsg(done(r) + (r.restart ? ' 重启后生效。' : '')); return r } catch (e) { setErr(e.message) } finally { setBusy(false) } }
  if (!v) return h(Hint, null, err || '读取中…')
  const cats = Object.entries(v.cats).filter(([k]) => v.builtin.some((p) => p.category === k))
  return [h(Hint, { key: 'h' }, '插件是助理的“零件”：模型、工具、记忆、定时、界面都由插件组成。随 App 带的按类别列在下面；也可以装第三方的 DSH 插件。'),
    msg ? h('p', { key: 'm', className: 'okmsg', role: 'status' }, I('circle-check'), msg, IN_APP() ? h('button', { className: 'link', onClick: restartKernel }, '现在重启') : null) : null,
    h(Err, { key: 'e', msg: err }),
    h(Card, { key: 'u', title: '你装的插件' + (v.user.length ? '（' + v.user.length + '）' : '') },
      v.user.length ? h('div', { className: 'list' }, v.user.map((p) => h('div', { key: p.pkg, className: 'skrow' }, h('span', { className: 'rowic' }, I('cpu')),
        h('span', { className: 'rowt' }, h('b', null, p.pkg + (p.version ? ' ' + p.version : '')), h('small', null, (p.enabled === false ? '停用了 · ' : '') + (p.desc || '第三方插件'))),
        h('span', { className: 'rowacts' }, h('button', { className: 'link', disabled: busy, onClick: () => act({ op: 'enable', pkg: p.pkg, on: p.enabled === false }, () => (p.enabled === false ? '启用了。' : '停用了。')) }, p.enabled === false ? '启用' : '停用'),
          h('button', { className: 'link' + (arm === p.pkg ? ' bad' : ''), disabled: busy, onClick: () => (arm === p.pkg ? (setArm(null), act({ op: 'remove', pkg: p.pkg }, () => '删掉了。')) : setArm(p.pkg)) }, arm === p.pkg ? '确认删除' : '删除'))))) : h(Hint, null, '还没装第三方插件。'),
      v.linux ? [h('div', { key: 'i', className: 'row2' }, h('input', { className: 'in', value: spec, placeholder: 'npm 包名，比如 dsh-plugin-xxx', onChange: (e) => setSpec(e.target.value), 'aria-label': '插件的 npm 包名', autoCapitalize: 'off', spellCheck: false }), h(Btn, { small: true, disabled: busy || !spec.trim(), onClick: async () => { if (await act({ op: 'install', spec }, (r) => '装好了 ' + r.pkg + ' ' + r.version + '。')) setSpec('') } }, busy ? '在装…' : '安装')),
        h(Hint, { key: 'w' }, '第三方插件能用助理的全部能力（读写文件、上网、跑命令），只装你信得过的作者的。从国内的 npm 镜像下载，装的时候不运行它的安装脚本。')] : h(Hint, null, '这台设备上用不了内置 Linux，装不了第三方插件。')),
    h('div', { key: 'mcp', className: 'list' }, h(Row, { icon: 'link', title: '连接其他服务（MCP）', sub: '让助理用上别的服务：地图、笔记、日历……', onClick: () => push({ kind: 'mcp' }) })),
    ...cats.map(([k, label]) => { const xs = v.builtin.filter((p) => p.category === k), isOpen = open === k
      return h('div', { key: k, className: 'plgcat' }, h('button', { className: 'plghead', onClick: () => setOpen(isOpen ? null : k), 'aria-expanded': isOpen }, h('b', null, label), h('small', null, xs.length + ' 个 · 随 App 带'), I('chevron-down')),
        isOpen ? h('div', { className: 'list' }, xs.map((p) => h('div', { key: p.pkg, className: 'skrow' }, h('span', { className: 'rowic' }, I('cpu')), h('span', { className: 'rowt' }, h('b', null, p.name), p.desc ? h('small', null, p.desc) : null)))) : null) })]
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

// 电脑交回的文件：图片直接显示缩略图（点开全屏），视频直接能播，文字和 Markdown 点“打开”再看
const IMG = /\.(png|jpe?g|gif|webp|bmp|svg)$/i, VID = /\.(mp4|webm|mov|m4v)$/i, AUD = /\.(mp3|m4a|wav|ogg)$/i
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg' }
async function fileBlob(p, name) {
  const r = await fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/file?p=' + encodeURIComponent(p) }) })
  if (!r.ok) throw new Error('读不到这个文件')
  return new Blob([await r.arrayBuffer()], { type: MIME[name.split('.').pop().toLowerCase()] || 'application/octet-stream' })
}
let navPush = null
/** 交回的文件：图片、视频、声音直接显示；别的点开用文件预览（PPT、Word、表格、网页都能看） */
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
    if (navPush) return navPush({ kind: 'file', p: a.saved, name: a.name })
    if (view) return setView(null)
    try { setView({ text: (await (await fileBlob(a.saved, a.name)).text()).slice(0, 200000) }) } catch (e) { setErr(e.message) }
  }
  const bar = h('div', { className: 'artbar' },
    media ? h('span', { className: 'artname' }, I(media === 'img' ? 'image' : 'file-text'), a.name) : h('button', { className: 'link', onClick: open }, I('file-text'), (view ? '收起 ' : '') + a.name),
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
// “⋯”菜单：页面上不常用的操作，带文字（样子和“+”菜单一样）
function MoreMenu({ items, label = '更多' }) {
  const [open, setOpen] = useState(false)
  return h('span', { className: 'plusm' },
    h('button', { className: 'ib', onClick: () => setOpen(!open), 'aria-label': label, 'aria-expanded': open }, I('ellipsis')),
    open ? [h('div', { key: 's', className: 'menuscrim', onClick: () => setOpen(false) }), h('div', { key: 'm', className: 'menu', role: 'menu' }, items.map(([ic, t, fn]) => h('button', { key: t, role: 'menuitem', onClick: () => { setOpen(false); fn() } }, I(ic), t)))] : null)
}
// ── 助理标签：Sho 酱的主页 + 设置
// 助理标签：Sho 酱的家。陪伴和养成：她的样子随状态变（待机会眨眼、在做、干饭、做完……），心情只用一句话说，
// 好感靠一起做事涨，摸摸、喂她爱吃的是轻互动（有冷却）。每天一篇她自己写的日记。设置都收进右上角的齿轮
let compCache = null
// 人设、形象、头像改了：清掉缓存，让用到她状态的页面（主页、对话、副屏）重新取
function bumpComp() { compCache = null; setStore({ compRev: (store.compRev ?? 0) + 1 }) }
function useCompanion() {
  const [c, setC] = useState(compCache)
  const { histLenLife, compRev } = useStore()
  useEffect(() => { api('GET', '/api/companion').then((j) => { compCache = j; setC(j) }).catch(() => {}) }, [histLenLife, compRev])
  return c
}
/** 她爱吃什么（每个角色自己的：Sho 酱小鱼、大肥鱼白米饭、大小姐红茶、GPT 金币，自己建的角色是零食）：[图标, 名字, 量词] */
const treatOf = (comp) => { const f = comp?.persona?.food ?? {}; return [f.icon || '🍪', f.name || '零食', f.unit || '份'] }
// 助理标签（MeTab）在 room.js：她就是界面（官方 LivLiv 播放器 + 我们的行为层）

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
// 角色：Sho 酱、大肥鱼、自己建的。点哪个，助理就变成谁——名字、性格、场景、开场白、设定、形象、摸摸台词都是这个角色自己的一套。
// 好感、心情、日记、记忆是你和“助理”之间的，换角色不清零
const charImg = (c) => (c.id === 'sho' && !c.ownImage ? shoImg('avatar') : c.hasImage ? blobUrl('/api/companion/char-image?id=' + c.id, c.rev) : null)
function CharStrip({ chars, cur, onPick, onNew, busy }) {
  return h('div', { className: 'chars', role: 'radiogroup', 'aria-label': '选角色' },
    chars.map((c) => { const u = charImg(c); return h('button', { key: c.id, className: 'char' + (c.id === cur ? ' on' : ''), role: 'radio', 'aria-checked': c.id === cur, disabled: busy, onClick: () => onPick(c.id) }, u ? h('img', { src: u, alt: '' }) : h('span', { className: 'charph' }, String(c.name).trim().slice(0, 1) || '?'), h('small', null, c.name)) }),
    h('button', { className: 'char add', disabled: busy, onClick: onNew }, h('span', { className: 'charph' }, I('plus')), h('small', null, '新建角色')))
}
const b64of = async (file) => { const buf = new Uint8Array(await file.arrayBuffer()); let b = ''; for (let i = 0; i < buf.length; i += 0x8000) b += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(b) }

// 声音的语言分组是代码（af-ZA、zh-CN）：显示成中文名（南非荷兰语（南非））；不是代码或系统不认识就原样显示
let langDN = null
function langName(g) {
  if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(g)) return g
  try { langDN ??= new Intl.DisplayNames([UI_LANG === 'en' ? 'en' : 'zh-CN'], { type: 'language' }); return langDN.of(g) || g } catch { return g }
}
function PersonaPage({ pop }) {
  const comp = useCompanion()
  const [p, setP] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [arm, setArm] = useState(false), [dirty, setDirty] = useState(false)
  const imgRef = useRef(null), fileRef = useRef(null), liveRef = useRef(null)
  useEffect(() => { api('GET', '/api/companion').then((j) => setP(j.persona)).catch((e) => setErr(e.message)) }, [])
  const chars = comp?.chars ?? [], cur = p?.id ?? comp?.char, c = chars.find((x) => x.id === cur)
  const set = (k) => (e) => { setP({ ...p, [k]: e.target.value }); setDirty(true) }
  const changed = (j, m) => { if (j?.persona) setP(j.persona); setDirty(false); setArm(false); avatarRev++; bumpComp(); if (m) setMsg(m) }
  const run = async (fn) => { setBusy(true); setErr(''); setMsg(''); try { await fn() } catch (e) { setErr(e.message) } setBusy(false) }
  const save = () => run(async () => changed(await api('POST', '/api/companion/persona', p), '存好了，下一句话就按这个说'))
  // 换角色前，这个角色改了没存的先存上（不让你白写）
  const flush = async () => { if (dirty) await api('POST', '/api/companion/persona', p) }
  const pick = (id) => id !== cur && run(async () => { await flush(); const j = await api('POST', '/api/companion/char', { id }); changed(j, '助理现在是 ' + j.persona.name + (dirty ? '（刚才改的已经存好）' : '')) })
  const add = () => run(async () => { await flush(); const j = await api('POST', '/api/companion/char', { new: true, name: '新角色' }); changed(j, '新角色建好了，助理已经换成它。先起个名字、写写性格，再换一张图。'); setTimeout(() => { const x = document.getElementById('pn'); x?.focus(); x?.select() }, 80) })
  const upload = (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(async () => { await api('POST', '/api/companion/avatar', { image: await b64of(f) }); changed(null, '形象换好了') }) }
  const unimage = () => run(async () => { await api('DELETE', '/api/companion/avatar'); changed(null, '用回了 ' + p.name + ' 自带的样子') })
  const reset = () => { if (!arm) return setArm(true); run(async () => changed(await api('DELETE', '/api/companion/persona'), '恢复成出厂的 ' + (cur === 'sho' ? 'Sho 酱' : '大肥鱼') + ' 了')) }
  const del = () => { if (!arm) return setArm(true); run(async () => { await api('DELETE', '/api/companion/char', { id: cur }); const j = await api('GET', '/api/companion'); changed(j, '删掉了，助理换回 ' + j.persona.name) }) }
  const doImport = (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(async () => { await flush(); const cd = await readCard(f); const j = await api('POST', '/api/companion/import', cd); changed(j, '导入成了新角色「' + j.persona.name + '」' + (j.worldbook ? '，设定 ' + j.worldbook + ' 条' : '') + (j.avatar ? '，形象用卡上的图' : '') + '。助理已经换成她。') }) }
  const hero = c ? (c.id === 'sho' && !c.ownImage ? shoImg('idle') : charImg(c)) : null
  const TA = (k, label, hint, rows) => h('label', { className: 'field' }, h('span', null, label), hint ? h('small', null, hint) : null, h('textarea', { className: 'in', rows, value: p[k] ?? '', onChange: set(k) }))
  return h('div', { className: 'page' }, h(Top, { title: '角色与人设', onBack: pop }),
    h('div', { className: 'body' }, !p ? h(Hint, null, err || '读取中…') : [
      h(Hint, { key: 'h' }, '点哪个，助理就变成谁。每个角色的形象、性格、开场白、设定都是自己的一套；你们的好感、日记、记忆不会因为换角色清零。'),
      h(CharStrip, { key: 'strip', chars, cur, onPick: pick, onNew: add, busy }),
      msg ? h('p', { key: 'msg', className: 'okmsg', role: 'status' }, I('circle-check'), msg) : null, h(Err, { key: 'err', msg: err }),
      h(Card, { key: 'look', title: '形象', sec: 'look' },
        h('div', { className: 'charhero' },
          c?.live && LIVE_OK ? h('div', { className: 'charlive' }, h(LiveAvatar, { id: c.id, rev: c.liveRev, label: p.name + ' 的动态形象' })) : hero ? h('img', { src: hero, alt: p.name + ' 的形象' }) : h('span', { className: 'charph big' }, I('image')),
          h('div', { className: 'charheroside' },
            h(Hint, null, cur === 'sho' && !c?.ownImage ? 'Sho 酱自带待机、在听、在做、干饭等几张状态图。换成自己的图后，用动作表现状态。' : '透明背景的全身图效果最好。PNG、JPG、WebP，5 MB 以内。'),
            h(Btn, { kind: 'sec', disabled: busy, onClick: () => imgRef.current?.click() }, I('image'), c?.hasImage || cur === 'sho' ? '换一张图' : '上传一张图'),
            c?.builtin && c?.ownImage ? h(Btn, { kind: 'link', disabled: busy, onClick: unimage }, '用回自带的样子') : null)),
        h('input', { ref: imgRef, type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onChange: upload }),
        h('div', { className: 'liverow' }, h('span', { className: 'rowt' }, h('b', null, '动态形象'), h('small', null, c?.live === 'own' ? '用的是你上传的 .livliv：会呼吸、眨眼、说话时动嘴' : c?.live === 'builtin' ? '用的是自带的动态形象：会呼吸、眨眼、说话时动嘴' : c?.ownImage && c?.builtin ? '换了自己的图，所以不用自带的动态形象' : '还没有。可以上传 LivLiv 导出的 .livliv 文件')),
          h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: () => liveRef.current?.click() }, c?.live === 'own' ? '换一个' : '上传'), c?.live === 'own' ? h(Btn, { kind: 'link', small: true, disabled: busy, onClick: () => run(async () => { await api('DELETE', '/api/companion/live'); changed(null, '去掉了上传的动态形象') }) }, '去掉') : null),
        h('input', { ref: liveRef, type: 'file', accept: '.livliv,application/zip', hidden: true, onChange: (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(async () => { await api('POST', '/api/companion/live', { data: await b64of(f) }); changed(null, '动态形象换好了，回助理主页看看') }) } })),
      h(StatesCard, { key: 'states-' + cur, c, onChanged: (m) => changed(null, m) }),
      h(LinesCard, { key: 'lines-' + cur }),
      h(Card, { key: 'edit', title: '人设', sec: 'edit' },
        h(Field, { id: 'pn', label: '名字', value: p.name, onChange: set('name'), maxLength: 40 }),
        TA('personality', '性格', '她是谁、说话什么样、在意什么。写给她看的，用“你”。', 6),
        TA('scenario', '场景', '你们在什么情境里（可不填）。', 3),
        TA('opening', '开场白', '对话还空着时她说的第一句。', 2),
        TA('examples', '说话示例', '几段“用户：… / ' + (p.name || '她') + '：…”，她会学语气，不会照抄。', 6),
        TA('worldbook', '设定（世界书）', '一行一条：触发词 | 内容。聊到触发词时她才会想起这条，多个触发词用顿号隔开。', 4),
        h(Btn, { disabled: busy || !dirty, onClick: save }, busy ? '保存中…' : dirty ? '保存' : '已保存')),
      h(AboutMeCard, { key: 'me-' + cur, id: cur, name: p.name, total: chars.length }),
      h(Card, { key: 'imp', title: '从酒馆导入', sec: 'imp' }, h(Hint, null, '导入酒馆（SillyTavern）的角色卡（PNG 或 JSON），会成为一个新角色，不会覆盖现在的。'),
        h('input', { ref: fileRef, type: 'file', accept: '.png,.json,image/png,application/json', hidden: true, onChange: doImport }),
        h(Btn, { kind: 'sec', disabled: busy, onClick: () => fileRef.current?.click() }, '选角色卡'),
        p.source?.kind === 'sillytavern' ? h(Hint, null, '这个角色来自酒馆角色卡' + (p.source.creator ? '（作者：' + p.source.creator + '）' : '') + '。卡里的“系统提示”和“历史后指令”没有启用。') : null),
      c?.builtin ? h(Btn, { key: 'reset', kind: 'link', disabled: busy, onClick: reset }, arm ? '再点一次：恢复出厂的 ' + (cur === 'sho' ? 'Sho 酱' : '大肥鱼') : '恢复出厂的样子（人设、图、台词）')
        : h(Btn, { key: 'del', kind: 'link', disabled: busy, onClick: del }, arm ? '再点一次：删掉「' + p.name + '」' : '删掉这个角色')],
      h(LifeModelRow, { key: 'lm' })))
}
/** 关于我：你希望她怎么叫你、关于你自己的几句话。每个角色各一份（默认不同步：不同角色可能是不同的扮演关系），可以一键同步给所有角色。账号昵称和鱼Sho号她们本来就知道 */
function AboutMeCard({ id, name, total }) {
  const [m, setM] = useState(null), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [arm, setArm] = useState(false)
  useEffect(() => { api('GET', '/api/companion/me?id=' + encodeURIComponent(id)).then(setM).catch((e) => setErr(e.message)) }, [id])
  const set = (k) => (e) => { setM({ ...m, [k]: e.target.value }); setDirty(true); setMsg(''); setArm(false) }
  const save = async () => { setBusy(true); setErr(''); try { const j = await api('POST', '/api/companion/me', { id, call: m.call, about: m.about }); setM({ ...m, ...j }); setDirty(false); setMsg('存好了，下一句话起' + name + '就知道') } catch (e) { setErr(e.message) } setBusy(false) }
  const sync = async () => { if (!arm) return setArm(true); setBusy(true); setErr(''); try { if (dirty) await api('POST', '/api/companion/me', { id, call: m.call, about: m.about }); const j = await api('POST', '/api/companion/me/sync', { from: id }); setDirty(false); setArm(false); setM({ ...m, own: true }); setMsg('同步好了：' + j.count + ' 个角色现在都用这一份') } catch (e) { setErr(e.message) } setBusy(false) }
  const a = m?.account ?? {}
  return h(Card, { title: '关于我', sec: 'me' },
    h(Hint, null, '这是' + name + '知道的关于你的事，每个角色各一份。' + (a.name || a.number ? '你的昵称' + (a.name ? '“' + a.name + '”' : '') + (a.number ? '和鱼Sho号 ' + a.number : '') + '她们本来就知道。' : '')),
    !m ? h(Hint, null, err || '读取中…') : [
      m.own === false && (m.call || m.about) ? h(Hint, { key: 'inh' }, '还没给' + name + '单独写过，现在用的是以前写的那份。改了保存后就是' + name + '自己的。') : null,
      h(Field, { key: 'c', id: 'mecall', label: '希望' + name + '怎么叫你', value: m.call ?? '', onChange: set('call'), maxLength: 20, placeholder: a.name || '比如：老王、小林、哥哥' }),
      h('label', { key: 'a', className: 'field' }, h('span', null, '关于我'), h('small', null, '你是做什么的、在意什么、你们是什么关系……写给' + name + '看的，用“我”。'), h('textarea', { className: 'in', rows: 4, maxLength: 1000, value: m.about ?? '', onChange: set('about') })),
      msg ? h('p', { key: 'ok', className: 'okmsg', role: 'status' }, I('circle-check'), msg) : null, h(Err, { key: 'e', msg: err }),
      h('div', { key: 'b', className: 'row2' },
        total > 1 ? h(Btn, { kind: arm ? 'pri' : 'sec', disabled: busy || (!m.call && !m.about), onClick: sync }, arm ? '再点一次：覆盖所有角色' : '同步给所有角色') : null,
        h(Btn, { disabled: busy || !dirty, onClick: save }, busy ? '保存中…' : dirty ? '保存' : '已保存'))])
}
/** 角色与人设最下面：她用哪个模型（有两个以上模型可选时才显示） */
function LifeModelRow() {
  const [cv, setCv] = useState(choicesCache), [open, setOpen] = useState(false)
  useEffect(() => { loadChoices().then(setCv).catch(() => {}) }, [open])
  if (!cv || cv.list.length < 2) return null
  const n = laneNow(cv, 'life')
  return h('div', { className: 'list' }, h(Row, { icon: 'sparkles', title: '她用的模型', sub: (n.follow ? '跟设置里的默认 · ' : '') + (n.c?.label ?? '') + (n.thinking ? ' · 思考' + (THINK_L[n.thinking] ?? n.thinking) : ''), onClick: () => setOpen(true) }),
    open ? h(ModelSheet, { lane: 'life', title: '她用的模型', onClose: () => setOpen(false) }) : null)
}

// 设置：小应用、文件、身份、模型、电脑、外部工具、内核状态（从助理页右上角进）
function SettingsPage({ pop, push }) {
  const { net, status } = useStore()
  const [apps, setApps] = useState([])
  useEffect(() => { api('GET', '/api/apps').then((j) => setApps(j.apps)).catch(() => {}) }, [])
  return h('div', { className: 'page' }, h(Top, { title: '设置', onBack: pop }),
    h('div', { className: 'body' },
      h(UpdateCard, null),
      h('div', { className: 'list' },
        h(Row, { icon: 'user-round', title: '我的资料', sub: (net?.social?.name || '还没起昵称') + ' · 鱼Sho号 ' + (net?.number ?? '—'), onClick: () => push({ kind: 'profile' }) }),
        h(Row, { icon: 'fingerprint', title: '身份与找回', sub: net?.recoveryAt ? '已设恢复密码' : '还没设恢复密码，换手机会找不回', onClick: () => push({ kind: 'identity' }) }),
        h(Row, { icon: 'qr-code', title: '我的二维码', sub: '朋友扫一扫就能加你', onClick: () => push({ kind: 'myqr' }) }),
      ), // 联系人：好友在圈子页，资料、二维码在上面，不再单独放一行
      h('div', { className: 'list' },
        h(Row, { icon: 'sparkles', title: '模型', sub: (status?.model ?? '还没设置') + ' · 能存好几个', onClick: () => push({ kind: 'model' }) }),
        h(Row, { icon: 'zap', title: '消耗统计', sub: '用了多少 token、哪个模型、多少钱', onClick: () => push({ kind: 'usage' }) }),
        h(Row, { icon: 'mic', title: '语音识别', sub: '按住说话用手机自带的识别，或者下载离线模型', onClick: () => push({ kind: 'asr' }) }),
        h(Row, { icon: 'volume-2', title: '声音', sub: '助理说话、打电话用哪种声音', onClick: () => push({ kind: 'voice' }) }),
        h(Row, { icon: 'laptop', title: '电脑', sub: (net?.members ?? []).length ? (net.members.length + ' 台连着') : '还没连上', onClick: () => push({ kind: 'computers' }) }),
        h(Row, { icon: 'link', title: '外部工具（MCP）', sub: '给助理接网络上的工具服务', onClick: () => push({ kind: 'mcp' }) }),
        h(Row, { icon: 'layout-grid', title: '小应用', sub: apps.length ? (UI_LANG === 'en' ? apps.length + ' apps, ' + apps.filter((a) => a.enabled).length + ' enabled' : apps.length + ' 个，' + apps.filter((a) => a.enabled).length + ' 个已启用') : '让 Sho 酱给你做：学日语、记账、番茄钟…', onClick: () => push({ kind: 'apps' }) }),
        h(Row, { icon: 'folder', title: '文件', sub: '助理写的笔记、电脑交回的文件', onClick: () => push({ kind: 'files' }) })),
      h('div', { className: 'list' },
        h(Row, { icon: 'shield-check', title: '权限与审批', sub: '助理、工作秘书能看能管什么；Agent 要权限时：每次问我，还是自动批准', onClick: () => push({ kind: 'approvals' }) }),
        h(Row, { icon: 'smartphone', title: '这部手机和电脑', sub: '最近在线、断开、再连一台', onClick: () => push({ kind: 'devices' }) }),
        h(Row, { icon: 'square-pen', title: '投稿', sub: '你写的文章、视频、帖子里聊到了鱼Sho？发链接给我们，选上的会放到官网博客', onClick: () => push({ kind: 'submit' }) })),
      h('div', { className: 'list' },
        h(Row, { icon: 'bell', title: '通知', sub: '在系统设置里管哪些通知要响', onClick: () => { location.href = 'shoal://notif-settings' } }),
        IN_APP() ? h(Row, { icon: 'bell-off', title: '通知栏的“后台待命”', sub: '常驻的那条“鱼Sho 在后台待命”：可以在系统里单独关掉，别的通知不受影响，鱼Sho 照常在后台收消息', onClick: () => { location.href = 'shoal://standby-settings' } }) : null,
        IN_APP() ? h(StatusBarRow) : null,
        IN_APP() ? h(Row, { icon: 'bell', title: '后台收消息', sub: '锁屏后也能及时收到：按你的手机一步步设置', onClick: () => push({ kind: 'bg' }) }) : null,
        h(Row, { icon: 'circle-dot', title: '我的状态', sub: presenceLabel(store.net?.social?.me?.presence) + ' · 好友能看到你忙不忙', onClick: () => push({ kind: 'presence' }) }),
        h(Row, { icon: 'moon', title: '勿扰与隐私', sub: '勿扰时段、允许别人加我', onClick: () => push({ kind: 'quiet' }) }),
        h(LifeInChatsToggle),
        h(Row, { icon: 'globe', title: '语言 Language', sub: UI_LANG === 'en' ? 'English' : '中文', onClick: () => push({ kind: 'lang' }) }),
        h(Row, { icon: 'palette', title: '外观', sub: (SKINS.find(([k2]) => k2 === (localStorage.getItem(SKIN_K) || 'default')) ?? SKINS[0])[1] + ' · 换皮肤、深浅', onClick: () => push({ kind: 'appearance' }) })),
      h('div', { className: 'list' },
        h(Row, { icon: 'terminal', title: '内置 Linux', sub: '助理跑命令的地方：bash、git、node、python', onClick: () => push({ kind: 'linux' }) }),
        h(Row, { icon: 'archive', title: '存储', sub: '看占了多少空间、清缓存、回收站', onClick: () => push({ kind: 'storage' }) }),
        h(Row, { icon: 'archive', title: '备份与恢复', sub: '聊天记录、记忆、设置加密导出，换手机时导回来', onClick: () => push({ kind: 'backup' }) }),
        h(Row, { icon: 'key-round', title: '导出身份', sub: '加密的备份文件；也能用它找回', onClick: () => push({ kind: 'exportkey' }) })),
      h('div', { className: 'list danger' },
        h(Row, { icon: 'rotate-ccw', title: '清空对话', sub: '工作秘书、助理分开清', onClick: () => push({ kind: 'clear' }) })),
      h('div', { className: 'list' },
        h(Row, { icon: 'sparkles', title: '功能介绍', sub: '语音、Linux、直连传文件、小应用……每个功能的简单介绍，想再看就点', onClick: () => push({ kind: 'tours' }) }),
        h(Row, { icon: 'circle-alert', title: '日志与诊断', sub: '闪退、打不开时：让 AI 看看是什么问题，需要的话发给我们', onClick: () => push({ kind: 'diag' }) }),
        h(Row, { icon: 'message-square-text', title: '建议与反馈', sub: '想要的功能、遇到的问题', onClick: () => push({ kind: 'feedback' }) }),
        h(Row, { icon: 'info', title: '关于鱼Sho', sub: status?.appVersion ? verLabel(status) : '社区项目 · 开源', onClick: () => push({ kind: 'aboutapp' }) }))))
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
      : mode === 'dsfind' ? h(Card, { title: '用 DeepSeek 账号找回' }, h(DsFindBox, { onPick: (n) => { setNum(n); setP1(''); setErr(''); setMode('recover') } }), h(Btn, { kind: 'link', onClick: () => setMode(null) }, '返回'))
      : mode === 'recover' ? h(Card, { title: '用鱼Sho号和恢复密码找回' },
        h(Hint, null, '把以前的身份和连着的电脑找回到这部手机上。这部手机现在的身份会被换掉。错 5 次锁 15 分钟。'),
        h(Field, { id: 'rn', label: '原来的鱼Sho号', inputMode: 'numeric', value: num, onChange: (e) => setNum(e.target.value.replace(/\D/g, '')) }),
        h(Field, { id: 'rp', label: '恢复密码', type: 'password', autoComplete: 'current-password', value: p1, onChange: (e) => setP1(e.target.value) }),
        h(Err, { msg: err }), h(Btn, { disabled: busy || num.length < 6 || !p1, onClick: recover }, busy ? '正在找回…' : '找回'), h(Btn, { kind: 'link', onClick: () => setMode(null) }, '返回'))
      : h('div', { className: 'list' },
        h(Row, { icon: 'key-round', title: net?.recoveryAt ? '改恢复密码' : '设恢复密码', sub: net?.recoveryAt ? '已设（' + new Date(net.recoveryAt).toLocaleDateString('zh-CN') + '）' : '还没设：设了以后换手机、重装都能找回', onClick: () => { setMode('set'); setErr('') } }),
        h(Row, { icon: 'rotate-ccw', title: '用鱼Sho号和恢复密码找回', sub: '换了手机、重装过时用', onClick: () => { setMode('recover'); setErr(''); setP1('') } }),
        h(Row, { icon: 'link', title: '用 DeepSeek 账号找回', sub: '忘了鱼Sho号？绑定过 DeepSeek 账号的，登录它就能查到号，再输恢复密码', onClick: () => { setMode('dsfind'); setErr('') } }),
        h(Row, { icon: 'laptop', title: '从电脑找回', sub: '用电脑上的连接码（电脑上存着这部手机的身份备份）', onClick: () => push({ kind: 'computers', mode: 'restore' }) }))))
}

// ── 设置页：模型
const THINK_L = { off: '不思考', minimal: '最少', low: '浅', medium: '中', high: '深', xhigh: '更深', max: '最深' }
const presetOf = (mv, id) => mv?.presets.find((x) => x.id === id)
const modelLabel = (mv, m) => m.label || ((presetOf(mv, m.preset)?.label ?? '自定义').replace(/（.*）/, '') + ' · ' + m.model)
let modelsCache = null
const loadModels = () => api('GET', '/api/models').then((j) => (modelsCache = j))
/** 换模型：保存“在用”，重启内核 */
async function useModel(id) { const r = await api('POST', '/api/models/use', { id }); if (r.restart) { setStore({ switching: Date.now() }); restartKernel() } return r }

// DeepSeek 官方账号：用手机号在 DeepSeek 官网登录（App 不经手手机号和验证码），登录后对话里能选“DeepSeek 账号”，扣账号里的余额
const PHASE_ZH = { initializing: '准备中…', 'waiting-browser': '在浏览器里登录 DeepSeek，登录完回到这里', exchanging: '登录好了，正在确认…', committing: '正在保存…', succeeded: '登录成功', failed: '没登录成', expired: '超时了，再试一次', cancelled: '取消了' }
function pickNum(v) { if (v == null) return null; if (typeof v === 'number' || typeof v === 'string') return v; for (const k of ['total_balance', 'totalBalance', 'balance', 'amount']) if (v[k] != null) return v[k]; if (Array.isArray(v.balance_infos)) return v.balance_infos[0]?.total_balance; if (v.value) return pickNum(v.value); return null }
function DsAccountCard() {
  const [s, setS] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), opened = useRef(null)
  const load = () => api('GET', '/api/ds-account').then((j) => { setS(j); const a = j.attempt; if (a?.authorizeUrl && opened.current !== a.id && a.phase === 'waiting-browser') { opened.current = a.id; openUrl(a.authorizeUrl) } return j }).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const pending = s?.attempt && ['initializing', 'waiting-browser', 'exchanging', 'committing'].includes(s.attempt.phase)
  useEffect(() => { if (!pending) return; const t = setInterval(load, 1500); return () => clearInterval(t) }, [pending])
  if (!s || s.available === false) return null
  const signIn = async () => { setBusy(true); setErr(''); try { await api('POST', '/api/ds-account/signin', { origin: location.origin }); await load() } catch (e) { setErr(e.message) } setBusy(false) }
  const signOut = async () => { setBusy(true); try { await api('POST', '/api/ds-account/signout'); await load(); loadChoices().catch(() => {}) } catch (e) { setErr(e.message) } setBusy(false) }
  const prof = s.profile?.value ?? s.profile, who = prof?.name || prof?.nickname || prof?.mobile_number || prof?.phone || prof?.email || ''
  const bal = pickNum(s.balance), cur = s.balance?.value?.currency ?? s.balance?.currency ?? 'CNY'
  return h(Card, { title: 'DeepSeek 账号' },
    s.status === 'credential-stored' ? [
      h('p', { key: 'w', className: 'acctwho' }, I('circle-check'), '已登录' + (who ? '：' + who : '')),
      bal != null ? h('p', { key: 'b', className: 'usebal' }, h('b', null, (cur === 'USD' ? '$' : '¥') + bal), h('small', null, '账号余额')) : null,
      h(Hint, { key: 'h' }, '在对话顶上点模型名，选“DeepSeek 账号”下面的模型，就用这个账号的余额。默认模型选了账号的话，打电话、写日记、小应用问 AI 也用它。'),
      h('div', { key: 'r', className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => openUrl(s.links?.usageUrl) }, '看用量'), h(Btn, { kind: 'sec', onClick: () => openUrl(s.links?.topUpUrl) }, '充值')),
      h(DsBindBox, { key: 'bind' }),
      h(Btn, { key: 'o', kind: 'link bad', disabled: busy, onClick: signOut }, '退出 DeepSeek 账号')]
    : [h(Hint, { key: 'h' }, '不想复制密钥？用 DeepSeek 官方账号登录：会打开 DeepSeek 官网，用手机号和验证码登录、同意授权，回到 App 就好了。手机号和验证码只在 DeepSeek 官网填，鱼Sho 拿不到。'),
      pending ? h('p', { key: 'p', className: 'okmsg', role: 'status' }, I('loader-circle'), PHASE_ZH[s.attempt.phase] ?? s.attempt.phase) : s.attempt?.phase && ['failed', 'expired', 'cancelled'].includes(s.attempt.phase) ? h(Hint, { key: 'f' }, PHASE_ZH[s.attempt.phase] + (s.attempt.errorCode ? '（' + s.attempt.errorCode + '）' : '')) : null,
      pending ? h('div', { key: 'r2', className: 'row2' }, s.attempt.authorizeUrl ? h(Btn, { kind: 'sec', onClick: () => openUrl(s.attempt.authorizeUrl) }, '再打开一次登录页') : null, h(Btn, { kind: 'sec', onClick: () => api('POST', '/api/ds-account/cancel', { id: s.attempt.id }).then(load) }, '取消'))
        : h(Btn, { key: 'go', disabled: busy, onClick: signIn }, '用 DeepSeek 账号登录')],
    h(Err, { msg: err }))
}
// 鱼Sho号绑定 DeepSeek 账号：换手机时登录 DeepSeek 就能查到你的鱼Sho号，再输恢复密码取回身份。
// 只发一个打乱过的账号编号给号码服务；DeepSeek 的登录、手机号、邮箱都不离开手机
function DsBindBox() {
  const { net } = useStore()
  const [b, setB] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [msg, setMsg] = useState('')
  const load = () => api('GET', '/api/ds-bind').then(setB).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const act = async (m) => { setBusy(true); setErr(''); setMsg(''); try { const j = await api(m, '/api/ds-bind'); await load(); setMsg(m === 'POST' ? '绑好了' + (j.contact ? '（DeepSeek 账号 ' + j.contact + '）' : '') : '解绑了') } catch (e) { setErr(e.message) } setBusy(false) }
  if (!b) return err ? h(Err, { msg: err }) : null
  return h('div', { className: 'dsbind' },
    h('p', { className: 'acctwho' }, I(b.bound ? 'link' : 'circle-minus'), b.bound ? '鱼Sho号 ' + (b.number ?? '') + ' 已绑定这个 DeepSeek 账号' : '鱼Sho号还没绑定 DeepSeek 账号'),
    h(Hint, null, '绑定后换手机：登录同一个 DeepSeek 账号就能查到你的鱼Sho号，再输恢复密码取回身份。我们只存一个打乱过的账号编号，拿不到你的 DeepSeek 登录、手机号和余额；聊天记录不在里面，还是要自己备份。' + (net?.recoveryAt ? '' : '你还没设恢复密码，先到“身份与找回”设一个，不然换手机时只查得到号、取不回身份。')),
    msg ? h('p', { className: 'okmsg', role: 'status' }, I('circle-check'), msg) : null, h(Err, { msg: err }),
    b.bound ? h(Btn, { kind: 'link', disabled: busy, onClick: () => act('DELETE') }, '解绑') : h(Btn, { kind: 'sec', disabled: busy || !b.number, onClick: () => act('POST') }, busy ? '正在绑定…' : '绑定鱼Sho号'))
}
// 换手机找回：先在这部手机登录 DeepSeek 账号，查绑过的鱼Sho号，点一个就带到“用鱼Sho号和恢复密码找回”
function DsFindBox({ onPick }) {
  const [acc, setAcc] = useState(null), [list, setList] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { const t = setInterval(() => api('GET', '/api/ds-account').then(setAcc).catch(() => {}), 2000); api('GET', '/api/ds-account').then(setAcc).catch(() => {}); return () => clearInterval(t) }, [])
  const find = async () => { setBusy(true); setErr(''); try { setList(await api('POST', '/api/ds-bind/find')) } catch (e) { setErr(e.message) } setBusy(false) }
  if (acc && acc.available === false) return h(Hint, null, '这个版本没有 DeepSeek 账号登录。')
  return h('div', { className: 'dsfind' },
    h(Hint, null, '以前在“设置 › 模型 › DeepSeek 账号”里绑定过的，在这部手机登录同一个 DeepSeek 账号，就能查到你的鱼Sho号。查到后还要输恢复密码。'),
    acc?.status !== 'credential-stored' ? h(DsAccountCard) : [
      h(Btn, { key: 'f', disabled: busy, onClick: find }, busy ? '正在查…' : '查我绑定的鱼Sho号'),
      list?.numbers ? h('div', { key: 'l', className: 'list' }, list.numbers.map((x) => h(Row, { key: x.number, icon: 'fingerprint', title: '鱼Sho号 ' + x.number, sub: x.recovery ? '设过恢复密码：点这里输密码找回' : '这个号没设恢复密码，取不回身份（可以试试“从电脑找回”）', onClick: x.recovery ? () => onPick(x.number) : undefined }))) : null],
    h(Err, { msg: err }))
}
// 今天的工作总结：时间线、图表（每小时、各个 Agent、活的结果）、工作秘书写的总结（按天存，能回看）
function WorkSumPage({ pop, push }) {
  const [d, setD] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [old, setOld] = useState(null)
  const load = () => api('GET', '/api/work-summary').then(setD).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const gen = async () => { setBusy(true); setErr(''); try { await api('POST', '/api/work-summary'); await load() } catch (e) { setErr(e.message) } setBusy(false) }
  if (!d) return h('div', { className: 'page' }, h(Top, { title: '今天的工作', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, err || '读取中…')))
  const mx = Math.max(1, ...d.hours), nowH = new Date().getHours(), tot = d.status.done + d.status.failed + d.status.running
  return h('div', { className: 'page' }, h(Top, { title: '今天的工作', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      h('div', { className: 'usegrid' }, [['聊了', d.turns + ' 轮'], ['交给电脑', d.tasks + ' 件'], ['交回文件', d.files + ' 个']].map(([t, v]) => h('div', { key: t, className: 'usecell' }, h('small', null, t), h('b', null, v)))),
      h(Card, { title: '今日总结' }, d.summary ? h(Md, { text: d.summary.text }) : h(Hint, null, d.turns + d.tasks ? '让工作秘书根据今天的记录写一份：做成了什么、还卡着什么、明天接着做什么。' : '今天还没有工作记录。'),
        d.turns + d.tasks ? h(Btn, { kind: d.summary ? 'sec' : undefined, disabled: busy, onClick: gen }, busy ? '在写…' : d.summary ? '重新写一份' : '让工作秘书写今日总结') : null),
      h(Card, { title: '每小时' }, h('div', { className: 'usebars hours', role: 'img', 'aria-label': '今天每小时的工作量' }, d.hours.map((v, i) => h('div', { key: i, className: 'usebar' + (i === nowH ? ' on' : ''), title: i + ' 点：' + v }, h('i', { style: { height: (v ? Math.max(6, Math.round(v / mx * 100)) : 2) + '%' } }), h('small', null, i % 6 === 0 ? String(i) : ''))))),
      tot ? h(Card, { title: '交给电脑的活' }, h('div', { className: 'stackbar', role: 'img', 'aria-label': '做完 ' + d.status.done + '，没做成 ' + d.status.failed + '，在做 ' + d.status.running }, [['done', d.status.done], ['failed', d.status.failed], ['running', d.status.running]].map(([k, v]) => v ? h('i', { key: k, className: k, style: { flex: v } }) : null)),
        h('p', { className: 'stacklegend' }, h('span', { className: 'done' }, '做完 ' + d.status.done), h('span', { className: 'failed' }, '没做成 ' + d.status.failed), h('span', { className: 'running' }, '在做 ' + d.status.running)),
        Object.keys(d.byAgent).length ? h(Hint, null, Object.entries(d.byAgent).map(([a, n]) => agentName(a) + ' ' + n + ' 件').join(' · ')) : null) : null,
      d.items.length ? h(Card, { title: '时间线' }, h('div', { className: 'wtl' }, d.items.map((x, i) => h('div', { key: i, className: 'wtli ' + x.kind + (x.status ? ' ' + x.status : '') }, h('small', null, new Date(x.at).toTimeString().slice(0, 5)), h('span', null, x.kind === 'task' ? I('laptop') : I('message-circle'), x.text || '（没有标题）'))))) : null,
      d.past.length ? h(Card, { title: '前几天的总结' }, d.past.map((p) => h('div', { key: p.day, className: 'wpast' }, h('button', { className: 'link', onClick: () => setOld(old === p.day ? null : p.day) }, p.day, I(old === p.day ? 'chevron-down' : 'chevron-right')), old === p.day ? h(Md, { text: p.text }) : null))) : null))
}
function ModelPage({ pop }) {
  const [mv, setMv] = useState(modelsCache), [edit, setEdit] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [arm, setArm] = useState(null), [def, setDef] = useState(false)
  const reload = () => loadModels().then(setMv).catch((e) => setErr(e.message))
  useEffect(() => { reload() }, [])
  if (!mv) return h('div', { className: 'page' }, h(Top, { title: '模型', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, err || '读取中…')))
  if (edit) return h(ModelEdit, { mv, m: edit, onDone: (restart) => { setEdit(null); if (restart) restartKernel(); else reload() }, onCancel: () => setEdit(null) })
  const use = async (m) => { if (m.id === mv.active) return; setBusy(true); setErr(''); try { await useModel(m.id) } catch (e) { setErr(e.message); setBusy(false) } }
  const del = async (m) => { if (arm !== m.id) return setArm(m.id); try { await api('DELETE', '/api/models', { id: m.id }); setArm(null); reload() } catch (e) { setErr(e.message) } }
  return h('div', { className: 'page' }, h(Top, { title: '模型', onBack: pop, right: h('button', { className: 'ib', onClick: () => setEdit({}), 'aria-label': '添加模型' }, I('plus')) }),
    h('div', { className: 'body' },
      h(DsAccountCard),
      h(Hint, null, '一个服务可以开几个模型。对话顶上点模型名就能换模型、调思考深度，工作秘书和助理可以各用各的。密钥只存在这部手机里。'),
      mv.list.length ? h('div', { className: 'list' }, h(Row, { icon: 'sparkles', title: '默认模型', sub: '没单独选模型的秘书和助理都用它', onClick: () => setDef(true) })) : null, def ? h(ModelSheet, { lane: 'default', title: '默认模型', onClose: () => { setDef(false); reload() } }) : null,
      busy ? h('p', { className: 'okmsg', role: 'status' }, I('loader-circle'), '正在换模型，内核重启中…') : null, h(Err, { msg: err }),
      mv.list.length ? h('div', { className: 'list', role: 'radiogroup', 'aria-label': '用哪个模型' }, mv.list.map((m) => h('div', { key: m.id, className: 'mrowx' + (m.id === mv.active ? ' on' : '') },
        h('button', { className: 'mpick', role: 'radio', 'aria-checked': m.id === mv.active, disabled: busy, onClick: () => use(m) }, h('span', { className: 'radio' + (m.id === mv.active ? ' on' : '') }),
          h('span', { className: 'rowt' }, h('b', null, m.label || (presetOf(mv, m.preset)?.label ?? '自定义').replace(/（.*）/, '')), h('small', null, [(m.models ?? [m.model]).join('、'), m.levels ? '思考：' + (THINK_L[m.thinking] ?? '默认') : '思考：不能调', m.hasKey ? '密钥 …' + m.keyTail : '没填密钥'].filter(Boolean).join(' · ')))),
        h('button', { className: 'link', onClick: () => setEdit(m) }, '改'),
        m.id !== mv.active ? h('button', { className: 'link bad', onClick: () => del(m) }, arm === m.id ? '确认删' : '删') : null))) : h(Card, null, h(Hint, null, '还没有模型。点右上角“+”加一个：选厂商，填上密钥就行。')),
      h(Btn, { kind: 'sec', onClick: () => setEdit({}) }, I('plus'), '添加模型'),
      h(CompactSet)))
}
// 长对话自动压缩：对话太长时把前面的总结成一小段，后面每轮少带很多字（省钱）。改了要重启内核（约 10 秒）
const COMPACTS = [['save', '省钱', '约 2.5 万字就压缩，每轮花费最少；很早以前聊的细节可能记不清'], ['balance', '平衡', '约 5 万字压缩（默认）'], ['full', '完整', '快到模型上限才压缩，记得最全，每轮最贵']]
function CompactSet() {
  const [cur, setCur] = useState(null), [busy, setBusy] = useState(false)
  useEffect(() => { api('GET', '/api/settings').then((j) => setCur(j.compact || 'balance')).catch(() => setCur('balance')) }, [])
  const pick = async (k) => { if (k === cur || busy) return; setBusy(true); try { await api('POST', '/api/settings', { compact: k }); setCur(k); restartKernel() } catch { setBusy(false) } }
  return h(Card, { title: '长对话自动压缩' }, h(Hint, null, '聊得越久，每轮要带给模型的字越多、越费钱。到一定长度就把前面的内容自动总结成一小段，最近的照原样留着。工作秘书和助理都适用。'),
    h('div', { className: 'list', role: 'radiogroup', 'aria-label': '长对话自动压缩' }, COMPACTS.map(([k, t, sub]) => h('button', { key: k, className: 'mpick', role: 'radio', 'aria-checked': cur === k, disabled: busy, onClick: () => pick(k) }, h('span', { className: 'radio' + (cur === k ? ' on' : '') }), h('span', { className: 'rowt' }, h('b', null, t), h('small', null, sub))))),
    busy ? h('p', { className: 'okmsg', role: 'status' }, I('loader-circle'), '换好了，内核重启中…') : null)
}
function ModelEdit({ mv, m, onDone, onCancel }) {
  const isNew = !m.id
  const [sel, setSel] = useState(m.preset ?? 'deepseek'), p = presetOf(mv, sel)
  const [url, setUrl] = useState(m.baseURL ?? p?.baseURL ?? ''), [model, setModel] = useState(m.model ?? p?.model ?? ''), [models, setModels] = useState(m.models?.length ? m.models : (m.model ? [m.model] : (p?.model ? [p.model] : []))), [key, setKey] = useState(''), [label, setLabel] = useState(m.label ?? ''), [thinking, setThinking] = useState(m.thinking ?? null), [format, setFormat] = useState(m.format ?? '')
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const pick = (id) => { const q = presetOf(mv, id); setSel(id); setUrl(q.baseURL); setModel(q.model); setModels(q.model ? [q.model] : []); setThinking(null); setErr('') }
  const toggleM = (x) => setModels(models.includes(x) ? models.filter((y) => y !== x) : [...models, x])
  const extra = model.split(/[,，\s]+/).map((x) => x.trim()).filter((x) => x && !(p?.models ?? []).includes(x)), allM = [...new Set([...(p?.models ? models.filter((x) => p.models.includes(x)) : []), ...extra])]
  const levels = p?.think === 'custom' ? (format ? (format === 'openai' ? ['low', 'medium', 'high'] : ['off', 'high']) : null) : p?.thinkByModel?.[model] ?? p?.think ?? null
  const save = async (use) => { setBusy(true); setErr(''); try { const r = await api('POST', '/api/models', { id: m.id, preset: sel, baseURL: url, model: allM[0] ?? model, models: allM, key, label, thinking: levels?.includes(thinking) ? thinking : null, format, use }); onDone(r.restart) } catch (e) { setErr(e.message); setBusy(false) } }
  return h('div', { className: 'page' }, h(Top, { title: isNew ? '添加模型' : '改模型', onBack: onCancel }),
    h('div', { className: 'body' }, h(Card, null,
      h('p', { className: 'sec' }, '厂商'),
      h('div', { className: 'presets', role: 'radiogroup', 'aria-label': '模型服务' }, mv.presets.map((x) => h('button', { key: x.id, role: 'radio', 'aria-checked': x.id === sel, className: 'preset', onClick: () => pick(x.id) }, x.label))),
      h(Field, { id: 'mu', label: '接口链接（OpenAI 兼容）', inputMode: 'url', value: url, onChange: (e) => setUrl(e.target.value) }),
      p?.urls ? h('div', { className: 'chips' }, p.urls.map((u) => h('button', { key: u, className: 'chip', onClick: () => setUrl(u) }, ({ cn: '中国', sgp: '新加坡', ams: '阿姆斯特丹' })[(/token-plan-(\w+)\./.exec(u) || [])[1]] ?? u))) : null,
      p?.models ? [h('p', { key: 'ml', className: 'sec' }, '开哪几个模型（可以多选，对话里随时换）'), h('div', { key: 'mc', className: 'chips' }, p.models.map((x) => h('button', { key: x, className: 'chip', 'aria-pressed': models.includes(x), onClick: () => toggleM(x) }, models.includes(x) ? I('check') : null, x)))] : null,
      h(Field, { id: 'mm', label: p?.models ? '其他模型名（可不填，几个用逗号隔开）' : '模型名（几个用逗号隔开）', value: p?.models && p.models.includes(model) ? '' : model, onChange: (e) => setModel(e.target.value) }),
      h(Field, { id: 'mk', label: '密钥', type: 'password', autoComplete: 'off', placeholder: m.hasKey ? '不改就留空（现在末 4 位 ' + m.keyTail + '）' : '粘贴密钥', value: key, onChange: (e) => setKey(e.target.value) }),
      h(Hint, null, p?.keyHint),
      p?.think === 'custom' ? [h('p', { key: 'fl', className: 'sec' }, '思考参数怎么传（看服务商文档；不知道就选“不调”）'), h('div', { key: 'fc', className: 'chips' }, [['', '不调'], ['openai', 'reasoning_effort'], ['deepseek', 'thinking.type（DeepSeek、豆包、MiMo）'], ['qwen', 'enable_thinking（千问、硅基）'], ['zai', '智谱 GLM']].map(([k, t]) => h('button', { key: k, className: 'chip', 'aria-pressed': format === k, onClick: () => { setFormat(k); setThinking(null) } }, t)))] : null,
      levels ? [h('p', { key: 'tl', className: 'sec' }, '思考等级'), h('div', { key: 'tc', className: 'chips' }, [h('button', { key: 'd', className: 'chip', 'aria-pressed': !thinking, onClick: () => setThinking(null) }, '默认'), ...levels.map((lv) => h('button', { key: lv, className: 'chip', 'aria-pressed': thinking === lv, onClick: () => setThinking(lv) }, THINK_L[lv] ?? lv))]),
        h(Hint, { key: 'th' }, levels.includes('off') ? '想得越深回答越慢、越费钱；日常聊天选“不思考”或“浅”就够。' : '这个模型总会思考，只能调深浅。')] : h(Hint, null, '这个模型的思考深度不能调。'),
      h(Field, { id: 'ml', label: '名字（可不填）', placeholder: '比如“写代码用的”', value: label, maxLength: 30, onChange: (e) => setLabel(e.target.value) }),
      h(Err, { msg: err }),
      h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: () => save(false) }, '保存'), h(Btn, { disabled: busy, onClick: () => save(true) }, busy ? '保存中…' : '保存并用它')))))
}
/** 能选的模型（所有服务里开了的模型），和每条线现在用哪个 */
let choicesCache = null
const loadChoices = () => api('GET', '/api/choices').then((j) => (choicesCache = j))
const choiceOf = (cv, key) => cv?.list.find((c) => c.key === key)
/** 这条线实际在用的：自己选了就用自己的，没选跟着默认 */
function laneNow(cv, lane) {
  const own = lane === 'default' ? null : cv?.[lane], d = cv?.default
  const key = own?.key ?? d?.key, c = choiceOf(cv, key)
  return { c, key, follow: lane !== 'default' && !own?.key, thinking: own?.key ? own.thinking : d?.thinking }
}
/** 选模型的底部面板：上面是模型列表（只写模型名；同名的才注明来自哪个服务），下面是思考深度。
 *  lane 给了就直接改那条线；不给就用 value / onPick（秘书编辑页里先选好再一起存） */
function ModelSheet({ lane, value, onPick, onClose, title }) {
  const [cv, setCv] = useState(choicesCache), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { loadChoices().then(setCv).catch((e) => setErr(e.message)) }, [])
  const now = lane ? laneNow(cv, lane) : { key: value?.key ?? null, thinking: value?.thinking ?? null, follow: !value?.key, c: choiceOf(cv, value?.key) }
  const [key, setKey] = useState(undefined), [th, setTh] = useState(undefined)
  const selKey = key === undefined ? (now.follow ? null : now.key) : key, selTh = th === undefined ? (now.follow ? null : now.thinking) : th
  const sel = choiceOf(cv, selKey ?? cv?.default?.key), levels = sel?.levels ?? []
  const dup = (c) => (cv?.list ?? []).filter((x) => x.label === c.label).length > 1
  const commit = async (k, t) => {
    setKey(k); setTh(t)
    if (!lane) return onPick?.({ key: k, thinking: t })
    setBusy(true); setErr('')
    try { const r = await api('POST', '/api/lane-model', { lane, key: k, thinking: t }); choicesCache = null; await loadChoices().then(setCv); if (r.restart) { setStore({ switching: Date.now() }); restartKernel() } } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const defLabel = choiceOf(cv, cv?.default?.key)?.label
  return onTop(h('div', { className: 'sheet msheet', role: 'dialog', 'aria-label': title ?? '模型' },
    h('div', { className: 'scrim', onClick: onClose }),
    h('div', { className: 'sheetbody' },
      h('div', { className: 'grab' }), h('h3', null, title ?? '模型'),
      !cv ? h(Hint, null, err || '读取中…') : [
        h('div', { key: 'l', className: 'mlist', role: 'radiogroup', 'aria-label': '用哪个模型' },
          lane !== 'default' ? h('button', { key: 'f', role: 'radio', 'aria-checked': selKey == null, className: 'mopt' + (selKey == null ? ' on' : ''), disabled: busy, onClick: () => commit(null, null) },
            h('span', { className: 'radio' + (selKey == null ? ' on' : '') }), h('span', { className: 'rowt' }, h('b', null, '跟设置里的默认'), h('small', null, defLabel ? '现在是 ' + defLabel : '设置 › 模型'))) : null,
          cv.list.map((c) => h('button', { key: c.key, role: 'radio', 'aria-checked': selKey === c.key, className: 'mopt' + (selKey === c.key ? ' on' : ''), disabled: busy, onClick: () => commit(c.key, c.levels.includes(selTh) ? selTh : null) },
            h('span', { className: 'radio' + (selKey === c.key ? ' on' : '') }), h('span', { className: 'rowt' }, h('b', null, c.label), dup(c) ? h('small', null, c.provider) : null)))),
        levels.length ? h('div', { key: 't', className: 'mthink' }, h('p', { className: 'sec' }, '思考深度'),
          h('div', { className: 'mseg', role: 'radiogroup', 'aria-label': '思考深度' }, [[null, '默认'], ...levels.map((lv) => [lv, THINK_L[lv] ?? lv])].map(([lv, t]) => h('button', { key: String(lv), role: 'radio', 'aria-checked': (selTh ?? null) === lv, className: (selTh ?? null) === lv ? 'on' : '', disabled: busy, onClick: () => commit(selKey, lv) }, t))),
          h('small', { className: 'mmhint' }, '想得越深越准，也越慢、越费钱。')) : null,
        h(Err, { key: 'e', msg: err }),
        h('button', { key: 'm', className: 'mmanage', onClick: () => { onClose(); navPush?.({ kind: 'model' }) } }, I('settings'), '管理模型', I('chevron-right'))])))
}
/** 对话页顶上：这条线在用的模型和思考深度，点开换（只有一个模型、又不能调思考时不显示） */
function ModelChip({ lane = 'work' }) {
  const [cv, setCv] = useState(choicesCache), [open, setOpen] = useState(false)
  useEffect(() => { loadChoices().then(setCv).catch(() => {}) }, [open])
  const n = laneNow(cv, lane)
  if (!n.c || (cv.list.length < 2 && !n.c.levels.length)) return null
  return h('span', { className: 'mchipwrap' },
    h('button', { className: 'mchip', onClick: () => setOpen(true), 'aria-haspopup': 'dialog', 'aria-label': '换模型，现在是 ' + n.c.label }, n.c.label, n.thinking ? h('i', null, THINK_L[n.thinking] ?? n.thinking) : null, I('chevron-down')),
    open ? h(ModelSheet, { lane, onClose: () => setOpen(false), title: lane === 'life' ? '她用的模型' : '这个秘书用的模型' }) : null)
}

// ── 设置页：电脑（连接码配对、从电脑找回、连着的电脑）
// ── 扫码：摄像头取画面，jsQR 认二维码（jsQR 用到时才从内核取，不打进界面包）。认到 yusho:pair?c=<码>&k=<电脑公钥> 就交出去
let jsQRP = null
const loadJsQR = () => (jsQRP ??= fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/asset/lib/jsqr.js' }) })
  .then((r) => r.text()).then((code) => { const m = { exports: {} }; new Function('module', 'exports', code)(m, m.exports); return m.exports }))
const parsePairQR = (t) => { const m = /^yusho:pair\?(.+)$/.exec(String(t || '').trim()); if (!m) return null; const q = new URLSearchParams(m[1]); const c = q.get('c'), k = q.get('k'); return /^\d{6}$/.test(c ?? '') && /^[0-9a-f]{64}$/.test(k ?? '') ? { code: c, pk: k } : null }
// 任何鱼Sho 码：连接器配对码、电脑版 / 网页版登录码、好友码、群码。从哪个入口扫都认，入口不对就自动转到对的那一页
const parseAnyQR = (t) => { const pr = parsePairQR(t); if (pr) return { pair: pr }; return parseFriendQR(t) }
function routeQR(x) {
  const push = window.__yuPush; if (!push || !x) return false
  if (x.pair) push({ kind: 'computers', code: x.pair.code, pk: x.pair.pk })
  else if (x.login) push({ kind: 'logincomputer', ...x.login })
  else if (x.group) push({ kind: 'groupjoin', ...x.group })
  else if (x.number) push({ kind: 'addfriend', number: x.number })
  else return false
  return true
}
let scanFlip = false
function Scanner({ onFound, onClose, parse = parsePairQR, hint0 = '对准电脑上鱼Sho 连接器的二维码', wrong = '这不是鱼Sho 的二维码，换一个试试' }) {
  const video = useRef(null), [err, setErr] = useState(''), [hint, setHint] = useState(hint0), [live, setLive] = useState(false)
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
          // 一帧正着认、一帧把颜色反过来再认：深色底的二维码（深夜版式）也认得出。jsQR 自带的反色会抛错，所以自己反
          const img = g.getImageData(0, 0, c.width, c.height), px = img.data
          if ((scanFlip = !scanFlip)) for (let i = 0; i < px.length; i += 4) { px[i] = 255 - px[i]; px[i + 1] = 255 - px[i + 1]; px[i + 2] = 255 - px[i + 2] }
          let r = null; try { r = jsQR(px, c.width, c.height, { inversionAttempts: 'dontInvert' }) } catch {}
          if (!r) return
          const p = parse(r.data)
          if (p) { stop = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); onFound(p); return }
          // 是鱼Sho 的码、只是不归这个入口（比如在“接入电脑”里扫了网页版的登录码）：关掉相机，转到对的那一页
          const any = parseAnyQR(r.data)
          if (any) { stop = true; clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); onClose?.(); setTimeout(() => routeQR(any), 0); return }
          setHint(wrong)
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
function ComputersPage({ pop, push, mode: startMode, code: code0, pk: pk0 }) {
  const { net } = useStore()
  const [mode, setMode] = useState(startMode || 'pair'), [code, setCode] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [arm, setArm] = useState(null), [scan, setScan] = useState(false), [help, setHelp] = useState(false), [copied, setCopied] = useState(false)
  const go = async (c = code, pk) => {
    setBusy(true); setErr('')
    try { const j = await api('POST', mode === 'restore' ? '/api/restore' : '/api/pair', { code: c, ...(pk ? { pk } : {}) }); if (j.restart) return restartKernel(); setCode(''); poll() } catch (e) {
      // 输的可能是电脑版 / 网页版的登录码：对得上就转去“登录电脑”
      if (mode !== 'restore' && !pk && /^\d{6}$/.test(c)) { try { await api('POST', '/api/login/check', { code: c }); setCode(''); setBusy(false); return push?.({ kind: 'logincomputer', code: c }) } catch {} }
      setErr(e.message)
    }
    setBusy(false)
  }
  useEffect(() => { if (code0) { setCode(code0); go(code0, pk0) } }, []) // 从别的扫码入口转过来的配对码：直接接上
  const forget = async (pk) => { if (arm !== pk) return setArm(pk); await api('DELETE', '/api/members', { pk }); setArm(null); poll() }
  const ms = net?.members ?? []
  return h('div', { className: 'page' }, h(Top, { title: mode === 'restore' ? '从电脑找回身份' : '接入电脑上的 Agent', onBack: pop }),
    h('div', { className: 'body' },
      // “连接”和“登录”是两回事：这里是把电脑上的 Agent 接到手机上派活；让电脑用你的鱼Sho号在“登录电脑”
      mode !== 'restore' ? h('div', { key: 'what', className: 'kindnote' }, h(Hint, null, '这是“连接”：把一台电脑上的 Codex、Claude Code、DSH 接到手机上，派活给它们。扫的是电脑上鱼Sho 连接器的配对码。'),
        h(Btn, { kind: 'link', small: true, onClick: () => push?.({ kind: 'logincomputer' }) }, '想让电脑版、网页版用你的鱼Sho号？去“登录电脑”', I('chevron-right'))) : null,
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
        h('p', { key: 'd', className: 'how' }, h('b', null, '用 DSH 网页版的：'), '装插件 @yusho/dsh-yusho-connect（dsh plugin --profile web add @yusho/dsh-yusho-connect），侧栏点“🐟 鱼Sho”。'),
        h(Hint, { key: 'e' }, '装好后电脑上会打开一个网页，上面有二维码；回到这里点“扫一扫”。')]),
      h(Btn, { kind: 'link', onClick: () => { setMode(mode === 'restore' ? 'pair' : 'restore'); setErr('') } }, mode === 'restore' ? '回到“接入电脑”' : '重装过或换了手机？从电脑找回原来的身份'),
      mode !== 'restore' && ms.length ? h('div', { className: 'list' }, h(Row, { icon: 'arrow-right-left', title: '直连传文件', sub: '同一个 Wi-Fi 直接传；不在一个网络也能远程直连，文件不经过服务器', onClick: () => push({ kind: 'lanfiles' }) })) : null,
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
const PERM = { ai: '问 AI（不能用工具，只拿文字回答）', storage: '存它自己的数据', speak: '朗读出声', card: '在副屏放一张小卡片', net: '访问这些网站' }
const permText = (m) => m.permissions.map((p) => (PERM[p] ?? p) + (p === 'net' && m.domains?.length ? '（' + m.domains.join('、') + '）' : '')).join('、') + (m.skills?.length ? '。用到技能：' + m.skills.join('、') : '')
// 小应用自带的界面组件（yu- 开头的类，<body class="yu-app"> 才生效，老的小应用不受影响）：颜色变量跟着 App 现在的皮肤和深浅色
const APPKIT_CSS = `:root{--yu-page:#F3F5FA;--yu-card:#fff;--yu-fill:#E9EEFB;--yu-line:rgba(30,42,120,.09);--yu-text:#121628;--yu-text-2:#4B5168;--yu-text-3:#62697F;--yu-brand:#3A58EE;--yu-on-brand:#fff;--yu-brand-soft:#E8EDFF;--yu-brand-ink:#1E2A78;--yu-ok:#15703C;--yu-ok-soft:#E3F4EA;--yu-warn:#A86400;--yu-warn-soft:#FFF3DC;--yu-bad:#B83232;--yu-bad-soft:#FCEBEA;--yu-font:-apple-system,"PingFang SC","HarmonyOS Sans SC","MiSans","Microsoft YaHei UI",sans-serif;--yu-r:18px;--yu-rb:14px;--yu-gap:12px}
[data-yu-theme=dark]{--yu-page:#0E1120;--yu-card:#181C2E;--yu-fill:#22273D;--yu-line:rgba(255,255,255,.08);--yu-text:#ECEEF6;--yu-text-2:#B4B9CC;--yu-text-3:#8D93A8;--yu-brand:#6F86FF;--yu-brand-soft:rgba(111,134,255,.16);--yu-brand-ink:#B8C4FF;--yu-ok:#6BD49C;--yu-ok-soft:rgba(60,190,120,.16);--yu-warn:#F2C46B;--yu-warn-soft:rgba(230,160,40,.16);--yu-bad:#FF8A80;--yu-bad-soft:rgba(240,90,80,.16)}
.yu-app{margin:0;min-height:100vh;background:var(--yu-page);color:var(--yu-text);font:16px/1.5 var(--yu-font);-webkit-tap-highlight-color:transparent;padding:0 16px calc(24px + env(safe-area-inset-bottom))}
.yu-app *{box-sizing:border-box}
.yu-top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;min-height:56px;margin:0 -16px 8px;padding:8px 16px;background:var(--yu-page)}
.yu-top h1,.yu-h1{margin:0;flex:1;font-size:22px;font-weight:700;line-height:1.3}
.yu-h2{margin:20px 4px 8px;font-size:15px;font-weight:600;color:var(--yu-text-2)}
.yu-sub{color:var(--yu-text-2);font-size:15px}.yu-meta{color:var(--yu-text-3);font-size:13px}
.yu-card{background:var(--yu-card);border-radius:var(--yu-r);padding:16px;margin:0 0 var(--yu-gap)}
.yu-list{background:var(--yu-card);border-radius:var(--yu-r);margin:0 0 var(--yu-gap);padding:0;list-style:none;overflow:hidden}
.yu-row{display:flex;align-items:center;gap:12px;width:100%;min-height:56px;padding:10px 16px;border:0;background:none;font:inherit;color:inherit;text-align:left;text-decoration:none}
.yu-row+.yu-row{border-top:1px solid var(--yu-line)}
button.yu-row:active,a.yu-row:active{background:var(--yu-fill)}
.yu-grow{flex:1;min-width:0}
.yu-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 20px;border:0;border-radius:var(--yu-rb);background:var(--yu-brand);color:var(--yu-on-brand);font:600 16px/1.2 var(--yu-font);cursor:pointer;transition:transform .15s,opacity .15s}
.yu-btn:active{transform:scale(.98)}.yu-btn[disabled]{opacity:.45;transform:none}
.yu-btn.sec{background:var(--yu-fill);color:var(--yu-brand)}.yu-btn.ghost{background:none;color:var(--yu-brand)}.yu-btn.danger{background:var(--yu-bad-soft);color:var(--yu-bad)}
.yu-btn.sm{min-height:36px;padding:0 14px;font-size:14px;border-radius:10px}.yu-btn.block{display:flex;width:100%}
.yu-btn:focus-visible,.yu-row:focus-visible,.yu-chip:focus-visible,.yu-tabs>button:focus-visible{outline:2px solid var(--yu-brand);outline-offset:2px}
.yu-field{display:grid;gap:6px;margin:0 0 var(--yu-gap)}
.yu-field>label,.yu-field>span{font-size:14px;color:var(--yu-text-2)}
.yu-field input,.yu-field textarea,.yu-field select,.yu-input{width:100%;min-height:48px;padding:12px 14px;border:0;border-radius:12px;background:var(--yu-fill);color:var(--yu-text);font:16px/1.4 var(--yu-font);outline:none}
.yu-field textarea{min-height:96px;resize:vertical}
.yu-field input:focus,.yu-field textarea:focus,.yu-field select:focus,.yu-input:focus{box-shadow:0 0 0 2px var(--yu-brand)}
.yu-tabs{display:flex;gap:4px;padding:4px;margin:0 0 var(--yu-gap);border-radius:14px;background:var(--yu-fill)}
.yu-tabs>button{flex:1;min-height:40px;border:0;border-radius:10px;background:none;color:var(--yu-text-2);font:600 15px/1.2 var(--yu-font)}
.yu-tabs>button.on,.yu-tabs>button[aria-selected=true]{background:var(--yu-card);color:var(--yu-text)}
.yu-chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 var(--yu-gap)}
.yu-chip{display:inline-flex;align-items:center;min-height:36px;padding:0 14px;border:0;border-radius:999px;background:var(--yu-fill);color:var(--yu-text-2);font:500 14px/1.2 var(--yu-font)}
.yu-chip.on,.yu-chip[aria-pressed=true]{background:var(--yu-brand-soft);color:var(--yu-brand-ink)}
.yu-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:var(--yu-gap);margin:0 0 var(--yu-gap)}
.yu-stat{background:var(--yu-card);border-radius:var(--yu-r);padding:14px 16px}
.yu-stat b{display:block;font-size:26px;line-height:1.2;font-weight:700;font-variant-numeric:tabular-nums}.yu-stat span{font-size:13px;color:var(--yu-text-3)}
.yu-badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;background:var(--yu-brand-soft);color:var(--yu-brand-ink)}
.yu-badge.ok{background:var(--yu-ok-soft);color:var(--yu-ok)}.yu-badge.warn{background:var(--yu-warn-soft);color:var(--yu-warn)}.yu-badge.bad{background:var(--yu-bad-soft);color:var(--yu-bad)}
.yu-empty{display:grid;justify-items:center;gap:12px;padding:48px 24px;text-align:center;color:var(--yu-text-2)}
.yu-progress{height:8px;border-radius:999px;background:var(--yu-fill);overflow:hidden}.yu-progress>i{display:block;height:100%;background:var(--yu-brand);border-radius:inherit}
.yu-toast{position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));transform:translateX(-50%);max-width:calc(100% - 48px);padding:12px 18px;border-radius:14px;background:var(--yu-text);color:var(--yu-page);font:15px/1.4 var(--yu-font);z-index:99;animation:yu-t .2s ease-out}
@keyframes yu-t{from{opacity:0;transform:translate(-50%,8px)}}
[data-yu-style=soft]{--yu-r:24px;--yu-rb:999px}
[data-yu-style=soft] .yu-app{background:linear-gradient(180deg,var(--yu-brand-soft),var(--yu-page) 320px) no-repeat,var(--yu-page)}
[data-yu-style=soft] .yu-top{background:transparent}
[data-yu-style=soft] .yu-card,[data-yu-style=soft] .yu-list,[data-yu-style=soft] .yu-stat{box-shadow:0 10px 28px -18px rgba(20,30,90,.45)}
[data-yu-style=vivid] .yu-top{margin-bottom:16px;padding:12px 16px 18px;background:var(--yu-brand);color:var(--yu-on-brand);border-radius:0 0 24px 24px}
[data-yu-style=vivid] .yu-top .yu-btn{background:rgba(255,255,255,.18);color:var(--yu-on-brand)}
[data-yu-style=vivid] .yu-h1,[data-yu-style=vivid] .yu-top h1{font-size:24px;font-weight:800}
[data-yu-style=vivid] .yu-h2,[data-yu-style=vivid] .yu-stat b{color:var(--yu-brand)}
@media (prefers-reduced-motion:reduce){.yu-app *,.yu-toast{transition:none!important;animation:none!important}}`
const APPKIT_VARS = { page: '--page', card: '--bg-2', fill: '--fill', line: '--line', text: '--text-1', 'text-2': '--text-2', 'text-3': '--text-3', brand: '--brand', 'on-brand': '--on-brand', 'brand-soft': '--brand-soft', 'brand-ink': '--brand-soft-ink', ok: '--ok', 'ok-soft': '--ok-soft', warn: '--need', 'warn-soft': '--need-soft', bad: '--danger', 'bad-soft': '--danger-soft' }
const appTheme = () => {
  const root = document.querySelector('.yu') || document.documentElement, cs = getComputedStyle(root), safe = (v) => (/^[#\w(),.%\s-]{1,80}$/.test(v) ? v : '')
  const vars = Object.entries(APPKIT_VARS).map(([k, t]) => { const v = safe(cs.getPropertyValue(t).trim()); return v ? '--yu-' + k + ':' + v : '' }).filter(Boolean).join(';')
  return { vars, dark: document.documentElement.dataset.theme === 'dark' || root.dataset?.theme === 'dark' }
}
const bridge = (t) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${APPKIT_CSS}:root{${t.vars};color-scheme:${t.dark ? 'dark' : 'light'}}</style><script>(()=>{let n=0;const w=new Map();addEventListener('message',(e)=>{const d=e.data;if(!d||d.__yu!==1||!w.has(d.n))return;const p=w.get(d.n);w.delete(d.n);d.error?p[1](new Error(d.error)):p[0](d.value)});const call=(op,a)=>new Promise((ok,no)=>{const i=++n;w.set(i,[ok,no]);parent.postMessage(Object.assign({__yu:1,n:i,op},a),'*')});document.documentElement.dataset.yuTheme=${t.dark ? "'dark'" : "'light'"};window.yusho={ai:(prompt,o)=>call('ai',{prompt:String(prompt),skill:o&&o.skill?String(o.skill):undefined}),storage:{get:(key)=>call('get',{key:String(key)}),set:(key,value)=>call('set',{key:String(key),value:value})},fetch:(url,o)=>{o=o||{};return call('fetch',{url:String(url),method:o.method?String(o.method):'GET',headers:o.headers?JSON.parse(JSON.stringify(o.headers)):undefined,body:o.body==null?undefined:String(o.body)})},speak:(text,lang)=>call('speak',{text:String(text),lang:String(lang||'')}),card:{set:(card)=>call('card',{card:card==null?null:JSON.parse(JSON.stringify(card))})},ui:{toast:(t,ms)=>{const el=document.createElement('div');el.className='yu-toast';el.setAttribute('role','status');el.textContent=String(t);(document.body||document.documentElement).appendChild(el);setTimeout(()=>el.remove(),ms||2200)}},theme:{dark:${t.dark}}}})()<\/script>`
function AppRunPage({ id, pop }) {
  const [meta, setMeta] = useState(null), [html, setHtml] = useState(null), [err, setErr] = useState('')
  const frame = useRef(null)
  const load = useCallback(async () => { try { const j = await api('GET', '/api/apps'); setMeta(j.apps.find((a) => a.id === id) ?? null); const r = await fetch(new URL('api/yusho', document.baseURI), { method: 'POST', body: JSON.stringify({ method: 'GET', path: '/api/apps/html?id=' + encodeURIComponent(id) }) }); if (!r.ok) { const j = await r.json().catch(() => ({})); return setErr(j.error || '打不开这个小应用') } setHtml(await r.text()) } catch (e) { setErr(e.message) } }, [id]) // 没有这个小应用（删了、链接过期）：说清楚，不把服务器回的原文显示出来
  useEffect(() => { load() }, [load])
  useEffect(() => {
    let busyAi = false
    const onMsg = async (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return // 只认这个 iframe
      const d = e.data; if (!d || d.__yu !== 1) return
      const reply = (x) => frame.current?.contentWindow?.postMessage({ __yu: 1, n: d.n, ...x }, '*')
      try {
        if (d.op === 'ai') { if (busyAi) return reply({ error: '上一个问题还没答完' }); busyAi = true; try { reply({ value: (await api('POST', '/api/apps/call', { id, op: 'ai', prompt: d.prompt, skill: d.skill })).text }) } finally { busyAi = false } }
        else if (d.op === 'get') reply({ value: (await api('POST', '/api/apps/call', { id, op: 'get', key: d.key })).value })
        else if (d.op === 'set') { await api('POST', '/api/apps/call', { id, op: 'set', key: d.key, value: d.value }); reply({ value: true }) }
        else if (d.op === 'card') { await api('POST', '/api/apps/call', { id, op: 'card', card: d.card }); reply({ value: true }) }
        else if (d.op === 'fetch') reply({ value: await api('POST', '/api/apps/call', { id, op: 'fetch', url: d.url, method: d.method, headers: d.headers, body: d.body }) })
        else if (d.op === 'speak') reply({ value: (await say(d.text, d.lang, id)).via }) // 权限由内核核对
        else reply({ error: '不支持' })
      } catch (x) { reply({ error: x.message }) }
    }
    addEventListener('message', onMsg); return () => { removeEventListener('message', onMsg); stopSay() } // 退出小应用：还在读的立刻停
  }, [id])
  const enable = async (on) => { await api('POST', '/api/apps/enable', { id, enabled: on }); load() }
  const pin = async () => { setErr(''); try { const j = await api('POST', '/api/apps/pin', { id, pinned: !meta.pinned }); setNote(meta.pinned ? '取消置顶了' : j.replaced ? '会话页左上角放满了，换下了：' + j.replaced : '置顶到会话页左上角了'); dispatchEvent(new Event('yusho-pins')); load() } catch (e) { setErr(e.message) } }
  const [docked, setDocked] = useState(false), [share, setShare] = useState(false), [note, setNote] = useState('')
  useEffect(() => { api('GET', '/api/apps/dock').then((j) => setDocked(j.dock?.id === id)).catch(() => {}) }, [id, meta?.enabled])
  const dock = async () => { setErr(''); try { const j = await api('POST', '/api/apps/dock', { id: docked ? null : id }); setDocked(j.dock?.id === id); setNote(j.dock ? '放到底栏中间了' : '从底栏拿下来了'); dispatchEvent(new Event('yusho-dock')) } catch (e) { setErr(e.message) } }
  return h('div', { className: 'page' }, h(Top, { title: meta?.title ?? '小应用', onBack: pop, right: meta ? h('span', { className: 'topbtns' }, h('button', { className: 'ib', onClick: () => setShare(true), 'aria-label': '分享给好友或群' }, I('forward')), meta.enabled ? h(MoreMenu, { items: [['layout-grid', docked ? '从底栏中间拿下来' : '放到底栏中间', dock], ['pin', meta.pinned ? '取消置顶' : '置顶到会话页左上角', pin]] }) : null) : null }),
    share ? h(AppShareSheet, { id, title: meta.title, onClose: () => setShare(false), onSent: (n) => { setShare(false); setNote('发给了 ' + n) } }) : null,
    note ? h('p', { className: 'okmsg', role: 'status' }, I('check'), note) : null,
    meta && !meta.enabled ? h('div', { className: 'trial' }, meta.from ? h('p', { className: 'trialfrom' }, I('forward'), (meta.from.name || '朋友') + ' 分享给你的。打开前先看看它要什么权限。') : null, h('p', null, h('b', null, '试用中'), meta.permissions.length ? ' · 它会用到：' + permText(meta) : ' · 它不需要任何权限'), h('div', { className: 'row2' }, h(Btn, { kind: 'sec', small: true, onClick: pop }, '先不用'), h(Btn, { small: true, onClick: () => enable(true) }, '启用'))) : null,
    h(Err, { msg: err }),
    html != null ? h('iframe', { ref: frame, className: 'appframe', title: meta?.title ?? '小应用', sandbox: 'allow-scripts allow-forms', srcDoc: bridge(appTheme()) + html }) : h(Hint, null, '读取中…'))
}
/** 分享小应用：发给一个好友或一个群（兴趣圈也是群），对方收到一张卡片，点开先试用 */
function AppShareSheet({ id, title, onClose, onSent }) {
  const { net } = useStore(), S = net?.social, [busy, setBusy] = useState(null), [err, setErr] = useState('')
  const go = async (kind, to, name) => { setBusy(to); setErr(''); try { await api('POST', '/api/apps/share', kind === 'group' ? { id, gid: to } : { id, pk: to }); poll(); onSent(name) } catch (e) { setErr(e.message); setBusy(null) } }
  return onTop(h('div', { className: 'sheet msheet', role: 'dialog', 'aria-label': '把小应用分享给谁' },
    h('div', { className: 'scrim', onClick: onClose }),
    h('div', { className: 'sheetbody' }, h('div', { className: 'grab' }), h('h3', null, '把「' + title + '」分享给谁'), h(Hint, null, '对方收到一张卡片，点开先试用；它要的权限由对方自己决定给不给。'), h(Err, { msg: err }),
      h('div', { className: 'list sendlist' },
        (S?.groups ?? []).filter((g) => !g.blocked).map((g) => h(Row, { key: g.gid, av: h(GroupAv, { g }), title: g.name, sub: busy === g.gid ? '正在发…' : g.circle ? '兴趣圈' : '群聊', onClick: () => !busy && go('group', g.gid, g.name) })),
        (S?.friends ?? []).filter((f) => !f.blocked).map((f) => h(Row, { key: f.pk, av: h(Av, { name: fname(f), sha: f.avatar }), title: fname(f), sub: busy === f.pk ? '正在发…' : '好友', onClick: () => !busy && go('friend', f.pk, fname(f)) }))))))
}
function AppsPage({ pop, push }) {
  const [apps, setApps] = useState(null), [arm, setArm] = useState(null)
  const load = () => api('GET', '/api/apps').then((j) => setApps(j.apps)).catch(() => setApps([]))
  useEffect(() => { load() }, [])
  const del = async (id) => { if (arm !== id) return setArm(id); await api('DELETE', '/api/apps', { id }); setArm(null); load() }
  const [err, setErr] = useState('')
  const pin = async (a) => { setErr(''); try { const j = await api('POST', '/api/apps/pin', { id: a.id, pinned: !a.pinned }); setErr(j.replaced ? '会话页左上角放满了，换下了：' + j.replaced : ''); dispatchEvent(new Event('yusho-pins')); load() } catch (e) { setErr(e.message) } }
  const pinned = (apps ?? []).filter((a) => a.enabled && a.pinned).length
  return h('div', { className: 'page' }, h(Top, { title: '小应用', onBack: pop }),
    h('div', { className: 'body' },
      h(Card, null, h(Hint, null, '对 Sho 酱说“做一个学日语的小应用”“做个记账本”，它会写好放在这里。先试一下，满意了再启用；小应用不能联网，也看不到你的对话和钥匙，只能用你同意的能力。'), h(Btn, { kind: 'sec', onClick: () => push({ kind: 'assistant' }) }, '去跟 Sho 酱说')),
      h(Err, { msg: err }),
      apps?.length ? h('div', { className: 'list' }, apps.map((a) => h(Row, { key: a.id, av: h(AppIc, { a }), title: a.title, sub: (a.enabled ? (a.pinned ? '已置顶' : '已启用') : '试用中') + (a.description ? ' · ' + a.description : '') + (UI_LANG === 'en' ? ' · v' + a.version : ' · 第 ' + a.version + ' 版'), onClick: () => push({ kind: 'app', id: a.id }),
        right: h('span', { className: 'rowacts' },
          a.enabled ? h('button', { className: 'link', onClick: (e) => { e.stopPropagation(); pin(a) } }, a.pinned ? '取消置顶' : '置顶') : null,
          h('button', { className: 'link' + (arm === a.id ? ' bad' : ''), onClick: (e) => { e.stopPropagation(); del(a.id) } }, arm === a.id ? '再点一次删除' : '删除')) }))) : apps ? h(Hint, null, '还没有小应用。') : null,
      apps?.length ? h(Hint, null, (UI_LANG === 'en' ? 'You can pin up to 3 enabled apps to the top-left of the Chats page (' + pinned + ' pinned now).' : '启用了的可以置顶到“会话”页左上角，最多 3 个（现在 ' + pinned + ' 个）。')) : null))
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
const FKIND = (name) => { const e = (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toLowerCase()
  return /^(png|jpe?g|gif|webp|bmp)$/.test(e) ? 'img' : e === 'md' || e === 'markdown' ? 'md' : e === 'html' || e === 'htm' ? 'html' : e === 'csv' || e === 'tsv' ? 'csv' : /^(pptx|docx|xlsx)$/.test(e) ? e
    : /^(txt|json|js|mjs|cjs|ts|py|css|ya?ml|log|xml|ini|toml|sh|java|kt|go|rs|c|cpp|h|sql|srt|vtt)$/.test(e) || !e ? 'text' : /^(ppt|doc|xls|pdf|key|pages|numbers|zip|rar|7z|mp4|mov|mp3|m4a|wav|apk)$/.test(e) ? 'other' : 'maybe' }
/** 简单的 CSV：带引号的字段、逗号或制表符 */
function parseCsv(t, tab) { const rows = []; let row = [], cur = '', q = false; const sep = tab ? '\t' : ','
  for (let k = 0; k < t.length && rows.length < 500; k++) { const c = t[k]
    if (q) { if (c === '"' && t[k + 1] === '"') { cur += '"'; k++ } else if (c === '"') q = false; else cur += c }
    else if (c === '"') q = true; else if (c === sep) { row.push(cur); cur = '' } else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = '' } else cur += c }
  if (cur || row.length) { row.push(cur); rows.push(row) } return rows }
const Table = ({ rows, head = true }) => h('div', { className: 'tblwrap' }, h('table', { className: 'tbl' }, h('tbody', null, rows.map((r, k) => h('tr', { key: k }, r.map((c, m) => h(k === 0 && head ? 'th' : 'td', { key: m }, c)))))))
function ZipImg({ p, e }) { const u = blobUrl('/api/file-zipimg?p=' + encodeURIComponent(p) + '&e=' + encodeURIComponent(e), 'z'); return u ? h('img', { src: u, alt: '', className: 'ofimg', loading: 'lazy' }) : h('span', { className: 'ofimg ph' }) }
/** 一页幻灯片，按原版式 */
function SlideCanvas({ p, sl }) {
  const W = sl.w, H = sl.h, pct = (v, t) => (v / t) * 100 + '%', cq = (emu) => (emu / W) * 100 + 'cqw', pt = (sz) => ((sz / 100) / (W / 12700)) * 100 + 'cqw'
  const bgImg = sl.bg?.img ? blobUrl('/api/file-zipimg?p=' + encodeURIComponent(p) + '&e=' + encodeURIComponent(sl.bg.img), 'z') : null
  return h('div', { className: 'pslide', style: { aspectRatio: W + ' / ' + H, background: sl.bg?.color ?? '#fff', backgroundImage: bgImg ? 'url(' + bgImg + ')' : undefined } },
    sl.items.map((it, k) => {
      const box = { left: pct(it.x, W), top: pct(it.y, H), width: pct(it.w, W), height: pct(it.h, H) }
      if (it.type === 'img') return h('div', { key: k, className: 'pimg', style: box }, h(ZipImg, { p, e: it.src }))
      if (it.type === 'table') return h('div', { key: k, className: 'ptbl', style: { ...box, height: 'auto', fontSize: pt(1200) } }, h('table', null, h('tbody', null, it.rows.map((r, m) => h('tr', { key: m }, r.map((c, q) => h(m ? 'td' : 'th', { key: q }, c)))))))
      return h('div', { key: k, className: 'ptext', style: { ...box, background: it.fill ?? undefined, border: it.line ? '1px solid ' + it.line : undefined, borderRadius: it.round === 'ellipse' ? '50%' : it.round ? '8%' : undefined, justifyContent: it.anchor === 'ctr' ? 'center' : it.anchor === 'b' ? 'flex-end' : 'flex-start', padding: cq(45720) + ' ' + cq(91440), color: it.color ?? '#1b2033', writingMode: it.vert ? 'vertical-rl' : undefined } },
        it.paras.map((q, m) => h('p', { key: m, style: { textAlign: { ctr: 'center', r: 'right', just: 'justify' }[q.algn] ?? 'left', marginLeft: cq(q.lvl * 342900), fontSize: pt(q.runs[0]?.sz ?? q.sz) } },
          q.bullet && q.runs.some((x) => x.t.trim()) ? h('span', { className: 'pbul' }, '•') : null,
          q.runs.length ? q.runs.map((x, n) => x.t === '\n' ? h('br', { key: n }) : h('span', { key: n, style: { fontSize: pt(x.sz), fontWeight: x.b ? 700 : undefined, fontStyle: x.i ? 'italic' : undefined, textDecoration: x.u ? 'underline' : undefined, color: x.color } }, x.t)) : '\u00a0')))
    }))
}
function SlidesView({ p, d }) {
  const [notes, setNotes] = useState(false), [plain, setPlain] = useState(false), laid = d.slides.some((x) => x.items?.length)
  return [h('div', { key: 'h', className: 'ofbar' }, h('small', null, '共 ' + d.slides.length + ' 页'), h('span', null, laid ? h('button', { className: 'link', onClick: () => setPlain(!plain) }, plain ? '按原版式看' : '只看文字') : null, d.slides.some((x) => x.notes) ? h('button', { className: 'link', onClick: () => setNotes(!notes) }, notes ? '收起备注' : '看演讲备注') : null)),
    ...d.slides.map((x, k) => laid && !plain ? h('figure', { key: k, className: 'pfig' }, h(SlideCanvas, { p, sl: x }), h('figcaption', null, k + 1), notes && x.notes ? h('p', { className: 'slidenote' }, x.notes) : null) : h('section', { key: k, className: 'slide' },
      h('span', { className: 'slideno' }, k + 1),
      x.title ? h('h3', null, x.title) : null,
      h('div', { className: 'slidebody' + (x.images.length ? ' withimg' : '') },
        x.paras.length ? h('ul', null, x.paras.map((q, m) => h('li', { key: m, style: { marginLeft: q.lvl * 16 } }, q.t))) : null,
        x.images.length ? h('div', { className: 'slideimgs' }, x.images.map((e) => h(ZipImg, { key: e, p, e }))) : null),
      notes && x.notes ? h('p', { className: 'slidenote' }, x.notes) : null))]
}
function DocView({ p, d }) {
  return h('article', { className: 'docview' }, d.blocks.map((b, k) => b.table ? h(Table, { key: k, rows: b.table })
    : h(b.h ? 'h' + Math.min(6, b.h + 1) : 'p', { key: k, className: b.list ? 'li' : undefined }, b.t, ...(b.images ?? []).map((e) => h(ZipImg, { key: e, p, e })))))
}
function SheetView({ d }) {
  const [k, setK] = useState(0), sh = d.sheets[k]
  return [d.sheets.length > 1 ? h('div', { key: 't', className: 'chips' }, d.sheets.map((x, m) => h('button', { key: m, className: 'chip', 'aria-pressed': k === m, onClick: () => setK(m) }, x.name))) : null,
    !sh?.rows.length ? h(Hint, { key: 'e' }, '这张表是空的。') : h(Table, { key: 's' + k, rows: sh.rows }), sh?.rows.length >= 300 ? h(Hint, { key: 'm' }, '只显示前 300 行。全部内容用别的 App 打开。') : null]
}
function FilePage({ p, name, pop, push }) {
  const [view, setView] = useState(null), [src, setSrc] = useState(false), kind = FKIND(name)
  useEffect(() => { (async () => {
    try {
      if (/^(pptx|docx|xlsx)$/.test(kind)) return setView({ office: await api('GET', '/api/file-preview?p=' + encodeURIComponent(p)) })
      if (kind === 'other') return setView({ other: true })
      const r = await fetch(new URL('api/yusho', document.baseURI), { method: 'POST', body: JSON.stringify({ method: 'GET', path: '/api/file?p=' + encodeURIComponent(p) }) })
      if (!r.ok) return setView({ err: '打不开这个文件' })
      if (kind === 'img') return setView({ img: URL.createObjectURL(await r.blob()) })
      const buf = new Uint8Array(await r.arrayBuffer()), head = buf.subarray(0, 4000)
      if (kind === 'maybe' && head.some((b) => b === 0)) return setView({ other: true }) // 二进制文件：不硬当文字显示（以前的“乱码”）
      setView({ text: new TextDecoder().decode(buf.subarray(0, 600000)) })
    } catch (e) { setView({ err: e.message }) }
  })() }, [p])
  const t = view?.text
  const body = !view ? h(Hint, null, '读取中…') : view.err ? h(Hint, null, view.err) : view.other ? h('div', { className: 'empty' }, I('file-text', 'big'), h('b', null, '这种文件在鱼Sho 里看不了'), h(Hint, null, '点上面的“用别的 App 打开”，交给手机上能打开它的 App。'))
    : view.img ? h('img', { src: view.img, alt: name, className: 'fullimg' })
    : view.office ? (view.office.kind === 'pptx' ? h(SlidesView, { p, d: view.office }) : view.office.kind === 'docx' ? h(DocView, { p, d: view.office }) : h(SheetView, { d: view.office }))
    : kind === 'md' && !src ? h(Card, null, h(Md, { text: t }))
    : kind === 'html' && !src ? h('iframe', { className: 'htmlview', sandbox: '', srcDoc: t, title: name, referrerPolicy: 'no-referrer' })
    : kind === 'csv' && !src ? h(Table, { rows: parseCsv(t, /\.tsv$/i.test(name)) })
    : h('pre', { className: 'textview' }, t)
  return h('div', { className: 'page' }, h(Top, { title: name, onBack: pop, right: /^(md|html|csv)$/.test(kind) && view?.text != null ? h('button', { className: 'link', onClick: () => setSrc(!src) }, src ? '预览' : '源码') : null }),
    h('div', { className: 'body' },
      h('div', { className: 'filebtns' }, IN_APP() ? h(Btn, { kind: view?.other ? 'pri' : 'sec', small: true, onClick: () => shareFile(p, 'open') }, '用别的 App 打开') : null, h(Btn, { kind: 'sec', small: true, onClick: () => shareFile(p, 'share') }, '分享'), h(Btn, { kind: 'sec', small: true, onClick: () => shareFile(p, 'save') }, '存到“下载”'), (store.net?.members ?? []).length ? h(Btn, { kind: 'sec', small: true, onClick: () => push({ kind: 'lanfiles', send: p }) }, '发到电脑') : null),
      kind === 'html' && !src && t != null ? h(Hint, null, '网页预览：为了安全，不运行里面的脚本，也不加载外面的东西。') : null,
      body))
}

// ── 设置页：声音（助理说话、打电话、朗读用哪家的声音）
// 助理页里摸摸、戳戳、摇晃时她说的话要不要念出来（默认关：在外面突然出声会尴尬）。用的就是这里选的声音
const ROOM_VOICE_K = 'yu-room-voice', roomVoiceOn = () => localStorage.getItem(ROOM_VOICE_K) === '1'
function CallBgToggle() {
  const [on, setOn] = useState(callBgOn())
  return h(Toggle, { icon: 'image', label: '打电话的背景跟助理页一样', sub: on ? '用助理页的背景，下面加一层渐暗，字和按钮看得清' : '关着：用深蓝色的背景', on, onChange: (v) => { localStorage.setItem(CALL_BG_K, v ? '1' : '0'); setOn(v) } })
}
function CallDialToggle() {
  const [on, setOn] = useState(callDialOn())
  return h(Toggle, { icon: 'phone', label: '打电话时的接通动画', sub: on ? '先“正在呼叫”一两秒再接通（这段时间在后台预热，不耽误回答）' : '关着：一点就直接开始听', on, onChange: (v) => { localStorage.setItem(CALL_DIAL_K, v ? '1' : '0'); setOn(v) } })
}
function RoomVoiceToggle() {
  const [on, setOn] = useState(roomVoiceOn())
  return h(Toggle, { icon: 'volume-2', label: '助理页互动时出声', sub: on ? '摸摸、戳戳、摇晃时她说的话会念出来' : '关着：只显示文字气泡（在外面不会突然出声）', on, onChange: (v) => { localStorage.setItem(ROOM_VOICE_K, v ? '1' : '0'); setOn(v) } })
}
// 实时语音通话：打开后打电话直接用实时语音模型（边听边说、开口就能打断）；要自己的密钥
function RtCard() {
  const [c, setC] = useState(null), [key, setKey] = useState(''), [ws, setWs] = useState(null), [url, setUrl] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const load = () => api('GET', '/api/rt').then(setC).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  if (!c) return null
  const p = c.providers.find((x) => x.id === c.provider) ?? c.providers[0]
  const save = async (extra = {}) => { setBusy(true); setErr(''); setMsg(''); try { const j = await api('POST', '/api/rt', { provider: c.provider, voice: c.voice, ...(key ? { key } : {}), ...(ws != null ? { workspace: ws } : {}), ...(url != null ? { url } : {}), ...extra }); setKey(''); setWs(null); setUrl(null); await load(); setMsg(j.on ? '好了：下次打电话就用实时语音' : '保存了') } catch (e) { setErr(e.message) } setBusy(false) }
  return h(Card, { title: '实时语音通话' },
    h(Hint, null, '打开后，打电话时她边听边说，你一开口她就停下来听你说，比“听完再回答”快很多。用的是实时语音模型，要你自己的密钥（按通话时长计费）。实时通话里她没有工具，查资料、派活还是在聊天里做。'),
    h('div', { className: 'list' }, h(Toggle, { icon: 'audio-lines', label: '打电话用实时语音', sub: c.on ? (c.ready ? '开着' : '开着，但还没填好') : '关着：用原来的方式', on: c.on, onChange: (v) => save({ on: v }) })),
    h('div', { className: 'mseg pseg', role: 'radiogroup', 'aria-label': '实时语音服务' }, c.providers.map((x) => h('button', { key: x.id, role: 'radio', 'aria-checked': x.id === c.provider, className: x.id === c.provider ? 'on' : '', onClick: () => setC({ ...c, provider: x.id, voice: x.voices[0]?.[0] ?? c.voice }) }, x.id === 'qwen' ? '阿里百炼' : '自定义'))),
    h(Field, { id: 'rtk', label: '密钥', type: 'password', autoComplete: 'off', placeholder: p.hasKey ? (p.keyFromVoice ? '用“声音”里百炼的密钥（末 4 位 ' + p.keyTail + '）' : '不改就留空（末 4 位 ' + p.keyTail + '）') : '粘贴密钥', value: key, onChange: (e) => setKey(e.target.value) }), h(Hint, null, p.keyHint),
    p.workspaceHint ? [h(Field, { key: 'w', id: 'rtw', label: '工作空间 ID（可不填）', autoComplete: 'off', placeholder: '例如 ws-xxxx', value: ws ?? c.workspace ?? '', onChange: (e) => setWs(e.target.value) }), h(Hint, { key: 'wh' }, p.workspaceHint)] : null,
    c.provider === 'custom' ? h(Field, { id: 'rtu', label: '地址', type: 'url', autoComplete: 'off', placeholder: 'wss://…/realtime?model=…', value: url ?? c.url ?? '', onChange: (e) => setUrl(e.target.value) }) : null,
    p.voices.length ? h('div', { className: 'chips', role: 'radiogroup', 'aria-label': '实时语音音色' }, p.voices.map(([id, n]) => h('button', { key: id, className: 'chip', 'aria-pressed': c.voice === id, onClick: () => setC({ ...c, voice: id }) }, n))) : h(Field, { id: 'rtv', label: '音色', autoComplete: 'off', value: c.voice ?? '', onChange: (e) => setC({ ...c, voice: e.target.value }) }),
    h(Err, { msg: err }), msg ? h('p', { className: 'okmsg', role: 'status' }, I('audio-lines'), msg) : null,
    h('div', { className: 'row2' }, h(Btn, { disabled: busy, onClick: () => save() }, busy ? '稍等…' : '保存')))
}
// 设置 › 语言：选中文或 English。选了另一种要重开 App（界面、助理说话、写日记都会换过去）
/** 不翻译的文字：语言的名字一律用它自己的写法（中文 / English），不然看不懂英文的人找不到中文 */
const Raw = ({ t }) => t
function LangPage({ pop }) {
  const [pick, setPick] = useState(UI_LANG)
  return h('div', { className: 'page' }, h(Top, { title: '语言 Language', onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'list', role: 'radiogroup', 'aria-label': '语言 Language' }, [['zh', '中文', '简体中文'], ['en', 'English', 'English']].map(([k, l, s2]) => h('button', { key: k, className: 'mpick', role: 'radio', 'aria-checked': pick === k, onClick: () => setPick(k) }, h('span', { className: 'radio' + (pick === k ? ' on' : '') }), h('span', { className: 'rowt' }, h('b', null, h(Raw, { t: l })), h('small', null, h(Raw, { t: s2 })))))),
      h(Hint, null, '换语言后 App 会重新打开：界面、助理说话、写日记都会用新的语言。Switching restarts the app.'),
      h(Btn, { disabled: pick === UI_LANG, onClick: () => setLang(pick) }, h(Raw, { t: pick === UI_LANG ? (UI_LANG === 'en' ? 'Current language' : '正在用这个') : pick === 'en' ? '换成 English，重开 App' : 'Switch to 中文 and reopen' }))))
}
function VoicePage({ pop }) {
  const [v, setV] = useState(null), [sel, setSel] = useState(null), [voice, setVoice] = useState(null), [key, setKey] = useState(''), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const [list, setList] = useState(null), [q, setQ] = useState(''), [grp, setGrp] = useState('中文'), [trying, setTrying] = useState(null), [url, setUrl] = useState(null)
  useEffect(() => { if (!sel) return; setList(null); api('GET', '/api/voice/list?provider=' + sel).then((j) => setList(j.voices)).catch(() => setList([])) }, [sel, v?.providers?.find((x) => x.id === sel)?.hasKey])
  const tryOne = async (id) => { setTrying(id); try { if (sel === 'local') { location.href = 'shoal://speak?lang=zh-CN&sid=' + id + '&text=' + encodeURIComponent('你好呀，我是你的助理，今天想聊点什么？'); setTimeout(() => setTrying(null), 2500); return } const j = await api('POST', '/api/tts', { text: '你好呀，我是你的助理，今天想聊点什么？', provider: sel, voice: id }); if (j.cloudErr) setErr(j.cloudErr); if (!player) player = new Audio(); player.pause(); player.src = 'data:' + (j.type || 'audio/mpeg') + ';base64,' + j.mp3; await player.play().catch(() => { if (IN_APP() && j.file) location.href = 'shoal://play-audio?p=' + encodeURIComponent(j.file) }) } catch (e) { setErr(e.message) } setTrying(null) }
  const load = () => api('GET', '/api/voice').then((j) => { setV(j); setSel(j.current.provider); setVoice(j.current.voice) }).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  if (!v) return h('div', { className: 'page' }, h(Top, { title: '声音', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, err || '读取中…')))
  const p = v.providers.find((x) => x.id === sel)
  const pick = (id) => { setSel(id); setVoice(v.providers.find((x) => x.id === id).voices[0][0]); setKey(''); setUrl(null); setErr(''); setMsg('') }
  const urlNow = url ?? p?.base ?? p?.baseDefault ?? ''
  const save = async (thenTry) => { setBusy(true); setErr(''); setMsg(''); try { await api('POST', '/api/voice', { provider: sel, voice, key, ...(p?.baseDefault ? { url: urlNow } : {}) }); roomAudio.clear(); setKey(''); setUrl(null); await load(); if (thenTry) { const r = await say('你好呀，我是你的助理。以后就用这个声音和你说话。', 'zh-CN'); setMsg(r.via === 'system' ? '没连上，用了手机自带的声音：' + (r.why ?? '') : '这就是现在的声音。') } else setMsg('存好了') } catch (e) { setErr(e.message) } setBusy(false) }
  return h('div', { className: 'page' }, h(Top, { title: '声音', onBack: pop }),
    h('div', { className: 'body' },
      h(Hint, null, '助理说话、打电话、朗读都用这里选的声音。云端声音更像真人，要用你自己的密钥（按字数计费）；连不上时自动退回免费的在线声音，再不行才用手机自带的。'),
      h('div', { className: 'list' }, h(RoomVoiceToggle), h(CallDialToggle), IS_PC ? null : h(CallBgToggle)), // 电脑版的 Sho 酱页没有房间背景，这一项没意义
      h(RtCard),
      h('div', { className: 'list', role: 'radiogroup', 'aria-label': '声音服务' }, v.providers.filter((x) => !(IS_PC && x.offline) /* 离线声音只在手机上有 */).map((x) => h('button', { key: x.id, className: 'mpick', role: 'radio', 'aria-checked': x.id === sel, onClick: () => pick(x.id) }, h('span', { className: 'radio' + (x.id === sel ? ' on' : '') }), h('span', { className: 'rowt' }, h('b', null, x.label), h('small', null, x.needKey ? (x.hasKey ? '已填密钥 …' + x.keyTail : '要填密钥') : '免费，不用密钥'))))),
      p ? h(Card, { title: '音色' + (list ? '（' + list.length + ' 个）' : '') },
        p.needKey && !p.hasKey ? h(Hint, null, '先填密钥保存，就能看到这家的全部音色。') : null,
        p.offline ? h(LocalTtsCard, null) : null,
        list && new Set(list.map((x) => x.group)).size > 8 ? h('label', { className: 'field vgrp' }, h('span', null, '语言'), h('select', { className: 'in', value: grp, onChange: (e) => setGrp(e.target.value) }, [...new Set(list.map((x) => x.group))].map((g) => h('option', { key: g, value: g }, langName(g)))))
          : list && new Set(list.map((x) => x.group)).size > 1 ? h('div', { className: 'chips' }, [...new Set(list.map((x) => x.group))].map((g) => h('button', { key: g, className: 'chip', 'aria-pressed': grp === g, onClick: () => setGrp(g) }, g))) : null,
        list && list.length > 12 ? h('div', { className: 'search' }, I('search'), h('input', { className: 'in', type: 'search', value: q, placeholder: '搜音色名字', onChange: (e) => setQ(e.target.value), 'aria-label': '搜音色' })) : null,
        !list ? h(Hint, null, '读取音色…') : h('div', { className: 'vlist', role: 'radiogroup', 'aria-label': '音色' }, list.filter((x) => (q ? (x.name + x.id).toLowerCase().includes(q.toLowerCase()) : x.group === grp || new Set(list.map((y) => y.group)).size === 1)).slice(0, 200).map((x) => h('div', { key: x.id, className: 'vrow' + (x.id === voice ? ' on' : '') },
          h('button', { className: 'vpick', role: 'radio', 'aria-checked': x.id === voice, onClick: () => setVoice(x.id) }, h('span', { className: 'radio' + (x.id === voice ? ' on' : '') }), h('span', null, x.name)),
          h('button', { className: 'ib', disabled: !!trying || (p.needKey && !p.hasKey), onClick: () => tryOne(x.id), 'aria-label': '试听 ' + x.name }, I(trying === x.id ? 'loader-circle' : 'volume-2'))))),
        p.needKey ? [h(Field, { key: 'k', id: 'vk', label: '密钥', type: 'password', autoComplete: 'off', placeholder: p.hasKey ? '不改就留空（末 4 位 ' + p.keyTail + '）' : '粘贴密钥', value: key, onChange: (e) => setKey(e.target.value) }), h(Hint, { key: 'h' }, p.keyHint), p.keyUrl ? h('button', { key: 'u', className: 'link', onClick: () => openUrl(p.keyUrl) }, I('link'), '去 BreezeBlue 申请密钥') : null,
          p.baseDefault ? h(Field, { key: 'url', id: 'vurl', label: '接口地址', type: 'url', autoComplete: 'off', placeholder: p.baseDefault, value: urlNow, onChange: (e) => setUrl(e.target.value) }) : null,
          p.baseDefault ? h(Hint, { key: 'uh' }, urlNow && urlNow.replace(/\/+$/, '') !== p.baseDefault ? '用的是你改过的地址。' : '这是默认地址。同一家有好几套（比如 MiniMax 的 Token Plan 和按量计费是两条链接），用哪套的密钥就填哪套的地址。') : null,
          p.baseDefault && urlNow && urlNow.replace(/\/+$/, '') !== p.baseDefault ? h('button', { key: 'ur', className: 'link', onClick: () => setUrl(p.baseDefault) }, I('rotate-ccw'), '恢复默认地址') : null] : null,
        h(Err, { msg: err }), msg ? h('p', { className: 'okmsg', role: 'status' }, I('volume-2'), msg) : null,
        h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: () => save(false) }, '保存'), h(Btn, { disabled: busy, onClick: () => save(true) }, busy ? '稍等…' : '保存并试听'))) : null))
}

// ── 一条回答的过程：默认收起；没有记下步骤的旧记录退回原来的“用了：…”
/** 回答下面一行灰色小图标：朗读、复制（第三版：操作收成一行，不各占一行） */
// 朗读：一句一句读（先合成第一句马上出声）；同一时间只读一条；再点一下停；离开这一页也停
let speakingKey = null, ttsWarmed = false
function AnsActs({ text }) {
  const [ok, setOk] = useState(false), [st, setSt] = useState('idle'), me = useRef(Math.random())
  const plain = String(text).replace(/\[贴纸[:：][^\]]+\]/g, '').replace(/```dsh-ui[\s\S]*?```/g, '').trim()
  useEffect(() => {
    if (!ttsWarmed) { ttsWarmed = true; api('POST', '/api/tts/warm').catch(() => {}) } // 先把朗读服务的连接热好，第一次点不用等握手
    const f = (e) => { if (e.detail !== me.current) setSt('idle') }; addEventListener('yu-speak', f)
    return () => { removeEventListener('yu-speak', f); if (speakingKey === me.current) { speakingKey = null; stopSay() } }
  }, [])
  const toggle = async () => {
    if (st !== 'idle') { speakingKey = null; stopSay(); setSt('idle'); return }
    stopSay(); speakingKey = me.current; dispatchEvent(new CustomEvent('yu-speak', { detail: me.current })); setSt('loading')
    try { const r = await sayLong(plain); if (speakingKey !== me.current) return; if (r.via === 'skipped') { setSt('idle'); return } setSt('playing'); await r.done }
    catch (e) { if (speakingKey === me.current) alert(e.message) }
    if (speakingKey === me.current) { speakingKey = null; setSt('idle') }
  }
  return h('div', { className: 'ansacts' },
    h('button', { className: 'speakbtn' + (st !== 'idle' ? ' ' + st : ''), onClick: toggle, 'aria-label': st === 'idle' ? '朗读这段回答' : '停止朗读', 'aria-pressed': st !== 'idle' },
      st === 'playing' ? h('span', { className: 'sbars', 'aria-hidden': true }, h('i'), h('i'), h('i'), h('i')) : st === 'loading' ? I('loader-circle') : I('volume-2')),
    h('button', { className: 'speakbtn', onClick: async () => { if (await copyText(plain)) { setOk(true); setTimeout(() => setOk(false), 1500) } }, 'aria-label': ok ? '已复制' : '复制这段回答' }, I(ok ? 'check' : 'file-text')))
}
function Steps({ it }) {
  const [open, setOpen] = useState(false), st = it.steps ?? []
  if (!st.length) return it.tools?.length ? h('small', { className: 'tools' }, '用了：' + it.tools.map((t) => TOOLN[t] ?? t).join('、')) : null
  const thinks = st.filter((x) => x.k === 'think').length, tools = st.filter((x) => x.k === 'tool')
  const EN = UI_LANG === 'en', sum = [thinks ? (EN ? 'Thought ' + thinks + (thinks > 1 ? ' times' : ' time') : '想了 ' + thinks + ' 段') : '', tools.length ? (EN ? 'Used ' + tools.length + (tools.length > 1 ? ' tools' : ' tool') : '用了 ' + tools.length + ' 个工具') : '', it.ms > 1500 ? (it.ms / 1000).toFixed(it.ms < 10000 ? 1 : 0) + ' 秒' : ''].filter(Boolean).join(' · ')
  return h('div', { className: 'steps' + (open ? ' open' : '') },
    h('button', { className: 'stepsum', 'aria-expanded': open, onClick: () => setOpen(!open) }, I('sparkles'), h('span', null, sum), I('chevron-down')),
    open ? h('ol', { className: 'steplist' }, st.map((x, i) => x.k === 'think'
      ? h('li', { key: i, className: 'think' }, h('span', { className: 'sdot' }), h('p', null, x.text))
      : h('li', { key: i, className: 'tool' + (x.ok === false ? ' bad' : '') }, h('span', { className: 'sdot' }, x.ok === false ? I('x') : I('check')), h('span', null, h('b', null, TOOLN[x.name] ?? x.name), x.args ? h('small', null, x.args) : null)))) : null)
}

// ── 设置页：内核状态
function AboutPage({ pop }) {
  const { status, net } = useStore()
  const rows = status ? [['Node', status.node + (status.mobile ? '（手机版 ' + status.mobile + '）' : '')], ['平台', status.platform], ['内核', status.bootErr ? '启动失败：' + status.bootErr : status.bootMs ? '就绪，用了 ' + (status.bootMs / 1000).toFixed(1) + ' 秒' : '准备中'], ['内存', status.rssMB + ' MB（JS 堆 ' + status.heapMB + ' MB）'], ['模型', status.model ?? '还没设置'], ['已运行', status.uptimeS + ' 秒'], ['中继', net?.online ? '连着' : '没连上']] : []
  const [tts, setTts] = useState(''), [busy, setBusy] = useState(false)
  const tryTts = async (text, lang, name) => { setBusy(true); setTts('正在读' + name + '…'); try { const r = await say(text, lang); setTts(r.via === 'online' ? name + '：用在线朗读读的（网页播放器）。' : r.via === 'native' ? name + '：用在线朗读读的（' + r.why + '）。' : name + '：在线朗读没成（' + r.why + '），交给了手机的系统语音引擎。没声音的话，在手机设置里搜“文字转语音”，给引擎装' + name + '语音包。') } catch (e) { setTts('没成：' + e.message) } setBusy(false) }
  return h('div', { className: 'page' }, h(Top, { title: '内核状态', onBack: pop }), h('div', { className: 'body' }, h(Card, null, h('dl', { className: 'kv' }, rows.map(([k, v]) => [h('dt', { key: k }, k), h('dd', { key: k + 'v' }, v)])))))
}

// ── 副屏（左侧栏）：放小应用和卡片。卡片先有三张：Sho 酱、今天（接下来的定时）、工作
// ── 小应用文件夹（记在这部手机上）：[{ id, name, apps: [小应用 id] }]
const FOLD_K = 'yu-folders'
const readFolders = () => { try { const x = JSON.parse(localStorage.getItem(FOLD_K) || '[]'); return Array.isArray(x) ? x : [] } catch { return [] } }
const writeFolders = (x) => { localStorage.setItem(FOLD_K, JSON.stringify(x.filter((f2) => f2.apps.length >= 2))); setStore({ foldRev: Date.now() }) } // 只剩一个的文件夹自动拆散
// ── 小应用排序（记在这部手机上）：[文件夹 id / 小应用 id]，没记过的排在后面
const ORD_K = 'yu-apporder'
const readOrd = () => { try { const x = JSON.parse(localStorage.getItem(ORD_K) || '[]'); return Array.isArray(x) ? x : [] } catch { return [] } }
let gridDragging = false // 拖动小应用时，负一屏不响应“往左划收起”
/** 负一屏的小应用：像手机桌面一样。
 *  长按：出菜单（手指不松，滑到某一项上松开就选）；长按后直接拖：进入整理模式。
 *  整理模式：图标轻轻晃，按住就能拖；拖到别的位置就挪过去，拖到另一个小应用 / 文件夹上停一下就合进去；点“完成”退出 */
function AppGrid({ apps, openApp, extra }) {
  useStore()
  const [menu, setMenu] = useState(null), [openF, setOpenF] = useState(null), [pick, setPick] = useState(null), [rename, setRename] = useState(null)
  const [edit, setEdit] = useState(false), [fEdit, setFEdit] = useState(false), [drag, setDrag] = useState(null), [ord, setOrd] = useState(readOrd)
  const byId = new Map(apps.map((a) => [a.id, a]))
  const folders = readFolders().map((f2) => ({ ...f2, apps: f2.apps.filter((id) => byId.has(id)) })).filter((f2) => f2.apps.length >= 1)
  const inFolder = new Set(folders.flatMap((f2) => f2.apps))
  const loose = apps.filter((a) => !inFolder.has(a.id))
  const save = (fs2) => writeFolders(fs2)
  const addTo = (fid, appId) => save(folders.map((f2) => (f2.id === fid ? { ...f2, apps: [...new Set([...f2.apps, appId])] } : { ...f2, apps: f2.apps.filter((x) => x !== appId) })))
  const newWith = (a1, a2) => { const id = 'f' + Date.now().toString(36); save([...folders.map((f2) => ({ ...f2, apps: f2.apps.filter((x) => x !== a1 && x !== a2) })), { id, name: '文件夹', apps: [a1, a2] }]); return id }
  const takeOut = (fid, appId) => save(folders.map((f2) => (f2.id === fid ? { ...f2, apps: f2.apps.filter((x) => x !== appId) } : f2)))
  const appMenu = (a, fid) => fid ? [['打开', () => openApp(a)], ['移出文件夹', () => takeOut(fid, a.id)]]
    : [['打开', () => openApp(a)], ['整理小应用（拖动换位置）', () => setEdit(true)], ...folders.map((f2) => ['放进「' + f2.name + '」', () => addTo(f2.id, a.id)]), loose.length > 1 ? ['和别的小应用合成文件夹…', () => setPick(a)] : null]
  // 当前顺序：文件夹和散着的小应用一起排
  const items = [...folders.map((f2) => ({ k: f2.id, f: f2 })), ...loose.map((a) => ({ k: a.id, a }))]
  const rank = (k, i) => { const j = ord.indexOf(k); return j < 0 ? 1e6 + i : j }
  items.forEach((it, i) => { it.r = rank(it.k, i) }); items.sort((x, y) => x.r - y.r)
  const keys = items.map((x) => x.k)

  // 换位置时的动画（FLIP）：记下每格的旧位置，重排后从旧位置滑到新位置
  const gridRef = useRef(null), rects = useRef(new Map())
  const snap = () => { rects.current = new Map([...(gridRef.current?.querySelectorAll('[data-gk]') ?? [])].map((el) => [el.dataset.gk, el.getBoundingClientRect()])) }
  useEffect(() => {
    if (!rects.current.size) return
    for (const el of gridRef.current?.querySelectorAll('[data-gk]') ?? []) {
      const a = rects.current.get(el.dataset.gk); if (!a) continue
      const b = el.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top
      if (!dx && !dy) continue
      el.style.transition = 'none'; el.style.transform = `translate(${dx}px, ${dy}px)`
      requestAnimationFrame(() => { el.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)'; el.style.transform = '' })
    }
    rects.current = new Map()
  }, [keys.join()])

  // 按住、拖动
  const noClick = useRef(0)
  const g = useRef(null) // { k, x0, y0, t, armed, dragging, off, mergeK, mergeT }
  const noScroll = (e) => { if (g.current?.armed || g.current?.dragging) e.preventDefault() }
  useEffect(() => { addEventListener('touchmove', noScroll, { passive: false }); return () => removeEventListener('touchmove', noScroll) }, [])
  const startDrag = (e) => {
    const s = g.current, el = gridRef.current?.querySelector(`[data-gk="${s.k}"]`); if (!el) return
    const r = el.getBoundingClientRect(); s.dragging = true; gridDragging = true; setMenu(null); setEdit(true)
    s.off = [s.x0 - r.left, s.y0 - r.top]; setDrag({ k: s.k, x: e.clientX, y: e.clientY, w: r.width, off: s.off, merge: null })
  }
  const onDown = (e, it) => {
    if (e.button > 0) return
    clearTimeout(g.current?.t)
    g.current = { k: it.k, x0: e.clientX, y0: e.clientY, armed: false, dragging: false }
    if (!edit) g.current.t = setTimeout(() => { if (!g.current) return; g.current.armed = true; navigator.vibrate?.(15); lpAnchor = { x: e.clientX, y: e.clientY, el: e.target.closest('[data-gk]'), at: Date.now() }; if (it.a) setMenu({ a: it.a }); else setRename({ id: it.f.id, name: it.f.name }) }, 450)
    const move = (ev) => {
      const s = g.current; if (!s) return
      const d = Math.hypot(ev.clientX - s.x0, ev.clientY - s.y0)
      if (!s.dragging) { if (!s.armed && !edit) { if (d > 10) clearTimeout(s.t); return } if (d > (edit ? 6 : 12)) startDrag(ev); else return }
      setDrag((dr) => dr && { ...dr, x: ev.clientX, y: ev.clientY })
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-gk]'), ok = over?.dataset.gk
      if (!ok || ok === s.k) { clearTimeout(s.mergeT); s.mergeK = null; setDrag((dr) => dr && { ...dr, merge: null }); return }
      const r = over.getBoundingClientRect(), cx = (ev.clientX - r.left) / r.width, cy = (ev.clientY - r.top) / r.height
      const center = cx > .25 && cx < .75 && cy > .15 && cy < .7, canMerge = !folders.some((f2) => f2.id === s.k) // 文件夹不能再放进别的里
      if (center && canMerge) {
        if (s.mergeK !== ok) { clearTimeout(s.mergeT); s.mergeK = null; s.mergeT = setTimeout(() => { s.mergeK = ok; navigator.vibrate?.(10); setDrag((dr) => dr && { ...dr, merge: ok }) }, 420) }
        return
      }
      clearTimeout(s.mergeT); s.mergeK = null; setDrag((dr) => dr && { ...dr, merge: null })
      // 换位置：拖到目标左半边就放它前面，右半边放后面
      setOrd((o0) => { const cur = items.map((x) => x.k).filter((k) => !o0.length || true), base = o0.length ? [...new Set([...o0.filter((k) => cur.includes(k)), ...cur])] : cur
        const from = base.indexOf(s.k), to0 = base.indexOf(ok); if (from < 0 || to0 < 0) return o0
        const nb = base.filter((k) => k !== s.k), to = nb.indexOf(ok) + (cx > .5 ? 1 : 0)
        nb.splice(to, 0, s.k); if (nb.join() === base.join()) return o0
        snap(); return nb })
    }
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
      const s = g.current; g.current = null; if (!s) return
      clearTimeout(s.t); clearTimeout(s.mergeT)
      if (s.dragging) {
        gridDragging = false; setDrag(null)
        if (s.mergeK) { const tf = folders.find((f2) => f2.id === s.mergeK); if (tf) addTo(tf.id, s.k); else { const id = newWith(s.mergeK, s.k); setRename({ id, name: '文件夹' }) } }
        setOrd((o) => { localStorage.setItem(ORD_K, JSON.stringify(o)); return o })
      }
      if (s.dragging || s.armed) noClick.current = Date.now() // 拖过、长按过：接下来那次 click 不算点开
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const face = (it) => it.a ? [h(AppIc, { key: 'i', a: it.a }), h('small', { key: 's' }, it.a.title)]
    : (() => { const xs = it.f.apps.map((id) => byId.get(id)), more = xs.length > 4; return [h('span', { key: 'i', className: 'pfold' }, (more ? xs.slice(0, 3) : xs).map((a) => h(AppIc, { key: a.id, a, cls: 'appic mini' })), more ? h('i', { className: 'pmore' }, '+' + (xs.length - 3)) : null), h('small', { key: 's' }, it.f.name)] })()
  const tile = (it, i) => h('div', { key: it.k, 'data-gk': it.k, className: 'gt' + (drag?.k === it.k ? ' hold' : '') + (drag?.merge === it.k ? ' merge' : ''), style: edit ? { animationDelay: (i % 3) * -0.09 + 's' } : null,
    onPointerDown: (e) => onDown(e, it), onContextMenu: (e) => { e.preventDefault(); if (it.a) setMenu({ a: it.a }); else setRename({ id: it.f.id, name: it.f.name }) },
    onClick: () => { if (Date.now() - noClick.current < 600) return; if (it.a) { if (!edit) openApp(it.a) } else setOpenF(it.f.id) }, onKeyDown: (e) => { if (e.key === 'Enter') { if (it.a) openApp(it.a); else setOpenF(it.f.id) } }, role: 'button', tabIndex: 0, 'aria-label': it.a ? it.a.title : '文件夹 ' + it.f.name },
    h('span', { className: 'papp' }, face(it)))
  const dragged = drag && items.find((x) => x.k === drag.k)
  const cur = openF && folders.find((f2) => f2.id === openF)
  // 文件夹里：点小应用就打开；点右上“整理”后每个小应用右上角出一个“移出”，点一下就移到文件夹外（不再用长按弹菜单：那个菜单会被文件夹的模糊层盖住）
  const inTile = (a, fid) => h('div', { key: a.id, className: 'ftile' }, h('button', { className: 'papp', onClick: () => { if (fEdit) return; setOpenF(null); openApp(a) }, 'aria-label': fEdit ? a.title + '（整理中）' : '打开 ' + a.title }, h(AppIc, { a }), h('small', null, a.title)),
    fEdit ? h('button', { className: 'fout', onClick: () => { takeOut(fid, a.id); if ((folders.find((f2) => f2.id === fid)?.apps.length ?? 0) <= 2) { setFEdit(false); setOpenF(null) } }, 'aria-label': '把 ' + a.title + ' 移出文件夹' }, h('i', { className: 'fbar', 'aria-hidden': true })) : null)
  return [
    h('div', { key: 'g', ref: gridRef, className: 'pgrid' + (edit ? ' edit' : '') }, items.map(tile), edit ? null : extra),
    edit ? h('div', { key: 'eb', className: 'gedit' }, h('span', null, '拖动换位置 · 拖到另一个上面停一下，合成文件夹'), h('button', { onClick: () => { setEdit(false); localStorage.setItem(ORD_K, JSON.stringify(ord)) } }, '完成')) : null,
    dragged ? h('div', { key: 'gh', className: 'gghost', style: { left: drag.x - drag.off[0], top: drag.y - drag.off[1], width: drag.w } }, h('span', { className: 'papp' }, face(dragged))) : null,
    menu ? h(ActionSheet, { key: 'm', title: menu.a.title, items: appMenu(menu.a, menu.fid), onClose: () => setMenu(null) }) : null,
    pick ? onTop(h('div', { key: 'p', className: 'fold-ov', onClick: () => setPick(null) }, h('div', { className: 'fold-box', onClick: (e) => e.stopPropagation() }, h('b', null, '和哪个合成文件夹？'),
      h('div', { className: 'pgrid' }, loose.filter((x) => x.id !== pick.id).map((x) => h('button', { key: x.id, className: 'papp', onClick: () => { setRename({ id: newWith(pick.id, x.id), name: '文件夹' }); setPick(null) } }, h(AppIc, { a: x }), h('small', null, x.title))))))) : null,
    cur ? onTop(h('div', { key: 'f', className: 'fold-ov', onClick: () => { setOpenF(null); setFEdit(false) } }, h('div', { className: 'fold-box', onClick: (e) => e.stopPropagation(), role: 'dialog', 'aria-label': '文件夹 ' + cur.name },
      h('div', { className: 'fold-head' }, h('button', { className: 'fold-name', onClick: () => setRename({ id: cur.id, name: cur.name }) }, cur.name, I('pencil')), h('button', { className: 'fold-edit' + (fEdit ? ' on' : ''), onClick: () => setFEdit(!fEdit) }, fEdit ? '完成' : '整理')),
      h('div', { className: 'pgrid' + (fEdit ? ' fediting' : '') }, cur.apps.map((id) => inTile(byId.get(id), cur.id))),
      h('small', { className: 'fold-hint' }, fEdit ? '点小应用右上角的 − 把它移出文件夹' : '点“整理”可以把小应用移出文件夹')))) : null,
    rename ? onTop(h('div', { key: 'r', className: 'fold-ov', onClick: () => setRename(null) }, h('div', { className: 'fold-box', onClick: (e) => e.stopPropagation() }, h('b', null, '文件夹名字'),
      h('input', { className: 'in', value: rename.name, maxLength: 12, autoFocus: true, onChange: (e) => setRename({ ...rename, name: e.target.value }) }),
      h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => { save(folders.map((f2) => (f2.id === rename.id ? { ...f2, apps: [] } : f2))); setRename(null); setOpenF(null) } }, '拆散'), h(Btn, { onClick: () => { save(folders.map((f2) => (f2.id === rename.id ? { ...f2, name: rename.name.trim() || '文件夹' } : f2))); setRename(null) } }, '好了'))))) : null,
  ]
}
function SidePanel({ open, onClose, push, go }) {
  const { net } = useStore(), comp = useCompanion(), [sch, loadSch] = useSchedules(), [apps, setApps] = useState(null)
  const touch = useRef(null)
  useEffect(() => { if (open) { api('GET', '/api/apps').then((j) => setApps(j.apps.filter((a) => a.enabled))).catch(() => setApps([])); loadSch() } }, [open])
  const next = (sch ?? []).filter((x) => x.status === 'active').sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt))).slice(0, 3)
  const name = comp?.persona?.name ?? 'Sho 酱', bd = comp?.bond
  const running = (net?.tasks ?? []).filter((t) => !t.settled).length, w = net?.asking
  const open_ = (p) => { onClose(); push(p) }
  const d = new Date()
  // 关着的时候只留一个空壳：不跟着每 2 秒的刷新重画卡片和小应用格子（以前一直在后台重画，整个 App 跟着卡）。收起后留 20 秒，马上再打开不用重画
  const [live, setLive] = useState(false)
  useEffect(() => { if (open) setLive(true); else { const t = setTimeout(() => setLive(false), 20000); return () => clearTimeout(t) } }, [open])
  if (!open && !live) return h('div', { className: 'side', 'aria-hidden': true }, h('div', { className: 'scrim' }), h('aside', { className: 'sidep' }))
  return h('div', { className: 'side' + (open ? ' on' : ''), 'aria-hidden': !open },
    h('div', { className: 'scrim', onClick: onClose }),
    h('aside', { className: 'sidep', role: 'dialog', 'aria-label': '小应用和卡片',
      onTouchStart: (e) => { touch.current = e.touches[0].clientX }, onTouchEnd: (e) => { if (!gridDragging && touch.current != null && touch.current - e.changedTouches[0].clientX > 60) onClose(); touch.current = null } },
      h('div', { className: 'sideh' }, h('b', null, UI_LANG === 'en' ? EN_DAY[d.getDay()] + ', ' + EN_MON[d.getMonth()] + ' ' + d.getDate() : d.getMonth() + 1 + ' 月 ' + d.getDate() + ' 日 · 星期' + '日一二三四五六'[d.getDay()]), h('button', { className: 'ib', onClick: onClose, 'aria-label': '收起' }, I('chevron-left'))),
      h('div', { className: 'sideb' },
        h('button', { className: 'pcard sho', onClick: () => { onClose(); go('me') } }, h('span', { className: 'pav' }, h(Av, { kind: 'sho' })), h('span', { className: 'pct' }, h('b', null, name), h('small', null, (comp?.mood?.line ?? '在你的手机里待着') + (bd ? ' · ' + bd.title : '')))),
        h('button', { className: 'pcard', onClick: () => open_({ kind: 'schedules' }) }, h('span', { className: 'pci' }, I('calendar-clock')), h('span', { className: 'pct' }, h('b', null, '接下来'), next.length ? next.map((x) => h('small', { key: x.id }, when(x.scheduledAt) + '  ' + x.title)) : h('small', null, '没有定时的事'))),
        h('button', { className: 'pcard', onClick: () => open_({ kind: 'worksum' }) }, h('span', { className: 'pci' }, I('list-checks')), h('span', { className: 'pct' }, h('b', null, '今天的工作'), h('small', null, w ? '在做：' + String(w.text).slice(0, 18) : running ? running + ' 件活在电脑上做' : '没有在做的活'))),
        (apps ?? []).filter((a) => a.card).map((a) => h('button', { key: 'c' + a.id, className: 'pcard', onClick: () => open_({ kind: 'app', id: a.id }) }, h(AppIc, { a }), h('span', { className: 'pct' }, h('b', null, a.card.title || a.title), a.card.lines.map((l, i) => h('small', { key: i }, l)), h('small', { className: 'pcfrom' }, a.title + ' · ' + ago(a.card.at))))),
        h('p', { className: 'sidel' }, '小应用'),
        h(AppGrid, { apps: apps ?? [], openApp: (a) => open_({ kind: 'app', id: a.id }), extra:
          h('button', { className: 'papp', onClick: () => open_({ kind: 'apps' }) }, h('span', { className: 'appic more' }, I('layout-grid')), h('small', null, '全部')) }),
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
      fr.length ? h('div', { className: 'list' }, fr.map((f) => h(Row, { key: f.pk, av: h(Av, { name: fname(f), sha: f.avatar }), title: fname(f), sub: (f.presence?.mode === 'busy' ? '忙碌' + (f.presence.text ? '：' + f.presence.text : '') + ' · ' : '') + (f.remark && f.name ? f.name + ' · ' : '') + '鱼Sho号 ' + (f.number ?? '—'), onClick: () => push({ kind: 'contact', pk: f.pk }) }))) : h(Card, null, h(Hint, null, '还没有好友。点右上角，输入对方的鱼Sho号加好友。')),
      (S?.outgoing ?? []).length ? h(Hint, null, '等对方通过：' + S.outgoing.map((o) => o.name || o.number).join('、')) : null))
}
// 我的资料：昵称（别人查你的号能看到）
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
      h('div', { className: 'hero' }, h(Av, { kind: 'sho' }), h('b', null, '鱼Sho'), h('small', null, status?.appVersion ? verLabel(status) : '内测版')),
      h(Card, null, h(Hint, null, '鱼Sho 是 Agent 时代的聊天 App：你、你的 Agent、你的人，在同一个对话里。个人助理住在手机里，能把活交给你电脑上的 Agent，也能和朋友、群一起用 Agent。'),
        h(Hint, null, '这是社区项目，打算开源：代码整理好、过了安全检查后公开。'),
        h(Hint, null, '与 DeepSeek 没有关联，也不代表 DeepSeek。底座用的是开源的 DeepSeek Harness（DSH）。'),
        h(Hint, null, '你的对话、身份钥匙都存在你自己的手机上；和电脑、朋友之间的消息是端到端加密的，服务器只转发看不懂的密文。')),
      h(Card, { title: '用到的开源项目' }, h('ul', { className: 'osslist' }, [['DeepSeek Harness（DSH）', '助理的底座：对话、工具、技能、定时'], ['Node.js', '手机里跑助理的运行环境（MIT）'], ['Nostr 协议', '身份和加密消息的格式'], ['strfry', '转发加密消息的中继服务器（GPL-3.0）'], ['React', '界面（MIT）'], ['Lucide', '图标（ISC）'], ['Noto Sans SC', '官网标题字体（OFL）'], ['PRoot', '内置 Linux 的运行方式（GPL-2.0，用的是 Termux 编译的版本，源码见 github.com/termux/proot）'], ['Alpine Linux', '内置 Linux 的系统（软件包各自的开源许可）'], ['talloc', 'PRoot 用的内存库（LGPL-3.0）'], ['sherpa-onnx', '离线语音识别的运行库（Apache-2.0）'], ['SenseVoice-Small', '离线语音识别模型（FunASR 模型许可，阿里通义实验室）'], ['Kokoro v1.1', '离线朗读模型（Apache-2.0，hexgrad）'], ['LivLiv', '助理会动的形象：播放器（Apache-2.0）；Sho 酱、大肥鱼、Claude 大小姐、GPT 龙娘的动态形象在 livliv.ai 生成，按 LivLiv 服务条款使用（livliv.ai/terms）']].map(([n, d]) => h('li', { key: n }, h('b', null, n), h('small', null, d))))),
      h(Card, { title: '形象来源' }, h(Hint, null, '大肥鱼、Claude 大小姐、GPT 龙娘的形象参考了社区二创：鲸鱼娘源于 B 站 UP 主「上善无形」的原创角色「溟月」，Claude 娘、GPT 娘等 AI 娘形象最早见于画师 ZipZipPipe（胖次狐）。我们用网络上流传的图片垫图，经 AI 重新生成为现在的 Q 版形象。如果你是权利人并有异议，请联系我们，我们会及时修改或删除。Sho 酱为鱼Sho 原创形象。')),
      h(Card, { title: '用到的在线服务' }, h(Hint, null, '模型：你在“设置 › 模型”里填的那家（密钥只存在手机上）。朗读：在线的微软朗读，连不上时用手机自带的声音。鱼Sho号和中继：yusho.chat。')),
      h('div', { className: 'list' }, h(Row, { icon: 'info', title: '运行状态', sub: '给开发者看的技术信息', onClick: () => push({ kind: 'about' }) }), h(Row, { icon: 'shield-check', title: '隐私、权限与免责', sub: '数据存在哪、会发到哪、权限拿来做什么', onClick: () => push({ kind: 'privacy' }) }))))
}

// ── 外框：底栏四个标签 + 二级页的栈（安卓返回键回上一层）
const TABS = [['chat', '会话', 'message-circle'], ['task', '任务', 'list-checks'], ['circle', '圈子', 'users'], ['me', '助理', 'bot']]
// fixedTab：电脑版把某一个标签（或电脑版自己的页面组件）单独嵌进 DSH 的主区（不显示底栏、固定宽屏三栏）；手机上不传
// startPage：电脑版一打开就在右边显示的页面（比如 Sho 酱页右边直接是和她的聊天）
const SCROLL_MEM = [] // 每层页面离开时滚到的位置
function MobileFrame({ fixedTab, startPage } = {}) {
  const { net, status } = useStore()
  useBringAgents()
  // 地址里的 #标签名 或 #页面名 决定一开始显示哪里（通知点进来、截图检查都用它）：#chat #task #circle #me #assistant #model …
  const start = location.hash.slice(1)
  const [tab, setTab] = useState(() => (typeof fixedTab === 'function' ? 'pc' : fixedTab) || (['chat', 'task', 'circle', 'me'].includes(start) ? start : 'chat')), [stack, setStack] = useState(() => startPage ? [startPage] : (['newgroup', 'contacts', 'profile', 'clear', 'aboutapp', 'schedules', 'outputs', 'skills', 'persona', 'settings', 'assistant', 'addfriend', 'identity', 'model', 'computers', 'mcp', 'about', 'apps', 'files'].includes(start) ? [{ kind: start }] : start.startsWith('app:') ? [{ kind: 'app', id: start.slice(4) }] : []))
  // 页面栈自己管，不用浏览器的历史：小应用 iframe 里的跳转、DSH 的登录地址都会混进浏览器历史，系统返回键退到那些地方就白屏。
  // 安卓返回键调 window.__yuBack()：栈里有页面就退一层（返回 true），在别的标签就回“会话”，否则返回 false 交给系统（退出 App）
  // 返回的退场动画还没放完（popN > 0）就要推新页：先把要关的那几页立刻关掉，再推。
  // 以前是动画放完后从栈顶删 n 页，删掉的正好是刚推进来的新页（引导里点“换了新手机”、建完群跳进群，都会弹回原来那页）
  // 返回时回到原来滚到的位置：推新页前记下当前页滚到哪（按栈的深度存），返回动画里露出的那页和真正退回后都恢复
  const stackLen = useRef(stack.length); stackLen.current = stack.length
  const topBody = (sel) => { const xs = [...document.querySelectorAll(sel)]; return xs.at(-1)?.querySelector('.body') ?? null }
  const saveScroll = () => { const b = topBody('.stackpage:not(.back)'); if (b) SCROLL_MEM[stackLen.current] = b.scrollTop }
  const push = useCallback((p) => { saveScroll(); setRevealed(null); if (popN.current) { clearTimeout(popT.current); const n = popN.current; popN.current = 0; setClosing(false); setStack((s) => [...s.slice(0, -n), p]); return } setStack((s) => [...s, p]) }, [])
  useEffect(() => { window.__yuPush = push }, [push]) // 深处的组件（聊天里的小应用卡片）要推一页时用
  navPush = push // 没有 push 的小组件（比如交回的文件）也能打开新页面
  // 返回：当前页先滑出去（约 0.2 秒），下面那页同时从左边轻轻回来；真的出栈等动画放完。连按几次返回会累计
  // 切标签后 0.4 秒内带淡入（只在切换时动；从别的页面返回时不重播）
  const [tabAt, setTabAt] = useState(0); useEffect(() => { setTabAt(Date.now()); requestAnimationFrame(() => syncBars()); setTimeout(syncBars, 120) }, [tab]) // 切标签当帧就同步状态栏、导航栏的颜色（以前靠 0.6 秒一次的轮询，切到助理页时底部会晚半拍变色）
  const [closing, setClosing] = useState(false), popN = useRef(0), popT = useRef(0), [revealed, setRevealed] = useState(null)
  const pop = useCallback(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setStack((s) => s.slice(0, -1))
    popN.current++; setClosing(true); clearTimeout(popT.current)
    popT.current = setTimeout(() => { const n = popN.current; popN.current = 0; setStack((s) => { setRevealed(s.length - n); return s.slice(0, -n) }); setClosing(false) }, 200)
  }, [])
  const backRef = useRef(null)
  const lastLen = useRef(stack.length)
  useLayoutEffect(() => { if (closing) { const y = SCROLL_MEM[stack.length - 1]; const b = topBody('.stackpage.back'); if (b && y) b.scrollTop = y } }, [closing])
  useLayoutEffect(() => {
    const n = stack.length, back = n < lastLen.current; lastLen.current = n
    if (!back || !SCROLL_MEM[n]) return
    const y = SCROLL_MEM[n], set = () => { const b = topBody('.stackpage:not(.back)'); if (b && Math.abs(b.scrollTop - y) > 2) b.scrollTop = y }
    set(); const t1 = setTimeout(set, 60), t2 = setTimeout(set, 250); return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [stack.length])
  const [side, setSide] = useState(false), lastChat = useRef(0)
  // 底栏最中间放的小应用（设置在小应用页右上角）
  const [dock, setDock] = useState(null)
  useEffect(() => { const f = () => api('GET', '/api/apps/dock').then((j) => setDock(j.dock)).catch(() => {}); f(); addEventListener('yusho-dock', f); return () => removeEventListener('yusho-dock', f) }, [])
  // 电脑上的宽窗口：左边导航栏 + 中间列表 + 右边详情（像 QQ 电脑版）；窄了自动变回手机布局
  const [wide, setWide] = useState(() => !!fixedTab || matchMedia('(min-width: 900px)').matches)
  useEffect(() => { if (fixedTab) return; const m = matchMedia('(min-width: 900px)'), on = () => setWide(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on) }, [])
  const pushRoot = useCallback((p) => setStack([p]), []) // 宽屏：在列表里点一项 = 右边换成它
  openSide = () => setSide(true)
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
      else if (o.to === 'notices') go('circle', [{ kind: 'notices' }])
      else if (o.to === 'update') { if (o.auto) window.__yuAutoUpdate = true; go('chat', [{ kind: 'settings' }]) } // 新版本通知：点了到设置（最上面就是更新）；点的是“立即更新”就直接开始下载
      else if (o.to === 'groupjoin' && /^[0-9a-f]{16,32}$/.test(o.gid ?? '') && /^[0-9a-f]{64}$/.test(o.owner ?? '')) go('circle', [{ kind: 'groupjoin', gid: o.gid, owner: o.owner }])
      else if (o.to === 'assistant') go(o.lane === 'life' ? 'me' : 'chat', [{ kind: 'assistant', lane: o.lane === 'life' ? 'life' : 'work' }])
      else if (o.to === 'contacts') go('chat', [{ kind: 'contacts' }])
      else if (o.to === 'addfriend' && /^\d{4,10}$/.test(String(o.number ?? ''))) go('circle', [{ kind: 'addfriend', number: String(o.number) }])
      else if (['chat', 'task', 'circle', 'me'].includes(o.to)) go(o.to, [])
      poll()
    }
    return () => { delete window.__yuOpen }
  }, [])
  // 界面画出来了：告诉安卓外壳揭开开屏（只在 App 的网页视图里；电脑浏览器里不跳）
  useEffect(() => { if (navigator.userAgent.includes('; wv)')) requestAnimationFrame(() => setTimeout(() => { location.href = 'shoal://ready' }, 60)) }, [])
  // 第一次用：走引导（欢迎 → 昵称 → 助理 → 模型 → …）。已经用过的（有聊天记录、起过昵称、连过电脑）直接算走过
  useEffect(() => {
    if (!status || !net || localStorage.getItem(ONB_K)) { if (status && !status.ready && !stack.length && localStorage.getItem(ONB_K)) push({ kind: 'model' }); return }
    if (store.hist?.length || net.social?.name || (net.members ?? []).length) { localStorage.setItem(ONB_K, 'old'); return }
    if (!stack.length) push({ kind: 'onboard' })
  }, [!!status, !!net, status?.ready])
  const needs = (net?.localQs?.length ?? 0) + (net?.localAsks?.length ?? 0) + (net?.tasks ?? []).filter(liveAsk).length + (net?.plans ?? []).filter((p) => p.status === 'proposed').length
  const unread = (net?.social?.friends ?? []).reduce((s, f) => s + (f.muted ? 0 : f.unread || 0), 0) + (net?.social?.groups ?? []).reduce((s, g) => s + (g.muted ? 0 : g.unread || 0), 0) + (net?.social?.requests?.length ?? 0)
  const top = stack.at(-1), tourAt = useRef('')
  // 电脑版（fixedTab）：打开群聊、好友聊天时，右边多一栏资料（群资料 / 好友资料），不用点进去替换掉聊天；资料按钮改成开关这一栏
  const PANE_OF = { group: (t) => ({ kind: 'groupinfo', gid: t.gid }), friend: (t) => ({ kind: 'contact', pk: t.pk }) }
  const [paneOn, setPaneOn] = useState(true)
  const paneP = fixedTab && wide && top && PANE_OF[top.kind] && paneOn ? PANE_OF[top.kind](top) : null
  const pushTop = fixedTab && top && PANE_OF[top.kind] ? (p) => (p?.kind === 'groupinfo' || p?.kind === 'contact' ? setPaneOn((v) => !v) : push(p)) : push
  const PAGES = { lang: LangPage, worksum: WorkSumPage, usage: UsagePage, submit: SubmitPage, privacy: PrivacyPage, logincomputer: LoginComputerPage, tours: ToursPage, diag: DiagPage, presence: PresencePage, lanfiles: LanFilesPage, asr: AsrPage, bg: BgPage, linux: LinuxPage, fagent: FriendAgentPage, notices: NoticesPage, groupqr: GroupQrPage, groupjoin: GroupJoinPage, storage: StoragePage, backup: BackupPage, approvals: ApprovalsPage, secretaries: SecretariesPage, reach: ReachPage, feedback: FeedbackPage, appearance: AppearancePage, voice: VoicePage, onboard: OnboardPage, search: SearchPage, myqr: MyQrPage, quiet: QuietPage, devices: DevicesPage, exportkey: ExportKeyPage, call: CallPage, post: PostPage, moment: MomentPage, discover: DiscoverPage, task: TaskPage, memory: MemoryPage, agentchat: AgentChatPage, group: GroupPage, groupinfo: GroupInfoPage, newgroup: NewGroupPage, contacts: ContactsPage, contact: ContactPage, profile: ProfilePage, clear: ClearPage, aboutapp: AboutAppPage, schedules: SchedulesPage, outputs: OutputsPage, skills: SkillsPage, skill: SkillPage, persona: PersonaPage, settings: SettingsPage, app: AppRunPage, apps: AppsPage, files: FilesPage, file: FilePage, assistant: AssistantPage, friend: FriendPage, addfriend: AddFriendPage, identity: IdentityPage, model: ModelPage, computers: ComputersPage, mcp: McpPage, about: AboutPage }
  const TabPage = typeof fixedTab === 'function' ? fixedTab : { chat: ChatTab, task: TaskTab, circle: CircleTab, me: MeTab }[tab]
  return h('div', { className: 'yu' + (wide ? ' wide' : '') },
    h('div', { className: 'tabpage' + (closing && stack.length === 1 && !wide ? ' back' : Date.now() - tabAt < 400 ? ' fresh' : ''), hidden: !wide && !!top && !(closing && stack.length === 1), key: 'tab-' + tab }, h(TabPage, { push: wide ? (fixedTab ? (p) => pushRoot(p?.kind === 'contact' ? { kind: 'friend', pk: p.pk } : p) /* 电脑版：在列表里点好友 = 中间对话 + 右边资料 */ : pushRoot) : push })),
    closing && !wide && stack.length > 1 ? h('div', { className: 'stackpage noanim back', key: stack.length - 1 }, h(PAGES[stack.at(-2).kind], { ...stack.at(-2), pop, push })) : null,
    top ? h('div', { className: 'stackpage' + (stack.length === 1 ? ' root' : '') + (closing && !wide ? ' leaving' : '') + (revealed === stack.length && !closing ? ' noanim' : ''), key: stack.length }, h(PAGES[top.kind], { ...top, pop, push: pushTop }), TOURS[top.kind] && !fixedTab /* 电脑版不弹手机的功能引导（盖住整页）；想看去 设置 › 功能介绍 */ && !closing && tourAt.current !== top.kind + stack.length && !tourSeen().includes(top.kind) ? h(FeatureTour, { key: 'tour-' + top.kind, id: top.kind, push, onDone: () => { tourAt.current = top.kind + stack.length; setStore({ tourRev: Date.now() }) } }) : null) : wide ? h('div', { className: 'stackpage emptydetail' }, h('div', { className: 'emptyin' }, h(Av, { kind: 'sho' }), h('b', null, '鱼Sho'), h('small', null, '从左边选一个对话、任务或朋友'))) : null,
    paneP ? h('aside', { className: 'pcpane', key: 'pane-' + paneP.kind + (paneP.gid ?? paneP.pk) }, h(PAGES[paneP.kind], { ...paneP, pop: () => setPaneOn(false), push })) : null,
    h(SidePanel, { open: side, onClose: () => setSide(false), push, go: setTab }),
    fixedTab || (top && !wide) ? null : h('nav', { className: 'tabbar' + (dock ? ' docked' : ' tabslide'), style: dock ? undefined : { '--ti': Math.max(0, TABS.findIndex((t) => t[0] === tab)), '--tn': TABS.length }, 'aria-label': '主导航' }, dock ? null : h('i', { key: 'ind', className: 'tabind', 'aria-hidden': true }), TABS.flatMap(([id, label, icon], ti) => [ti === 2 && dock ? h('button', { key: 'dock', className: 'dockbtn', onClick: () => (wide ? pushRoot : push)({ kind: 'app', id: dock.id }), 'aria-label': '打开小应用 ' + dock.title }, h('span', { className: 'dockic' }, appGlyph(dock) ? h('svg', { className: 'i', 'aria-hidden': true }, h('use', { href: '#g-' + dock.glyph })) : I('app-window')), h('span', { className: 'docklb' }, dock.title)) : null, h('button', { key: id, 'aria-current': tab === id ? 'page' : undefined, onClick: () => { const now = Date.now(); if (id === 'chat' && now - lastChat.current < 350) { setSide(true); lastChat.current = 0 } else if (id === 'chat') lastChat.current = now; setTab(id) }, onDoubleClick: id === 'chat' ? () => setSide(true) : undefined },
      h('span', { className: 'tbi' }, id === 'me' ? h('img', { className: 'tbav', src: (() => { const cc = compCache?.chars?.find((x) => x.id === compCache.char); return (cc && charImg(cc)) || shoImg('avatar') || '' })(), alt: '' }) : I(icon), id === 'chat' && (needs || unread) ? h('i', { className: needs ? 'dot need' : 'dot' }, needs || unread) : null, id === 'circle' && tab !== 'circle' && net?.social?.momentsUnread ? h('i', { className: 'dot' }, net.social.momentsUnread) : null), label)]).filter(Boolean)))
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
