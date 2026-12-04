// ── 功能介绍：第一次打开某个功能页时，盖一层“下一步、下一步”的介绍。每页 2–3 步，随时能跳过；
// 讲的设置不在这一页的，那一步带一个“去看看”。看过的记在本机（yu-tour），设置 › 功能介绍 里能重看。
// 画面：深蓝底上慢慢游动的光斑 + 中间一颗会发光的球 + 每个功能自己的小动画（声波、传文件的光点、打字的终端……）。
// 只用老网页视图（安卓 10）也认的 CSS；系统开了“减少动态效果”就不动。
const TOUR_K = 'yu-tour'
const tourSeen = () => { try { return JSON.parse(localStorage.getItem(TOUR_K) || '[]') } catch { return [] } }
const tourMark = (id) => { const s = tourSeen(); if (!s.includes(id)) localStorage.setItem(TOUR_K, JSON.stringify([...s, id])) }
// m：小动画；ic：球中间的图标；go：这一步讲的东西在别的页，[按钮字, 页面]
const TOURS = {
  intro: { name: '鱼Sho 能做什么', fin: '开始设置', steps: [
    { m: 'orbit', ic: 'sho', t: '你好，我是鱼Sho', s: '你的助理、你电脑上的 Agent、你的朋友和朋友的 Agent，都在这一个 App 里。下面几页，带你看看能做什么。' },
    { m: 'chat', ic: 'heart', t: '一个记得你的助理', s: '四位可选：Sho 酱、大肥鱼、Claude 大小姐、GPT 龙娘，各有性格、心情和日记。记得你说过的事，到点提醒你；摸摸头、投喂、长按抱抱，她都有反应。' },
    { m: 'wave', ic: 'phone', t: '想聊就打个电话', s: '按住说话，或者直接打电话，几秒内就开口。打开实时语音，她边听边说，你一插话她就停。电话里让她查东西，她交给秘书去办，电话不用挂。' },
    { m: 'flow', ic: 'laptop', t: '电脑上的 Agent，在手机上指挥', s: '连上电脑，Codex、Claude Code、DSH 都能派活：几件活同时做，接着上次的会话继续。电脑没接单会提醒你，卡住了自动停，不白耗额度。' },
    { m: 'stack', ic: 'list-checks', t: '一句话交代，秘书替你拆', s: '工作秘书把一件事拆成计划，分给合适的 Agent，能同时查的就同时查，做完汇总交回来。要不要先给你过目，设置里你说了算。' },
    { m: 'stack', ic: 'users-round', t: '朋友，和朋友的 Agent', s: '加好友、建群、加入兴趣圈。群里 @ 一个 Agent 就能让它干活，它还能把活接力给下一个。' },
    { m: 'term', ic: 'terminal', t: '手机里的 Linux 和小应用', s: '助理能在手机里的 Linux 跑命令、装工具、处理文件；说一句“做个记账本”，它就写好一个小应用，放到底栏一点就开。' },
    { m: 'shield', ic: 'lock', t: '你的东西你做主', s: '聊天端到端加密，服务器也看不到。助理和秘书能看什么、能管什么由你定，要紧的事先问你。身份钥匙在你手机上，设个恢复密码，换手机也找得回来。' }] },
  asr: { name: '语音识别', steps: [
    { m: 'wave', ic: 'mic', t: '说话，直接变成字', s: '按住输入框旁的话筒说话，松手就是一段文字。打电话时也靠它听懂你。' },
    { m: 'down', ic: 'download', t: '下一个离线模型更好', s: '默认用手机自带的识别。下载离线模型后，听写全在手机上做，声音不出手机，没网也能用。建议连 Wi-Fi。' }] },
  voice: { name: '声音', steps: [
    { m: 'wave', ic: 'volume-2', t: '让助理开口说话', s: '助理说话、打电话、朗读，都用这里选的声音。点一下就能试听。' },
    { m: 'chip', ic: 'key-round', t: '云端声音用你自己的密钥', s: '离线声音在手机上合成，不花钱；云端声音更像真人，要填你自己申请的密钥，按字数计费。连不上时自动换回离线的。' }] },
  linux: { name: '内置 Linux', steps: [
    { m: 'term', ic: 'terminal', t: '手机里有一台小 Linux', s: '助理在这里跑命令：bash、git、node、python 都有，还能用 apk、pip、npm 装更多。' },
    { m: 'down', ic: 'download', t: '第一次装，大约 40 MB', s: '走国内镜像下载，之后不用网也能跑命令。助理第一次跑命令时也会自动装。' },
    { m: 'shield', ic: 'shield-check', t: '和手机别的东西隔开', s: '它只看得到 App 自己的文件，碰不到别的 App 和你的相册、通讯录。' }] },
  model: { name: '模型', steps: [
    { m: 'chip', ic: 'sparkles', t: '给助理选一个大脑', s: '选厂商、填密钥就能用：DeepSeek、MiMo 按量、Token Plan 都有现成的。' },
    { m: 'stack', ic: 'link', t: '也能接你自己的中转', s: '填一个兼容 OpenAI 的地址和密钥。能存好几个，对话顶上点模型名就能换，还能调思考深度。' }] },
  lanfiles: { name: '直连传文件', steps: [
    { m: 'flow', ic: 'wifi', t: '不经过服务器，直接传', s: '同一个 Wi-Fi 直接传；手机在外面用 4G 也能远程直连。几个 GB 也行，断了接着传。实在连不上才经服务器中转（最大 100 MB）。' },
    { m: 'shield', ic: 'lock', t: '传的时候加密', s: '每次传都用一次性的密钥，同一个网络里的人、路上经过的服务器都看不到内容。' },
    { m: 'flow', ic: 'laptop', t: '电脑上要装连接器', s: '还没装的话，到“电脑”页按说明装好、扫码连上，就能互传了。', go: ['去连电脑', 'computers'] }] },
  appearance: { name: '外观', steps: [
    { m: 'swatch', ic: 'palette', t: '换一身皮肤', s: '每张小样都是真的套上那套皮肤画出来的，看中哪个点哪个。' },
    { m: 'chat', ic: 'moon', t: '字号、深浅色', s: '字号三档随你调；深色、浅色跟着系统走。' }] },
  approvals: { name: '审批', steps: [
    { m: 'shield', ic: 'shield-check', t: '要紧的事，先问你', s: '电脑上的 Agent 要改文件、跑命令时，会先停下来，等你在手机上点同意。' },
    { m: 'stack', ic: 'list-checks', t: '按电脑分别定规矩', s: '每台电脑可以单独设：每次都问，或者自动批准。自动批准只在你信得过的电脑上打开。' }] },
  apps: { name: '小应用', steps: [
    { m: 'stack', ic: 'layout-grid', t: '说一句，做一个小应用', s: '对助理说“做一个学日语的小应用”“做个记账本”，它写好了放在这里。' },
    { m: 'chat', ic: 'pin', t: '先试，满意了再启用', s: '启用的可以放到底栏中间，一点就开；也能分享给好友和群，对方点卡片就能装。' }] },
  skills: { name: '插件与技能', steps: [
    { m: 'orbit', ic: 'library', t: '给助理加本事', s: '技能是一份做事的说明书，插件是能跑的代码。装上以后，助理就会用。' },
    { m: 'down', ic: 'download', t: '从我们的服务器下载', s: '精选里的技能从鱼Sho 自己的服务器下，不用翻墙，每个文件都核对。' },
    { m: 'shield', ic: 'link', t: '也能从链接装', s: '粘 GitHub 上的技能链接就能装。这类没经过我们审核，装之前看一眼它要做什么。' }] },
  computers: { name: '电脑', steps: [
    { m: 'flow', ic: 'laptop', t: '把电脑上的 Agent 带到手机上', s: '电脑上已经登录的 Codex、Claude Code、DSH，连上以后都能在手机上叫它们干活。' },
    { m: 'shield', ic: 'scan', t: '装连接器，扫码连上', s: '连接器是开源的小程序，只听你这部手机的。装好后电脑上会出二维码，回来点“扫一扫”。' }] },
  agentchat: { name: '和电脑上的 Agent 聊', steps: [
    { m: 'chat', ic: 'message-circle', t: '接着上次聊', s: '同一个对话里的话，Agent 都记得，不用每次从头讲。一段时间不说话会自动收尾。' },
    { m: 'flow', ic: 'laptop', t: '活在你的电脑上干', s: '改文件、跑命令都发生在你的电脑上；要紧的操作先在手机上问你。' }] },
  myqr: { name: '我的二维码', steps: [
    { m: 'swatch', ic: 'qr-code', t: '一张好看的名片', s: '换版式、中间放头像、带上鱼Sho 标志，存到相册或直接发出去。' },
    { m: 'flow', ic: 'scan', t: '微信、相机也能扫', s: '没装鱼Sho 的人扫到，会打开官网上你的名片，教他装好再加你。' }] },
}
const TOUR_ORDER = ['intro', 'computers', 'model', 'asr', 'voice', 'linux', 'lanfiles', 'apps', 'skills', 'approvals', 'agentchat', 'appearance', 'myqr']

/** 每个小动画：纯 CSS（.tm-*），不用图片 */
function TourArt({ m, ic }) {
  const n = (k, cls) => Array.from({ length: k }, (_, i) => h('i', { key: i, className: cls, style: { animationDelay: (i * 0.12).toFixed(2) + 's' } }))
  const core = h('span', { className: 'tcore' }, h('span', { className: 'tring' }), h('span', { className: 'tglow' }), h('span', { className: 'tic' }, ic === 'sho' ? h(Av, { kind: 'sho' }) : I(ic)))
  const motif = m === 'wave' ? h('span', { className: 'tm-wave' }, n(9, 'b'))
    : m === 'flow' ? h('span', { className: 'tm-flow' }, h('span', { className: 'dev l' }, I('smartphone')), h('span', { className: 'lane' }, n(5, 'p')), h('span', { className: 'dev r' }, I('laptop')))
    : m === 'term' ? h('span', { className: 'tm-term' }, h('span', { className: 'bar' }, h('i'), h('i'), h('i')), h('span', { className: 'ln a' }, '$ apk add git'), h('span', { className: 'ln b' }, '$ python3 app.py'), h('span', { className: 'ln c' }, '✓ done'))
    : m === 'stack' ? h('span', { className: 'tm-stack' }, n(3, 'c'))
    : m === 'swatch' ? h('span', { className: 'tm-swatch' }, n(5, 's'))
    : m === 'chat' ? h('span', { className: 'tm-chat' }, h('i', { className: 'q' }), h('i', { className: 'a' }), h('i', { className: 'q2' }))
    : m === 'chip' ? h('span', { className: 'tm-chip' }, n(3, 'r'))
    : m === 'down' ? h('span', { className: 'tm-down' }, n(4, 'd'), h('span', { className: 'meter' }, h('i')))
    : m === 'orbit' ? h('span', { className: 'tm-orbit' }, h('span', { className: 'o1' }, h('i')), h('span', { className: 'o2' }, h('i')), h('span', { className: 'o3' }, h('i')))
    : h('span', { className: 'tm-shield' }, h('svg', { viewBox: '0 0 48 48', 'aria-hidden': true }, h('path', { className: 'ck', d: 'M14 25l7 7 14-15' })))
  return h('div', { className: 'tart m-' + m, 'aria-hidden': true }, motif, core)
}

/** 盖在功能页上的介绍：左右滑或点按钮翻页；“跳过”随时退出（也算看过） */
function FeatureTour({ id, onDone, push }) {
  const T = TOURS[id], [i, setI] = useState(0), [dir, setDir] = useState(1), [out, setOut] = useState(false), x0 = useRef(null)
  useEffect(() => { const el = document.querySelector('.tour .tnext'); if (el) el.focus({ preventScroll: true }); const t = document.querySelector('.tour'); if (t) { t.scrollTop = 0; t.scrollLeft = 0 } }, [i])
  if (!T) return null
  const st = T.steps[i], last = i === T.steps.length - 1
  const close = () => { tourMark(id); setOut(true); setTimeout(onDone, 260) }
  const go = (d) => { const j = i + d; if (j < 0) return; if (j >= T.steps.length) return close(); setDir(d); setI(j) }
  const onKey = (e) => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') close() }
  return h('div', { className: 'tour' + (out ? ' out' : ''), role: 'dialog', 'aria-modal': true, 'aria-label': T.name + ' 功能介绍', onKeyDown: onKey,
    onTouchStart: (e) => { x0.current = e.touches[0].clientX }, onTouchEnd: (e) => { if (x0.current == null) return; const dx = e.changedTouches[0].clientX - x0.current; x0.current = null; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1) } },
    h('div', { className: 'taurora' }, h('i', { className: 'a1' }), h('i', { className: 'a2' }), h('i', { className: 'a3' })),
    h('div', { className: 'ttop' }, h('span', { className: 'tname' }, T.name), h('button', { className: 'tskip', onClick: close }, '跳过')),
    h('div', { className: 'tslide ' + (dir > 0 ? 'fwd' : 'bwd'), key: i },
      h(TourArt, { m: st.m, ic: st.ic }),
      h('h2', { className: 'tt' }, st.t),
      h('p', { className: 'ts' }, st.s),
      st.go ? h('button', { className: 'tgo', onClick: () => { tourMark(id); onDone(); push({ kind: st.go[1] }) } }, st.go[0], I('chevron-right')) : null),
    h('div', { className: 'tfoot' },
      h('div', { className: 'tdots', role: 'tablist', 'aria-label': '第 ' + (i + 1) + ' 步，共 ' + T.steps.length + ' 步' }, T.steps.map((_, k) => h('i', { key: k, className: k === i ? 'on' : k < i ? 'done' : '' }))),
      h('div', { className: 'tbtns' }, i > 0 ? h('button', { className: 'tback', onClick: () => go(-1), 'aria-label': '上一步' }, I('chevron-left')) : null,
        h('button', { className: 'tnext' + (last ? ' fin' : ''), onClick: () => go(1) }, last ? T.fin || '开始用' : '下一步', last ? null : I('chevron-right')))))
}
/** 设置 › 功能介绍：重看任何一个 */
function ToursPage({ pop, push }) {
  const [play, setPlay] = useState(null), seen = tourSeen()
  return h('div', { className: 'page' }, h(Top, { title: '功能介绍', onBack: pop }),
    h('div', { className: 'body' }, h(Hint, null, '第一次打开这些功能时会自动介绍一遍。想再看哪个点哪个。'),
      h('div', { className: 'list' }, TOUR_ORDER.map((k) => h(Row, { key: k, ...(TOURS[k].steps[0].ic === 'sho' ? { av: h(Av, { kind: 'sho' }) } : { icon: TOURS[k].steps[0].ic }), title: TOURS[k].name, sub: TOURS[k].steps[0].t + (seen.includes(k) ? '' : ' · 还没看过'), onClick: () => setPlay(k) }))),
      h(Btn, { kind: 'link', onClick: () => { localStorage.removeItem(TOUR_K); setPlay(null); pop() } }, '全部重新介绍一遍（以后打开时再弹）')),
    play ? h(FeatureTour, { id: play, push, onDone: () => setPlay(null) }) : null)
}
