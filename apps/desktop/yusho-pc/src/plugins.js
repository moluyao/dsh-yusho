const dkR = {} // DSH 的远程接口（插件、MCP、预设、技能），apply 里一个个注入后填上
// ── 插件（v6 §10）：插件、技能、MCP、子 Agent 合成一个列表，按用途分组；类型只做小标签；能按来源筛
//    数据都是 DSH 自己的（pluginManager / skills / mcpManager）加鱼Sho 内核的 MCP；开关、安装走 DSH 的接口。
//    DSH 原来的插件管理页（装、配置、市场）一个不少：“去市场找更多”“DSH 插件管理”都跳过去
const DK_USES = ['写代码', '写文档', '做视频', '连外部服务', '聊天与陪伴', '其他']
const DK_TYPEC = { 插件: '#4B5168', 技能: '#7A5FD6', MCP: '#0E7C86', '子 Agent': '#1F2328' }
// DSH 的运行配置包（底座、网页、无界面、SDK…）不是“本事”，不列
const DK_INFRA = /^@deepseek-ai\/dsh-(base|web-app|acp-app|headless|sdk-app|sdk-minimal)$/
// 按用途分：先看已知的名字，再按名字和说明里的词猜
const DK_USE_OF = { 'subagent-codex': '写代码', 'subagent-claude-code': '写代码', 'tool-worktree': '写代码', 'forge-bundle': '写代码', 'terminal-bundle': '写代码', 'inspector-profile': '写代码', 'ralph-bundle': '写代码', 'liveshare': '写代码', 'diagnose-windows-sandbox-acl': '写代码', 'dsh-doc': '写代码', 'make-app': '写代码',
  office: '写文档', 'weekly-report': '写文档', 'meeting-notes': '写文档', 'reading-notes': '写文档', 'writing-polish': '写文档', 'daily-brief': '写文档', 'study-plan': '写文档', 'cot-translation-bundle': '写文档',
  'huashu-motion': '做视频', 'voice-input-bundle': '聊天与陪伴', 'sho-stickers': '聊天与陪伴', 'make-skin': '聊天与陪伴', 'app-icon': '聊天与陪伴', yusho: '聊天与陪伴',
  'cua-bundle': '连外部服务', 'cua-mcp': '连外部服务', 'deepseek-chat-import': '连外部服务', 'plugin-market-bundle': '连外部服务' }
function dkUseOf(key, text) {
  const k = String(key).replace(/^@deepseek-ai\/dsh-(experimental-)?/, '')
  if (DK_USE_OF[k]) return DK_USE_OF[k]
  const t = (k + ' ' + text).toLowerCase()
  if (/opencli|browser|mcp|api|github|http|网页|浏览器|联网|外部/.test(t)) return '连外部服务'
  if (/video|motion|视频|动画|剪辑/.test(t)) return '做视频'
  if (/code|git|test|lint|编程|代码|终端/.test(t)) return '写代码'
  if (/doc|word|excel|ppt|pdf|markdown|文档|报告|笔记|写作|翻译/.test(t)) return '写文档'
  if (/voice|chat|陪|聊天|语音|表情/.test(t)) return '聊天与陪伴'
  return '其他'
}
const dkLoc = (m) => (typeof m === 'string' ? m : m ? (UI_LANG === 'en' ? m.en : m['zh-CN'] ?? m.zh ?? m['zh-Hans']) ?? m.en ?? Object.values(m)[0] : '')
const dkUnwrap = (x) => (x && typeof x === 'object' && 'ok' in x ? (x.ok ? x.value : Promise.reject(new Error(x.error?.message ?? '没成功'))) : x && typeof x === 'object' && 'value' in x ? x.value : x)

async function dkLoadPlugins() {
  const out = []
  // 鱼Sho 自己（核心，不能关）
  out.push({ key: 'yusho', type: '插件', name: '鱼Sho', desc: tr('会话、圈子、Sho 酱、工作台、接单——这个窗口里鱼Sho 的部分'), src: '内置', core: true, phone: true })
  try {
    const v = await dkUnwrap(await dkR.pluginManager?.listBundles())
    for (const b of v?.bundles ?? v ?? []) {
      if (DK_INFRA.test(b.name)) continue
      const sub = /subagent/.test(b.name), mcp = /-mcp$/.test(b.name)
      // Codex / Claude Code 子 Agent：电脑版启动时就带上（不经插件管理装），所以这里显示“已开、电脑版带的”
      out.push({ key: b.name, type: sub ? '子 Agent' : mcp ? 'MCP' : '插件', name: dkLoc(b.meta?.title) || b.name.replace(/^@deepseek-ai\//, ''), desc: dkLoc(b.meta?.description) || b.description || '', src: b.official || /^@deepseek-ai\//.test(b.name) ? 'DSH 官方' : '第三方', bundle: b.name, on: sub ? true : !!b.enabled, fixed: sub, fixedWhy: sub ? tr('电脑版带的') : null, installed: b.installed || b.availability === 'installation' || sub, img: sub ? (/codex/.test(b.name) ? 'codex' : 'claude') : null,
        icon: typeof b.meta?.icon === 'string' && b.meta.icon.startsWith('data:image/') ? b.meta.icon : null, // 插件自己带的图（DSH 读好的 base64），没有再用默认图
        need: !sub && b.availability === 'missing' && !!b.installTarget }) // DSH 官方目录里有、这台电脑还没装的：显示“安装”，点了去 DSH 的详情页装（有进度、兼容检查）
    }
  } catch (e) { out.push({ key: 'err-b', type: '插件', name: tr('读不到 DSH 的插件'), desc: e.message, src: 'DSH 官方', broken: true }) }
  try {
    const ss = pcCtx?.get('sessions')?.list?.getSnapshot?.(), sid = ss?.ids?.[0]
    const k = sid ? await dkUnwrap(await dkR.skills?.list({ sessionId: sid })) : null
    for (const s of k?.skills ?? k ?? []) {
      if (/^(make-app|app-icon|make-skin)$/.test(String(s.name))) continue // 小应用、皮肤是手机上的功能，电脑版不放（v6）
      const p =String(s.path ?? '').replace(/\\/g, '/')
      const src = /\/app\/skills\//.test(p) ? '鱼Sho 带的' : /@deepseek-ai\/|^undefined$|^$/.test(p) ? 'DSH 官方' : /\/data\/(my-)?skills\//.test(p) ? '自己做的' : '第三方'
      out.push({ key: 'skill:' + s.name, type: '技能', name: s.name, desc: s.description ?? '', src, phone: src === '鱼Sho 带的', path: s.path })
    }
  } catch {}
  try {
    const it = dkR.mcpManager?.watch?.(), iter = it?.[Symbol.asyncIterator]?.()
    if (iter) { const r = await Promise.race([iter.next(), new Promise((z) => setTimeout(() => z({ value: [] }), 2500))]); iter.return?.(); for (const m of dkUnwrap(r.value) ?? []) out.push({ key: 'mcp:' + m.name, type: 'MCP', name: m.name, desc: tr('状态：') + (m.status ?? (m.configured ? tr('已配置') : '')), src: '自己加的' }) }
  } catch {}
  try { const j = await api('GET', '/api/mcp'); for (const m of j.servers ?? []) out.push({ key: 'kmcp:' + m.name, type: 'MCP', name: m.name, desc: m.url, src: '自己加的', phone: true }) } catch {}
  return out.map((x) => ({ ...x, use: x.use ?? dkUseOf(x.key.replace(/^skill:/, ''), x.name + ' ' + x.desc) }))
}


// ── 插件页（12-01 用户：图标像占位、“你做的”不通顺、整体难看）：
//    一张张卡片排成网格（按用途分组）。卡片：图标 40（插件自己的图 → DSH 的默认插件图 → 同一种中性圆角方块）| 名字 13/600、类型和来源小标签、一行说明 | 右边开关或“安装”
//    来源筛选用 DSH 的分段控件（插件管理页同一个），放在页头下面那一条的右边；“你做的”改叫“自己做的”
const DK_SRCS = [['全部来源', '全部来源'], ['官方', '官方'], ['第三方', '第三方'], ['自己做的', '自己做的']]
const DK_TYPE_EN = { 插件: 'Plugin', 技能: 'Skill', '子 Agent': 'Sub-agent' }
function DkPlIcon({ x }) {
  if (x.img) return h('span', { className: 'dk-plic2 ag' }, h(DkAgAv, { a: x.img, size: 'md' }))
  if (x.core) return h('span', { className: 'dk-plic2 img' }, h('img', { src: PC_SHO_FACE, alt: '' }))
  if (x.icon) return h('span', { className: 'dk-plic2 img' }, h('img', { src: x.icon, alt: '' }))
  if (x.type === '插件' && DkP?.PluginArtworkDefault) return h('span', { className: 'dk-plic2 art' }, h(DkP.PluginArtworkDefault, { size: 40 }))
  return h('span', { className: 'dk-plic2 glyph' }, I(x.type === '技能' ? 'book-open' : x.type === 'MCP' ? 'link' : x.type === '子 Agent' ? 'bot' : 'layout-grid'))
}
function DkSrcFilter({ value, onChange }) {
  const label = trx('按来源')
  if (DkP?.SegmentedTabs) return h(DkP.SegmentedTabs, { size: 'sm', label, value, onChange, items: DK_SRCS.map(([k, l]) => ({ value: k, label: trx(l), id: 'dk-plsrc-' + k })) })
  return h(DkSeg, { items: DK_SRCS, value, onChange, label })
}

function DkPlugins() {
  const { dkR: rev } = useStore()
  const [srcOpen, setSrcOpen] = useState(false) // “源”：插件市场的地址（11-29 审核：放插件页，不放工作台）
  const [items, setItems] = useState(null), [use, setUse] = useState('全部'), [src, setSrc] = useState('全部来源'), [q, setQ] = useState(''), [busy, setBusy] = useState('')
  const load = () => dkLoadPlugins().then(setItems).catch(() => setItems([]))
  useEffect(() => { load() }, [rev])
  const nav = () => pcCtx?.get('pluginNavigation')
  const detail = (x) => nav()?.openBundle?.(x.bundle) ?? pcCtx?.get('layout')?.selectPanel('plugins')
  const toggle = async (x, on) => {
    setBusy(x.bundle)
    try {
      const r = await dkUnwrap(await dkR.pluginManager.setBundleEnabled(x.bundle, on))
      pcToast(r?.application === 'restart-required' ? tr('改好了，重启鱼Sho 后生效') : on ? tr('开了：') + x.name : tr('关了：') + x.name)
      await load()
    } catch (e) { pcToast(e.message, true) }
    setBusy('')
  }
  const okSrc = (x) => src === '全部来源' || (src === '自己做的' ? x.src === '自己做的' || x.src === '自己加的' : src === '第三方' ? x.src === '第三方' : x.src === 'DSH 官方' || x.src === '内置' || x.src === '鱼Sho 带的')
  const ql = q.trim().toLowerCase()
  const list = (items ?? []).filter((x) => (use === '全部' || x.use === use) && okSrc(x) && (!ql || (x.name + ' ' + x.desc).toLowerCase().includes(ql)))
  // 每组里：开着的、装了的在前，再按名字
  const rank = (x) => (x.core ? 0 : x.on ? 1 : x.installed ? 2 : 3)
  const sorted = (xs) => xs.slice().sort((a, b) => rank(a) - rank(b) || String(a.name).localeCompare(String(b.name), 'zh-CN'))
  const ctl = (x) => x.core ? h(DkTag, null, '内置')
    : x.need ? h(DkBtn, { sm: true, icon: 'download', onClick: () => detail(x) }, '安装')
    : x.bundle ? (x.fixed ? h('span', { className: 'dk-plfix', title: x.fixedWhy }, h(DkSw, { checked: true, disabled: true, label: x.name }))
      : h(DkSw, { checked: !!x.on, disabled: busy === x.bundle, onChange: (v) => toggle(x, v), label: x.name }))
    : null
  const card = (x) => h('div', { key: x.key, className: 'dk-plc' + (x.broken ? ' bad' : '') + (x.bundle && !x.on && !x.fixed ? ' off' : '') },
    h(DkPlIcon, { x }),
    h('span', { className: 'dk-plc-tx' },
      h('span', { className: 'dk-plc-t' }, h('b', { title: x.name }, (x.type === '技能' ? '/' : '') + x.name)),
      h('span', { className: 'dk-plc-tags' }, h(DkTag, null, UI_LANG === 'en' ? DK_TYPE_EN[x.type] ?? x.type : x.type), h(DkTag, { tone: 'dim' }, tr(x.src)), x.fixedWhy ? h(DkTag, { tone: 'dim' }, x.fixedWhy) : null, x.phone ? h(DkTag, { tone: 'brand' }, '手机也能用') : null),
      h('small', { title: x.desc || undefined }, x.desc || tr('没有说明'))),
    h('span', { className: 'dk-plc-r' }, ctl(x), x.bundle ? h(DkIb, { icon: 'chevron-right', tip: '详情和配置', onClick: () => detail(x) }) : null))
  if (srcOpen) return h(DkRoot, null, h(DkSources, { onBack: () => setSrcOpen(false) }))
  return h(DkRoot, { cls: 'dk-plpage' },
    h(DkHead, { title: '插件', sub: 'Agent 会的本事：插件、技能、MCP、子 Agent 都在这一个列表里', right: [
      h('label', { key: 's', className: 'dk-search inhead' }, I('search'), h('input', { value: q, placeholder: trx('搜插件'), onChange: (e) => setQ(e.target.value), 'aria-label': trx('搜插件') })),
      h(DkBtn, { key: 'src', kind: 'ghost', sm: true, icon: 'link', onClick: () => setSrcOpen(true) }, '源'),
      h(DkBtn, { key: 'm', sm: true, icon: 'layout-grid', onClick: () => nav()?.openList?.() ?? pcCtx?.get('layout')?.selectPanel('plugins') }, '去市场找更多')] }),
    h('div', { className: 'dk-plbar2' },
      h(DkChips, { items: [['全部', '全部'], ...DK_USES.map((u) => [u, u])], value: use, onChange: setUse, label: '按用途' }),
      h('span', { className: 'dk-sp' }),
      h(DkSrcFilter, { value: src, onChange: setSrc })),
    h('div', { className: 'dk-scroll' }, h('div', { className: 'dk-plwrap' },
      items == null ? h('p', { className: 'dk-hint' }, '读取中…')
        : list.length ? DK_USES.map((u) => { const xs = list.filter((x) => x.use === u); return xs.length ? h('section', { key: u, className: 'dk-plgrp' }, h('h3', null, tr(u), h('span', null, String(xs.length))), h('div', { className: 'dk-plgrid' }, sorted(xs).map(card))) : null })
        : h(DkEmpty, { title: '没有符合的插件', text: '换个用途或来源看看，或者去市场找更多' }),
      h('div', { className: 'dk-plfoot' },
        h('button', { className: 'dk-link', onClick: () => dkGo('yusho-account', { set: 'mcp' }) }, I('link'), '连一个外部工具（MCP）'),
        h('button', { className: 'dk-link', onClick: () => pcCtx?.get('layout')?.selectPanel('plugins') }, I('settings'), 'DSH 插件管理（安装、配置、实验性插件）')),
      h(DkNote, { tone: 'plain' }, 'Agent 给你做的网站和工具页技术上也是插件，放在“工作台”里，这里不重复列。子 Agent 每次开新进程、做完就关；要在手机上批权限、多轮补充的活，交给连着的电脑（连接器）。'))))
}
