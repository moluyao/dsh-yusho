// 插件版（装在用户自己的官方 DSH 里，pack-plugin.mjs 在前端代码最前面写 globalThis.__YUSHO_HOSTED = true）：
//   左栏只有一个“鱼Sho”入口，里面再分二级页签；不改 DSH 原来的界面（品牌、顶栏、皮肤、说法、输入框、右键菜单都不动）
const PC_HOSTED = !!globalThis.__YUSHO_HOSTED
// 拼句子用的标点（12-04）：tr('：') 这种单独的标点没有汉字，词典不管，英文里会漏出全角标点。拼接处一律用这两个
const dkC = () => (UI_LANG === 'en' ? ': ' : '：') // 冒号
const dkL = () => (UI_LANG === 'en' ? ', ' : '、') // 列举
let pcHostTab = null, pcHostTabSubs = new Set() // 插件版“鱼Sho”入口里当前的二级页签（yusho-chat 这类和独立版左栏一样的编号）
const pcSetHostTab = (id) => { pcHostTab = id; try { localStorage.setItem('yu-host-tab', id) } catch {} pcHostTabSubs.forEach((f) => f(id)) }
// ── 外壳（鱼Sho 电脑版 EXE，WebView2）：有 window.chrome.webview 就是在壳里。托盘、开机启动、桌面通知交给外壳做
const PC_SHELL = !!(window.chrome && window.chrome.webview)
let pcShellState = null
const pcShellSubs = new Set()
const pcShellSend = (m) => { try { if (PC_SHELL) window.chrome.webview.postMessage(m) } catch {} }
if (PC_SHELL) {
  window.chrome.webview.addEventListener('message', (e) => { const m = e.data; if (m?.type === 'shell') { pcShellState = m; pcShellSubs.forEach((f) => f(m)) } else if (m?.type === 'files') { DK_FILES_SUBS.forEach((f) => f(m)) } else if (m?.type === 'notify-click') { const t = String(m.tag ?? ''); if (t.startsWith('chat:')) dkGo('yusho-chat', JSON.parse(t.slice(5))); else if (t.startsWith('task:')) pcOpenSession(t.slice(5)); else pcCtx?.get('layout')?.selectPanel('yusho-inbox') } })
  pcShellSend({ type: 'hello' })
}
// 连着的电脑：有备注（公司台式机、家里的电脑…）显示备注，没有显示电脑自己报的名字
const dkPcName = (m) => (m ? store.net?.aliases?.['pc:' + m.pk]?.name || m.name : '')
const dkSetPcName = (pk, name) => api('POST', '/api/aliases', { key: 'pc:' + pk, name: name ?? '' }).then(() => { poll(); pcToast(tr(name ? '备注改好了' : '备注去掉了')) }).catch((e) => pcToast(e.message, true))
// 分组标题里的电脑名：点铅笔原地改备注
function DkPcHead({ m, right }) {
  const [ed, setEd] = useState(false), [v, setV] = useState('')
  const start = () => { setV(store.net?.aliases?.['pc:' + m.pk]?.name ?? ''); setEd(true) }
  const save = () => { setEd(false); const t = v.trim(); if (t !== (store.net?.aliases?.['pc:' + m.pk]?.name ?? '')) dkSetPcName(m.pk, t) }
  return h('div', { className: 'dk-gh sub dk-pch', title: dkPcName(m) !== m.name ? tr('电脑自己的名字：') + m.name : undefined },
    ed ? h('input', { className: 'dk-pch-in', autoFocus: true, value: v, maxLength: 20, placeholder: m.name, onChange: (e) => setV(e.target.value), onBlur: save, onKeyDown: (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEd(false) } })
      : [h('span', { key: 'n' }, dkPcName(m)), h('button', { key: 'e', className: 'dk-pch-ed', title: tr('改备注（比如：公司台式机、家里的电脑）'), onClick: start }, I('pencil'))],
    right)
}
// ── 拖动排序（会话列表、圈子里的群 / 好友 / Agent）：按住一行拖到想要的位置。
// 排好的顺序记在这台电脑上（yu-pc-order:<列表>）；新来的会话还是按时间排在最上面，置顶的永远在最前；右键“恢复按时间排”清掉
const DK_ORDER_K = 'yu-pc-order:'
const dkOrderOf = (list) => { try { return JSON.parse(localStorage.getItem(DK_ORDER_K + list) || 'null') } catch { return null } }
const dkOrderBump = new Set()
function dkSetOrder(list, ids) { if (ids) localStorage.setItem(DK_ORDER_K + list, JSON.stringify(ids)); else localStorage.removeItem(DK_ORDER_K + list); dkOrderBump.forEach((f) => f(Date.now())) }
function useDkOrder() { const [, set] = useState(0); useEffect(() => { dkOrderBump.add(set); return () => { dkOrderBump.delete(set) } }, []) }
// rows：已经按“置顶、时间”排好；idOf 给每行一个稳定的键。排过的：置顶的在前（按排过的顺序），没排过的（新来的）按时间接着，再是排过的
function dkApplyOrder(list, rows, idOf, pinnedOf = (r) => !!r.pinned) {
  const ord = dkOrderOf(list); if (!ord?.length) return rows
  const at = new Map(ord.map((id, i) => [id, i]))
  const rank = (r) => (at.has(idOf(r)) ? at.get(idOf(r)) : -1)
  return rows.map((r, i) => ({ r, i })).sort((a, b) => (pinnedOf(b.r) - pinnedOf(a.r)) || (rank(a.r) === -1 && rank(b.r) === -1 ? a.i - b.i : rank(a.r) === -1 ? -1 : rank(b.r) === -1 ? 1 : rank(a.r) - rank(b.r))).map((x) => x.r)
}
let dkDragging = null
function dkDragProps(list, id, ids) {
  return {
    draggable: true,
    onDragStart: (e) => { dkDragging = { list, id }; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', '') } catch {} e.currentTarget.classList.add('dragging') },
    onDragEnd: (e) => { dkDragging = null; e.currentTarget.classList.remove('dragging'); document.querySelectorAll('.dk-row.drop-before, .dk-row.drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after')) },
    onDragOver: (e) => { if (!dkDragging || dkDragging.list !== list || dkDragging.id === id) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2; e.currentTarget.classList.toggle('drop-after', after); e.currentTarget.classList.toggle('drop-before', !after) },
    onDragLeave: (e) => e.currentTarget.classList.remove('drop-before', 'drop-after'),
    onDrop: (e) => {
      if (!dkDragging || dkDragging.list !== list) return
      e.preventDefault(); const after = e.currentTarget.classList.contains('drop-after'); e.currentTarget.classList.remove('drop-before', 'drop-after')
      const from = dkDragging.id; dkDragging = null
      const cur = ids.filter((x) => x !== from), k = cur.indexOf(id); if (k < 0) return
      cur.splice(after ? k + 1 : k, 0, from); dkSetOrder(list, cur)
    },
  }
}
// DSH 自己的图标（雪碧图里的 dsw-icon-*）：鱼Sho 加在 DSH 控件旁边的按钮用它，线宽、风格和旁边一致
const DkDsw = (id, size = 16) => h('svg', { className: 'dk-dsw', width: size, height: size, 'aria-hidden': true }, h('use', { href: '#dsw-icon-' + id }))
// 外壳的状态（开机启动、有没有无边框窗口、是否最大化…），变了就重画
function usePcShell() { const [s, setS] = useState(pcShellState); useEffect(() => { pcShellSubs.add(setS); return () => { pcShellSubs.delete(setS) } }, []); return s }
// 桌面通知的开关（设置 › 后台运行）：要你批的事 / 新消息 / 任务做完了
const pcNotiOn = (k) => { try { return JSON.parse(localStorage.getItem('yu-pc-bg') || '{}')[k] ?? true } catch { return true } }
// ── 电脑版骨架（v6）：页头、页签、三栏、列表行、卡片、设置行、标签、头像、提示。所有电脑版页面都用这一套，
//    不再用手机的页面组件（手机的只拿来渲染消息内容这类“内容”，外框都是这里的）。
//    尺寸照 v6（spike/pc-demo/v6/style.css、v5.css、v6.css），颜色用 tokens.css 的变量（--text-*、--line、--fill、--brand…），
//    这样深色、皮肤自动跟着换。交互件（开关、菜单、弹窗、提示）用 DSH 自己的组件（@deepseek-ai/dsh-client-ui-primitives）
const DkP = (() => { try { return require('@deepseek-ai/dsh-client-ui-primitives') } catch { return null } })()

// 页面之间跳：选左栏的入口，并告诉那一页要打开什么（会话里的某个群、圈子里的某个人…）
const DK_GO = {}
function dkGo(panel, sel) {
  if (sel !== undefined) DK_GO[panel] = sel
  if (PC_HOSTED && String(panel).startsWith('yusho-')) { pcSetHostTab(panel); pcCtx?.get('layout')?.selectPanel('yusho') } else
  pcCtx?.get('layout')?.selectPanel(panel)
  window.dispatchEvent(new CustomEvent('yu-dk-go', { detail: { panel, sel } }))
}
// 某一页“别处叫我打开什么”：返回初始值，之后别处再叫也会收到
function useDkGo(panel, init) {
  const [sel, setSel] = useState(() => { const x = DK_GO[panel]; delete DK_GO[panel]; return x !== undefined ? x : init })
  useEffect(() => { const f = (e) => { if (e.detail.panel === panel && e.detail.sel !== undefined) { delete DK_GO[panel]; setSel(e.detail.sel) } }; window.addEventListener('yu-dk-go', f); return () => window.removeEventListener('yu-dk-go', f) }, [])
  return [sel, setSel]
}
// 右栏开着还是关着：每一页记自己的（v6：会话默认关，其它默认开）
function useDkPane(page, def) {
  const k = 'yu-dk-pane-' + page
  const [on, set] = useState(() => { const v = localStorage.getItem(k); return v == null ? def : v === '1' })
  const flip = (v) => { const n = typeof v === 'boolean' ? v : !on; localStorage.setItem(k, n ? '1' : '0'); set(n) }
  return [on, flip]
}
// Ctrl+\ 开关右栏
function useDkPaneKey(flip) {
  useEffect(() => { const f = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === '\\') { e.preventDefault(); flip() } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [flip])
}

// 整页外框：.yu 让手机的内容组件（消息、贴纸…）有样式，.dk 是电脑版自己的
const DkRoot = ({ children, cls }) => h('div', { className: 'yu-pc' }, h('div', { className: 'yu dk' + (cls ? ' ' + cls : '') }, children))
// 三栏：列表（300）| 主区 | 右栏（360，可关）
// 12-01 用户：DSH 自己的栏能拖分隔线改宽，我们的不能。两条分隔线都能拖（和 DSH 一样 col-resize、不画常驻的把手，悬停才亮主色线）：
//   列表 220–420、右栏 280–480，主区至少留 360；每页分开记在这台电脑上（yu-dk-col:<页>:list / :pane）；双击分隔线回到默认宽；
//   分隔线能用 Tab 聚焦，← → 每次 16px。没拖过的页不写宽度，照旧走样式表里的默认和窄屏规则
const DK_COL = { list: [220, 420], pane: [280, 480] }, DK_COL_MAIN = 360, DK_COL_STEP = 16
const dkColKey = (page, side) => 'yu-dk-col:' + page + ':' + side
const dkColGet = (page, side) => { const v = Number(localStorage.getItem(dkColKey(page, side))); return v >= DK_COL[side][0] && v <= DK_COL[side][1] ? v : null }
// 这一页叫什么：调用方给 id 就用 id，没给就用 DSH 左栏当前选中的入口（每个入口一页）
const dkPanelId = () => { try { const o = pcCtx?.get('layout')?.panelInfo; return (o?.getSnapshot ? o.getSnapshot() : o?.value)?.activePanelId || 'page' } catch { return 'page' } }
function DkSplit({ list, main, pane, id }) {
  const [page] = useState(() => id || dkPanelId())
  const [w, setW] = useState(() => ({ list: dkColGet(page, 'list'), pane: dkColGet(page, 'pane') }))
  const [pos, setPos] = useState({ list: null, pane: null }) // 两条分隔线在哪（按真实的栏量，窄屏换布局时也跟着）
  const box = useRef(null), drag = useRef(null)
  useEffect(() => {
    const el = box.current; if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const r = el.getBoundingClientRect(), l = el.querySelector(':scope > .dk-list'), p = el.querySelector(':scope > .dk-pane')
      const nx = { list: l ? Math.round(l.getBoundingClientRect().right - r.left) : null, pane: p && getComputedStyle(p).display !== 'none' ? Math.round(p.getBoundingClientRect().left - r.left) : null }
      setPos((x) => (x.list === nx.list && x.pane === nx.pane ? x : nx))
    }
    const ro = new ResizeObserver(measure); ro.observe(el); for (const c of el.children) ro.observe(c)
    measure(); return () => ro.disconnect()
  }, [!!list, !!pane])
  const cur = (side) => { const c = box.current?.querySelector(':scope > .dk-' + side); return c ? Math.round(c.getBoundingClientRect().width) : DK_COL[side][0] }
  // 夹在范围里，并且给主区留够 360
  const clamp = (side, v) => {
    const total = box.current?.getBoundingClientRect().width ?? 0, other = side === 'list' ? (pane ? cur('pane') : 0) : (list ? cur('list') : 0)
    const hi = Math.max(DK_COL[side][0], Math.min(DK_COL[side][1], total ? total - other - DK_COL_MAIN : DK_COL[side][1]))
    return Math.round(Math.max(DK_COL[side][0], Math.min(hi, v)))
  }
  const commit = (side, v) => { if (v == null) localStorage.removeItem(dkColKey(page, side)); else localStorage.setItem(dkColKey(page, side), String(v)); setW((x) => ({ ...x, [side]: v })) }
  const live = (side, v) => box.current?.style.setProperty('--dk-' + side + '-w', v + 'px') // 拖的时候直接改变量，不每帧重画整页
  const handle = (side) => {
    const sign = side === 'list' ? 1 : -1 // 往右拖：列表变宽、右栏变窄
    const at = pos[side]; if (at == null) return null
    const now = w[side] ?? cur(side)
    return h('div', {
      key: 'h-' + side, className: 'yu-col-h ' + side, style: { left: at }, role: 'separator', 'aria-orientation': 'vertical', tabIndex: 0,
      'aria-label': trx(side === 'list' ? '拖动调整列表宽度' : '拖动调整右栏宽度'), 'aria-valuemin': DK_COL[side][0], 'aria-valuemax': DK_COL[side][1], 'aria-valuenow': now,
      title: trx('拖动改宽度，双击恢复默认'),
      onPointerDown: (e) => {
        if (e.button !== 0) return
        e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { side, x0: e.clientX, w0: cur(side), v: null }
        document.documentElement.classList.add('yu-col-resizing'); e.currentTarget.dataset.dragging = ''
      },
      onPointerMove: (e) => { const d = drag.current; if (!d || d.side !== side) return; d.v = clamp(side, d.w0 + sign * (e.clientX - d.x0)); live(side, d.v); box.current?.classList.add(side === 'list' ? 'yu-lw' : 'yu-pw') },
      onPointerUp: (e) => { const d = drag.current; drag.current = null; document.documentElement.classList.remove('yu-col-resizing'); delete e.currentTarget.dataset.dragging; if (d?.v != null) commit(side, d.v) },
      onLostPointerCapture: (e) => { if (drag.current?.side === side) { const d = drag.current; drag.current = null; document.documentElement.classList.remove('yu-col-resizing'); delete e.currentTarget.dataset.dragging; if (d.v != null) commit(side, d.v) } },
      onDoubleClick: () => { box.current?.style.removeProperty('--dk-' + side + '-w'); commit(side, null) },
      onKeyDown: (e) => {
        const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
        if (k) { e.preventDefault(); const v = clamp(side, now + sign * k * DK_COL_STEP); live(side, v); commit(side, v) }
        else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); const v = clamp(side, DK_COL[side][(e.key === 'End') === (side === 'list') ? 1 : 0]); live(side, v); commit(side, v) }
      },
    })
  }
  const style = {}; if (w.list != null) style['--dk-list-w'] = w.list + 'px'; if (w.pane != null) style['--dk-pane-w'] = w.pane + 'px'
  return h('div', { ref: box, style, className: 'dk-split' + (list ? ' has-list' : '') + (pane ? ' has-pane' : '') + (w.list != null ? ' yu-lw' : '') + (w.pane != null ? ' yu-pw' : '') },
    list ? h('div', { className: 'dk-list' }, list) : null, h('div', { className: 'dk-main' }, main), pane ? h('aside', { className: 'dk-pane' }, pane) : null,
    list ? handle('list') : null, pane ? handle('pane') : null)
}

// 图标按钮（带悬停提示；提示里两个空格后面是快捷键，和 v6 的 data-tip 一样）
function DkIb({ icon, tip, on, onClick, cls, disabled, label }) {
  const [t, keys] = String(tip ?? '').split('  ')
  const btn = h('button', { className: 'dk-ib' + (on ? ' on' : '') + (cls ? ' ' + cls : ''), onClick, disabled, 'aria-label': label ?? t, 'aria-pressed': on == null ? undefined : !!on }, typeof icon === 'string' ? I(icon) : icon)
  if (!tip || !DkP?.Tooltip) return btn
  return h(DkP.Tooltip, { label: trx(t), shortcutKeys: keys ? keys.split('+').map((x) => x.trim()) : undefined, side: 'bottom' }, btn)
}
// 页头（52px）：返回、头像、标题、标签、副标题，右边一排按钮
const DkHead = ({ back, av, title, tags, sub, right }) => h('div', { className: 'dk-mh' },
  back ? h(DkIb, { icon: 'chevron-left', tip: back.tip ?? '返回', onClick: back.onClick ?? back, cls: 'back' }) : null,
  av ? h('span', { className: 'dk-mh-av' }, av) : null,
  h('div', { className: 'dk-tt' }, h('h1', null, title), tags, sub ? h('span', { className: 'dk-sub' }, sub) : null),
  right)
// 列表栏的头（52px）：标题 + 右边按钮
const DkLh = ({ title, right }) => h('div', { className: 'dk-lh' }, h('h2', null, title), h('span', { className: 'dk-sp' }), right)
// 下划线页签（主区用）：items = [[key, 名字, 数量?]]
const DkTabs = ({ items, value, onChange, label }) => h('div', { className: 'dk-mtabs', role: 'tablist', 'aria-label': label }, items.map(([k, l, n]) => h('button', { key: k, role: 'tab', 'aria-selected': value === k, className: value === k ? 'on' : '', onClick: () => onChange(k) }, l, n != null ? h('span', null, ' ' + n) : null)))
// 分段（列表栏用）：联系人 / 动态 / 发现
const DkSeg = ({ items, value, onChange, label }) => h('div', { className: 'dk-seg', role: 'tablist', 'aria-label': label }, items.map(([k, l, off]) => h('button', { key: k, role: 'tab', 'aria-selected': value === k, 'aria-disabled': off ? true : undefined, title: off || undefined, className: (value === k ? 'on' : '') + (off ? ' off' : ''), onClick: () => { if (!off) onChange(k) } }, l)))
// 小圆角筛选：全部 / 未读 / 群 / Agent
const DkChips = ({ items, value, onChange, label }) => h('div', { className: 'dk-chips', role: 'group', 'aria-label': label }, items.map(([k, l]) => h('button', { key: k, 'aria-pressed': value === k, className: value === k ? 'on' : '', onClick: () => onChange(k) }, l)))
// 搜索框（点了打开 Ctrl K 面板，或者自己就是输入框）
function DkSearch({ ph, value, onChange, kbd, onOpen }) {
  if (onOpen) return h('button', { className: 'dk-search', onClick: onOpen }, I('search'), h('span', null, ph), kbd ? h('kbd', null, kbd) : null)
  return h('label', { className: 'dk-search' }, I('search'), h('input', { value, placeholder: trx(ph), onChange: (e) => onChange(e.target.value), 'aria-label': trx(ph) }), kbd ? h('kbd', null, kbd) : null)
}
// 分组小标题：“群 · 3”，右边可以放一个链接
const DkGh = ({ children, right }) => h('div', { className: 'dk-gh' }, h('span', null, children), right ? h('span', { className: 'dk-gh-r' }, right) : null)
// 列表行（58px）：头像 | 第一行（名字、标签、右边时间）/ 第二行（灰字、右边小图标）| 尾巴（未读数、按钮）
function DkRow({ av, title, tags, tm, sub, subR, need, badge, mute, trail, on, onClick, compact, title2, menu, drag }) {
  return h(onClick ? 'button' : 'div', { className: 'dk-row' + (on ? ' on' : '') + (compact ? ' compact' : ''), onClick, title: title2, onContextMenu: menu ? (e) => dkCtx(e, menu()) : undefined, ...(drag ? dkDragProps(drag.list, drag.id, drag.ids) : {}) },
    av ? h('span', { className: 'dk-row-av' }, av) : null,
    h('span', { className: 'dk-row-tx' },
      h('span', { className: 'dk-t1' }, h('b', null, title), tags, tm != null ? h('span', { className: 'dk-tm' }, tm) : null),
      sub != null || need ? h('span', { className: 'dk-t2' }, need ? h('span', { className: 'dk-need' }, '[需要你]') : null, h('span', { className: 'dk-t2x' }, sub), subR) : null),
    badge ? h('span', { className: 'dk-badge' + (mute ? ' mute' : '') }, badge > 99 ? '99+' : badge) : null,
    trail)
}
// 标签：tone = need / ok / brand / run / ag / dim / danger
const DkTag = ({ tone, children, icon }) => h('span', { className: 'dk-tg' + (tone ? ' ' + tone : '') }, icon ? I(icon) : null, children)
// 按钮：kind = pri / need / ghost / danger / 默认；size sm
const DkBtn = ({ kind, sm, icon, children, onClick, disabled, title }) => h('button', { className: 'dk-btn' + (kind ? ' ' + kind : '') + (sm ? ' sm' : ''), onClick, disabled, title }, icon ? I(icon) : null, children)
// 设置块和一行一行：k 左、v 右；能点的带箭头
const DkSec = ({ title, right, children, cls }) => h('div', { className: 'dk-sec' + (cls ? ' ' + cls : '') }, title ? h('h4', null, h('span', null, title), right ?? null) : null, children)
const DkKv = ({ k, small, v, onClick, children, danger, wide }) => h(onClick ? 'button' : 'div', { className: 'dk-kv' + (onClick ? ' click' : '') + (danger ? ' danger' : '') + (wide ? ' wide' : ''), onClick },
  k != null ? h('span', { className: 'dk-k' + (v == null || wide ? ' grow' : '') }, k, small ? h('small', null, small) : null) : null, v != null ? h('span', { className: 'dk-v' }, v) : null, children, onClick ? I('chevron-right') : null)
// 开关：用 DSH 的 Switch（键盘、读屏都对），没有就退回原生
function DkSw({ checked, onChange, label, disabled }) {
  if (DkP?.Switch) return h(DkP.Switch, { checked: !!checked, onChange, label: label ? trx(label) : undefined, disabled })
  return h('input', { type: 'checkbox', role: 'switch', className: 'dk-sw', checked: !!checked, disabled, 'aria-label': label, onChange: (e) => onChange(e.target.checked) })
}
const DkSwRow = ({ k, small, checked, onChange, disabled }) => h('div', { className: 'dk-kv' + (disabled ? ' off' : '') }, h('span', { className: 'dk-k grow' }, k, small ? h('small', null, small) : null), h(DkSw, { checked, onChange, label: k, disabled }))
// 提示条：plain（灰）/ need（橙）/ 默认（品牌色浅底）
const DkNote = ({ tone, icon = 'info', children }) => h('div', { className: 'dk-note' + (tone ? ' ' + tone : '') }, I(icon), h('span', null, children))
// 空的时候：Sho 的图 + 标题 + 一句话
const DkEmpty = ({ title, text, img, children }) => h('div', { className: 'dk-empty' }, h('img', { src: img ?? PC_SHO_FACE, alt: '' }), h('h3', null, title), text ? h('p', null, text) : null, children)
// 卡片（需要你、聊天里的审批卡）：头像 + 标题 + 小字 + 右边标签；下面缩进 42px 放引用、命令、按钮
const DkCard = ({ need, av, title, small, tag, children }) => h('div', { className: 'dk-ibc' + (need ? ' need' : '') },
  h('div', { className: 'dk-ibh' }, av, h('span', { className: 'dk-ibt' }, h('b', null, title), small ? h('small', null, small) : null), tag ?? null),
  children)
const DkQuote = ({ children }) => h('div', { className: 'dk-ibq' }, children)
const DkCmd = ({ children }) => h('div', { className: 'dk-acmd' }, children)
const DkActs = ({ children, right }) => h('div', { className: 'dk-ibf' }, children, h('span', { className: 'dk-sp' }), right ?? null)

// 头像：人是圆的（有图用图，没图用名字第一个字 + 按名字算的颜色）；Agent 是圆角方块；群是四格拼图
const DK_AVC = ['#3A58EE', '#0E7C86', '#D9577A', '#B7791F', '#7A5FD6', '#2F855A', '#C2410C', '#4B5168']
const dkHue = (s) => DK_AVC[[...String(s ?? '?')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % DK_AVC.length]
function DkAv({ name, sha, src, size = 'md', agent, color, top }) { // top：图是竖的立绘（助理自己换的形象），从上往下取，头不被裁掉
  useStore()
  const u = src ?? (sha ? mediaUrl(sha) : null)
  const cls = 'dk-av ' + size + (agent ? ' ag' : '') + (top ? ' dk-avtop' : '')
  if (u) return h('span', { className: cls + ' img', 'aria-hidden': true }, h('img', { src: u, alt: '' }))
  // 没起名字的人（只有鱼Sho号）：画一个人形，不拿号码的第一个数字当头像
  const noName = !name || /^鱼Sho号/.test(String(name))
  const ch = noName ? I('user-round') : String(name).trim().slice(0, 1)
  return h('span', { className: cls, style: { background: color ?? (noName ? '#8C92A6' : dkHue(ch)) }, 'aria-hidden': true }, ch) // 颜色按首字算：聊天消息里的头像只知道首字（chats.js dkTintAvs），两边才一样
}
// 电脑上的 Agent（DSH / Codex / Claude Code）：用手机里那套头像，套成圆角方块；status = run / need / off
const DkAgAv = ({ a, size = 'md', status }) => h('span', { className: 'dk-avw' }, h('span', { className: 'dk-av ag img ' + size }, h(AgentAv, { name: a, size: size === 'sm' ? 32 : size === 'xs' ? 22 : size === 'lg' ? 72 : 40 })), status ? h('span', { className: 'dk-st ' + status }) : null)
// 群头像：用手机里的拼图（成员头像 / 颜色 / 图），套成圆角方块
const DK_GTINTS = ['#3A58EE', '#0E7C86', '#D9577A', '#B7791F', '#7A5FD6', '#2F855A', '#C2410C', '#0369A1']
function DkGroupAv({ g, size = 'md' }) {
  const av = g?.avatar, n = g?.count ?? g?.members?.length ?? 2
  if ((av?.kind === 'img' && av.sha) || (av?.kind === 'color' && n <= 1)) return h('span', { className: 'dk-av ag img grp ' + size }, h(GroupAv, { g, size: size === 'sm' ? 32 : size === 'lg' ? 72 : 40 }))
  const bg = av?.kind === 'color' && typeof GCOLORS !== 'undefined' ? GCOLORS[av.c] ?? GCOLORS[0] : DK_GTINTS[[...String(g?.gid ?? g?.name ?? '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % DK_GTINTS.length]
  const ch = [...String(g?.name ?? '群').replace(/^我的\s*/, '').trim()][0] ?? '群'
  return h('span', { className: 'dk-av ag grp dk-gini ' + size, style: { background: bg }, 'aria-hidden': true }, ch)
}
// Sho 酱（工作秘书 / 助理）的头像
const DkShoAv = ({ size = 'md' }) => h('span', { className: 'dk-av ag img ' + size }, h(Av, { kind: 'sho' }))

// 好友显示名：备注 > 名字 > 鱼Sho号（不会出现“号码显示两遍”）
const dkFname = (f) => (f ? f.remark || f.name || (f.number ? '鱼Sho号 ' + f.number : '好友') : '好友')
const dkFriend = (pk) => (store.net?.social?.friends ?? []).find((f) => f.pk === pk)
// 时间：今天显示 14:06，昨天显示“昨天”，再早显示 11-23
function dkTime(t) {
  if (!t) return ''
  const d = new Date(t), n = new Date(), y = new Date(n.getTime() - 86400000)
  if (d.toDateString() === n.toDateString()) return d.toTimeString().slice(0, 5)
  if (d.toDateString() === y.toDateString()) return tr('昨天')
  return String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

// 名字和后面的中文之间：名字以字母、数字结尾时空一格（“鱼Sho号 787442 想加你”）
const dkN = (name) => (/[A-Za-z0-9]$/.test(String(name ?? '')) ? name + ' ' : name)

// 同一台电脑上旧的单独连接器（和这台电脑同名、不是这台电脑自己的设备身份）：手机里会出现两台同名的电脑，要提示二选一
// 能派活的别的电脑：不是这台、三天内在线过（这台电脑上旧连接器留下的记录、早就不用的电脑不再出现在“交给谁”和设备条里；圈子和设置里照样能看到、能删）
const dkLiveOthers = (net) => (net?.members ?? []).filter((m) => m.pk !== net?.pcLogin?.deviceId && Date.now() - (m.lastSeen ?? 0) < 3 * 86400_000)
const dkDupConn = (net, conn) => (conn?.on && conn.name ? (net?.members ?? []).find((m) => m.pk !== net?.pcLogin?.deviceId && m.name === conn.name) ?? null : null)

// 手机里的某一页原样放进电脑版的主区（三级页面）：动态详情、通知、二维码、我的状态…… 电脑版没单独写的都走这里，免得点了“还没做”或没反应
const DK_LEGACY_PAGES = () => ({ addfriend: AddFriendPage, newgroup: NewGroupPage, computers: ComputersPage, groupinfo: GroupInfoPage, post: PostPage, fagent: FriendAgentPage,
  moment: MomentPage, notices: NoticesPage, myqr: MyQrPage, groupqr: GroupQrPage, groupjoin: GroupJoinPage, presence: PresencePage, clear: ClearPage, about: AboutPage, privacy: PrivacyPage, submit: SubmitPage, worksum: WorkSumPage, search: SearchPage })
function DkLegacyPage({ p, pop, push }) {
  const P = DK_LEGACY_PAGES()[p?.kind]
  if (!P) return h(DkEmpty, { title: '这一页还没做电脑版' })
  return h(P, { ...p, pop, push })
}

// ── 右键菜单（电脑上的习惯：会话、圈子里的每一行都能右键）。items：{ label, icon, go, danger } 或 '-'（分隔线）
let dkCtxSet = null
function dkCtx(e, items) { e.preventDefault(); e.stopPropagation(); const xs = (items ?? []).filter(Boolean); if (!xs.some((x) => x !== '-')) return; dkCtxSet?.({ x: e.clientX, y: e.clientY, items: xs }) }
function DkCtxHost() {
  const [m, setM] = useState(null), box = useRef(null)
  useEffect(() => { dkCtxSet = setM; const close = () => setM(null); const key = (e) => { if (e.key === 'Escape') close() }; addEventListener('blur', close); addEventListener('keydown', key); addEventListener('resize', close); return () => { dkCtxSet = null; removeEventListener('blur', close); removeEventListener('keydown', key); removeEventListener('resize', close) } }, [])
  useEffect(() => { box.current?.querySelector('button')?.focus() }, [m])
  if (!m || !m.items.length) return null
  const n = m.items.filter((x) => x !== '-').length, hgt = n * 34 + m.items.filter((x) => x === '-').length * 9 + 12
  return h('div', { className: 'yu-pc dk-ctx-scrim', onMouseDown: (e) => { if (e.target === e.currentTarget) setM(null) }, onContextMenu: (e) => { e.preventDefault(); setM(null) } },
    h('div', { ref: box, className: 'dk-ctx', role: 'menu', style: { left: Math.max(4, Math.min(m.x, innerWidth - 228)), top: Math.max(4, Math.min(m.y, innerHeight - hgt - 8)) } },
      m.items.map((it, i) => it === '-' ? h('hr', { key: i }) : h('button', { key: i, role: 'menuitem', className: it.danger ? 'danger' : '', onClick: () => { setM(null); it.go() } }, it.icon ? I(it.icon) : h('span', { className: 'i' }), trx(it.label)))))
}

// ── 确认框 / 输入框（12-02）：代替浏览器自带的 confirm / prompt（插件版里 prompt 直接报错，样子也和别的弹窗不一样）。
//    居中、遮罩、Esc 或点遮罩 = 取消、Enter = 确定；危险操作的按钮是红的。用法：if (await dkConfirm('删掉？', { danger: true, ok: '删掉' }))
let dkAskSet = null
const dkAsk = (o) => new Promise((resolve) => { if (!dkAskSet) return resolve(o.input ? null : false); dkAskSet({ ...o, resolve }) })
const dkConfirm = (text, o = {}) => dkAsk({ text, ...o })
const dkPrompt = (text, o = {}) => dkAsk({ text, input: true, ...o })
function DkAskHost() {
  const [a, setA] = useState(null), [v, setV] = useState(''), box = useRef(null)
  useEffect(() => { dkAskSet = (o) => { setV(o.value ?? ''); setA(o) }; return () => { dkAskSet = null } }, [])
  useEffect(() => { if (a) setTimeout(() => (box.current?.querySelector('input') ?? box.current?.querySelector('button.ok'))?.focus(), 0) }, [a])
  if (!a) return null
  const done = (ok) => { setA(null); a.resolve(a.input ? (ok ? v : null) : ok) }
  return h('div', { className: 'yu-pc dk-ask-scrim', onMouseDown: (e) => { if (e.target === e.currentTarget) done(false) }, onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false) } else if (e.key === 'Enter' && (a.input || e.target.tagName !== 'BUTTON')) { e.preventDefault(); done(true) } } },
    h('div', { ref: box, className: 'dk-ask', role: 'alertdialog', 'aria-modal': true, 'aria-label': a.title ?? a.text },
      a.title ? h('h3', null, a.title) : null,
      h('p', null, a.text),
      a.input ? h('input', { value: v, onChange: (e) => setV(e.target.value), maxLength: a.max ?? 60, 'aria-label': a.text }) : null,
      h('div', { className: 'dk-ask-btns' },
        h('button', { className: 'cancel', onClick: () => done(false) }, a.cancel ?? tr('取消')),
        h('button', { className: 'ok' + (a.danger ? ' danger' : ''), onClick: () => done(true) }, a.ok ?? tr('确定')))))
}
// 长路径只留最后两层（12-04：设置里“收到的文件”原来显示完整的用户目录，还和右边的大小叠在一起）
const dkShortPath = (p) => { const t = String(p ?? ''), BS = String.fromCharCode(92), sep = t.includes(BS) ? BS : '/', parts = t.split(sep).filter(Boolean); return parts.length > 2 ? '…' + sep + parts.slice(-2).join(sep) : t }
