// ── 固定到左栏（12-03 用户）：会话里的工作秘书、助理、好友、群、电脑上的 Agent，右键“固定到左栏”，
//    DSH 左栏的入口区（需要你、会话、圈子…下面）多一个它的入口，点了直接打开和它的对话（整页，不带会话列表）。
//    插件版里还能把鱼Sho 的一个功能（会话、圈子、助理…）固定成左栏里单独的入口（鱼Sho › 设置 › 左栏）。
//    为什么放在入口区、不放在“任务”那一栏：任务栏是 DSH 的工作区和任务（有自己的排序、拖动、归档），混进聊天对象会乱；
//    入口区本来就是“常去的地方”，和 DSH 自己的“自动化任务”“插件”一个层级。最多 8 个，存在这台电脑上。
const PIN_K = 'yu-pins', PIN_MAX = 8
const pinRead = () => { try { const xs = JSON.parse(localStorage.getItem(PIN_K) || '[]'); return Array.isArray(xs) ? xs.filter((x) => x && x.kind).slice(0, PIN_MAX) : [] } catch { return [] } }
const pinKey = (p) => p.kind + ':' + (p.pk ?? p.gid ?? p.to ?? '') + ':' + (p.agent ?? p.mod ?? '')
const pinHas = (p) => pinRead().some((x) => pinKey(x) === pinKey(p))
let pinDisposers = []
function pinTitle(p) {
  const S = store.net?.social
  if (p.kind === 'work') return workName()
  if (p.kind === 'life') return pcShoName || tr('助理')
  if (p.kind === 'files') return tr('我的手机')
  if (p.kind === 'friend') return dkFname((S?.friends ?? []).find((f) => f.pk === p.pk))
  if (p.kind === 'group') return (S?.groups ?? []).find((g) => g.gid === p.gid)?.name ?? tr('群')
  if (p.kind === 'agent') return dkAgName(p.agent)
  if (p.kind === 'mod') return tr(PC_HOST_TABS.find(([k]) => k === p.mod)?.[1] ?? '鱼Sho')
  return '鱼Sho'
}
function PinIcon({ p }) {
  useStore()
  const S = store.net?.social
  if (p.kind === 'work') return h('span', { className: 'yu-pin-av' }, h(DkShoAv, { size: 'xs' }))
  if (p.kind === 'life') return h('span', { className: 'yu-pin-av' }, h(DkGAgAv, { a: { phone: true, mine: true, agent: 'life', name: pinTitle(p) }, size: 'xs' }))
  if (p.kind === 'friend') { const f = (S?.friends ?? []).find((x) => x.pk === p.pk); return h('span', { className: 'yu-pin-av' }, h(DkAv, { name: dkFname(f), sha: f?.avatar, size: 'xs' })) }
  if (p.kind === 'group') { const g = (S?.groups ?? []).find((x) => x.gid === p.gid); return h('span', { className: 'yu-pin-av' }, g ? h(DkGroupAv, { g, size: 'xs' }) : I('users')) }
  if (p.kind === 'agent') return h('span', { className: 'yu-pin-av' }, h(DkAgAv, { a: p.agent, size: 'xs' }))
  if (p.kind === 'files') return h('span', { className: 'yu-pc-ic' }, I('smartphone'))
  if (p.kind === 'mod') return h('span', { className: 'yu-pc-ic' }, I(PC_HOST_TABS.find(([k]) => k === p.mod)?.[2] ?? 'layout-grid'))
  return null
}
// 打开固定的入口：一个聊天对象 = 和它的对话（页头 + 消息 + 输入框）；一个功能 = 那一页
function PinView({ p }) {
  if (p.kind === 'mod') { const V = p.mod === 'yusho-account' ? (props) => h(DkSettings, props) : PC_VIEWS[p.mod]; return V ? h(V) : null }
  const sel = p.kind === 'friend' ? { kind: 'friend', pk: p.pk } : p.kind === 'group' ? { kind: 'group', gid: p.gid } : p.kind === 'agent' ? { kind: 'agent', to: p.to, agent: p.agent } : { kind: p.kind }
  const [pane, setPane] = useState(false)
  return h(DkRoot, { cls: 'yu-pinview' }, h('div', { className: 'yu-pinview-col' },
    h(DkChatHead, { sel, pane, flipPane: (v) => setPane(typeof v === 'boolean' ? v : !pane) }),
    h(DkChatBody, { sel, onSel: (s) => dkGo('yusho-chat', s), onPane: () => dkGo('yusho-chat', sel) })))
}
function pinApply() {
  const ctx = pcCtx; if (!ctx) return
  for (const d of pinDisposers.splice(0)) { try { d() } catch {} }
  pinRead().forEach((p, i) => {
    const id = 'yusho-pin-' + i
    const wrap = PC_HOSTED ? (el) => h('div', { className: 'yu-pc yu-host-root' }, h('div', { className: 'yu' }, el)) : (el) => el
    try {
      pinDisposers.push(ctx.slots.register({ name: 'sidebar.panellist', id, order: -1 + i * 0.01, label: () => pinTitle(p) }, function YushoPinIcon() { return h(PinIcon, { p }) }))
      pinDisposers.push(ctx.slots.register({ name: 'main', key: id }, function YushoPinMain() { return wrap(h(PinView, { p })) }))
      pinDisposers.push(ctx.slots.register({ name: 'sidebar.panellist.trailing', id }, function YushoPinTrail({ wide }) {
        const { net } = useStore(), S = net?.social
        const n = p.kind === 'friend' ? (S?.friends ?? []).find((f) => f.pk === p.pk)?.unread : p.kind === 'group' ? (S?.groups ?? []).find((g) => g.gid === p.gid)?.unread : 0
        return n ? (wide ? h('span', { className: 'yu-pc-n' }, n > 99 ? '99+' : n) : h('span', { className: 'yu-pc-dot' })) : null
      }))
    } catch (e) { console.warn('[鱼Sho] 固定到左栏没成：', e?.message) }
  })
}
function pinToggle(p) {
  const xs = pinRead(), k = pinKey(p)
  if (xs.some((x) => pinKey(x) === k)) { localStorage.setItem(PIN_K, JSON.stringify(xs.filter((x) => pinKey(x) !== k))); pinApply(); pcToast(tr('从左栏取消了：') + pinTitle(p)); return }
  if (xs.length >= PIN_MAX) { pcToast(tr('左栏最多固定 8 个，先取消一个'), true); return }
  localStorage.setItem(PIN_K, JSON.stringify([...xs, p])); pinApply(); pcToast(tr('固定到左栏了：') + pinTitle(p))
}
/** 右键菜单里的那一项 */
const dkPinItem = (p) => ({ label: pinHas(p) ? '从左栏取消' : '固定到左栏', icon: 'pin', go: () => pinToggle(p) })
// 会话 / 圈子里好友、群的右键菜单：加上“固定到左栏”（放在原来的菜单后面）
const dkRowMenuBase = dkRowMenu
dkRowMenu = (kind, id, where) => { const xs = dkRowMenuBase(kind, id, where); if (!xs?.length || (kind !== 'friend' && kind !== 'group')) return xs; return [...xs, '-', dkPinItem(kind === 'friend' ? { kind, pk: id } : { kind, gid: id })] }
/** 会话列表里电脑上 Agent 那一行的右键菜单（以前没有） */
const dkAgentRowMenu = (to, agent) => [{ label: '发消息', icon: 'message-circle', go: () => dkGo('yusho-chat', { kind: 'agent', to, agent }) }, '-', dkPinItem({ kind: 'agent', to, agent })]
