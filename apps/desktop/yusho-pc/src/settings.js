// ── 设置（v6 §11）：左边按用途分组的导航，右边一页内容（最宽 680）。一处设完：鱼Sho 的、DSH 的都在这里，不再两套。
//    电脑自己的页（账号与设备、子 Agent、后台运行、外观、关于…）是电脑版写的；DSH 的设置段（账号、通用、模型、Agent 预设、远程连接）原样嵌进来；
//    App 那边细的设置页（模型和 DeepSeek 账号、权限与审批、消耗统计、主动找你、声音…）内容照用，外框是电脑版的
// 分组（12-01 按设置审计重排）：
//   AI：模型、消耗、审批（谁来批）、助理的权限（她能做什么）、工作秘书、DSH 能力（预设、子 Agent、MCP、联网与 Shell 本来都指向 DSH 插件页，合成一页）
//   助理：组名显示她现在的名字；语音识别是这台电脑的事，挪到“这台电脑”
//   聊天与通知：桌面通知、勿扰时段、隐私以前分在三页，合成一页
//   直连传文件并进“账号与设备”；关于页里重复的“建议与反馈”去掉
const DK_SETG_ALL = [
  ['你', [['profile', '我的资料', 'user-round'], ['account', '账号与设备', 'smartphone']]],
  ['AI', [['model', '模型', 'sparkles'], ['usage', '消耗统计', 'signal'], ['approvals', '审批', 'circle-check'], ['perms', '助理的权限', 'shield-check'], ['secretaries', '工作秘书', 'bot-message-square'], ['dshcap', 'DSH 能力', 'layout-grid']]],
  ['助理', [['persona', '人设', 'smile'], ['reach', '主动找你', 'bell'], ['voice', '声音', 'volume-2']]],
  ['聊天与通知', [['notify', '通知、勿扰与隐私', 'moon']]],
  ['这台电脑', [['appearance', '外观', 'palette'], ['lang', '语言 Language', 'globe'], ['background', '后台运行', 'monitor'], ['asr', '语音输入', 'mic'], ['storage', '存储', 'folder']]],
  ['其他', [['diag', '日志与诊断', 'file-text'], ['tours', '功能介绍', 'info'], ['feedback', '建议与反馈', 'message-square-text'], ['aboutapp', '关于鱼Sho', 'circle-dot'], ['dsh', 'DSH 的设置', 'settings']]],
]
// 插件版（12-02）：装在官方 DSH 里，模型用 DSH 自己的；外观、后台运行、语音输入是 DSH / 系统的事；DSH 能力、DSH 的设置就在 DSH 自己的设置里
const DK_SET_NOT_HOSTED = new Set(['model', 'dshcap', 'appearance', 'background', 'asr', 'dsh'])
const DK_SETG = PC_HOSTED ? [['鱼Sho', [['modules', '功能', 'layout-grid'], ['pins', '左栏', 'pin']]], ...DK_SETG_ALL.map(([g, l]) => [g, l.filter(([k]) => !DK_SET_NOT_HOSTED.has(k))]).filter(([, l]) => l.length)] : DK_SETG_ALL
// 插件版里，哪一页跟着哪个功能（这些功能都没开，这一页就不出现）
const DK_SET_MOD = { persona: ['assistant'], reach: ['assistant'], voice: ['assistant'], secretaries: ['secretary'], approvals: ['assistant', 'secretary', 'jiedan'], perms: ['assistant', 'secretary'] }
const dkSetVisible = (k) => !PC_HOSTED || !DK_SET_MOD[k] || DK_SET_MOD[k].some((m) => pcModOn(m))
// 以前的页名（别处的跳转、记住的上次打开的页）→ 现在在哪一页
const DK_SET_ALIAS = { assist: 'perms', quiet: 'notify', lanfiles: 'account', presets: 'dshcap', sub: 'dshcap', mcp: 'dshcap', dshai: 'dshcap' }
const dkSetKey = (x) => DK_SET_ALIAS[x] ?? x
const DK_SETS = DK_SETG.flatMap(([, l]) => l)
const DK_SET_PARENT = { aboutmore: 'aboutapp' } // 不在左边导航里的页，挂在哪一项下面
// App 那边的设置页（内容照用）：键 → 页面组件
const DK_SET_LEGACY = () => ({ profile: ProfilePage, model: ModelPage, usage: UsagePage, approvals: ApprovalsPage, secretaries: SecretariesPage, mcp: McpPage, persona: PersonaPage, reach: ReachPage, voice: VoicePage, quiet: QuietPage, lang: LangPage, diag: DiagPage, feedback: FeedbackPage, aboutmore: DkAboutMore })
const DK_SET_LEAD = { storage: '电脑上没有“备份与恢复”：聊天记录在手机上，换电脑扫码登录就同步过来；只在这台电脑上的，是下面这几个文件夹。',  tours: '每个功能一句话，想再看就点。', account: '这台电脑和手机是同一个身份，两边收同样的消息。', background: '关掉窗口不会断开：手机派来的活照样在这台电脑上做。', dshcap: 'DSH 自己的几项能力：Agent 预设、子 Agent、外部工具（MCP）、联网和终端。改了，DSH 的任务和助理马上用上。', approvals: 'Agent、工作秘书要做需要批准的事时，谁来点头：每次问你、让工作秘书先判断（拿不准的才问你），或者自动批准。', perms: '助理和工作秘书能替你做哪些事，拿不准时谁来定。', notify: '什么时候弹通知、什么时候别打扰你、谁能看到你的什么。', dsh: 'DSH 自己的设置：账号、通用、远程连接。模型在“设置 › 模型”里配。', model: '只配一次：DSH 的任务和助理用同一个模型列表。' }

// 账号与设备（v6）：这台电脑、登录着的设备、连着的电脑（只连了 Agent）、在另一台电脑上登录
function DkSetAccount() {
  const { net } = useStore()
  const [info, setInfo] = useState(null), [arm, setArm] = useState(false), [devs, setDevs] = useState([]), [conn, setConn] = useState(null)
  const [switching, startSwitch] = usePcSwitch()
  const load = () => { api('GET', '/api/pc/login').then(setInfo).catch(() => {}); api('GET', '/api/devices').then((j) => setDevs(j.devices ?? [])).catch(() => {}); api('GET', '/api/pc/connector').then(setConn).catch(() => {}) }
  useEffect(load, [])
  // 退出登录：先问一句（照 v6 的确认框）；退出时整页显示“正在退出”，带超时和出口
  if (switching) return ReactDOM?.createPortal ? ReactDOM.createPortal(pcWrap(h(PcSwitchScreen, { sw: switching })), document.body) : pcWrap(h(PcSwitchScreen, { sw: switching }))
  const out = async () => { if (!await dkConfirm(trx('退出这台电脑上的登录？会删掉这台电脑上的身份和聊天记录，手机上的不受影响。'), { danger: true, ok: trx('退出登录') })) return; try { await api('POST', '/api/pc/logout'); startSwitch('logout') } catch (e) { pcToast(e.message, true) } }
  const kick = (d) => api('POST', '/api/devices/kick', { id: d.id }).then(() => { pcToast(tr('让它退出了：') + d.name); load() }).catch((e) => pcToast(e.message, true))
  const forget = async (m) => { if (!await dkConfirm(trx('断开这台电脑？以后手机和这里都不能再派活给它，要重新扫连接码。'), { danger: true, ok: trx('断开') })) return; api('DELETE', '/api/members', { pk: m.pk }).then(() => { poll(); pcToast(tr('断开了：') + m.name) }).catch((e) => pcToast(e.message, true)) }
  const others = (net?.members ?? []).filter((m) => m.pk !== net?.pcLogin?.deviceId)
  const dup = dkDupConn(net, conn)
  return [
    dup ? h(DkNote, { key: 'dup', tone: 'need', icon: 'circle-alert' }, h('span', null, tr('这台电脑上还连着一个旧的单独连接器（同名「') + dup.name + tr('」），手机里会看到两台。鱼Sho 电脑版自己就能接单，先把旧的连接器关掉，再点右边的“断开旧的”。')), h(DkBtn, { kind: 'ghost', sm: true, onClick: () => forget(dup) }, '断开旧的')) : null,
    h(DkSec, { key: 'me', title: '这台电脑' },
      h(DkKv, { k: '状态', v: info?.loggedIn ? [h(DkTag, { key: 't', tone: 'ok' }, '已登录'), ' ' + (UI_LANG === 'en' ? 'Signed in by scanning with ' + (info.phone && info.phone !== '手机' ? info.phone : 'your phone') : '用「' + (info.phone || '手机') + '」扫码登录的') + (info.at ? ' · ' + new Date(info.at).toLocaleDateString(UI_LANG === 'en' ? 'en' : 'zh-CN') : '')] : tr('没登录') }),
      h(DkKv, { k: '鱼Sho号', v: (net?.number ?? '—') + (net?.fingerprint ? tr(' · 指纹 ') + net.fingerprint : '') }),
      h(DkKv, { k: '接单', v: conn?.on ? (conn.online ? tr('接单中：手机能把活派给这台电脑（') + conn.agents.map((a) => dkAgName(a)).join(dkL()) + tr('）') : tr('连不上中继')) : tr(conn?.why ?? '没开') }),
      h(DkKv, { k: '退出登录', small: '删掉这台电脑上的身份和聊天记录，手机上的不受影响' }, h(DkBtn, { kind: 'danger-o', sm: true, onClick: out }, '退出登录'))),
    h(DkSec, { key: 'devs', title: '登录着的设备' },
      devs.length ? devs.map((d) => h(DkKv, { key: d.id, wide: true, k: h('span', { className: 'dk-file' }, I(d.id === 'phone' ? 'smartphone' : 'laptop'), d.name), v: d.at ? tr('登录于 ') + new Date(d.at).toLocaleDateString(UI_LANG === 'en' ? 'en' : 'zh-CN') : '' }, d.id !== 'phone' ? h(DkBtn, { kind: 'danger', sm: true, onClick: () => kick(d) }, '让它退出') : h(DkTag, null, '主设备'))) : h('p', { className: 'dk-hint' }, '只有这台电脑')),
    h(DkSec, { key: 'm', title: '连着的电脑（只连了 Agent，没登录你的身份）' },
      others.length ? others.map((m) => h(DkKv, { key: m.pk, wide: true, k: h('span', { className: 'dk-file' }, I('laptop'), m.name), v: m.agents.map((a) => dkAgName(a)).join(dkL()) + (m.lastSeen ? tr(' · 最近在线 ') + ago(m.lastSeen) : '') }, h(DkBtn, { kind: 'ghost', sm: true, onClick: () => forget(m) }, '断开'))) : h('p', { className: 'dk-hint' }, '没有。在圈子 › 我的 Agent 里“+ 连一台电脑”')),
    h(DkSec, { key: 'o', title: '在另一台电脑上登录' }, h('p', { className: 'dk-hint' }, '在那台电脑上打开鱼Sho，用手机扫它显示的二维码，再在手机上点“允许”。以前的聊天记录会从手机同步过去。')),
  ]
}
// 子 Agent（v6）：Codex、Claude Code 能不能用；什么时候交给子 Agent、什么时候交给连着的电脑
function DkSetSub() {
  const [conn, setConn] = useState(null)
  useEffect(() => { api('GET', '/api/pc/connector').then(setConn).catch(() => {}) }, [])
  const has = (a) => conn?.agents?.includes(a)
  return [h(DkSec, { key: 'a' }, ['codex', 'claude'].map((a) => h(DkKv, { key: a, wide: true, k: h('span', { className: 'dk-file' }, h(DkAgAv, { a, size: 'xs' }), dkAgName(a)), v: has(a) ? tr('已装 · 用你本机的登录') : tr('没找到：在终端里登录一次 ') + (a === 'codex' ? 'codex' : 'claude') }, h(DkTag, { tone: has(a) ? 'ok' : 'dim' }, has(a) ? '可用' : '不可用')))),
    (conn?.hints ?? []).length ? h(DkNote, { key: 'h', tone: 'need' }, conn.hints.join(' ')) : null,
    h(DkNote, { key: 'n', tone: 'plain' }, '一次性的、不用你批的活交给子 Agent（做完就关，记录只能看）；要在手机上批权限、要多轮补充的活，交给连接器会话（手机派给这台电脑的活就是这样）。'),
]
}
// 联网搜索与 Shell：DSH 自己的“内置插件配置”（子智能体、网页搜索与获取、Agent 循环、终端）。表单是 DSH 插件页里的，点了直接打开那一项的配置页
function dkOpenDshItem(id) {
  pcCtx?.get('layout')?.selectPanel('plugins')
  let n = 0; const t = setInterval(() => { const el = document.querySelector('[data-plugin-item="' + id + '"]'); if (el || ++n > 30) { clearInterval(t); (el?.querySelector('button, a') ?? el)?.click() } }, 100)
}
const DkSetDshAi = () => h(DkSec, null,
  h(DkKv, { k: '网页搜索与获取', small: '用哪个搜索服务、网页怎么抓', onClick: () => dkOpenDshItem('web-search') }),
  h(DkKv, { k: '终端（Shell）', small: '每条命令最多跑多久、最多输出多少；电脑上直接用本机的终端，不需要手机上的“内置 Linux”', onClick: () => dkOpenDshItem('shell') }),
  h(DkKv, { k: 'Agent 循环', small: 'DSH 怎么派发工具调用', onClick: () => dkOpenDshItem('agent-loop') }))
// 后台运行（v6）：开机启动、关窗口留托盘、托盘未读数、桌面通知——打包成 EXE 后生效
const DK_BG = [['autostart', '开机自动运行', ''], ['tray', '关窗口后留在托盘', ''], ['traycount', '托盘图标上显示未读数', '']]
const DK_NOTI = [['n_need', '要你批的事', '在通知里就能批'], ['n_msg', '新消息', ''], ['n_done', '任务做完了', '']]
function DkSetBackground() {
  const { status } = useStore()
  if (status?.pcServer) return [h(DkNote, { key: 'n', tone: 'plain' }, '这是服务器版：鱼Sho 在服务器上一直跑着，浏览器关了也照样接单。开机自动启动用 systemd（说明里有现成的配置）。桌面通知用浏览器自己的通知，在“通知、勿扰与隐私”里开关。')]
  const [p, setP] = useState(() => { try { return JSON.parse(localStorage.getItem('yu-pc-bg') || '{}') } catch { return {} } })
  const [sh, setSh] = useState(pcShellState)
  useEffect(() => { if (!PC_SHELL) return; pcShellSubs.add(setSh); pcShellSend({ type: 'hello' }); return () => pcShellSubs.delete(setSh) }, [])
  const on = (k) => p[k] ?? true, set = (k, v) => { const n = { ...p, [k]: v }; setP(n); localStorage.setItem('yu-pc-bg', JSON.stringify(n)) }
  const shOn = (k) => (sh ? !!sh[k] : on(k)), shSet = (k, v) => (PC_SHELL ? pcShellSend({ type: 'prefs', [k]: v }) : set(k, v))
  return [PC_SHELL ? (sh ? h(DkNote, { key: 'n', tone: 'plain' }, tr('鱼Sho 电脑版 ') + sh.version) : null) : h(DkNote, { key: 'n', tone: 'plain' }, '现在是在浏览器里开的；打包成鱼Sho 电脑版（EXE）之后，开机启动和托盘这几项才起作用。'),
    h(DkSec, { key: 'a' }, DK_BG.map(([k, t, s]) => h(DkSwRow, { key: k, k: t, small: s || null, checked: PC_SHELL ? shOn(k) : false, disabled: !PC_SHELL, onChange: (v) => shSet(k, v) }))),
    h(DkSec, { key: 'b' }, h(DkKv, { k: '桌面通知', small: '在“通知、勿扰与隐私”里', onClick: () => dkGo('yusho-account', { set: 'notify' }) }))]
}
// DSH 的设置段，原样嵌进来（DSH 的账号、通用、模型、远程连接）
function DkSetDsh({ rfs, ids }) {
  if (typeof rfs !== 'function') return h(DkSec, null, h(DkKv, { k: '打开 DSH 的设置', onClick: () => document.querySelector('button[aria-label="账号菜单"], button[aria-label="Account menu"]')?.click() }))
  return ids.map((id) => h('div', { key: id, className: 'dk-dshsec' }, rfs('settings.section.view', { id, close: () => {} })))
}
function DkSettings(props) {
  const [go] = useDkGo('yusho-account', null), comp = useCompanion()
  const [k, setK0] = useState(() => dkSetKey(localStorage.getItem('yu-pc-set') || 'account')), [sub, setSub] = useState(null)
  const setK = (x) => { setSub(null); setK0(dkSetKey(x)) }
  useEffect(() => { if (go?.set) { setK(go.set); if (go.sub) setSub(go.sub) } }, [go])
  useEffect(() => { localStorage.setItem('yu-pc-set', k) }, [k])
  const title = (sub && DK_SUB_T[sub.kind]) || DK_SETS.find((x) => x[0] === k)?.[1] || (k === 'aboutmore' ? '开源许可、用户协议、隐私' : '')
  const L = DK_SET_LEGACY()[k]
  // 照用的 App 页里点到别的页：设置里有的就切过去，助理去 Sho 酱，技能去插件，别的在这里打开那一页
  const lpush = (p) => { if (!p?.kind) return; if (DK_SETS.some((x) => x[0] === dkSetKey(p.kind))) return setK(p.kind); if (p.kind === 'skills' || p.kind === 'skill') return dkGo('yusho-plugins'); if (p.kind === 'assistant') return dkGo('yusho-sho'); if (DK_LEGACY_PAGES()[p.kind]) setSub(p) }
  // 二级页：标题上面一行“‹ 上一级”，左边导航保持上一级选中（11-30 审计：以前二级页没有返回、导航也不亮）
  const parent = sub ? k : DK_SET_PARENT[k] ?? null, parentT = parent ? DK_SETS.find((x) => x[0] === parent)?.[1] : null
  const back = parent ? () => (sub ? setSub(null) : setK(parent)) : null
  const body = sub ? h('div', { className: 'dk-setlegacy' }, h(DkLegacyPage, { p: sub, pop: () => setSub(null), push: lpush })) : k === 'aboutapp' ? h(DkSetAbout, { go: setK }) : k === 'tours' ? h(DkSetTours, { go: setK }) : k === 'account' ? [h(DkSetAccount, { key: 'a' }), h(DkSec, { key: 'lh', title: '直连传文件' }), h(DkSetLan, { key: 'l' })] : k === 'dshcap' ? h(DkSetCaps, { rfs: props.renderFactorySlot, push: lpush }) : k === 'perms' ? h(DkSetPerms) : k === 'notify' ? h(DkSetNotify, { push: lpush }) : k === 'background' ? h(DkSetBackground)
    : k === 'appearance' ? h('div', { className: 'dk-setlegacy' }, h(PcLookPage, { pop: NOBACK }))
    : k === 'approvals' ? h(DkSetApprove)
    : k === 'modules' ? h(DkSetModules)
    : k === 'pins' ? h(DkSetPins)
    : k === 'storage' ? h(DkSetStorage)
    : k === 'asr' ? h(DkSetAsr)
    : k === 'dsh' ? h(DkSetDsh, { rfs: props.renderFactorySlot, ids: ['account', 'general', 'remote-connection'] })
    : k === 'persona' ? h(DkSetPersona, { L, push: lpush })
    : L ? h('div', { className: 'dk-setlegacy' }, h(L, { pop: NOBACK, push: lpush }))
    : h(DkEmpty, { title: '这一页还没做' })
  return h(DkRoot, null, h(DkSplit, {
    list: [h(DkLh, { key: 'h', title: '设置' }),
      h('nav', { key: 'n', className: 'dk-setnav', 'aria-label': trx('设置') }, DK_SETG.map(([g, l0]) => [l0, l0.filter(([kk]) => dkSetVisible(kk))]).filter(([, l]) => l.length).map(([l0, l]) => DK_SETG.find((x) => x[1] === l0)).map(([g, l0]) => [g, l0.filter(([kk]) => dkSetVisible(kk))]).map(([g, l]) => [h('h6', { key: 'h' + g }, g === '助理' ? dkShoName(comp) : g), ...l.map(([kk, t, ic]) => h('button', { key: kk, className: k === kk || DK_SET_PARENT[k] === kk ? 'on' : '', 'aria-current': k === kk ? 'page' : undefined, onClick: () => setK(kk) }, I(ic), t))]))],
    main: h('div', { className: 'dk-scroll' }, h('div', { className: 'dk-setpage' }, h('div', { className: 'dk-sethead' }, back ? h('button', { className: 'dk-setback', onClick: back, title: tr('返回') + (parentT ? dkC() + tr(parentT) : ''), 'aria-label': tr('返回') }, I('chevron-left')) : null, h('h2', null, title)), DK_SET_LEAD[k] ? h('p', { className: 'dk-lead' }, DK_SET_LEAD[k]) : null, body)),
  }))
}

// 关于（v6）：大图标、名字、版本（鱼Sho 电脑版 · 内置的 DSH）、检查更新、建议与反馈、更多（开源许可、协议）
const dkEditionKey = (s) => (s?.pcHosted ? 'plugin' : s?.pcServer ? 'server' : 'pc')

const dkEdition = (s) => ({ plugin: '插件版', server: '服务器版', pc: '电脑版' })[dkEditionKey(s)]

// 电脑这几种还没有自动更新（手机的更新提示是手机安装包的，不读）：说清楚各自怎么换新版本

const DK_UPDATE_HOW = {

  pc: '新版本在官网 yusho.chat 发布：下载安装包，直接装在原来的位置，会先关掉正在跑的鱼Sho，你的数据不动',

  server: '拿到新的安装包后：npm i -g 新的安装包，再重启服务（systemctl restart yusho）。数据目录不动',

  plugin: '拿到新的插件包后：dsh plugin --profile web add 新的插件包，再重启 DSH。数据在 DSH 家目录的 yusho 文件夹里，不动',

}

function DkSetAbout({ go }) {
  const { status } = useStore()
  const [dshv, setDshv] = useState('')
  useEffect(() => { (async () => { try { const v = await dkUnwrap(await dkR.pluginManager?.listBundles()); const b = (v?.bundles ?? v ?? []).find((x) => x.name === '@deepseek-ai/dsh-base'); if (b?.version) setDshv(b.version) } catch {} })() }, [])
  return [h('div', { key: 'h', className: 'dk-hero big' }, h('img', { src: PC_SHO_FACE, alt: '' }), h('h3', null, '鱼Sho'), h('p', null, tr(dkEdition(status)) + ' ' + (status?.appVersion || tr('开发版')) + (status?.appVersion ? tr(status.appChannel === 'release' ? ' · 正式版' : ' · 测试版') : '') + (dshv ? (status?.pcHosted ? tr(' · 装在 DSH ') : tr(' · 内置 DSH ')) + dshv : ''))),
    h(DkSec, { key: 's' },
      dkEditionKey(status) === 'pc' && PC_SHELL ? h(DkPcUpdate, { key: 'u' }) : dkEditionKey(status) === 'plugin' ? h(DkPluginUpdate, { key: 'u' }) : h(DkKv, { k: '怎么更新', small: DK_UPDATE_HOW[dkEditionKey(status)] }),
      h(DkKv, { k: '开源许可、用户协议、隐私', onClick: () => go('aboutmore') })),
    h(DkNote, { key: 'n', tone: 'plain' }, status?.pcHosted ? '鱼Sho 插件版装在你的 DeepSeek Harness（DSH）里：DSH 原来的任务、插件、模型、自动化都在，鱼Sho 加上会话、圈子、助理、工作台和接单，用的是这个 DSH 里配好的模型。' : '鱼Sho ' + dkEdition(status) + '建在完整的 DeepSeek Harness（DSH）上：DSH 原来的任务、插件、模型、自动化都在，鱼Sho 加上会话、圈子、助理、工作台和接单。')]
}
// 功能介绍（v6）：每个功能一句话，点了就去那一页
const DK_TOURS = [['新任务', '这台电脑上的 DSH 直接做，也能交给别的 Agent、别的电脑', 'plus', () => pcCtx?.get('layout')?.selectPanel(null)],
  ['需要你', '所有设备、所有群、所有工作流里等你的事在一处', 'bell', () => dkGo('yusho-inbox')],
  ['群里叫 Agent', '在群里 @DSH，你批了它就干活', 'users-round', () => dkGo('yusho-chat')],
  ['手机派活给这台电脑', '扫码登录后，手机能直接把活派给这台电脑做，要批的事两边都能批', 'smartphone', () => dkGo('yusho-circle')],
  ['工作台', '反复做的流程（到点自己跑），和 Agent 给你做的网页、工具', 'list-checks', () => dkGo('yusho-work')],
  ['插件', '插件、技能、MCP、子 Agent 都在一个列表里', 'layout-grid', () => dkGo('yusho-plugins')],
  ['Sho 酱', '你的个人 Agent：陪你聊、惦记你的事、主动找你', 'bot', () => dkGo('yusho-sho')],
  ['扫码登录', '电脑和手机同一个身份，两边收同样的消息', 'qr-code', null]]
const DkSetTours = ({ go }) => h('div', { className: 'dk-tours' }, DK_TOURS.map(([t, d, ic, f]) => h('button', { key: t, onClick: () => (f ? f() : go('account')) }, I(ic), h('span', null, h('b', null, t), d))))

// 存储（电脑版）：几样东西各在哪个文件夹、占多大，能直接打开；换电脑怎么办；清空和助理、工作秘书的对话
const DK_STORE = { app: ['鱼Sho 的数据', '聊天记录、身份、设置、Sho 酱的记忆和日记'], dsh: ['DSH 的任务记录', '左栏“任务”里每件任务的对话和过程'], ws: ['工作区', 'DSH 做出来的文件、网站和工具（工作台“网站和工具”就是这里的）'], recv: ['手机传过来的文件', '同一个 Wi-Fi 下手机直连传来的'] }
function DkSetStorage() {
  const [d, setD] = useState(null), [arm, setArm] = useState(null)
  const srv = !!store.status?.pcServer
  useEffect(() => { api('GET', '/api/pc/storage').then(setD).catch((e) => pcToast(e.message, true)) }, [])
  const open = (k) => api('POST', '/api/pc/open-folder', { k }).catch((e) => pcToast(e.message, true))
  const clear = async (lane) => { if (arm !== lane) return setArm(lane); try { await api('DELETE', '/api/history?lane=' + lane); setArm(null); pcToast(tr(lane === 'life' ? '和 Sho 酱的对话清空了' : '和工作秘书的对话清空了')); poll() } catch (e) { pcToast(e.message, true) } }
  const total = (d?.items ?? []).reduce((a, x) => a + x.bytes, 0)
  return [
    h(DkSec, { key: 'f', title: d ? tr('一共 ') + fmtB(total) : tr('正在算…') }, (d?.items ?? []).map((x) => h(DkKv, { key: x.k, wide: true, k: h('span', { className: 'dk-file' }, I('folder'), h('span', null, h('b', null, tr(DK_STORE[x.k]?.[0] ?? x.k)), h('small', null, tr(DK_STORE[x.k]?.[1] ?? '') + ' · ' + x.path))), v: fmtB(x.bytes) + (x.cut ? '+' : '') }, srv ? null : h(DkBtn, { kind: 'ghost', sm: true, onClick: () => open(x.k) }, '打开')))),
    h(DkSec, { key: 'm', title: srv ? '换一台服务器' : '换一台电脑' }, h('p', { className: 'dk-hint' }, srv ? '在新服务器上装鱼Sho 服务器版，用手机扫码登录：聊天记录、好友和群从手机同步过去。DSH 的任务记录和工作区要接着用，就把数据目录（默认 ~/.yusho）里的 dsh-home 和 documents 拷过去。' : '在新电脑上装鱼Sho 电脑版，用手机扫码登录：聊天记录、好友和群从手机同步过去。DSH 的任务记录和工作区要接着用，就把上面这两个文件夹拷过去。')),
    h(DkSec, { key: 'c', title: '清空对话' },
      h(DkKv, { k: arm === 'work' ? '再点一次：清空和工作秘书的对话' : '清空和工作秘书的对话', small: '她也不记得这段对话里说过的事了；任务、工作流不受影响', danger: arm === 'work', onClick: () => clear('work') }),
      h(DkKv, { k: arm === 'life' ? '再点一次：清空和 Sho 酱的对话' : '清空和 Sho 酱的对话', small: '人设、记忆、亲密度不受影响', danger: arm === 'life', onClick: () => clear('life') })),
  ]
}

// 设置里打开的子页（照用的 App 页里点进去的）：页标题
const DK_SUB_T = { presence: '我的状态', about: '关于', privacy: '隐私、权限与免责', myqr: '我的二维码', notices: '通知', clear: '清空对话', submit: '投稿', worksum: '今天的工作' }
// 语音识别（电脑版）：手机上是下载离线模型；电脑上说话转文字用 DSH 自己的“语音输入”（本机 SenseVoice，不联网）
// 工作秘书判断（“需要你”那一页的总开关，和好友资料里的“工作秘书看过”）：两种模式；好友风险要不要打开就看
function DkSetAssist() {
  const [jd, setJd] = useState(null), [peer, setPeer] = useState(() => localStorage.getItem(DK_PEER_K) === '1')
  const load = () => api('GET', '/api/judge').then(setJd).catch(() => {})
  useEffect(() => { load() }, [])
  const mode = jd?.prefs?.mode ?? null
  const setMode = (m) => api('POST', '/api/judge/prefs', { mode: m }).then(load).catch((e) => pcToast(e.message, true))
  const setP = (v) => { localStorage.setItem(DK_PEER_K, v ? '1' : '0'); setPeer(v) }
  return [h(DkNote, { key: 'n', tone: 'plain' }, '加好友、进群、别人的 Agent 来要东西，看下面“谁来定”。手机或群里派来的活、工作秘书的计划要不要你批，在“设置 › 审批”里；任务里的每一步，看那件任务自己的权限。她替你定过的都记在“需要你”里，哪条不对直接跟她说。'),
    h(DkSec, { key: 'm', title: '谁来定' },
      h(DkSeg, { items: [['manual', '全部人工'], ['assist', '工作秘书辅助']], value: mode, onChange: setMode, label: '谁来定' }),
      h('p', { className: 'dk-hint' }, mode === 'assist' ? '简单、没风险的她直接办（通过、忽略、记备注和标签）；拿不准的、有风险的留给你。' : mode === 'manual' ? '所有事都等你来定，她不动手。' : '')),
    h(DkSec, { key: 'p', title: '好友' },
      h(DkSwRow, { k: '打开好友资料就自动看一遍', small: '看 TA 怎么加进来的、最近聊天里有没有骗人的迹象、TA 让你做的事能不能做。每看一次调一次模型；关着时在资料里点“看一下”。', checked: peer, onChange: setP })),
    h(DkSec, { key: 'go' }, h(DkKv, { k: '她定过的事和规矩', onClick: () => dkGo('yusho-inbox') }))]
}
const DkSetAsr = () => [
  h(DkNote, { key: 'n', tone: 'plain' }, '电脑上说话转文字用 DSH 自己的“语音输入”：在本机识别，声音不离开这台电脑。第一次用要装一下依赖。'),
  h(DkSec, { key: 's' }, h(DkKv, { k: '语音输入（DSH）', small: '打开、装依赖、选麦克风', onClick: () => pcCtx?.get('pluginNavigation')?.openBundle?.('@deepseek-ai/dsh-experimental-voice-input-bundle') ?? pcCtx?.get('layout')?.selectPanel('plugins') })),
  h('p', { key: 'h', className: 'dk-hint' }, '手机上的离线识别模型在手机的“设置 › 语音识别”里下载。')]
// 直连传文件（电脑版）：这台电脑是“收”的一头。同一个 Wi-Fi 下手机直接传过来，不经过服务器；收到的放在“下载 › 鱼Sho”
function DkSetLan() {
  const [d, setD] = useState(null)
  useEffect(() => { api('GET', '/api/pc/storage').then(setD).catch(() => setD({ items: [] })) }, [])
  const recv = (d?.items ?? []).find((x) => x.k === 'recv')
  return [h(DkNote, { key: 'n', tone: 'plain' }, '手机和这台电脑在同一个 Wi-Fi 时，文件直接传过来；不在同一个网络时，先远程直连，文件也不经过服务器。几个 GB 也行，断了接着传，全程加密。两边网络都不让直连时才经服务器中转，这时只传 100 MB 以内的。'),
    h(DkSec, { key: 's' },
      h(DkKv, { k: '收到的文件', wide: !!recv, small: recv ? dkShortPath(recv.path) : '还没收到过。在手机的“文件”里点开一个文件，点“发到电脑”', v: recv ? fmtB(recv.bytes) : null }, recv ? h(DkBtn, { kind: 'ghost', sm: true, onClick: () => api('POST', '/api/pc/open-folder', { k: 'recv' }).catch((e) => pcToast(e.message, true)) }, '打开') : null),
      h(DkKv, { k: '手机能拿这台电脑上的哪些文件', small: '工作区和“下载 › 鱼Sho”里的；拿到的放在手机“文件 › 来自电脑”' }))]
}

// ── 隐私、权限与免责：电脑版自己的一份（手机那份写的是安卓权限、App 私有目录、备份与恢复，电脑上都没有）。
//    改的是同一个 PRIVACY 列表（界面代码拼在一起，手机版的页面照常渲染它），“免责说明”“联系我们”两段沿用手机那份
{
  const keep = (t) => PRIVACY.find((x) => x[0] === t)
  const PC_PRIVACY = [
    ['你的数据存在哪', ['对话记录、记忆、人设、设置、身份钥匙都存在这台电脑上鱼Sho 的数据目录里（电脑版在 %APPDATA%\\YuSho；服务器版、插件版在你的 DSH 家目录下），不上传到我们的服务器。',
      '换电脑：在新电脑上用手机扫码登录，聊天从手机同步过来。只在这台电脑上的文件夹见“设置 › 存储”。卸载不会自动删数据目录。']],
    ['会发到哪里', [
      '模型服务：你和助理、工作秘书说的话，会发给你选的模型服务（比如 DeepSeek）来生成回答，按那家的隐私政策处理。密钥只存在这台电脑上。',
      '朗读：要读出来的文字会发给你选的声音服务；免费在线声音直接连微软的朗读服务。',
      '和手机、好友、别的电脑之间的消息：经 Nostr 中继转发，端到端加密，中继只看到密文；发的文件先在本机加密再上传。',
      '鱼Sho号：为了让好友能用号码找到你，号码和你的公钥登记在 yusho.chat。',
      '公开发布的内容（动态、圈子）：发布前会经过内容检查，公开后其他人能看到。',
      '建议与反馈、诊断报告：只有你点发送时才发，诊断里不含对话内容、密钥和文件。']],
    ['在这台电脑上能做什么', [
      'Agent（DSH、Codex、Claude Code）读写文件、跑命令，按任务的权限模式来；超出权限的会先问你，可以在“设置 › 权限与审批”里调。你批准了的操作由你负责确认。',
      'Codex、Claude Code 用的是你自己在这台电脑上登录的账号，鱼Sho 不保存、不转发它们的密钥。',
      '开机启动、托盘、桌面通知：在“设置 › 后台运行”里开关。']],
    keep('免责说明'), keep('联系我们'),
  ].filter(Boolean)
  PRIVACY.splice(0, PRIVACY.length, ...PC_PRIVACY)
}


// ── 关于 › 开源许可、用户协议、隐私（电脑版、服务器版、插件版）：不说 App，不提手机上的东西（内置 Linux、离线语音模型、手机朗读）

const DK_OSS = [['DeepSeek Harness（DSH）', 'Agent 的底座：任务、工具、技能、插件、定时（MIT）'], ['Node.js', '鱼Sho 内核的运行环境（MIT）'], ['Nostr 协议', '身份和加密消息的格式'], ['nostr-tools', 'Nostr 的签名、加密、连接中继（Unlicense）'],

  ['strfry', '转发加密消息的中继服务器（GPL-3.0）'], ['Agent Client Protocol', '和 Codex、Claude Code 说话的协议（Apache-2.0）'], ['React', '界面（MIT）'], ['Lucide', '一部分图标（ISC）'], ['Microsoft Edge WebView2', '电脑版的窗口（随 Windows 提供）'],

  ['LivLiv', '助理会动的形象：播放器（Apache-2.0）；动态形象在 livliv.ai 生成，按 LivLiv 服务条款使用（livliv.ai/terms）']]

function DkAboutMore({ push }) {

  return [

    h(DkSec, { key: 'w', title: '鱼Sho 是什么' },

      h('p', { className: 'dk-hint' }, '鱼Sho 是 Agent 时代的聊天软件：你、你的 Agent、你的人，在同一个对话里。电脑和手机用同一个鱼Sho号：手机派来的活在这台电脑上做，这里也能把活交给别的电脑，和朋友、群一起用 Agent。'),

      h('p', { className: 'dk-hint' }, '这是社区项目，打算开源：代码整理好、过了安全检查后公开。与 DeepSeek 没有关联，也不代表 DeepSeek。')),

    h(DkSec, { key: 'o', title: '用到的开源项目' }, DK_OSS.map(([n, d]) => h(DkKv, { key: n, k: n, small: d }))),

    h(DkSec, { key: 'i', title: '形象来源' }, h('p', { className: 'dk-hint' }, '大肥鱼、Claude 大小姐、GPT 龙娘的形象参考了社区二创：鲸鱼娘源于 B 站 UP 主「上善无形」的原创角色「溟月」，Claude 娘、GPT 娘等 AI 娘形象最早见于画师 ZipZipPipe（胖次狐）。我们用网络上流传的图片垫图，经 AI 重新生成为现在的 Q 版形象。如果你是权利人并有异议，请联系我们，我们会及时修改或删除。Sho 酱为鱼Sho 原创形象。')),

    h(DkSec, { key: 's', title: '用到的在线服务' }, h('p', { className: 'dk-hint' }, '模型：你在“设置 › 模型”里选的那家（插件版用 DSH 里配好的模型），密钥只存在这台机器上。朗读：在线的微软朗读。鱼Sho号和中继：yusho.chat。')),

    h(DkSec, { key: 'l' },

      h(DkKv, { k: '隐私、权限与免责', small: '数据存在哪、会发到哪、在这台电脑上能做什么', onClick: () => push({ kind: 'privacy' }) }),

      h(DkKv, { k: '运行状态', small: '给开发者看的技术信息', onClick: () => push({ kind: 'about' }) })),

  ]

}


// ── 审批（12-01 从“权限与审批”拆出来）：要批准的事，每次问你还是自动批。电脑版自己的样子（以前借手机那页，警告离它对应的选项很远）
// 12-01 用户：派出去的活多半人不在电脑前，“每次问我”没法点 → 三档（每次问我 / 工作秘书判断 / 自动批准），前两项默认工作秘书判断
const DK_APPROVE = [
  ['computer', '派给电脑上 Agent 的活要权限时', '每一步都在“需要你”里等你点；10 分钟没人批算拒绝。', '不等你，直接选“这件活里都允许”接着做。做了什么都记在任务详情里，随时能叫停。', '自动批准会让 Agent 不经你同意就改文件、跑命令。只在你信得过的电脑上打开。', '工作秘书先看一眼：和这件活的目标一致、没风险的直接批；删东西、花钱、对外发消息这类留给你。'],
  ['plan', '工作秘书列好一份计划时', '计划卡上等你点“开始执行”。', '直接开始：卡上倒数 5 秒就派出，这 5 秒里可以撤销。之后 Agent 要权限时还是按上面那条来。', null, '工作秘书再看一遍计划：步骤清楚、只在你电脑上做、不花钱不对外的直接开始，别的等你点。'],
  ['assist', '助理、工作秘书做管理操作时（发消息、改备注、改设置、管群、给 Agent 换模型）', '每一件都在“需要你”里给你看要做什么，你点了才做；10 分钟没人批算拒绝。', '不问你，直接做；做过的都记在“需要你 › 工作秘书办过的”里。', null, '工作秘书先判断：你交代过、内容平常的直接做；以你的名义说重要的话、踢人、改隐私和账号设置的照样问你。'],
]
function DkSetApprove() {
  const [p, setP] = useState(null), mods = usePcMods()
  const judgeNeed = PC_HOSTED ? [['secretary', '工作秘书'], ['inbox', '需要你']].filter(([m]) => mods?.modules?.[m] === false).map(([, n]) => tr(n)) : [], judgeOff = judgeNeed.length ? tr('要先开启：') + judgeNeed.join(dkL()) : null
  useEffect(() => { api('GET', '/api/approval-prefs').then(setP).catch((e) => pcToast(e.message, true)) }, [])
  const set = (k, v) => api('POST', '/api/approval-prefs', { [k]: v }).then(setP).catch((e) => pcToast(e.message, true))
  if (!p) return h('p', { className: 'dk-hint' }, tr('读取中…'))
  return [
    ...DK_APPROVE.map(([k, t, askT, autoT, warn, judgeT]) => h(DkSec, { key: k, title: t },
      h(DkSeg, { items: [['ask', '每次问我'], ['judge', '工作秘书判断', judgeOff], ['auto', '自动批准']], value: p[k] === 'judge' && judgeOff ? 'ask' : p[k] ?? 'ask', onChange: (v) => set(k, v), label: t }),
      judgeOff ? h('p', { className: 'dk-hint' }, tr('“工作秘书判断”要先开启：') + judgeNeed.join(dkL()) + ' · ', h('button', { className: 'dk-link', onClick: () => dkGo('yusho-account', { set: 'modules' }) }, tr('去开启'))) : null,
      h('p', { className: 'dk-hint' }, p[k] === 'auto' ? autoT : p[k] === 'judge' ? judgeT : askT),
      warn && p[k] === 'auto' ? h(DkNote, { tone: 'need' }, warn) : null)),
    h('p', { key: 'f', className: 'dk-hint' }, '工作秘书判过的事都在“需要你 › 工作秘书办过的”里，判错了直接跟她说，她会记成规矩，下次照着做。任务里的每一步还要看那件任务自己的权限（输入框下面）。'),
  ]
}
// ── 助理的权限（12-01 拆出来）：她能替你做哪些事（手机那份权限卡照用），拿不准时谁来定，好友资料要不要自动看
// 12-01 用户：“默认 + 单独改”藏得太深 → 一张表：每一类一行，助理、工作秘书各自直接选（助理默认可管理，秘书默认只读，电脑和 Agent 两边都可管理）
const DK_PLV = [['none', '看不到'], ['read', '只读'], ['manage', '可管理']]
const DK_PERM_SUB = { settings: '语言、勿扰、在线状态这类 App 设置', contacts: '好友列表、备注、标签', groups: '群和兴趣圈：看消息、管群', chats: '你和好友、群的聊天记录', agents: '连着的电脑，和电脑上的 Codex、Claude Code、DSH' }
function DkPermTable() {
  const [p, setP] = useState(null), comp = useCompanion()
  useEffect(() => { api('GET', '/api/permissions').then(setP).catch((e) => pcToast(e.message, true)) }, [])
  if (!p) return h('p', { className: 'dk-hint' }, tr('读取中…'))
  const set = (role, r, v) => api('POST', '/api/permissions', { [role]: { [r]: v } }).then(() => api('GET', '/api/permissions')).then(setP).catch((e) => pcToast(e.message, true))
  return h('div', { className: 'dk-permtab', role: 'table', 'aria-label': tr('助理和工作秘书能做的事') },
    h('div', { className: 'dk-permrow dk-permhead', role: 'row' }, h('span', { role: 'columnheader' }), h('span', { role: 'columnheader' }, dkShoName(comp) || tr('助理')), h('span', { role: 'columnheader' }, tr('工作秘书'))),
    Object.entries(p.res).map(([r, name]) => h('div', { key: r, className: 'dk-permrow', role: 'row' },
      h('span', { className: 'dk-permname', role: 'rowheader' }, h('b', null, tr(name)), h('small', null, tr(DK_PERM_SUB[r] ?? ''))),
      ...['life', 'work'].map((role) => h('span', { key: role, role: 'cell' }, h('select', { className: 'dk-permsel' + ((p.effective?.[role]?.[r] ?? 'read') === 'manage' ? ' hi' : ''), value: p.effective?.[role]?.[r] ?? 'read', 'aria-label': tr(name) + ' · ' + (role === 'life' ? (dkShoName(comp) || tr('助理')) : tr('工作秘书')), onChange: (e) => set(role, r, e.target.value) }, DK_PLV.map(([v, l]) => h('option', { key: v, value: v }, tr(l)))))))))
}
const DkSetPerms = () => [h(DkSetAssist, { key: 'a' }), h(DkSec, { key: 'ph', title: '助理和工作秘书能做的事' }, h('p', { className: 'dk-hint' }, '“可管理”的操作（发消息、改备注、改设置、管群）还要按 设置 › 审批 来。助理可以把事交给工作秘书做，但工作秘书没权限的照样做不了。'), h(DkPermTable))]
// ── 通知、勿扰与隐私（12-01 合并）：桌面通知 + 勿扰时段、我的 Agent 对外、隐私（手机那页照用）
function DkSetNotify({ push }) {
  const { status } = useStore()
  const [p, setP] = useState(() => { try { return JSON.parse(localStorage.getItem('yu-pc-bg') || '{}') } catch { return {} } })
  const on = (k) => (status?.pcServer ? pcNotiOn(k) : p[k] ?? true)
  const set = (k, v) => { const n = { ...p, [k]: v }; setP(n); localStorage.setItem('yu-pc-bg', JSON.stringify(n)) }
  return [h(DkSec, { key: 'n', title: status?.pcServer ? '桌面通知（浏览器）' : '桌面通知' }, DK_NOTI.map(([k, t, s]) => h(DkSwRow, { key: k, k: t, small: s || null, checked: on(k), onChange: (v) => set(k, v) }))),
    h('div', { key: 'q', className: 'dk-setlegacy' }, h(QuietPage, { pop: NOBACK, push }))]
}
// ── DSH 能力（12-01 合并）：Agent 预设、子 Agent、外部工具（MCP）、联网搜索与 Shell
function DkSetCaps({ rfs, push }) {
  // 这一页和 DSH 自己的设置段（Agent 预设）放在一起：小节标题照 DSH 设置段的样子（16/500 + 14 的说明），不用设置里别处的 13/600
  const head = (k, t, d) => h('div', { key: k, className: 'dk-caph' }, h('h3', null, tr(t)), d ? h('p', null, tr(d)) : null)
  return [h(DkSetDsh, { key: 'p', rfs, ids: ['agent-presets'] }),
    head('sh', '子 Agent', '把一次性的活交给本机的 Codex、Claude Code。'), h(DkSetSub, { key: 's' }),
    head('st', 'DSH 自己的子任务', '任务里的模型可以再开几个小任务分头做（不是 Codex、Claude Code）。这里管能套几层、同时开几个、用哪个模型。'), h(DkSec, { key: 'sd' }, h(DkKv, { k: '递归层数、同时几个、用哪个模型', small: 'DSH 的子智能体设置', onClick: () => dkOpenDshItem('subagent') })),
    head('mh', '外部工具（MCP）', '加一个 MCP 服务，DSH 的任务和助理就能用它的工具。'), h('div', { key: 'm', className: 'dk-setlegacy' }, h(McpPage, { pop: NOBACK, push })),
    head('wh', '联网搜索、终端和 Agent 循环', '点一项，打开 DSH 插件页里那一项的设置。'), h(DkSetDshAi, { key: 'w' })]
}

// 人设（12-01）：手机那页一长条（形象、状态图、互动时说的话、人设文字、酒馆导入、恢复出厂、她用的模型）2400 多高，
// 电脑上分成三个页签；内容还是同一页（同一份保存逻辑），只是按页签显示其中几块
const DK_PERSONA_TABS = [['look', '形象'], ['edit', '性格与设定'], ['me', '关于我'], ['more', '更多']]
function DkSetPersona({ L, push }) {
  const [t, setT] = useState(() => localStorage.getItem('yu-pc-ptab') || 'look')
  const pick = (k) => { localStorage.setItem('yu-pc-ptab', k); setT(k) }
  return h('div', { className: 'dk-persona tab-' + t },
    h(DkTabs, { items: DK_PERSONA_TABS.map(([k, l]) => [k, l, '']), value: t, onChange: pick }),
    h('div', { className: 'dk-setlegacy' }, h(L, { pop: NOBACK, push })))
}

// ── 插件版 · 功能（12-02 用户）：哪些功能有、哪些没有。开一个会把它要的一起开；关一个会先列出依赖它的、一起关掉的，确认了才关
function DkSetModules() {
  const mods = usePcMods(), [busy, setBusy] = useState(false)
  if (!mods) return h('p', { className: 'dk-hint' }, tr('读取中…'))
  const name = (id) => tr(mods.list.find((m) => m.id === id)?.name ?? id)
  const dependents = (id, on = mods.modules, acc = []) => { for (const m of mods.list) if ((m.requires ?? []).includes(id) && on[m.id] && !acc.includes(m.id)) { acc.push(m.id); dependents(m.id, on, acc) } return acc }
  const set = async (id, v) => {
    if (!v) { const d = dependents(id); if (d.length && !await dkConfirm(tr('关掉“') + name(id) + tr('”后，这些也会一起关掉：') + d.map(name).join(dkL()) + tr('。确定吗？'), { ok: tr('一起关掉') })) return }
    setBusy(true)
    try {
      const j = await api('POST', '/api/modules', { [id]: v }); await pcLoadMods()
      const touchesTask = ['secretary', 'taskui'].includes(id) || (j.also ?? []).some((x) => ['secretary', 'taskui'].includes(x))
      pcToast((v ? tr('开了：') : tr('关了：')) + name(id) + ((j.also ?? []).length ? tr('（连带') + (v ? tr('开了') : tr('关了')) + dkC() + j.also.map(name).join(dkL()) + tr('）') : '') + (touchesTask ? tr('。DSH 任务页上的变化，刷新一下页面才会出现') : ''))
    } catch (e) { pcToast(e.message, true) }
    setBusy(false)
  }
  return [
    h('p', { key: 'l', className: 'dk-hint' }, tr('鱼Sho 装在你的 DSH 里。左栏只有“鱼Sho”这一个入口，下面这些功能开了才出现在里面；会改到 DSH 任务页的（工作秘书、任务页增强）默认关着。关掉的功能不会删数据，再开就回来。')),
    h(DkSec, { key: 's' }, mods.list.map((m) => {
      const need = (m.requires ?? []).filter((r) => !mods.modules[r]).map(name)
      return h(DkSwRow, { key: m.id, k: tr(m.name), small: tr(m.desc) + ((m.requires ?? []).length ? tr(' · 需要：') + m.requires.map(name).join(dkL()) : ''), checked: !!mods.modules[m.id], disabled: busy, onChange: (v) => set(m.id, v) })
    })),
  ]
}

// ── 插件版 · 左栏（12-03 用户）：鱼Sho 的功能除了在“鱼Sho”入口里的页签，还能单独固定到 DSH 左栏（会话、圈子、助理…）。
//    聊天对象（工作秘书、好友、群…）在会话列表里右键“固定到左栏”。都在左栏的入口区，最多 8 个
function DkSetPins() {
  const mods = usePcMods(), [, bump] = useState(0)
  const tabs = PC_HOST_TABS.filter(([, , , m]) => !m || mods?.modules?.[m] !== false)
  const chats = pinRead().filter((p) => p.kind !== 'mod')
  return [
    h('p', { key: 'l', className: 'dk-hint' }, tr('打开的功能会单独出现在 DSH 左栏里，点一下直接进那一页，不用先点“鱼Sho”。聊天对象（工作秘书、好友、群…）在会话列表里右键“固定到左栏”。最多 8 个，只在这台电脑上。')),
    h(DkSec, { key: 'm', title: tr('鱼Sho 的功能') }, tabs.map(([k, l]) => h(DkSwRow, { key: k, k: tr(l), checked: pinHas({ kind: 'mod', mod: k }), onChange: () => { pinToggle({ kind: 'mod', mod: k }); bump((n) => n + 1) } }))),
    chats.length ? h(DkSec, { key: 'c', title: tr('固定的聊天') }, chats.map((p) => h(DkKv, { key: pinKey(p), k: pinTitle(p), v: h(DkBtn, { kind: 'ghost', sm: true, onClick: () => { pinToggle(p); bump((n) => n + 1) } }, tr('取消固定')) }))) : null,
  ]
}

// ── 电脑版更新（12-03）：内核每 6 小时查一次 yusho.chat/update/pc/latest.json，有新版就在后台下好、核对过；
//    这里显示进度，下好了点“重启并更新”：外壳静默装好新版、自己重新打开（聊天记录、设置都在数据目录里，不受影响）
function DkPcUpdate() {
  const [u, setU] = useState(null), [busy, setBusy] = useState(false)
  const load = () => api('GET', '/api/update/pc').then(setU).catch(() => {})
  useEffect(() => { load(); const t = setInterval(load, 1500); return () => clearInterval(t) }, [])
  const check = async () => { setBusy(true); try { setU(await api('POST', '/api/update/pc')) } catch (e) { pcToast(e.message, true) } setBusy(false) }
  const install = async () => {
    if (!(await dkConfirm(tr('鱼Sho 会关掉、装好新版再自己打开，大概半分钟。正在做的任务会停下，聊天记录和设置都不受影响。'), { ok: tr('重启并更新') }))) return
    pcShellSend({ type: 'update-install', path: u.file })
  }
  const st = u?.state, pct = u?.size ? Math.floor(((u.done ?? 0) / u.size) * 100) : 0
  const small = !u ? tr('读取中…')
    : st === 'ready' ? tr('新版本 ') + u.latest + tr(' 已经下好') + (u.notes ? dkC() + u.notes.split(String.fromCharCode(10))[0].slice(0, 80) : '')
    : st === 'downloading' ? tr('正在下新版本 ') + u.latest + ' · ' + pct + '%'
    : st === 'failed' ? tr('新版本没下成：') + (u.error ?? '') + tr('，过一会儿会再试')
    : (u.checkedAt ? tr('已经是最新版') + ' · ' + tr('上次检查 ') + dkTime(u.checkedAt) : tr('打开后半分钟会自己检查一次，之后每 6 小时一次'))
  return h(DkKv, { k: st === 'ready' ? tr('有新版本') : tr('检查更新'), small },
    st === 'ready' ? h(DkBtn, { kind: 'pri', sm: true, onClick: install }, tr('重启并更新'))
      : st === 'downloading' ? h('span', { className: 'dk-upd-bar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: pct + '%' } }))
      : h(DkBtn, { kind: 'ghost', sm: true, disabled: busy, onClick: check }, busy ? tr('检查中…') : tr('检查更新')))
}

// 插件版更新：有新版就给出一行命令（复制、在装 DSH 的电脑上跑、重启 DSH）；插件装在用户自己的 DSH 里，不能自己装自己
function DkPluginUpdate() {
  const [u, setU] = useState(null), [busy, setBusy] = useState(false)
  useEffect(() => { api('GET', '/api/update/plugin').then(setU).catch(() => {}) }, [])
  const check = async () => { setBusy(true); try { setU(await api('POST', '/api/update/plugin')) } catch (e) { pcToast(e.message, true) } setBusy(false) }
  const cmd = u?.url ? 'dsh plugin --profile web add ' + u.url : ''
  const copy = () => { navigator.clipboard?.writeText(cmd).then(() => pcToast(tr('复制好了：在装 DSH 的电脑上打开终端运行，再重启 DSH'))).catch(() => pcToast(cmd)) }
  if (u?.state === 'available') return [h(DkKv, { key: 'k', k: tr('有新版本 ') + u.latest, small: tr('在装 DSH 的电脑上运行下面这行，再重启 DSH。你的数据和设置都留着。') + (u.notes ? ' ' + u.notes.slice(0, 80) : '') }, h(DkBtn, { kind: 'pri', sm: true, onClick: copy }, tr('复制命令'))),
    h('pre', { key: 'c', className: 'dk-cmd' }, cmd)]
  return h(DkKv, { k: tr('检查更新'), small: u?.checkedAt ? tr('已经是最新版') + ' · ' + tr('上次检查 ') + dkTime(u.checkedAt) : tr('打开后一会儿会自己检查一次，之后每 6 小时一次') }, h(DkBtn, { kind: 'ghost', sm: true, disabled: busy, onClick: check }, busy ? tr('检查中…') : tr('检查更新')))
}
