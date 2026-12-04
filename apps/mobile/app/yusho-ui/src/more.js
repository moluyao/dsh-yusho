// ── 第 5 批（下）：第一次使用的引导、全局搜索、我的二维码 / 扫码加好友、设置补全（外观、勿扰、隐私、这部手机和电脑、导出身份）
// 和 app.js 拼在同一个作用域里（yusho-ui/build.mjs 会查重名）

// ── 外观：跟随系统 / 浅色 / 深色（存在这部手机上）
const THEME_K = 'yu-theme'
// 皮肤：默认（海盐蓝，可以跟随系统深浅）/ 汽水泡泡 / 霓虹夜航（深色）/ 手账贴纸
const SKIN_K = 'yu-skin'
const SKINS = [['default', '海盐蓝', '默认 · 清爽，跟随系统深浅'], ['soda', '汽水泡泡', 'Q 版 · 海面气泡、果冻按钮'], ['neon', '霓虹夜航', '炫酷 · 极光、玻璃、霓虹光'], ['sticker', '手账贴纸', '可爱 · 点阵纸、墨线贴纸']]
// 自定义皮肤（助理用 make_skin 做的）：清单缓存在本机，启动时先按缓存上色，不闪；每套皮肤的变量写进一个 <style>
const CSKIN_K = 'yu-custom-skins'
const customSkins = () => { try { return JSON.parse(localStorage.getItem(CSKIN_K) || '[]') } catch { return [] } }
// 同样的原因只留最近一次，后面标次数
const youText = (t) => String(t ?? '').split('你').join('她').split('用户').join('你') // 原因是写给她看的（“用户今天还没来找过你”），给你看要换人称：你→她、用户→你
const whyMerge = (log) => { const by = new Map(); for (const x of log) { const t = youText((x.why ?? []).join('；')); const o = by.get(t); if (o) o.n++; else by.set(t, { at: x.at, text: t, n: 1 }) } return [...by.values()] }
function injectCustomSkins() {
  let st = document.getElementById('yu-custom-skins'); if (!st) { st = document.createElement('style'); st.id = 'yu-custom-skins'; document.head.appendChild(st) }
  // 值在内核里按白名单查过；这里再挡一次花括号和尖括号
  st.textContent = customSkins().map((s) => '[data-skin="' + s.id + '"]{' + Object.entries(s.vars).filter(([k, v]) => /^--[a-z0-9-]+$/.test(k) && !/[{}<>;]/.test(v)).map(([k, v]) => k + ':' + v).join(';') + '}').join('\n')
}
const loadCustomSkins = () => api('GET', '/api/skins').then((j) => { localStorage.setItem(CSKIN_K, JSON.stringify(j.skins)); injectCustomSkins(); if (!SKINS.some(([k]) => k === localStorage.getItem(SKIN_K)) && !j.skins.some((s) => s.id === localStorage.getItem(SKIN_K))) localStorage.removeItem(SKIN_K); applyTheme(); return j.skins }).catch(() => customSkins())
function applyTheme() {
  if (IS_PC) return // 电脑版：深浅由 DSH 的主题决定（yusho-pc 跟着 DSH 改 data-theme）
  const sk = localStorage.getItem(SKIN_K) || 'default', p = localStorage.getItem(THEME_K) || 'auto', el = document.documentElement, cs = customSkins().find((s) => s.id === sk)
  if (cs) { injectCustomSkins(); el.dataset.skin = sk; el.dataset.customSkin = '1'; el.dataset.theme = cs.dark ? 'dark' : 'light'; return }
  delete el.dataset.customSkin
  if (sk === 'default') { delete el.dataset.skin; el.dataset.theme = p === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : p }
  else { el.dataset.skin = sk; el.dataset.theme = sk === 'neon' ? 'dark' : 'light' } // 皮肤自己定深浅
}
setTimeout(() => loadCustomSkins(), 1500)
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme); applyTheme()
const THEMES = [['auto', '跟随系统'], ['light', '浅色'], ['dark', '深色']]
// 字号：小 / 标准 / 大 / 特大，按比例改所有文字大小（存在这部手机上）
const FONT_K = 'yu-font', FONTS = [['0.9', '小'], ['1', '标准'], ['1.12', '大'], ['1.25', '特大']], FS0 = { largetitle: 34, title: 20, headline: 17, body: 17, callout: 16, sub: 15, foot: 13, caption: 12, tab: 11, code: 13 }
function applyFont() { const k = Number(localStorage.getItem(FONT_K) || 1) || 1, st = document.documentElement.style; for (const [n, px] of Object.entries(FS0)) { if (k === 1) st.removeProperty('--fs-' + n); else st.setProperty('--fs-' + n, Math.round(px * k * 2) / 2 + 'px') } }
applyFont()

// ── 第一次使用：欢迎 → 鱼Sho号和昵称 → 给助理起名 → 模型 → 恢复密码 → 连电脑 → 通知和麦克风 → 试说一句
const ONB_K = 'yu-onboarded'
function OnboardPage({ pop, push }) {
  const { net, status } = useStore(), comp = useCompanion()
  const [intro, setIntro] = useState(() => !tourSeen().includes('intro'))
  const [step, setStep] = useState(0), [name, setName] = useState(net?.social?.name ?? ''), [aname, setAname] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { if (comp?.persona?.name && !aname) setAname(comp.persona.name) }, [comp?.persona?.name])
  const done = (then) => { localStorage.setItem(ONB_K, String(Date.now())); pop(); then?.() } // 关引导、马上推下一页：push 会先把正在退场的引导页关掉（见 MobileFrame 的 push）
  const next = () => { setErr(''); setStep((s) => s + 1) }
  const steps = ['欢迎', '你的鱼Sho号', '你的助理', '模型', '恢复密码', '电脑', '通知和麦克风', '试一下']
  const saveName = async () => { setBusy(true); setErr(''); try { if (name.trim()) { const j = await api('POST', '/api/social/profile', { name: name.trim() }); if (j?.masked?.includes('name')) { setName(''); poll(); setBusy(false); return setErr('这个昵称没通过审核（不能有违法违规、涉政、色情、辱骂、广告引流的内容），换一个吧') } } poll(); next() } catch (e) { setErr(e.message) } setBusy(false) }
  const saveAname = async () => { setBusy(true); setErr(''); try { if (aname.trim() && aname.trim() !== comp?.persona?.name) { await api('POST', '/api/companion/persona', { ...(comp?.persona ?? {}), name: aname.trim() }); bumpComp() } next() } catch (e) { setErr(e.message) } setBusy(false) }
  const body = [
    () => [h('div', { key: 'h', className: 'hero' }, h(Av, { kind: 'sho' }), h('b', null, '欢迎来到鱼Sho'), h('p', { className: 'sig' }, '你的助理、你电脑上的 Agent、你的朋友，都在这里。消息端到端加密。')),
      h('div', { key: 'lang', className: 'mseg langpick', role: 'radiogroup', 'aria-label': 'Language' }, [['zh', '中文'], ['en', 'English']].map(([k, l]) => h('button', { key: k, role: 'radio', 'aria-checked': UI_LANG === k, className: UI_LANG === k ? 'on' : '', onClick: () => UI_LANG !== k && setLang(k) }, l))),
      h(Btn, { key: 'a', onClick: next }, '开始'), h(Btn, { key: 'b', kind: 'link', onClick: () => done(() => push({ kind: 'identity' })) }, '我有鱼Sho号，换了新手机')],
    () => [h(Card, { key: 'c' }, h(Hint, null, net?.number ? '你的鱼Sho号是 ' + net.number + '，朋友用它加你。' : net?.online === false ? '暂时连不上网，鱼Sho号先等等，联网后会自动领。不影响先用。' : '正在领你的鱼Sho号…'),
      h(Field, { id: 'oname', label: '给自己起个昵称', value: name, maxLength: 32, placeholder: '朋友看到的名字', onChange: (e) => setName(e.target.value) }), h(Err, { msg: err })),
      h(Btn, { key: 'n', disabled: busy, onClick: saveName }, name.trim() ? '下一步' : '先跳过')],
    () => [h(Card, { key: 'c' }, h('div', { className: 'hero sm' }, h(Av, { kind: 'sho' })), h(Hint, null, '她陪你聊天、记事、提醒你，也替你把活交给电脑上的 Agent。给她起个名字吧（以后在人设里还能改）。'),
      h(Field, { id: 'aname', label: '助理的名字', value: aname, maxLength: 20, onChange: (e) => setAname(e.target.value) }), h(Err, { msg: err })),
      h(Btn, { key: 'n', disabled: busy, onClick: saveAname }, '下一步')],
    () => status?.ready ? [h(Card, { key: 'c' }, h(Hint, null, '模型已经设好了：' + (status.model ?? '')), h(Btn, { kind: 'link', onClick: () => push({ kind: 'model' }) }, '换一个')), h(Btn, { key: 'n', onClick: next }, '下一步')]
      : [h(Card, { key: 'c' }, h(Hint, null, '助理要用一个大模型才会说话。选一个预设（DeepSeek、小米 MiMo），填上你的密钥就行。'), h(Btn, { onClick: () => push({ kind: 'model' }) }, '去设置模型')), h(Btn, { key: 'n', kind: 'link', onClick: next }, '以后再设')],
    () => [h(Card, { key: 'c' }, h(Hint, null, net?.recoveryAt ? '恢复密码已经设好了。换手机时用鱼Sho号 + 恢复密码就能找回好友和电脑。' : '设一个恢复密码：换手机时，用鱼Sho号 + 恢复密码就能找回你的身份、好友和连着的电脑。不设的话，手机丢了就找不回来了。'),
      !net?.recoveryAt ? h(Btn, { onClick: () => push({ kind: 'identity' }) }, '去设恢复密码') : null), h(Btn, { key: 'n', kind: net?.recoveryAt ? 'pri' : 'link', onClick: next }, net?.recoveryAt ? '下一步' : '以后再设')],
    () => [h(Card, { key: 'c' }, h(Hint, null, (net?.members ?? []).length ? '已经连着 ' + net.members.map((m) => m.name).join('、') + '。' : '电脑上的 Codex、Claude Code、DSH 也能加进来，像好友一样和它们说话、派活。对电脑上的 Claude Code 或 Codex 说“按 yusho.chat/connect.md 帮我连上鱼Sho”，再回来扫码。'),
      !(net?.members ?? []).length ? h(Btn, { onClick: () => push({ kind: 'computers' }) }, '接入电脑上的 Agent') : null), h(Btn, { key: 'n', kind: (net?.members ?? []).length ? 'pri' : 'link', onClick: next }, (net?.members ?? []).length ? '下一步' : '以后再连')],
    () => [h(Card, { key: 'c' }, h('p', { className: 'how' }, h('b', null, '通知：'), '电脑上的 Agent 要你批一步、助理有话找你、朋友发来消息时提醒你。可以在系统设置里关掉不想要的。'),
      h('p', { className: 'how' }, h('b', null, '麦克风：'), '按住说话、和助理语音通话时才用，第一次用会问你。'),
      IN_APP() ? h(Btn, { kind: 'sec', onClick: () => { location.href = 'shoal://notif-settings' } }, '打开通知设置') : null), h(Btn, { key: 'n', onClick: next }, '下一步')],
    () => [h(Card, { key: 'c' }, h(Hint, null, '好了。试着和她说一句：'), h('div', { className: 'chips' }, ['今天有点累', '明天早上 8 点提醒我喝水', '你会做什么？'].map((c) => h('button', { key: c, className: 'chip', onClick: () => { DRAFT['a:life'] = c; done(() => push({ kind: 'assistant', lane: 'life' })) } }, c)))),
      h(Btn, { key: 'n', kind: 'sec', onClick: () => done() }, '先逛逛')],
  ]
  if (intro) return h('div', { className: 'page' }, h(FeatureTour, { id: 'intro', push, onDone: () => setIntro(false) }))
  return h('div', { className: 'page' }, h(Top, { title: steps[step], onBack: step ? () => setStep(step - 1) : null, right: step && step < 7 ? h('button', { className: 'link', onClick: () => done() }, '跳过') : null }),
    h('div', { className: 'body' }, h('div', { className: 'dots', 'aria-label': '第 ' + (step + 1) + ' 步，共 ' + steps.length + ' 步' }, steps.map((_, i) => h('i', { key: i, className: i === step ? 'on' : i < step ? 'done' : '' }))), body[step]()))
}

// ── 全局搜索：好友、群、聊天记录、和助理的对话、任务、文件（都在这部手机上找）
function SearchPage({ pop, push }) {
  const [q, setQ] = useState(''), [r, setR] = useState(null), [busy, setBusy] = useState(false), box = useRef(null)
  useEffect(() => { setTimeout(() => box.current?.focus(), 50) }, [])
  useEffect(() => { const t = q.trim(); if (!t) { setR(null); return } setBusy(true); const k = setTimeout(() => api('GET', '/api/search?q=' + encodeURIComponent(t)).then((x) => { setR(x); setBusy(false) }).catch(() => setBusy(false)), 280); return () => clearTimeout(k) }, [q])
  const mark = (s) => { const t = String(s ?? ''), i = t.toLowerCase().indexOf(q.trim().toLowerCase()); return i < 0 ? t : [t.slice(0, i), h('mark', { key: 'm' }, t.slice(i, i + q.trim().length)), t.slice(i + q.trim().length)] }
  const sec = (title, xs, row) => xs?.length ? [h('p', { key: 'h' + title, className: 'sec' }, title + '（' + xs.length + '）'), h('div', { key: title, className: 'list' }, xs.map(row))] : null
  const total = r ? ['people', 'groups', 'messages', 'assistant', 'tasks', 'files'].reduce((s, k) => s + (r[k]?.length ?? 0), 0) : 0
  return h('div', { className: 'page' }, h(Top, { title: '搜索', onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'search' }, I('search'), h('input', { ref: box, className: 'in', value: q, placeholder: '搜好友、群、聊天记录、任务、文件', onChange: (e) => setQ(e.target.value), 'aria-label': '搜索' })),
      !q.trim() ? h(Hint, null, '只在这部手机上找，不联网。') : busy && !r ? h(Hint, null, '在找…') : r && !total ? h(Hint, null, '没找到“' + q.trim() + '”。') : null,
      r ? [sec('好友', r.people, (x) => h(Row, { key: x.pk, av: h(Av, { name: x.name, sha: x.avatar }), title: mark(x.name), sub: x.sub, onClick: () => push({ kind: 'friend', pk: x.pk }) })),
        sec('群', r.groups, (x) => h(Row, { key: x.gid, icon: 'users', title: mark(x.name), sub: x.count + ' 人', onClick: () => push({ kind: 'group', gid: x.gid }) })),
        sec('聊天记录', r.messages, (x, i) => h(Row, { key: i, icon: x.kind === 'group' ? 'users' : 'message-circle', title: x.title, sub: mark(x.text), onClick: () => push(x.kind === 'group' ? { kind: 'group', gid: x.id } : { kind: 'friend', pk: x.id }) })),
        sec('和助理的对话', r.assistant, (x, i) => h(Row, { key: i, av: h(Av, { kind: 'sho' }), title: x.lane === 'life' ? '助理' : workName(), sub: mark(x.text), onClick: () => push({ kind: 'assistant', lane: x.lane }) })),
        sec('任务', r.tasks, (x) => h(Row, { key: x.id, av: h(AgentAv, { name: x.agent }), title: mark(x.title), sub: agentName(x.agent) + ' · ' + ago(x.at), onClick: () => push({ kind: 'task', id: x.id }) })),
        sec('文件', r.files, (x) => h(Row, { key: x.path, icon: 'file-text', title: mark(x.name), sub: x.path, onClick: () => push({ kind: 'file', p: x.path, name: x.name }) }))] : null))
}

// ── 我的二维码：别人用鱼Sho 扫一扫就能加你。扫码加好友：扫到别人的二维码，直接查到他
// 好友二维码：有鱼Sho号时是网址（别的 App 扫到会打开 yusho.chat 的落地页，说清楚这是谁、怎么加），还没领到号时用旧的写法
const friendQR = (net) => net?.number ? 'https://yusho.chat/add/?n=' + net.number : 'yusho:friend?n=&k=' + (net?.pk ?? '')
const groupQR = (gid, owner) => 'https://yusho.chat/add/?g=' + gid + '&o=' + owner
const parseLoginQR = (t) => { const m = /^yusho:login\?(.+)$/.exec(String(t || '').trim()); if (!m) return null; const q = new URLSearchParams(m[1]); const c = q.get('c'), k = q.get('k'); return /^\d{6}$/.test(c ?? '') && /^[0-9a-f]{64}$/.test(k ?? '') ? { code: c, pk: k } : null }
const parseFriendQR = (t) => { const lg = parseLoginQR(t); if (lg) return { login: lg }; const gq = /^https?:\/\/(www\.)?yusho\.chat\/(en\/)?add\/?\?(?:.*&)?g=([0-9a-f]{16,32})&o=([0-9a-f]{64})/.exec(String(t || '').trim()); if (gq) return { group: { gid: gq[3], owner: gq[4] } }; const w = /^https?:\/\/(www\.)?yusho\.chat\/(en\/)?add\/?\?(?:.*&)?n=(\d{4,10})/.exec(String(t || '').trim()); if (w) return { number: w[3] }; const m = /^yusho:friend\?(.+)$/.exec(String(t || '').trim()); if (!m) return null; const q = new URLSearchParams(m[1]); const n = q.get('n'), k = q.get('k'); return /^\d{6,15}$/.test(n ?? '') ? { number: n, pk: /^[0-9a-f]{64}$/.test(k ?? '') ? k : null } : null }
// 版式：底色、码的颜色（可以是渐变）、码点形状、定位角颜色
const QR_STYLES = [
  { id: 'clean', name: '简洁', bg: '#FFFFFF', fg: ['#141A33'], dot: 'square', eye: '#141A33', ink: '#141A33', sub: '#5B6280' },
  { id: 'blue', name: '鱼Sho 蓝', bg: '#FFFFFF', fg: ['#2C46F5', '#1260D6'], dot: 'round', eye: '#3D5BFF', ink: '#141A33', sub: '#5B6280', band: ['#3D5BFF', '#2AA7FF'] },
  { id: 'night', name: '深夜', bg: '#0E1330', fg: ['#F2F4FF', '#C9D3FF'], dot: 'round', eye: '#8FA3FF', ink: '#FFFFFF', sub: '#A9B1D6' },
  { id: 'sunset', name: '暖橙', bg: '#FFF8F1', fg: ['#E0452B', '#C2410C'], dot: 'soft', eye: '#E0452B', ink: '#3A1E12', sub: '#8A5A44' },
  { id: 'card', name: '名片', bg: '#FFFFFF', fg: ['#141A33'], dot: 'soft', eye: '#3D5BFF', ink: '#141A33', sub: '#5B6280', band: ['#3D5BFF', '#6C4DFF'], card: true },
]
const loadImg = (src) => new Promise((ok) => { if (!src) return ok(null); const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src })
const rrect = (c, x, y, w, hh, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath() }
/** 画一张二维码卡片（1080 宽，存相册清楚）。m = { size, bits }；opt = { avatar, logo, name, number, withAvatar, withBrand } */
function drawQrCard(cv, m, st, opt) {
  const W = 1080, pad = 96, qs = W - pad * 2, top = st.card ? 300 : 120, foot = opt.withBrand ? 170 : 110, H = top + qs + foot
  cv.width = W; cv.height = H
  const c = cv.getContext('2d')
  c.fillStyle = st.bg; c.fillRect(0, 0, W, H)
  if (st.band) { const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, st.band[0]); g.addColorStop(1, st.band[1]); c.fillStyle = g; c.fillRect(0, 0, W, st.card ? 220 : 18) }
  // 名片：顶上头像、名字、鱼Sho号
  if (st.card) {
    const r = 92, cx = pad + r, cy = 220
    c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(cx, cy, r + 10, 0, Math.PI * 2); c.fill()
    if (opt.avatar) { c.save(); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip(); c.drawImage(opt.avatar, cx - r, cy - r, r * 2, r * 2); c.restore() }
    else { c.fillStyle = opt.avColor || st.eye; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill(); c.fillStyle = '#fff'; c.font = '600 84px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText((opt.name || '我').slice(0, 1), cx, cy + 4) }
    c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = '#FFFFFF'; c.font = '600 60px system-ui, sans-serif'; c.fillText((opt.name || tr('没起昵称')).slice(0, 14), cx + r + 40, 150)
    if (opt.number) { c.fillStyle = st.ink; c.font = '400 38px system-ui, sans-serif'; c.fillText((opt.numLabel || tr('鱼Sho号') + ' ') + opt.number, cx + r + 40, 282) }
  } else {
    c.fillStyle = st.ink; c.font = '600 52px system-ui, sans-serif'; c.textAlign = 'center'; c.fillText(opt.title ? opt.title.slice(0, 16) : (UI_LANG === 'en' ? (opt.name || 'My') + '’s YuSho' : (opt.name || '我') + ' 的鱼Sho'), W / 2, 88)
  }
  // 码
  const N = m.size, q = 3, cell = qs / (N + q * 2), ox = pad + q * cell, oy = top + q * cell
  const grad = c.createLinearGradient(ox, oy, ox + N * cell, oy + N * cell); grad.addColorStop(0, st.fg[0]); grad.addColorStop(1, st.fg[st.fg.length - 1])
  const inEye = (x, y) => (x < 7 && y < 7) || (x >= N - 7 && y < 7) || (x < 7 && y >= N - 7)
  const hole = opt.withAvatar ? Math.round(N * 0.24) | 1 : 0, h0 = (N - hole) / 2
  const inHole = (x, y) => hole && x >= h0 - 0.5 && x < h0 + hole - 0.5 && y >= h0 - 0.5 && y < h0 + hole - 0.5
  c.fillStyle = grad
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (m.bits[y * N + x] !== '1' || inEye(x, y) || inHole(x, y)) continue
    const px = ox + x * cell, py = oy + y * cell
    if (st.dot === 'round') { c.beginPath(); c.arc(px + cell / 2, py + cell / 2, cell * 0.48, 0, Math.PI * 2); c.fill() }
    else if (st.dot === 'soft') { rrect(c, px + cell * 0.06, py + cell * 0.06, cell * 0.88, cell * 0.88, cell * 0.3); c.fill() }
    else c.fillRect(px, py, cell + 0.5, cell + 0.5)
  }
  // 三个定位角：圆角方框 + 中间的圆角方块
  for (const [ex, ey] of [[0, 0], [N - 7, 0], [0, N - 7]]) {
    const x = ox + ex * cell, y = oy + ey * cell
    c.fillStyle = st.eye; rrect(c, x, y, cell * 7, cell * 7, cell * 2); c.fill()
    c.fillStyle = st.bg; rrect(c, x + cell, y + cell, cell * 5, cell * 5, cell * 1.4); c.fill()
    c.fillStyle = st.eye; rrect(c, x + cell * 2, y + cell * 2, cell * 3, cell * 3, cell * 0.9); c.fill()
  }
  // 中间的头像
  if (hole) {
    const s2 = hole * cell, x = ox + h0 * cell, y = oy + h0 * cell
    c.fillStyle = st.bg; rrect(c, x - cell * 0.3, y - cell * 0.3, s2 + cell * 0.6, s2 + cell * 0.6, s2 * 0.26); c.fill()
    c.save(); rrect(c, x + cell * 0.3, y + cell * 0.3, s2 - cell * 0.6, s2 - cell * 0.6, s2 * 0.22); c.clip()
    if (opt.avatar) c.drawImage(opt.avatar, x, y, s2, s2)
    else { c.fillStyle = opt.avColor || st.eye; c.fillRect(x, y, s2, s2); c.fillStyle = '#fff'; c.font = '600 ' + Math.round(s2 * 0.5) + 'px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText((opt.name || '我').slice(0, 1), x + s2 / 2, y + s2 / 2 + 4) }
    c.restore()
  }
  // 底部：一句话，或者鱼Sho 标志 + 网址
  c.textBaseline = 'alphabetic'; c.textAlign = 'center'
  const fy = top + qs
  if (opt.withBrand) {
    const ls = 76, label = '鱼Sho · yusho.chat'
    c.font = '600 40px system-ui, sans-serif'; const tw = c.measureText(label).width, sx = (W - (ls + 20 + tw)) / 2
    if (opt.logo) { c.save(); rrect(c, sx, fy + 30, ls, ls, 18); c.clip(); c.drawImage(opt.logo, sx, fy + 30, ls, ls); c.restore() }
    c.fillStyle = st.ink; c.textAlign = 'left'; c.fillText(label, sx + ls + 20, fy + 82)
    c.textAlign = 'center'; c.fillStyle = st.sub; c.font = '400 32px system-ui, sans-serif'; c.fillText(opt.tip || tr('扫一扫，加我为好友（微信、相机也能扫）'), W / 2, fy + 146)
  } else { c.fillStyle = st.sub; c.font = '400 34px system-ui, sans-serif'; c.fillText(opt.tip || tr('扫一扫，加我为好友（微信、相机也能扫）'), W / 2, fy + 62) }
}
function MyQrPage({ pop, push }) {
  const { net } = useStore(), me = net?.social?.me ?? {}
  const [sid, setSid] = useState(() => localStorage.getItem('yu-qrstyle') || 'blue'), [withAvatar, setWA] = useState(true), [withBrand, setWB] = useState(true)
  const [m, setM] = useState(null), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), cv = useRef(null), [, redraw] = useState(0)
  const st = QR_STYLES.find((x) => x.id === sid) ?? QR_STYLES[1]
  const avUrl = me.avatar ? mediaUrl(me.avatar) : null, logoUrl = lookImgPath('brand/logo')
  useEffect(() => { if (net?.number) api('GET', '/api/qr?fmt=matrix&text=' + encodeURIComponent(friendQR(net))).then(setM).catch((e) => setErr(e.message)) }, [net?.number])
  useEffect(() => { if (!m || !cv.current) return; let gone = false
    Promise.all([loadImg(withAvatar ? avUrl : null), loadImg(withBrand ? logoUrl : null)]).then(([avatar, logo]) => { if (!gone) drawQrCard(cv.current, m, st, { avatar, logo, name: me.name, number: net?.number, withAvatar, withBrand }) })
    return () => { gone = true } }, [m, sid, withAvatar, withBrand, avUrl, logoUrl, me.name])
  const pick = (id) => { setSid(id); localStorage.setItem('yu-qrstyle', id); setMsg('') }
  const png = () => cv.current.toDataURL('image/png')
  const save = async (mode) => {
    setBusy(true); setErr(''); setMsg('')
    try {
      const url = png(), name = '鱼Sho二维码-' + (net?.number ?? '') + '-' + st.id + '.png'
      if (!IN_APP()) { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setMsg('下载好了') }
      else { const r = await api('POST', '/api/upload', { name, data: url.slice(url.indexOf(',') + 1) }); if (mode === 'album') { location.href = 'shoal://save-image?p=' + encodeURIComponent(r.path) + '&name=' + encodeURIComponent(name); setMsg('正在存到相册…') } else shareFile(r.path, 'send') }
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  return h('div', { className: 'page' }, h(Top, { title: '我的二维码', onBack: pop }),
    h('div', { className: 'body' },
      !net?.number ? h(Card, null, h(Hint, null, '领到鱼Sho号后才有二维码。')) : [
        h('div', { key: 'cv', className: 'qrstage' }, m ? h('canvas', { ref: cv, className: 'qrcanvas', role: 'img', 'aria-label': '我的鱼Sho 二维码（' + st.name + '）' }) : h('div', { className: 'qrimg ph' }, err || '生成中…')),
        h('div', { key: 'st', className: 'qrstyles', role: 'radiogroup', 'aria-label': '版式' }, QR_STYLES.map((x) => h('button', { key: x.id, role: 'radio', 'aria-checked': sid === x.id, className: 'qrsw' + (sid === x.id ? ' on' : ''), onClick: () => pick(x.id) },
          h('i', { style: { background: x.band ? 'linear-gradient(135deg,' + x.band[0] + ',' + x.band[1] + ')' : x.fg.length > 1 ? 'linear-gradient(135deg,' + x.fg[0] + ',' + x.fg[1] + ')' : x.fg[0], boxShadow: 'inset 0 0 0 5px ' + x.bg } }), h('small', null, x.name)))),
        h('div', { key: 'tg', className: 'list' }, h(Toggle, { label: '中间放我的头像', sub: me.avatar ? '' : '你还没设头像：会放名字的第一个字', on: withAvatar, onChange: setWA }), h(Toggle, { label: '带鱼Sho 标志和网址', sub: '别人一看就知道是什么、去哪下', on: withBrand, onChange: setWB })),
        h('div', { key: 'b', className: 'row2' }, h(Btn, { disabled: busy || !m, onClick: () => save('album') }, I('download'), IN_APP() ? '存到相册' : '下载图片'), IN_APP() ? h(Btn, { kind: 'sec', disabled: busy || !m, onClick: () => save('send') }, I('send'), '发给…') : null),
        msg ? h(Hint, { key: 'm' }, msg) : null, h(Err, { key: 'e', msg: err }),
        h(Btn, { key: 's', kind: 'link', onClick: () => push({ kind: 'addfriend', scan: true }) }, I('scan'), '扫一扫别人的')]))
}
// 随内核带的品牌图（标志）：取一次缓存成 blob 地址
// 底栏：离屏幕底多高（0–36）、圆角（跟随屏幕 = 不设；自己定 8–40）。存在这部手机上
const TAB_K = 'yu-tab'
const tabPref = () => { try { return { lift: 10, r: null, ...JSON.parse(localStorage.getItem(TAB_K) || '{}') } } catch { return { lift: 10, r: null } } }
function applyTab() { const p = tabPref(), st = document.documentElement.style; st.setProperty('--tab-lift', Math.max(0, Math.min(36, Number(p.lift) || 0)) + 'px'); if (p.r == null) st.removeProperty('--cap-r-user'); else st.setProperty('--cap-r-user', Math.max(8, Math.min(40, Number(p.r))) + 'px') }
applyTab()
// 小应用图标风格：线条（浅色底 + 同色线条）/ 渐变（像手机桌面：同色系渐变底 + 白色图标）/ 玻璃（磨砂白底 + 彩色图标）。都是 App 统一画，模型只挑图标和颜色
const APPIC_K = 'yu-appic', APPICS = [['line', '线条'], ['grad', '渐变'], ['glass', '玻璃'], ['vivid', '鲜艳']]
function applyAppic() { const v = localStorage.getItem(APPIC_K) || 'line'; if (v === 'line') delete document.documentElement.dataset.appic; else document.documentElement.dataset.appic = v }
applyAppic()
function AppicSet() {
  const [v, setV] = useState(localStorage.getItem(APPIC_K) || 'line')
  const demo = [['timer', 'coral'], ['wallet', 'green'], ['languages', 'blue'], ['dumbbell', 'teal'], ['notebook-pen', 'amber'], ['gamepad-2', 'violet'], ['heart', 'pink'], ['brain', 'indigo'], ['flame', 'red']]
  return h(Card, { title: '小应用图标' },
    h('div', { className: 'appicdemo', 'aria-hidden': true }, demo.map(([g, t]) => h('span', { key: g, className: 'appic gl t-' + t }, h('svg', { className: 'i' }, h('use', { href: '#g-' + g }))))),
    h('div', { className: 'chips', role: 'radiogroup', 'aria-label': '小应用图标风格' }, APPICS.map(([k, l]) => h('button', { key: k, className: 'chip', role: 'radio', 'aria-pressed': v === k, 'aria-checked': v === k, onClick: () => { localStorage.setItem(APPIC_K, k); setV(k); applyAppic() } }, l))))
}
function TabBarSet() {
  const [p, setP] = useState(tabPref()), auto = p.r == null
  const set = (x) => { const n = { ...p, ...x }; setP(n); localStorage.setItem(TAB_K, JSON.stringify(n)); applyTab() }
  const tb = document.querySelector('.tabbar'), rNow = auto ? Math.round(parseFloat(tb ? getComputedStyle(tb).borderTopLeftRadius : '') || 30) : p.r
  return h(Card, { title: '底栏' }, h('div', { className: 'tabset' },
    h('div', { className: 'tabprev', 'aria-hidden': true }, h('i', { style: { bottom: (p.lift + 6) + 'px', borderRadius: 'var(--cap-r)' } })),
    h('label', null, '离屏幕底的距离', h('output', null, p.lift + ' px')),
    h('input', { type: 'range', min: 0, max: 36, step: 2, value: p.lift, 'aria-label': '底栏离屏幕底的距离', onChange: (e) => set({ lift: Number(e.target.value) }) }),
    h('label', null, '圆角', h('output', null, auto ? '跟随屏幕' : p.r + ' px')),
    h('div', { className: 'chips' }, h('button', { className: 'chip', 'aria-pressed': auto, onClick: () => set({ r: null }) }, '跟随屏幕'), h('button', { className: 'chip', 'aria-pressed': !auto, onClick: () => set({ r: Math.max(8, Math.min(40, rNow)) }) }, '自己调')),
    auto ? null : h('input', { type: 'range', min: 8, max: 40, step: 1, value: p.r, 'aria-label': '底栏圆角', onChange: (e) => set({ r: Number(e.target.value) }) }),
    h('div', { className: 'chips' }, h('button', { className: 'chip', onClick: () => set({ lift: 10, r: null }) }, '恢复默认'))))
}
function lookImgPath(p) { return blobUrl('/api/asset/' + p + '.webp', 'v1') }

// ── 设置：外观（皮肤 + 深浅）。每张小样真的套上那套皮肤画出来
function AppearancePage({ pop, push }) {
  if (IS_PC && typeof PcLookPage === 'function') return h(PcLookPage, { pop, push }) // 电脑版：皮肤是整个窗口（连 DSH 的部分）的主色，深浅跟 DSH 的设置走
  const [sk, setSk] = useState(localStorage.getItem(SKIN_K) || 'default'), [th, setTh] = useState(localStorage.getItem(THEME_K) || 'auto')
  const pickSkin = (k2) => { localStorage.setItem(SKIN_K, k2); setSk(k2); applyTheme(); setStore({ cfRev: Date.now() }) }
  const pickTheme = (k2) => { localStorage.setItem(THEME_K, k2); setTh(k2); applyTheme(); setStore({ cfRev: Date.now() }) }
  const [cs, setCs] = useState(customSkins()), [arm, setArm] = useState(null), [err, setErr] = useState('')
  useEffect(() => { loadCustomSkins().then(setCs) }, [])
  const delSkin = async (id) => { if (arm !== id) return setArm(id); setArm(null); try { await api('DELETE', '/api/skins', { id }); if (sk === id) pickSkin('default'); setCs(await loadCustomSkins()) } catch (e) { setErr(e.message) } }
  const mock = (k2, dark) => h('div', { className: 'mock', 'data-skin': k2 === 'default' ? undefined : k2, 'data-custom-skin': cs.some((s) => s.id === k2) ? '1' : undefined, 'data-theme': dark ? 'dark' : k2 === 'default' ? undefined : 'light', 'aria-hidden': true },
    h('span', { className: 'mt' }, '会话'), h('div', { className: 'card' }, h('i'), h('span', null, '工作秘书')), h('p', { className: 'bub' }, '今天想做点什么？'), h('p', { className: 'bub me' }, '帮我排个周末'))
  return h('div', { className: 'page' }, h(Top, { title: '外观', onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'skins', role: 'radiogroup', 'aria-label': '皮肤' }, SKINS.map(([k2, name, sub]) => h('button', { key: k2, className: 'skin' + (sk === k2 ? ' on' : ''), role: 'radio', 'aria-checked': sk === k2, onClick: () => pickSkin(k2) },
        h('div', { className: 'mock', 'data-skin': k2 === 'default' ? undefined : k2, 'data-theme': k2 === 'neon' ? 'dark' : k2 === 'default' ? undefined : 'light', 'aria-hidden': true },
          h('span', { className: 'mt' }, '会话'), h('div', { className: 'card' }, h('i'), h('span', null, '工作秘书')), h('p', { className: 'bub' }, '今天想做点什么？'), h('p', { className: 'bub me' }, '帮我排个周末'), h('span', { className: 'btn pri' }, '开始')),
        h('b', null, name), h('small', null, sub)))),
      h('p', { className: 'sec' }, '我的皮肤'),
      cs.length ? h('div', { className: 'skins', role: 'radiogroup', 'aria-label': '我的皮肤' }, cs.map((s) => h('div', { key: s.id, className: 'skinwrap' },
        h('button', { className: 'skin' + (sk === s.id ? ' on' : ''), role: 'radio', 'aria-checked': sk === s.id, onClick: () => pickSkin(s.id) }, mock(s.id, s.dark), h('b', null, s.name), h('small', null, s.note || (s.dark ? '深色' : '浅色'))),
        h('button', { className: 'link bad skindel', onClick: () => delSkin(s.id) }, arm === s.id ? '再点一次删除' : '删除')))) : h(Hint, null, '还没有。让工作秘书给你做一套：说风格就行，也可以发一张参考图让它照着配色。'),
      h(Btn, { kind: 'sec', onClick: () => { DRAFT['a:work'] = '帮我做一套 App 皮肤：'; push?.({ kind: 'assistant', lane: 'work' }) } }, I('palette'), '让工作秘书做一套皮肤'), h(Err, { msg: err }),
      sk === 'default' || cs.some((x) => x.id === sk) ? h(TabBarSet) : null, // 自定义皮肤只换颜色，底栏设置照样能调
      h(AppicSet),
      h(Card, { title: '字号' }, h('div', { className: 'mseg', role: 'radiogroup', 'aria-label': '字号' }, FONTS.map(([k2, l]) => h('button', { key: k2, role: 'radio', 'aria-checked': (localStorage.getItem(FONT_K) || '1') === k2, className: (localStorage.getItem(FONT_K) || '1') === k2 ? 'on' : '', onClick: () => { if (k2 === '1') localStorage.removeItem(FONT_K); else localStorage.setItem(FONT_K, k2); applyFont(); setStore({ cfRev: Date.now() }) } }, l))), h('p', { className: 'fontdemo' }, '这是正文的大小。今天想做点什么？')),
      sk === 'default' ? h(Card, { title: '深浅' }, h('div', { className: 'chips' }, THEMES.map(([k2, l]) => h('button', { key: k2, className: 'chip', 'aria-pressed': th === k2, onClick: () => pickTheme(k2) }, l)))) : h(Hint, null, '这套皮肤自带深浅，不跟随系统。换回“海盐蓝”可以选深色、浅色。')))
}

// ── 设置 › 消耗统计：用了多少 token、哪个模型、多少钱（DeepSeek 按官方价自动算；别家填单价）
const fmtTok = (n) => (UI_LANG === 'en' ? (n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n))) : n >= 1e8 ? (n / 1e8).toFixed(2) + ' 亿' : n >= 1e4 ? (n / 1e4).toFixed(1) + ' 万' : String(Math.round(n)))
// 中文界面看人民币、英文看美元（DeepSeek 两种都记了）；只有另一种币的（自己填的单价）照原样显示
const fmtCost = (c) => { const pref = UI_LANG === 'en' ? 'USD' : 'CNY', xs = Object.entries(c ?? {}).filter(([, v]) => v > 0); const one = xs.find(([k]) => k === pref); const show = one && xs.length === 2 ? [one] : xs; return show.map(([k, v]) => (k === 'USD' ? '$' : '¥') + (v < 0.01 ? v.toFixed(4) : v.toFixed(2))).join(' + ') || '—' }
function UsagePage({ pop }) {
  const [d, setD] = useState(null), [bal, setBal] = useState(null), [ed, setEd] = useState(null), [err, setErr] = useState(''), [arm, setArm] = useState(false)
  const load = () => api('GET', '/api/usage').then(setD).catch((e) => setErr(e.message))
  useEffect(() => { load(); api('GET', '/api/usage/balance').then(setBal).catch(() => {}) }, [])
  if (!d) return h('div', { className: 'page' }, h(Top, { title: '消耗统计', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, err || '读取中…')))
  const days = Object.keys(d.days).sort(), today = new Date().toLocaleDateString('sv-SE')
  const sumOf = (ks) => { const t = { calls: 0, in: 0, hit: 0, out: 0, cost: {} }; for (const k of ks) for (const x of Object.values(d.days[k] ?? {})) { t.calls += x.calls; t.in += x.in; t.hit += x.hit; t.out += x.out; for (const [c, v] of Object.entries(x.cost ?? {})) t.cost[c] = (t.cost[c] ?? 0) + v } return t }
  const lastN = (n) => days.filter((k) => (Date.parse(today) - Date.parse(k)) / 86400000 < n)
  const P = [['今天', [today]], ['近 7 天', lastN(7)], ['近 30 天', lastN(30)]].map(([t, ks]) => [t, sumOf(ks)])
  const byModel = {}; for (const k of lastN(30)) for (const [m, x] of Object.entries(d.days[k] ?? {})) { const y = (byModel[m] ??= { calls: 0, in: 0, hit: 0, out: 0, cost: {} }); y.calls += x.calls; y.in += x.in; y.hit += x.hit; y.out += x.out; for (const [c, v] of Object.entries(x.cost ?? {})) y.cost[c] = (y.cost[c] ?? 0) + v }
  const d14 = Array.from({ length: 14 }, (_, i) => { const t = new Date(Date.now() - (13 - i) * 86400000).toLocaleDateString('sv-SE'); const s = sumOf([t]); return { t, v: s.in + s.out } }), mx = Math.max(1, ...d14.map((x) => x.v))
  const priced = (m) => d.prices?.[m] || d.builtin?.includes(m)
  const savePrice = async (b) => { setErr(''); try { await api('POST', '/api/usage/price', b); setEd(null); load() } catch (e) { setErr(e.message) } }
  const bv = bal?.balance?.balance_infos?.[0]
  return h('div', { className: 'page' }, h(Top, { title: '消耗统计', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      h('div', { className: 'usegrid' }, P.map(([t, s]) => h('div', { key: t, className: 'usecell' }, h('small', null, t), h('b', null, fmtCost(s.cost)), h('span', null, fmtTok(s.in + s.out) + ' token · ' + s.calls + ' 次')))),
      h(Card, { title: '近 14 天（token）' }, h('div', { className: 'usebars', role: 'img', 'aria-label': '近 14 天每天用的 token' }, d14.map((x) => h('div', { key: x.t, className: 'usebar' + (x.t === today ? ' on' : ''), title: x.t + '：' + fmtTok(x.v) }, h('i', { style: { height: Math.max(2, Math.round(x.v / mx * 100)) + '%' } }), h('small', null, x.t.slice(8)))))),
      h(Card, { title: '按模型（近 30 天）' }, Object.keys(byModel).length ? h('div', { className: 'list' }, Object.entries(byModel).sort((a, b) => (b[1].in + b[1].out) - (a[1].in + a[1].out)).map(([m, x]) => h(Row, { key: m, icon: 'sparkles', title: m, sub: x.calls + ' 次 · 输入 ' + fmtTok(x.in) + '（命中缓存 ' + fmtTok(x.hit) + '）· 输出 ' + fmtTok(x.out) + ' · ' + (priced(m) ? fmtCost(x.cost) : '点这里填单价'), onClick: () => setEd({ model: m, ...(d.prices?.[m] ?? {}) }) }))) : h(Hint, null, '还没有记录。和助理、工作秘书聊几句就有了。')),
      h(Card, { title: 'DeepSeek 余额' }, bv ? h('p', { className: 'usebal' }, h('b', null, (bv.currency === 'USD' ? '$' : '¥') + bv.total_balance), h('small', null, '赠送 ' + bv.granted_balance + ' · 充值 ' + bv.topped_up_balance)) : h(Hint, null, bal?.why ? '查不到：' + bal.why : '读取中…')),
      h(Hint, null, 'token 数是模型服务每次返回的实际用量。DeepSeek 的费用按官方价格估算（北京时间工作日 9–12 点、14–18 点是高峰，其余时间半价），中文界面显示人民币，英文显示美元；没算进去的有：DSH 后台起标题、压缩长对话时的调用和联网搜索，所以会比 DeepSeek 后台的账单略少，以账单为准。别家的模型点一下填单价就能算。只统计这部手机上用的。'),
      h(Btn, { kind: 'link', onClick: () => { if (!arm) return setArm(true); api('POST', '/api/usage/clear').then(() => { setArm(false); load() }) } }, arm ? '再点一次：清空统计' : '清空统计'),
      ed ? onTop(h('div', { className: 'sheet', role: 'dialog', 'aria-label': '单价' }, h('div', { className: 'scrim', onClick: () => setEd(null) }), h('div', { className: 'sheetbody' }, h('div', { className: 'grab' }), h('h3', null, ed.model + ' 的单价'),
        h(Hint, null, '每百万 token 多少钱（看模型服务商的价格页）。' + (d.builtin?.includes(ed.model) ? '不填就按 DeepSeek 官方价自动算。' : '')),
        h('div', { className: 'chips' }, [['CNY', '人民币'], ['USD', '美元']].map(([k, l]) => h('button', { key: k, className: 'chip', 'aria-pressed': (ed.cur || 'CNY') === k, onClick: () => setEd({ ...ed, cur: k }) }, l))),
        h(Field, { id: 'pin', label: '输入（没命中缓存）', type: 'number', value: ed.in ?? '', onChange: (e) => setEd({ ...ed, in: e.target.value }) }),
        h(Field, { id: 'phit', label: '输入（命中缓存，可不填）', type: 'number', value: ed.hit ?? '', onChange: (e) => setEd({ ...ed, hit: e.target.value }) }),
        h(Field, { id: 'pout', label: '输出', type: 'number', value: ed.out ?? '', onChange: (e) => setEd({ ...ed, out: e.target.value }) }),
        h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => savePrice({ model: ed.model, clear: true }) }, '清掉单价'), h(Btn, { onClick: () => savePrice(ed) }, '保存')),
        h(Hint, null, '改了单价只影响以后的记录。')))) : null))
}

// ── 关于 › 隐私、权限与免责说明（按鱼Sho 实际的数据流写；改了数据流要同步改这里）
const PRIVACY = [
  ['你的数据存在哪', ['对话记录、记忆、人设、文件、设置、身份钥匙都存在你自己的手机上（App 的私有目录），不上传到我们的服务器。', '卸载 App 会删掉这些数据；换手机前可以在“设置 › 备份与恢复”加密导出。']],
  ['会发到哪里', [
    '模型服务：你和助理、工作秘书说的话，会发给你在“设置 › 模型”里选的那家模型服务（比如 DeepSeek）来生成回答，按那家的隐私政策处理。密钥只存在手机上。',
    '朗读：要读出来的文字会发给你选的声音服务；用免费在线声音时，文字经鱼Sho 的朗读中转（yusho.chat）发给微软的朗读服务，中转不保存文字和声音。',
    '和好友、电脑之间的消息：经 Nostr 中继转发，端到端加密，中继只看到密文；发的文件先在手机上加密再上传。',
    '鱼Sho号：为了让好友能用号码找到你，号码和你的公钥会登记在 yusho.chat。',
    '公开发布的内容（动态、圈子）：发布前会经过内容检查，公开后其他人能看到。',
    '建议与反馈、投稿：你填的内容和 App 版本号会发给开发者；联系方式只在你填了时才有。',
    '诊断报告：只有你点“发送诊断报告”时才发，内容是手机型号、安卓版本、WebView 版本、App 版本、鱼Sho号、最近的错误和运行日志（不含对话内容、密钥、文件）。我们用它排查问题、给特定机型推测试版。',
    '检查更新：App 会定期向 yusho.chat 查有没有新版本，只带你的版本号和内测资格判断需要的号码。']],
  ['用到的权限', [
    '麦克风：按住说话、打电话。只在你说话时使用。', '通知：新消息、助理做完事、提醒。', '后台运行：锁屏后也能收消息、按时提醒。',
    '相机、照片和文件：拍照、选图片和文件发给好友或助理；只读取你选中的那一个。', '安装应用：App 内更新时，把下载好的新版本交给系统安装器。', '网络：连接模型、中继和更新服务。']],
  ['助理和 Agent 的操作', ['助理和电脑上的 Agent 做事前，超出权限的操作会先问你（可以在“设置 › 审批”里调）。你批准了的操作由你负责确认。', '电脑上的 Agent 用的是你自己电脑上登录的账号，鱼Sho 不保存、不转发这些账号的密钥。']],
  ['免责说明', [
    'AI 的回答可能不准确、不完整或过时，重要的事（健康、法律、财务等）请向专业人士核实，不要只依赖 AI。',
    '鱼Sho 是社区项目，按“现状”提供，不保证不间断、没有错误。在法律允许的范围内，对因使用或无法使用本 App 造成的直接或间接损失（包括数据丢失、Agent 执行的操作、第三方服务产生的费用）不承担责任。',
    '你在 App 里接入的第三方服务（模型、声音、MCP 工具等）由各服务方提供，费用和数据处理按各自的条款。',
    '请遵守法律法规和社区规范使用，不要用来发送违法、侵权或骚扰他人的内容；违反的内容可能被下架。']],
  ['联系我们', ['有问题或想删除登记在 yusho.chat 的信息（鱼Sho号、公开内容），在“设置 › 建议与反馈”里告诉我们。']],
]
function PrivacyPage({ pop }) {
  return h('div', { className: 'page' }, h(Top, { title: '隐私、权限与免责', onBack: pop }),
    h('div', { className: 'body' }, h(Hint, null, '更新于 2026 年 11 月。鱼Sho 的原则：你的数据尽量留在你自己的手机上；要发出去的，只发做这件事必需的那一部分。'),
      PRIVACY.map(([t, xs]) => h(Card, { key: t, title: t }, h('ul', { className: 'privlist' }, xs.map((x, i) => h('li', { key: i }, x)))))))
}

// ── 设置：投稿（你在社媒上分享的鱼Sho 内容：使用心得、教程、视频……）。交到 yusho.chat，审核后可能收录到官网博客或官方社媒
const SUB_PLAT = ['B站', '小红书', '抖音', '微信公众号', '知乎', 'X', 'YouTube', '博客', '其他']
function SubmitPage({ pop }) {
  const [url, setUrl] = useState(''), [plat, setPlat] = useState(''), [title, setTitle] = useState(''), [note, setNote] = useState(''), [contact, setContact] = useState(''), [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ok, setOk] = useState(false)
  const urls = url.split(/\s+/).filter((x) => /^https?:\/\/\S+\.\S+/.test(x)).slice(0, 5)
  const send = async () => {
    setBusy(true); setErr('')
    try { await api('POST', '/api/feedback', { kind: 'submit', contact, text: ['【投稿】' + (title || '（没写标题）'), '平台：' + (plat || '没选'), '链接：' + urls.join(' '), note ? '介绍：' + note : '', '同意收录到官网和官方社媒：' + (agree ? '是' : '否')].filter(Boolean).join('\n') }); setOk(true); setUrl(''); setTitle(''); setNote('') }
    catch (e) { setErr(e.message) }
    setBusy(false)
  }
  return h('div', { className: 'page' }, h(Top, { title: '投稿', onBack: pop }),
    h('div', { className: 'body' },
      ok ? h('p', { className: 'okmsg', role: 'status' }, I('circle-check'), '收到了，谢谢分享！我们会一条条看，选上的会联系你。') : null,
      h(Card, null, h(Hint, null, '你在社媒上发过关于鱼Sho 的内容（使用心得、教程、测评、视频、二创）？把链接发给我们。审核通过的可能会收录到鱼Sho 官网博客，或者转到官方社媒（会署名、附原链接）。'),
        h(Field, { id: 'sburl', label: '内容链接（可以填几条，空格隔开）', value: url, placeholder: 'https://…', onChange: (e) => setUrl(e.target.value) }),
        h('p', { className: 'sec' }, '发在哪个平台'), h('div', { className: 'chips' }, SUB_PLAT.map((p) => h('button', { key: p, className: 'chip', 'aria-pressed': plat === p, onClick: () => setPlat(plat === p ? '' : p) }, p))),
        h(Field, { id: 'sbt', label: '标题（可不填）', value: title, maxLength: 60, onChange: (e) => setTitle(e.target.value) }),
        h('textarea', { className: 'in', rows: 3, maxLength: 1000, value: note, placeholder: '一句话介绍：讲了什么、适合谁看（可不填）', onChange: (e) => setNote(e.target.value), 'aria-label': '介绍' }),
        h(Field, { id: 'sbc', label: '怎么联系你（可不填）', value: contact, maxLength: 120, placeholder: '邮箱、鱼Sho号或微信', onChange: (e) => setContact(e.target.value) }),
        h(Toggle, { label: '同意收录', sub: '同意鱼Sho 把这条内容（署名、附原链接）收录到官网博客或转到官方社媒', on: agree, onChange: setAgree }),
        h(Err, { msg: err }),
        h(Btn, { disabled: busy || !urls.length, onClick: send }, busy ? '提交中…' : !urls.length ? '先填一个链接' : '提交投稿'))))
}

// ── 设置：建议与反馈（交到 yusho.chat，只有开发者看得到）
function FeedbackPage({ pop, kind0 }) {
  const [kind, setKind] = useState(kind0 || 'idea'), [text, setText] = useState(''), [contact, setContact] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ok, setOk] = useState(false)
  const send = async () => { setBusy(true); setErr(''); try { await api('POST', '/api/feedback', { kind, text, contact }); setOk(true); setText('') } catch (e) { setErr(e.message) } setBusy(false) }
  return h('div', { className: 'page' }, h(Top, { title: '建议与反馈', onBack: pop }),
    h('div', { className: 'body' }, ok ? h('p', { className: 'okmsg', role: 'status' }, I('circle-check'), '收到了，谢谢你！我们会一条条看。') : null,
      h(Card, null, h('div', { className: 'chips' }, [['idea', '建议'], ['bug', '问题'], ['submit', '投稿'], ['other', '其他']].map(([k2, l]) => h('button', { key: k2, className: 'chip', 'aria-pressed': kind === k2, onClick: () => setKind(k2) }, l))),
        h('textarea', { className: 'in', rows: 6, maxLength: 3000, value: text, placeholder: '想要什么功能、哪里不好用、遇到了什么问题。越具体越好：在哪个页面、做了什么、看到了什么。', onChange: (e) => setText(e.target.value), 'aria-label': '想说的话' }),
        h(Field, { id: 'fbc', label: '怎么联系你（可不填）', value: contact, maxLength: 120, placeholder: '邮箱、鱼Sho号或微信', onChange: (e) => setContact(e.target.value) }),
        h(Hint, null, '会附上 App 的版本号，方便我们查问题。不会附上你的聊天、文件。'), h(Err, { msg: err }),
        h(Btn, { disabled: busy || text.trim().length < 2, onClick: send }, busy ? '提交中…' : '提交'))))
}

// ── 设置：勿扰时段、隐私
function QuietPage({ pop }) {
  const [s, setS] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState('')
  useEffect(() => { api('GET', '/api/settings').then(setS).catch((e) => setErr(e.message)) }, [])
  const save = async (b) => { setErr(''); try { setS(await api('POST', '/api/settings', b)); setMsg('存好了') } catch (e) { setErr(e.message) } }
  return h('div', { className: 'page' }, h(Top, { title: '勿扰与隐私', onBack: pop }),
    h('div', { className: 'body' }, !s ? h(Hint, null, err || '读取中…') : [
      h(Card, { key: 'q', title: '勿扰时段' }, h(Toggle, { label: '开启勿扰', sub: '这段时间不弹通知；电脑上的 Agent 要你批、助理问你，照样提醒', on: s.quiet.on, onChange: (v) => save({ quiet: { ...s.quiet, on: v } }) }),
        h('div', { className: 'row2' }, h('label', { className: 'field' }, h('span', null, '从'), h('input', { type: 'time', value: s.quiet.from, onChange: (e) => save({ quiet: { ...s.quiet, from: e.target.value } }) })), h('label', { className: 'field' }, h('span', null, '到'), h('input', { type: 'time', value: s.quiet.to, onChange: (e) => save({ quiet: { ...s.quiet, to: e.target.value } }) })))),
      h(Card, { key: 'ag', title: '我的 Agent' }, h('p', { className: 'sec' }, '好友能不能和我的 Agent 聊天'),
        h('div', { className: 'mseg' }, [['off', '不允许'], ['ask', '要我同意'], ['on', '允许']].map(([k, l]) => h('button', { key: k, className: (s.agentAccess?.mode ?? 'ask') === k ? 'on' : '', onClick: () => save({ agentMode: k }) }, l))),
        h(Hint, null, '好友在聊天页右上角能看到“和 TA 的 Agent 聊”。你的 Agent 回答好友时是隔离的：只用人设陪聊、回答一般问题，看不到你的记忆、聊天和文件，不能用任何工具，也不会替你答应事情；每个好友每小时最多问 30 次。单个好友可以在 TA 的资料页里另外设。')),
      h(Card, { key: 'p', title: '隐私' }, h(Toggle, { label: '允许别人加我好友', sub: '关掉后，别人用鱼Sho号或二维码发来的申请直接忽略（已经是好友的不受影响）', on: s.allowAdd, onChange: (v) => save({ allowAdd: v }) }),
        h(Hint, null, '聊天、动态、群消息都是端到端加密的，服务器只看得到密文。公开的只有：昵称、个签、你选“公开”的动态文字、兴趣圈的名片。'),
        h(Toggle, { label: '匿名使用统计', sub: '每天最多发一次匿名打卡：当天和当月的随机编号（和你的号、身份、手机都无关）和版本号。只用来算官网上的日活、月活。不发任何聊天内容和使用细节。', on: s.anonStats !== false, onChange: (v) => save({ anonStats: v }) }),
        h('button', { className: 'link', onClick: () => openUrl('https://yusho.chat/stats/') }, '看看公开数据和统计准则')),
      msg ? h(Hint, { key: 'm' }, msg) : null, h(Err, { key: 'e', msg: err })]))
}
// ── 设置：这部手机和电脑（最近在线）
function DevicesPage({ pop, push }) {
  const { net } = useStore()
  return h('div', { className: 'page' }, h(Top, { title: '这部手机和电脑', onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'list' }, h(Row, { icon: 'smartphone', title: '这部手机', sub: '鱼Sho号 ' + (net?.number ?? '—') + ' · 指纹 ' + (net?.fingerprint ?? '') + ' · ' + (net?.online ? '在线' : '连不上中继') })),
      h('p', { className: 'sec' }, '连着的电脑（' + (net?.members ?? []).length + '）'),
      (net?.members ?? []).length ? h('div', { className: 'list' }, net.members.map((m) => h(Row, { key: m.pk, icon: 'laptop', title: m.name, sub: m.agents.map(agentName).join('、') + ' · ' + (m.lastSeen ? '最近在线 ' + ago(m.lastSeen) : '还没联系过'), onClick: () => push({ kind: 'computers' }) }))) : h(Hint, null, '还没有连着的电脑。'),
      (net?.members ?? []).length ? h('div', { className: 'list' }, h(Row, { icon: 'arrow-right-left', title: '直连传文件', sub: '同一个 Wi-Fi 直接传；不在一个网络也能远程直连，文件不经过服务器', onClick: () => push({ kind: 'lanfiles' }) })) : null,
      h('p', { className: 'sec' }, '用这个身份登录着的电脑（' + (net?.devices ?? []).length + '）'),
      (net?.devices ?? []).length ? h('div', { className: 'list' }, net.devices.map((d) => h(Row, { key: d.id, icon: 'monitor', title: d.name, sub: '登录于 ' + ago(d.at) + (d.lastSeen ? ' · 最近在线 ' + ago(d.lastSeen) : ''), onClick: () => push({ kind: 'logincomputer' }) }))) : h(Hint, null, '电脑上装了鱼Sho 电脑版，用手机扫它显示的二维码，就能用同一个号在电脑上聊天、派活。'),
      h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => push({ kind: 'logincomputer' }) }, I('scan'), '登录电脑'), h(Btn, { kind: 'sec', onClick: () => push({ kind: 'computers' }) }, '接入另一台电脑'))))
}
// ── 用手机登录电脑上的鱼Sho：扫电脑上的二维码（或输入 6 位码）→ 看清是哪台电脑、指纹 → 允许 → 手机把身份和聊天记录加密交给它
function LoginComputerPage({ pop, push, code: code0, pk: pk0 }) {
  const { net } = useStore()
  const [scan, setScan] = useState(false), [code, setCode] = useState(code0 ?? ''), [pc, setPc] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(null), [arm, setArm] = useState(null)
  const check = async (c, k) => { setBusy(true); setErr(''); setPc(null); try { setPc({ ...(await api('POST', '/api/login/check', { code: c, ...(k ? { pk: k } : {}) })), code: c }) } catch (e) { setErr(e.message) } setBusy(false) }
  useEffect(() => { if (code0) check(code0, pk0) }, [])
  const grant = async () => { setBusy(true); setErr(''); try { setDone(await api('POST', '/api/login/grant', { code: pc.code, pk: pc.pk })); setPc(null); setCode(''); poll() } catch (e) { setErr(e.message) } setBusy(false) }
  const kick = async (id) => { if (arm !== id) return setArm(id); setBusy(true); try { await api('POST', '/api/devices/kick', { id }); setArm(null); poll() } catch (e) { setErr(e.message) } setBusy(false) }
  const devs = net?.devices ?? []
  return h('div', { className: 'page' }, h(Top, { title: '登录电脑', onBack: pop }),
    h('div', { className: 'body' },
      h('div', { key: 'what', className: 'kindnote' }, h(Hint, null, '这是“登录”：让一台电脑上的鱼Sho 电脑版或网页版用你的鱼Sho号，两边收同样的消息。登录好的电脑会自动连上，能直接派活。'),
        h(Btn, { kind: 'link', small: true, onClick: () => push?.({ kind: 'computers' }) }, '只想把电脑上的 Codex、Claude Code 接到手机上？去“接入电脑上的 Agent”', I('chevron-right'))),
      done ? h(Card, null, h('p', { className: 'needt' }, I('circle-check'), '「' + done.name + '」登录好了'), h(Hint, null, '电脑会重启一下鱼Sho，之后两边收同样的消息；在哪边发的，另一边也看得到。')) : null,
      pc ? h(Card, { need: true },
        h('p', { className: 'needt' }, I('monitor'), '让「' + pc.name + '」用你的鱼Sho号登录？'),
        h(Hint, null, '电脑屏幕上的指纹应该是：'), h('p', { className: 'fpbig' }, pc.fingerprint),
        h(Hint, null, '一样才允许。允许后，这台电脑能用你的身份收发消息、看到你的聊天记录；电脑丢了或不用了，回到这里让它退出。'),
        h(Hint, { bad: true }, '只登录你自己面前的电脑。有人发给你二维码、或让你报出登录码，都是骗局。'),
        h('div', { className: 'row2' }, h(Btn, { kind: 'sec', disabled: busy, onClick: () => { api('POST', '/api/login/reject', { code: pc.code, pk: pc.pk }).catch(() => {}); setPc(null) } }, '不是我的电脑'), h(Btn, { disabled: busy, onClick: grant }, busy ? '正在交给电脑…' : '允许登录'))) : null,
      !pc ? h(Card, null,
        h('p', { className: 'lead' }, '在电脑上打开鱼Sho，扫它显示的二维码。'),
        h(Btn, { disabled: busy, onClick: () => setScan(true) }, I('scan'), busy ? '在找这台电脑…' : '扫一扫'),
        h('div', { className: 'orcode' }, h('span', null, '或者输入电脑上显示的 6 位登录码')),
        h('div', { className: 'coderow' }, h('input', { className: 'in code', inputMode: 'numeric', maxLength: 6, value: code, placeholder: '000000', onChange: (e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6)), 'aria-label': '登录码' }), h(Btn, { kind: 'sec', disabled: busy || code.length !== 6, onClick: () => check(code) }, '下一步'))) : null,
      h(Err, { msg: err }),
      devs.length ? [h('p', { key: 'l', className: 'sec' }, '登录着的电脑'), h('div', { key: 'd', className: 'list' }, devs.map((d) => h('div', { key: d.id, className: 'req devrow' }, h('b', null, d.name), h(Hint, null, '登录于 ' + ago(d.at) + (d.lastSeen ? ' · 最近在线 ' + ago(d.lastSeen) : '')),
        h(Btn, { kind: arm === d.id ? 'pri' : 'sec', small: true, disabled: busy, onClick: () => kick(d.id) }, arm === d.id ? '确定让它退出' : '让它退出登录'))))] : null,
      devs.length ? h(Hint, null, '让电脑退出后，它会删掉这个身份和聊天记录。如果电脑已经不在你手上（丢了、被别人拿走），它可能收不到这条指令；这时最稳妥的是换一个新身份。') : null,
      scan ? h(Scanner, { parse: parseLoginQR, hint0: '对准电脑上鱼Sho 的登录二维码', wrong: '这不是鱼Sho 的二维码，换一个试试', onClose: () => setScan(false), onFound: (p) => { setScan(false); setCode(p.code); check(p.code, p.pk) } }) : null))
}
// ── 设置：导出身份（加密文件）/ 用导出的文件找回
function ExportKeyPage({ pop, push }) {
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [ok, setOk] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [res, setRes] = useState(null), [imp, setImp] = useState(null)
  const go = async () => { if (pw !== pw2) return setErr('两次密码不一样'); setBusy(true); setErr(''); try { setRes(await api('POST', '/api/export-key', { password: pw })); setPw(''); setPw2('') } catch (e) { setErr(e.message) } setBusy(false) }
  const doImport = async () => { setBusy(true); setErr(''); try { const r = await api('POST', '/api/import-key', { file: imp.text, password: pw }); setRes({ imported: r }); setTimeout(restartKernel, 1500) } catch (e) { setErr(e.message) } setBusy(false) }
  return h('div', { className: 'page' }, h(Top, { title: '导出身份', onBack: pop }),
    h('div', { className: 'body' },
      h(Card, { need: true }, h('p', { className: 'needt' }, I('key-round'), '这个文件就是你的鱼Sho号'), h(Hint, null, '谁拿到文件又知道密码，就能冒充你、看你的消息。不要存进网盘、不要发给别人；密码要和文件分开记。只想换手机的话，用“身份与找回”里的恢复密码更省事。')),
      res?.path ? h(Card, null, h(Hint, null, '导出好了：文件 › ' + res.path + '（指纹 ' + res.fingerprint + '）。可以存到电脑或 U 盘上。'), h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => shareFile(res.path, 'send') }, '发到…'), h(Btn, { kind: 'sec', onClick: () => push({ kind: 'files' }) }, '在文件里看')))
        : res?.imported ? h(Card, null, h(Hint, null, '找回了鱼Sho号 ' + (res.imported.number ?? '') + '，连着 ' + res.imported.computers + ' 台电脑。马上重启…'))
        : imp ? h(Card, { title: '用导出的文件找回' }, h(Hint, null, '会换成文件里的身份（当前的身份会被替换），然后重启。'), h(Field, { id: 'ipw', label: '导出时设的密码', type: 'password', value: pw, onChange: (e) => setPw(e.target.value) }), h(Err, { msg: err }), h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => setImp(null) }, '取消'), h(Btn, { disabled: busy || !pw, onClick: doImport }, '找回')))
        : h(Card, { title: '导出' }, h(Field, { id: 'epw', label: '给文件设个密码（至少 8 位）', type: 'password', value: pw, onChange: (e) => setPw(e.target.value) }), h(Field, { id: 'epw2', label: '再输一次', type: 'password', value: pw2, onChange: (e) => setPw2(e.target.value) }),
          h('label', { className: 'ack' }, h('input', { type: 'checkbox', checked: ok, onChange: (e) => setOk(e.target.checked) }), '我知道这个文件要自己保管好'), h(Err, { msg: err }),
          h(Btn, { disabled: busy || !ok || pw.length < 8, onClick: go }, busy ? '加密中…' : '导出'),
          h(Btn, { kind: 'link', onClick: async () => { try { const f = await pickFile({ accept: 'application/json,.json' }); if (f) setImp({ text: decodeURIComponent(escape(atob(f.data))) }) } catch (e) { setErr(e.message) } } }, '我有导出的文件，用它找回'))))
}

// ── 助理 › 主动找你与惦记的事：主动程度、自定义次数和间隔、免打扰、能主动说什么、不要她做的事；
//    她惦记的事（从聊天里记下的、到点会跟进的，能改能删、也能自己加）；她最近为什么找你
function ReachPage({ pop }) {
  const [c, setC] = useState(null), [cm, setCm] = useState(null), [err, setErr] = useState(''), [adding, setAdding] = useState(null), [avoid, setAvoid] = useState(''), [tried, setTried] = useState(false)
  const load = () => { api('GET', '/api/companion').then(setC).catch((e) => setErr(e.message)); api('GET', '/api/companion/commits').then(setCm).catch(() => {}) }
  useEffect(load, [])
  const pf = c?.prefs ?? {}, name = c?.persona?.name ?? 'Sho 酱', lv = pf.reachOut === false ? 'off' : pf.reachLevel ?? 'high'
  const save = async (b) => { setErr(''); try { const j = await api('POST', '/api/companion/prefs', b); setC({ ...c, prefs: j.prefs }); compCache = null } catch (e) { setErr(e.message) } }
  const commit = async (b) => { try { await api('POST', '/api/companion/commits', b); load() } catch (e) { setErr(e.message) } }
  const T = pf.topics ?? {}, cust = pf.custom ?? { cap: 6, gapMin: 120 }
  const when = (ms) => whenLabel(ms)
  const local = (ms) => new Date(ms - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16)
  const LV = { off: name + '不会主动发消息，惦记的事也不会到点提醒。', low: '克制：真有事才来找你。两次至少隔 5 小时，一天最多 3 次。', mid: '适中：有点事才来找你。两次至少隔 2 小时，一天最多 6 次。', high: '主动：有事、有念头就来找你。两次至少隔 40 分钟，一天最多 12 次。', custom: '按你定的次数和间隔：' }
  const TOPIC = [['work', '工作进度', '交给电脑的活做完了、计划等你点开始'], ['life', '惦记的事', '你说过的安排到点了：提醒你，需要时先查好天气路况'], ['care', '关心问候', '早上还没来、晚上该歇了、好久没说话'], ['chat', '闲聊分享', '没什么事也会分享个小念头、接着上次的话题']]
  return h('div', { className: 'page' }, h(Top, { title: '主动找你与惦记的事', onBack: pop }),
    h('div', { className: 'body' }, !c ? h(Hint, null, err || '读取中…') : [
      h(Hint, { key: 'who' }, '这是 ' + name + ' 的设置，每个角色各自一套（换了角色就用那个角色的）；免打扰时段是所有角色一起的。'),
      h(Card, { key: 'lv', title: '主动程度' },
        h('div', { className: 'seg seg5', role: 'group', 'aria-label': '主动程度' }, [['off', '关'], ['low', '低'], ['mid', '中'], ['high', '高'], ['custom', '自定义']].map(([k, t]) => h('button', { key: k, 'aria-pressed': lv === k, onClick: () => save(k === 'off' ? { reachOut: false } : { reachOut: true, reachLevel: k }) }, t))),
        h(Hint, null, LV[lv]),
        lv === 'custom' ? h('div', { className: 'row2' },
          h('label', { className: 'field' }, h('span', null, '每天最多几次（0 = 不限）'), h('input', { type: 'number', min: 0, max: 99, value: cust.cap, onChange: (e) => save({ custom: { ...cust, cap: Number(e.target.value) } }) })),
          h('label', { className: 'field' }, h('span', null, '两次至少隔几分钟'), h('input', { type: 'number', min: 10, max: 1440, step: 10, value: cust.gapMin, onChange: (e) => save({ custom: { ...cust, gapMin: Number(e.target.value) } }) }))) : null,
        lv === 'off' ? null : h(Hint, null, '你没回她时，下一次会等更久；你一说话就恢复。')),
      h(Card, { key: 'tp', title: '可以主动说什么' }, TOPIC.map(([k, t, s2]) => h(Toggle, { key: k, label: t, sub: s2, on: T[k] !== false, onChange: (v) => save({ topics: { ...T, [k]: v } }) }))),
      h(Card, { key: 'q', title: '免打扰时段' }, h(Toggle, { label: '夜里不找你', sub: '这段时间不主动发消息。你自己约好的时间点（比如“明早 7 点叫我”）照样提醒', on: !pf.quietOff, onChange: (v) => save({ quietOff: !v }) }),
        pf.quietOff ? null : h('div', { className: 'row2' }, h('label', { className: 'field' }, h('span', null, '从'), h('input', { type: 'time', value: pf.quietFrom ?? '22:30', onChange: (e) => save({ quietFrom: e.target.value }) })), h('label', { className: 'field' }, h('span', null, '到'), h('input', { type: 'time', value: pf.quietTo ?? '08:30', onChange: (e) => save({ quietTo: e.target.value }) })))),
      h(Card, { key: 'cm', title: name + '惦记的事' },
        h(Toggle, { label: '从聊天里记下要跟进的事', sub: '你提到以后的安排（考试、出行、约会、截止……），她会记下来，到点主动跟进', on: pf.followUps !== false, onChange: (v) => save({ followUps: v }) }),
        (cm?.commits ?? []).length ? h('div', { className: 'commits' }, cm.commits.map((x) => h('div', { key: x.id, className: 'commit' }, h('span', { className: 'cwhen' }, when(x.due)), h('span', { className: 'cwhat' }, h('b', null, x.what), x.about ? h('small', null, x.about) : null), h('button', { className: 'ib', 'aria-label': '不用了', title: '不用了', onClick: () => commit({ id: x.id, drop: true }) }, I('x'))))) : h(Hint, null, '还没有。和她聊到以后的事时会出现在这里，比如“周六去爬山”。'),
        adding ? h('div', { className: 'cadd' }, h('input', { className: 'in', placeholder: '到时候要她做什么，比如：提醒我交房租', value: adding.what, autoFocus: true, onChange: (e) => setAdding({ ...adding, what: e.target.value }) }), h('input', { className: 'in', type: 'datetime-local', value: adding.due, onChange: (e) => setAdding({ ...adding, due: e.target.value }) }),
          h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => setAdding(null) }, '算了'), h(Btn, { disabled: !adding.what.trim() || !adding.due, onClick: async () => { await commit({ add: { what: adding.what.trim(), about: '你自己加的', due: new Date(adding.due).getTime() } }); setAdding(null) } }, '记下')))
          : h(Btn, { kind: 'sec', onClick: () => setAdding({ what: '', due: local(Date.now() + 3600_000) }) }, I('plus'), '自己加一件')),
      h(Card, { key: 'why', title: '她最近为什么找你' }, (cm?.log ?? []).length ? whyMerge(cm.log).map((x) => h('div', { key: x.at, className: 'whyrow' }, h('small', null, ago(x.at) + (x.n > 1 ? ' ×' + x.n : '')), h('span', null, x.text))) : h(Hint, null, '她主动找你时，会在这里写下那次是因为什么。')),
      h(Card, { key: 'av', title: '不要这样' }, h(Hint, null, '她哪种主动让你不舒服，写下来，她以后会避开。'),
        (pf.avoid ?? []).map((x, i) => h('div', { key: i, className: 'whyrow' }, h('span', null, x), h('button', { className: 'ib', 'aria-label': '删掉', onClick: () => save({ avoid: pf.avoid.filter((_, j) => j !== i) }) }, I('x')))),
        h('div', { className: 'cadd' }, h('input', { className: 'in', placeholder: '比如：别一大早问我在干嘛', value: avoid, onChange: (e) => setAvoid(e.target.value) }), h(Btn, { kind: 'sec', disabled: !avoid.trim(), onClick: async () => { await save({ avoid: [...(pf.avoid ?? []), avoid.trim()] }); setAvoid('') } }, '加上'))),
      h(Btn, { key: 'try', kind: 'link', onClick: async () => { await api('POST', '/api/companion/reach-now'); setTried(true) } }, '让她现在判断一次要不要找你'),
      tried ? h(Hint, { key: 'tr' }, '她正在看，有值得说的会发消息给你，没有就不打扰。') : null,
      h(Err, { key: 'e', msg: err })]))
}

// ── 工作秘书页（对话页右上角“…”直接进来）：每个工作秘书一张卡——头像（点了换）、名字、模型、做事风格；在用的标“在用”，别的点“用这个”。
//    改名字、换头像、选模型、写风格都在这一页做完。换到用别的模型的秘书时内核重启一下（约 10 秒）
async function useSecretary(id) { const r = await api('POST', '/api/secretaries/use', { id }); if (r.restart) { setStore({ switching: Date.now() }); restartKernel() } else poll(); return r }
function SecAv({ x }) { const u = x.avatar ? blobUrl('/api/alias-avatar?key=' + encodeURIComponent(x.key), x.avatar) : shoImg('avatar'); return h('span', { className: 'av sho img' }, u ? h('img', { src: u, alt: '' }) : null) }
function SecretariesPage({ pop }) {
  const [s, setS] = useState(null), [err, setErr] = useState(''), [ed, setEd] = useState(null), [arm, setArm] = useState(null), [busy, setBusy] = useState(false), [mp, setMp] = useState(false)
  const load = () => { loadChoices().catch(() => {}); return api('GET', '/api/secretaries').then(setS).catch((e) => setErr(e.message)) }
  useEffect(() => { load() }, [])
  const wrap = async (fn) => { setBusy(true); setErr(''); try { await fn() } catch (e) { setErr(e.message) } setBusy(false) }
  const save = () => wrap(async () => { const r = await api('POST', '/api/secretaries', ed); setEd(null); setS(r); poll() })
  const del = (id) => { if (arm !== id) return setArm(id); setArm(null); wrap(async () => { setS(await api('POST', '/api/secretaries', { del: id })); poll() }) }
  const use = (id) => wrap(async () => { await useSecretary(id); await load() })
  const avatar = (x, reset) => wrap(async () => { if (reset) await api('POST', '/api/aliases', { key: x.key, avatar: null }); else { const p = await pickSquare(); if (!p) return; await api('POST', '/api/aliases', { key: x.key, avatar: p }) } await load(); poll() })
  const STYLES = ['回答越短越好，先给结论', '做事前先列计划，等我点头再动手', '技术活：给命令和代码，少解释', '写东西时正式一点，适合发给同事']
  return h('div', { className: 'page' }, h(Top, { title: '工作秘书', onBack: pop }),
    h('div', { className: 'body' }, !s ? h(Hint, null, err || '读取中…') : [
      ...s.list.map((x) => ed?.id === x.id ? null : h('div', { key: x.id, className: 'seccard' + (x.id === s.active ? ' on' : '') },
        h('button', { className: 'secav', onClick: () => avatar(x), 'aria-label': '给 ' + x.name + ' 换头像', disabled: busy }, h(SecAv, { x }), h('span', { className: 'secavbadge', 'aria-hidden': true }, I('camera'))),
        h('span', { className: 'secmain' }, h('b', null, x.name, x.id === s.active ? h('i', { className: 'tagon' }, '在用') : null), h('small', null, x.modelLabel ?? '跟着“设置 › 模型”里在用的'), x.style ? h('small', { className: 'secstyle' }, x.style) : null),
        h('span', { className: 'secacts' }, x.id === s.active ? null : h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: () => use(x.id) }, '用这个'), h('button', { className: 'link', onClick: () => setEd({ id: x.id, name: x.name, model: x.model ?? '', thinking: x.thinking ?? null, style: x.style ?? '' }) }, '编辑')))),
      ed ? h(Card, { key: 'ed', title: ed.id ? '编辑工作秘书' : '新的工作秘书' },
        ed.id ? h('div', { className: 'secedav' }, h(SecAv, { x: s.list.find((y) => y.id === ed.id) }), h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: () => avatar(s.list.find((y) => y.id === ed.id)) }, '换头像'), s.list.find((y) => y.id === ed.id)?.avatar ? h(Btn, { kind: 'link', small: true, disabled: busy, onClick: () => avatar(s.list.find((y) => y.id === ed.id), true) }, '用回默认') : null) : null,
        h('label', { className: 'field' }, h('span', null, '名字'), h('input', { className: 'in', maxLength: 16, value: ed.name, placeholder: '比如：写代码的、写文案的', onChange: (e) => setEd({ ...ed, name: e.target.value }), autoFocus: !ed.id })),
        h('div', { className: 'field' }, h('span', null, '用哪个模型'), h('button', { className: 'in pickbtn', onClick: () => setMp(true) }, h('span', null, ed.model ? (choiceOf(choicesCache, ed.model)?.label ?? '（模型已删除）') + (ed.thinking ? ' · 思考' + (THINK_L[ed.thinking] ?? ed.thinking) : '') : '跟设置里的默认'), I('chevron-down'))),
        mp ? h(ModelSheet, { value: { key: ed.model || null, thinking: ed.thinking ?? null }, title: '这个秘书用的模型', onPick: (v) => setEd({ ...ed, model: v.key ?? '', thinking: v.thinking }), onClose: () => setMp(false) }) : null,
        h('label', { className: 'field' }, h('span', null, '做事风格（可不填）'), h('textarea', { className: 'in', rows: 3, maxLength: 400, value: ed.style, placeholder: '比如：回答越短越好，先给结论', onChange: (e) => setEd({ ...ed, style: e.target.value }) })),
        h('div', { className: 'chips' }, STYLES.map((c) => h('button', { key: c, className: 'chip', onClick: () => setEd({ ...ed, style: c }) }, c))),
        h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => setEd(null) }, '算了'), h(Btn, { disabled: busy || !ed.name.trim(), onClick: save }, '存好')),
        ed.id && ed.id !== 'default' ? h(Btn, { kind: 'link', onClick: () => del(ed.id) }, arm === ed.id ? '确定删掉（对话记录也删）' : '删掉这个工作秘书') : null) : null,
      !ed && s.list.length < 8 ? h(Btn, { key: 'add', kind: 'sec', onClick: () => setEd({ name: '', model: '', style: '' }) }, I('plus'), '再加一个工作秘书') : null,
      h(Hint, { key: 'h' }, '每个工作秘书有自己的名字、头像、模型、做事风格和对话记录。换到用别的模型的秘书时，内核会重启一下（约 10 秒）。名字和头像只在这部手机上。'),
      h(Err, { key: 'e', msg: err })]))
}

// ── 审批：要权限时每次问我，还是自动批准（手机上的助理、电脑上的 Agent 分开设）
// 助理、工作秘书的权限：每一类东西有个默认（看不到 / 只读 / 可管理），两位可以单独设，不设就跟默认（像 NAS 的共享文件夹权限）
const PLV = [['none', '看不到'], ['read', '只读'], ['manage', '可管理']]
function PermCard() {
  const [p, setP] = useState(null), [err, setErr] = useState('')
  useEffect(() => { api('GET', '/api/permissions').then(setP).catch((e) => setErr(e.message)) }, [])
  if (!p) return h(Hint, null, err || '读取中…')
  const set = async (role, r, v) => { setErr(''); try { setP(await api('POST', '/api/permissions', { [role]: { [r]: v } })) } catch (e) { setErr(e.message) } }
  const eff = (role, r) => p.effective?.[role]?.[r] ?? (p[role]?.[r] && p[role][r] !== 'inherit' ? p[role][r] : p.defaults[r]) // 内核给的“实际生效”（12-01 起助理、秘书默认不同）
  const seg = (role, r, opts) => h('div', { className: 'mseg pseg', role: 'radiogroup' }, opts.map(([v, l]) => { const on = role === 'defaults' ? p.defaults[r] === v : (p[role]?.[r] ?? 'inherit') === v; return h('button', { key: v, role: 'radio', 'aria-checked': on, className: on ? 'on' : '', onClick: () => set(role, r, v) }, l) }))
  return h('div', { className: 'permbox' },
    h(Hint, null, '助理和工作秘书能看、能管 App 里的哪些东西。每一类先定一个默认，两位可以单独改；不单独改就跟默认走。“可管理”的操作（发消息、改备注、改设置、管群）还要按下面的审批来。助理可以把事交给工作秘书做，但工作秘书没权限的照样做不了。'),
    Object.entries(p.res).map(([r, name]) => h(Card, { key: r, title: name },
      h('div', { className: 'prow' }, h('small', null, '默认'), seg('defaults', r, PLV)),
      ...['life', 'work'].map((role) => h('div', { key: role, className: 'prow' }, h('small', null, role === 'life' ? '助理' : '工作秘书'), seg(role, r, [['inherit', '跟默认'], ...PLV]), (p[role]?.[r] ?? 'inherit') === 'inherit' ? h('i', { className: 'peff' }, '现在：' + PLV.find(([v]) => v === eff(role, r))[1]) : null)))),
    h(Err, { msg: err }))
}
// 通知栏里常驻的那一条显示什么
const SBAR = [['plain', '只说在后台待命', '“鱼Sho 在后台待命”'], ['mood', '她的心情和状态', '比如“Sho 酱 · 很想你”'], ['work', '工作进度', '比如“工作秘书在做：整理周报”“2 件活在电脑上做”'], ['both', '都显示', '标题是她的状态，下面一行是工作进度']]
function StatusBarRow() {
  const [v, setV] = useState(null), [open, setOpen] = useState(false)
  useEffect(() => { api('GET', '/api/settings').then((j) => setV(j.statusbar || 'plain')).catch(() => setV('plain')) }, [])
  const pick = async (k) => { setV(k); setOpen(false); try { await api('POST', '/api/settings', { statusbar: k }) } catch {} }
  const cur = SBAR.find(([k]) => k === v) ?? SBAR[0]
  return h(React.Fragment, null, h(Row, { icon: 'bell', title: '通知栏常驻显示什么', sub: cur[1] + '（半分钟内更新）', onClick: () => setOpen(true) }),
    open ? onTop(h('div', { className: 'sheet', role: 'dialog', 'aria-label': '通知栏常驻显示什么' }, h('div', { className: 'scrim', onClick: () => setOpen(false) }), h('div', { className: 'sheetbody' }, h('div', { className: 'grab' }), h('h3', null, '通知栏常驻显示什么'),
      h('div', { className: 'list', role: 'radiogroup' }, SBAR.map(([k, t, sub]) => h('button', { key: k, className: 'mpick', role: 'radio', 'aria-checked': v === k, onClick: () => pick(k) }, h('span', { className: 'radio' + (v === k ? ' on' : '') }), h('span', { className: 'rowt' }, h('b', null, t), h('small', null, sub))))),
      h(Hint, null, '这一条就是“鱼Sho 在后台待命”那条常驻通知，关掉它请用上面的“通知栏的后台待命”。')))) : null)
}
function ApprovalsPage({ pop }) {
  const [p, setP] = useState(null), [err, setErr] = useState('')
  useEffect(() => { api('GET', '/api/approval-prefs').then(setP).catch((e) => setErr(e.message)) }, [])
  const set = async (k, v) => { setErr(''); try { setP(await api('POST', '/api/approval-prefs', { [k]: v })) } catch (e) { setErr(e.message) } }
  // 三档：每次问我 / 工作秘书判断（常规的放行、拿不准的问你；手机上那项没有这一档）/ 自动批准
  const block = (k, title, askT, autoT, judgeT) => h(Card, { key: k, title },
    h('div', { className: 'mseg', role: 'radiogroup', 'aria-label': title }, [['ask', '每次问我'], ...(judgeT ? [['judge', '秘书判断']] : []), ['auto', '自动批准']].map(([v, t]) => h('button', { key: v, role: 'radio', 'aria-checked': p?.[k] === v, className: p?.[k] === v ? 'on' : '', onClick: () => set(k, v) }, t))),
    h(Hint, null, p?.[k] === 'auto' ? autoT : p?.[k] === 'judge' && judgeT ? judgeT : askT))
  return h('div', { className: 'page' }, h(Top, { title: '权限与审批', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }), !p ? h(Hint, null, '读取中…') : [
      block('computer', '电脑上的 Agent 要权限时', '每一步都在“需要你”里等你点；10 分钟没人批算拒绝。', '不等你，直接选“这件活里都允许”接着做。做了什么都记在任务详情里，随时能叫停。适合你不常盯着手机、又信得过这台电脑上的 Agent。', '工作秘书先看这一步要做什么：常规、低风险的直接放行，拿不准或有风险的才来问你。它判错了你纠正一次，它以后就照你的来。'),
      block('plan', '工作秘书列好一份计划（派给电脑上的 Agent）时', '计划卡上等你点“开始执行”。', '直接开始：卡上倒数 5 秒就派出，这 5 秒里可以撤销。之后 Agent 要权限时还是按上面那条来。', '工作秘书看计划的内容：常规的直接开始（照样留 5 秒能撤销），拿不准的等你点“开始执行”。'),
      block('phone', '手机上的助理要做工作目录以外的事时', '在“需要你”里等你点；10 分钟没人批算拒绝。', '直接允许。工作目录里的事本来就不用问。'),
      h('p', { key: 'ph', className: 'sec' }, '助理和工作秘书的权限'), h(PermCard, { key: 'perm' }),
      h('p', { key: 'ah', className: 'sec' }, '审批'),
      block('assist', '助理、工作秘书做管理操作时（发消息、改备注、改设置、管群、给 Agent 换模型）', '每一件都在“需要你”里给你看要做什么，你点了才做；10 分钟没人批算拒绝。', '不问你，直接做。只读的事（看设置、看好友、看聊天记录）一直不用问，有没有权限看上面。', '工作秘书先判断这件事该不该做：常规的直接做，涉及别人、花钱或改重要设置的来问你。只读的事一直不用问。'),
      h(Hint, { key: 'w' }, '自动批准会让 Agent 不经你同意就改文件、跑命令。只在你信得过的电脑上打开。')]))
}

// ── 设置 › 存储：各部分占多少、清缓存、回收站、扫垃圾文件；小应用的数据
const fmtB = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB')
function StoragePage({ pop, push }) {
  const [s, setS] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [scan, setScan] = useState(null), [pick, setPick] = useState({}), [trashOpen, setTrashOpen] = useState(false), [arm, setArm] = useState(null)
  const load = () => api('GET', '/api/storage').then(setS).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const run = async (b, done) => { setBusy(true); setErr(''); try { const r = await api('POST', '/api/storage', b); if (done) setMsg(done(r)); await load(); return r } catch (e) { setErr(e.message) } finally { setBusy(false) } }
  const doScan = async () => { const r = await run({ op: 'scan' }); if (r) { setScan(r); setPick(Object.fromEntries(r.items.map((x) => [x.path, true]))) } }
  const picked = Object.keys(pick).filter((k) => pick[k])
  const max = Math.max(1, ...(s?.groups ?? []).map((g) => g.bytes))
  return h('div', { className: 'page' }, h(Top, { title: '存储', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }), msg ? h('p', { className: 'okmsg', role: 'status' }, I('check'), msg) : null,
      !s ? h(Hint, null, '正在算…') : [
        h('div', { key: 'tot', className: 'sttotal' }, h('b', null, fmtB(s.total)), h('small', null, '鱼Sho 在这部手机上一共占用')),
        h('div', { key: 'g', className: 'list' }, s.groups.map((g) => h('div', { key: g.key, className: 'strow' },
          h('span', { className: 'rowic' }, I(g.icon)), h('span', { className: 'rowt' }, h('b', null, g.label), h('span', { className: 'stbar' }, h('i', { style: { width: Math.max(2, (g.bytes / max) * 100) + '%' } }))), h('small', { className: 'stn' }, fmtB(g.bytes))))),
        h(Card, { key: 'act', title: '清理' },
          h('div', { className: 'row2' }, h(Btn, { kind: 'sec', small: true, disabled: busy || !s.groups.find((g) => g.key === 'cache')?.bytes, onClick: () => run({ op: 'clear-cache' }, (r) => '清掉了 ' + fmtB(r.freed) + ' 缓存') }, '清缓存'), h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: doScan }, busy && !scan ? '在扫…' : '扫垃圾文件')),
          h(Hint, null, '扫垃圾只看工作目录：临时文件、空文件、空文件夹、编译缓存、一模一样的重复文件（留最新的）。清掉的先进回收站，7 天内能找回。聊天记录、记忆、小应用不会动。'),
          h(Btn, { kind: 'link', small: true, onClick: () => { DRAFT['a:work'] = '帮我整理一下工作目录：先扫一遍垃圾文件，列给我看，我同意了再挪进回收站。'; push({ kind: 'assistant', lane: 'work' }) } }, '让工作秘书帮我整理')),
        scan ? h(Card, { key: 'scan', title: scan.items.length ? '扫到 ' + scan.items.length + ' 项，共 ' + fmtB(scan.bytes) : '没扫到垃圾文件' },
          scan.items.length ? [h('div', { key: 'l', className: 'junklist' }, scan.items.map((x) => h('label', { key: x.path, className: 'junk' }, h('input', { type: 'checkbox', checked: !!pick[x.path], onChange: (e) => setPick({ ...pick, [x.path]: e.target.checked }) }), h('span', null, h('b', null, x.path), h('small', null, x.why + ' · ' + fmtB(x.bytes)))))),
            h(Btn, { key: 'b', disabled: busy || !picked.length, onClick: async () => { const r = await run({ op: 'trash-junk', paths: picked }, (r2) => '挪进回收站 ' + r2.moved.length + ' 项'); if (r) setScan(null) } }, '把选中的 ' + picked.length + ' 项挪进回收站')] : null) : null,
        h('div', { key: 'tr', className: 'list' }, h(Row, { icon: 'circle-x', title: '回收站', sub: s.trash.length ? s.trash.length + ' 项 · 放 7 天后自动清掉' : '空的', onClick: () => setTrashOpen(!trashOpen) })),
        trashOpen && s.trash.length ? h(Card, { key: 'tl' }, s.trash.map((x) => h('div', { key: x.id, className: 'trrow' }, h('span', null, h('b', null, x.path), h('small', null, ago(x.at) + ' · ' + fmtB(x.bytes))), h(Btn, { kind: 'link', small: true, disabled: busy, onClick: () => run({ op: 'restore', id: x.id }, (r) => '放回去了：' + r.path) }, '放回去'))),
          h(Btn, { kind: 'link', small: true, disabled: busy, onClick: () => (arm === 'trash' ? (setArm(null), run({ op: 'empty-trash' }, (r) => '彻底删掉了 ' + fmtB(r.freed))) : setArm('trash')) }, arm === 'trash' ? '再点一次：彻底清空（找不回了）' : '清空回收站')) : null,
        s.apps.length ? h(Card, { key: 'apps', title: '小应用' }, s.apps.map((a) => h('div', { key: a.id, className: 'trrow' }, h('span', null, h('b', null, a.title), h('small', null, '共 ' + fmtB(a.bytes) + '，其中数据 ' + fmtB(a.dataBytes))),
          a.dataBytes ? h(Btn, { kind: 'link', small: true, disabled: busy, onClick: () => (arm === a.id ? (setArm(null), run({ op: 'clear-appdata', id: a.id }, (r) => '清掉了「' + a.title + '」的数据')) : setArm(a.id)) }, arm === a.id ? '确认清空' : '清空数据') : null)),
          h(Hint, null, '小应用存的数据在这部手机上；删掉小应用时它的数据一起删。')) : null,
        h('div', { key: 'bk', className: 'list' }, h(Row, { icon: 'archive', title: '备份与恢复', sub: '把聊天记录、记忆、设置加密存成一个文件；换手机时导回来', onClick: () => push({ kind: 'backup' }) }))]))
}

// ── 离线朗读模型（Kokoro，约 141 MB）：下载、进度、删掉。下好后：选“离线”时全程不联网；选别的声音时，没网也不会掉到系统机器音
function LocalTtsCard() {
  const [s, setS] = useState(null), [err, setErr] = useState(''), [arm, setArm] = useState(false)
  const load = () => api('GET', '/api/ttslocal').then(setS).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  useEffect(() => { if (!s?.downloading) return; const t = setTimeout(load, 1000); return () => clearTimeout(t) }, [s])
  const post = async (op) => { setErr(''); try { setS(await api('POST', '/api/ttslocal', { op })) } catch (e) { setErr(e.message) } }
  if (!s) return h(Hint, null, err || '读取中…')
  const pct = Math.floor((s.got / s.total) * 100)
  return h('div', { className: 'ltts' }, h(Err, { msg: err }),
    s.ready ? [h('p', { key: 'r', className: 'lxmeta' }, I('circle-check'), ' 离线声音已经下好了，没网也能读。'), h(Btn, { key: 'd', kind: 'link', small: true, onClick: () => (arm ? (setArm(false), post('remove')) : setArm(true)) }, arm ? '再点一次：删掉（' + s.sizeMB + ' MB）' : '删掉离线声音')]
      : s.downloading ? [h('div', { key: 'p', className: 'asrbar', role: 'progressbar', 'aria-valuenow': pct }, h('i', { style: { width: (s.phase === 'unpacking' ? 100 : pct) + '%' } })), h('p', { key: 'n', className: 'lxmeta' }, s.phase === 'unpacking' ? '在解压…' : s.phase === 'checking' ? '在核对…' : pct + '% · ' + fmtB(s.got) + ' / ' + fmtB(s.total) + (s.speed ? ' · ' + fmtB(s.speed) + '/秒' : '') + (s.source ? ' · 从 ' + s.source : '')), h(Btn, { key: 'c', kind: 'sec', small: true, onClick: () => post('cancel') }, '取消')]
      : [h(Hint, { key: 'h' }, '离线声音在手机上合成，不联网、不花钱。约 ' + s.sizeMB + ' MB，建议连 Wi-Fi 下；先从国内的 ModelScope 下，核对校验值后用内置 Linux 解开。下好后别的在线声音连不上时也会用它，不会掉到系统机器音。'), s.error ? h(Err, { key: 'e', msg: '没装成：' + s.error }) : null, h(Btn, { key: 'b', onClick: () => post('download') }, s.got ? '接着下载' : '下载离线声音')],
    h(Hint, null, '模型：Kokoro v1.1 中英（Apache-2.0），由 sherpa-onnx 在手机上运行。'))
}

// ── 一组状态图：待机、眨眼、在听、在做、等你、做完、吃饭。每格点一下换图；有了就按状态换，没有的用主图
function StatesCard({ c, onChanged }) {
  const [busy, setBusy] = useState(null), [err, setErr] = useState(''), ref = useRef(null), slot = useRef(null), [arm, setArm] = useState(false)
  const sts = c?.states ?? {}, n = Object.keys(sts).length
  const pick = (st) => { slot.current = st; ref.current?.click() }
  const onFile = async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; if (f.size > 5_000_000) return setErr('图片太大（超过 5 MB）'); setBusy(slot.current); setErr(''); try { await api('POST', '/api/companion/state-img', { state: slot.current, image: await b64of(f) }); onChanged('状态图换好了') } catch (x) { setErr(x.message) } setBusy(null) }
  const clear = async (st) => { setBusy(st); try { await api('DELETE', '/api/companion/state-img', { state: st }); onChanged(st === '*' ? '状态图都去掉了' : '去掉了这张') } catch (x) { setErr(x.message) } setBusy(null); setArm(false) }
  return h(Card, { title: '状态图' + (n ? '（' + n + '/7）' : ''), sec: 'states' },
    h(Hint, null, '给' + (c?.name ?? '它') + '上传一组图：在听、在做、等你、吃饭时换着用。没上传的状态用主图。最好同一个角色、同样大小、透明背景。'),
    h('div', { className: 'stgrid' }, STATE_NAMES.map(([st, label]) => { const u = sts[st] ? stateImg(c.id, st, sts[st]) : null
      return h('div', { key: st, className: 'stcell' + (u ? ' has' : '') },
        h('button', { className: 'stpick', onClick: () => pick(st), disabled: !!busy, 'aria-label': (u ? '换' : '上传') + '“' + label + '”的图' }, u ? h('img', { src: u, alt: '' }) : I(busy === st ? 'loader-circle' : 'plus')),
        h('span', { className: 'stlabel' }, label, u ? h('button', { className: 'stx', onClick: () => clear(st), 'aria-label': '去掉“' + label + '”的图' }, I('x')) : null)) })),
    h('input', { ref, type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onChange: onFile }),
    h(Err, { msg: err }),
    n ? h(Btn, { kind: 'link', small: true, onClick: () => (arm ? clear('*') : setArm(true)) }, arm ? '再点一次：全部去掉' : '全部去掉') : null,
    h(Hint, null, '想要会动的：在“动态形象”里上传 LivLiv 导出的 .livliv 文件，会呼吸、眨眼、说话时动嘴；有动态形象时优先用它。'))
}

// ── 我的状态：在线 / 忙碌（可以写一句，比如“开会中”）/ 隐身
const presenceLabel = (p) => (p?.mode === 'busy' ? '忙碌' + (p.text ? '：' + p.text : '') : p?.mode === 'invisible' ? '隐身' : '在线')
function PresencePage({ pop }) {
  const { net } = useStore(), cur = net?.social?.me?.presence ?? { mode: 'online' }
  const [mode, setMode] = useState(cur.mode), [text, setText] = useState(cur.text ?? ''), [msg, setMsg] = useState(''), [err, setErr] = useState('')
  const save = async (m = mode, t = text) => { setErr(''); try { await api('POST', '/api/settings', { presence: { mode: m, text: m === 'busy' ? t : '' } }); poll(); setMsg('好了：' + presenceLabel({ mode: m, text: t })) } catch (e) { setErr(e.message) } }
  const OPT = [['online', '在线', '平常的样子。'], ['busy', '忙碌', '好友会看到你在忙；除了要你批的事，别的消息不弹通知（照样收，打开 App 能看到）。'], ['invisible', '隐身', '好友看不到你的状态；你的 Agent 显示“不在”，不接好友的请求。']]
  return h('div', { className: 'page' }, h(Top, { title: '我的状态', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }), msg ? h('p', { className: 'okmsg', role: 'status' }, I('check'), msg) : null,
      h('div', { className: 'list', role: 'radiogroup', 'aria-label': '我的状态' }, OPT.map(([k, t, d]) => h('button', { key: k, className: 'mpick', role: 'radio', 'aria-checked': mode === k, onClick: () => { setMode(k); if (k !== 'busy') save(k, '') } },
        h('span', { className: 'radio' + (mode === k ? ' on' : '') }), h('span', { className: 'rowt' }, h('b', null, h('i', { className: 'pdot ' + k, 'aria-hidden': true }), t), h('small', null, d))))),
      mode === 'busy' ? h(Card, { title: '写一句（可以不写）' }, h('input', { className: 'in', value: text, maxLength: 20, placeholder: '比如：开会中、在开车、专心写稿', onChange: (e) => setText(e.target.value), 'aria-label': '忙什么' }), h(Btn, { onClick: () => save('busy', text.trim()) }, '设为忙碌')) : null,
      h(Hint, null, '状态只发给好友，不公开。助理、工作秘书在不在忙，看会话列表里它们的头像就知道。')))
}

// ── 日志与诊断：设备信息、闪退记录、最近的错误；让 AI 看看；用户自己点了才上报（发的就是这里展示的那份，已经去掉密钥、号码等）
function DiagPage({ pop }) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [ai, setAi] = useState(null), [busy, setBusy] = useState(null), [show, setShow] = useState(false), [note, setNote] = useState(''), [ok, setOk] = useState(false), [sent, setSent] = useState(false)
  const load = () => api('GET', '/api/diag').then(setD).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const analyze = async () => { setBusy('ai'); setErr(''); try { setAi((await api('POST', '/api/diag', { op: 'analyze' })).text) } catch (e) { setErr(e.message) } setBusy(null) }
  const upload = async () => { setBusy('up'); setErr(''); try { await api('POST', '/api/diag', { op: 'upload', note, analysis: ai }); setSent(true) } catch (e) { setErr(e.message) } setBusy(null) }
  if (!d) return h('div', { className: 'page' }, h(Top, { title: '日志与诊断', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, err || '读取中…')))
  const dv = d.device
  return h('div', { className: 'page' }, h(Top, { title: '日志与诊断', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      h(Hint, null, '遇到闪退、打不开、功能不灵时来这里：先让 AI 看看是什么问题；需要我们处理的话，再把诊断报告发给我们。报告里的密钥、号码、邮箱都已经去掉，发之前你能看到全文。'),
      h(Card, { title: '这部手机' }, h('dl', { className: 'diagdl' }, [['鱼Sho', dv.app + (dv.channel === 'beta' ? '（内测）' : '')], ['手机', dv.device], ['安卓', dv.android], ['网页视图', dv.webview], ['内核', 'Node ' + dv.node + ' · ' + dv.arch]].filter(([, v]) => v).map(([k, v]) => [h('dt', { key: k }, k), h('dd', { key: k + 'v' }, v)]))),
      h(Card, { title: '闪退记录' + (d.crashes.length ? '（' + d.crashes.length + '）' : '') },
        d.crashes.length ? [h('div', { key: 'l', className: 'diaglist' }, d.crashes.map((c) => h('p', { key: c.file }, h('b', null, ago(c.at)), ' ', c.head))), h(Btn, { key: 'c', kind: 'link', small: true, onClick: async () => { await api('POST', '/api/diag', { op: 'clear' }); load() } }, '清掉闪退记录')] : h(Hint, null, '没有闪退记录。')),
      h(Card, { title: '最近的错误' + (d.errors.length ? '（' + d.errors.length + '）' : '') }, d.errors.length ? h('pre', { className: 'lxlog' }, d.errors.slice(-12).join('\n')) : h(Hint, null, '最近没有报错。')),
      h(Card, { title: '让 AI 看看' },
        ai ? h('div', { className: 'diagai' }, h(Md, { text: ai })) : h(Hint, null, '用你设置的模型读一遍诊断信息，告诉你可能是什么问题、自己能怎么解决。'),
        h(Btn, { kind: ai ? 'sec' : undefined, disabled: !!busy, onClick: analyze }, busy === 'ai' ? '在看…' : ai ? '再看一次' : '让 AI 看看')),
      h(Card, { title: '发给我们' },
        h(Hint, null, '发诊断报告时会带上你的鱼Sho号和手机型号。我们可能会针对你的问题单独给你推一个测试版，请留意圈子页左上角铃铛里的“通知”，或者到“设置 › 检查更新”里看。装上后再试一下，有问题接着反馈。'),
        sent ? h('p', { className: 'okmsg', role: 'status' }, I('circle-check'), '发过去了，谢谢！我们会尽快看。') : [
          h('textarea', { key: 'n', className: 'in', rows: 2, value: note, maxLength: 1000, placeholder: '说一下遇到了什么（比如：点“开始执行”后闪退）', onChange: (e) => setNote(e.target.value), 'aria-label': '问题说明' }),
          h('button', { key: 's', className: 'link', onClick: () => setShow(!show) }, show ? '收起要发的内容' : '看看要发的内容'),
          show ? h('pre', { key: 'p', className: 'lxlog diagpre' }, d.report) : null,
          h('label', { key: 'a', className: 'ack' }, h('input', { type: 'checkbox', checked: ok, onChange: (e) => setOk(e.target.checked) }), (ai ? '我看过了，同意把这份诊断报告和 AI 的分析发给鱼Sho' : '我看过了，同意把这份诊断报告发给鱼Sho')),
          h(Btn, { key: 'b', disabled: !ok || !!busy, onClick: upload }, busy === 'up' ? '在发…' : '发送诊断报告')])))
}

// ── 手机 ↔ 电脑直连传文件：同一个 Wi-Fi 时局域网直连；不在一个网络时远程直连（p2plink）；两边都不让直连才经服务器中转（限 100 MB）。断了接着传。传输加密，钥匙只在端到端加密的消息里
function LanFilesPage({ pop, push, send: path0 }) {
  const [s, setS] = useState(null), [err, setErr] = useState(''), [pc, setPc] = useState(null), [rp, setRp] = useState(''), [sent, setSent] = useState(false)
  const load = () => api('GET', '/api/lanfile').then((j) => { setS(j); setPc((x) => x ?? j.computers[0]?.pk ?? null) }).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  const running = (s?.list ?? []).some((x) => !/^(已|没)/.test(x.state))
  useEffect(() => { if (!running) return; const t = setTimeout(load, 800); return () => clearTimeout(t) }, [s])
  const go = async (op, p) => { setErr(''); try { await api('POST', '/api/lanfile', { op, path: p, pc }); await load() } catch (e) { setErr(e.message) } }
  const go2 = async (b) => { setErr(''); try { await api('POST', '/api/lanfile', b); await load() } catch (e) { setErr(e.message) } }
  const [ask, setAsk] = useState(null)
  useEffect(() => { api('GET', '/api/settings').then((j) => setAsk(j.pushAskCell !== false)).catch(() => {}) }, [])
  const setAskCell = async (v) => { setAsk(v); try { await api('POST', '/api/settings', { pushAskCell: v }) } catch (e) { setErr(e.message); setAsk(!v) } }
  // 相册、系统文件管理里选的：先流式写进 App 的临时目录（大视频也不进内存），再直连发出去，发完内核自己删
  const picAlbum = useRef(null), picAny = useRef(null), [reading, setReading] = useState(null)
  const readIn = (f, left) => new Promise((ok, no) => {
    const x = new XMLHttpRequest(); x.open('POST', new URL('api/yusho-up?name=' + encodeURIComponent(f.name || 'file') + '&size=' + f.size, document.baseURI)); x.setRequestHeader('content-type', 'application/octet-stream')
    x.upload.onprogress = (e) => { if (e.lengthComputable) setReading({ name: f.name, pct: Math.floor((e.loaded / e.total) * 100), left }) }
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText) } catch {} x.status === 200 && j.path ? ok(j) : no(new Error(j.error || '读不了这个文件（' + x.status + '）')) }
    x.onerror = () => no(new Error('读不了这个文件')); x.send(f)
  })
  const picked = async (e) => {
    const fs0 = [...(e.target.files ?? [])]; e.target.value = ''; if (!fs0.length) return; setErr('')
    for (let i = 0; i < fs0.length; i++) {
      const f = fs0[i]; setReading({ name: f.name, pct: 0, left: fs0.length - i })
      try { const j = await readIn(f, fs0.length - i); await api('POST', '/api/lanfile', { op: 'up', path: j.path, pc, temp: true }); await load() } catch (er) { setErr(f.name + '：' + er.message) }
    }
    setReading(null)
  }
  useEffect(() => { if (path0 && pc && !sent) { setSent(true); go('up', path0) } }, [pc])
  return h('div', { className: 'page' }, h(Top, { title: '直连传文件', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      h(Hint, null, '手机和电脑在同一个 Wi-Fi 时直接传；不在一个网络时（比如手机用 4G、电脑在家）会远程直连，文件同样不经过服务器，几个 GB 也行，断了接着传。两边的网络都不让直连时才经服务器中转，这时最大 100 MB。传的时候都加密，路上的人看不到。'),
      !s ? h(Hint, null, '读取中…') : !s.computers.length ? h(Hint, null, '还没连电脑。先在“设置 › 这部手机和电脑”里接入一台。') : [
        s.computers.length > 1 ? h('div', { key: 'pc', className: 'chips' }, s.computers.map((c) => h('button', { key: c.pk, className: 'chip', 'aria-pressed': pc === c.pk, onClick: () => setPc(c.pk) }, I('laptop'), c.name))) : null,
        h(Card, { key: 'up', title: '发给电脑' }, h(Hint, null, '照片、视频、手机里的任何文件都能发。电脑上收到的放在“下载 › 鱼Sho”。'),
          h('input', { ref: picAlbum, type: 'file', accept: 'image/*,video/*', multiple: true, hidden: true, onChange: picked }),
          h('input', { ref: picAny, type: 'file', multiple: true, hidden: true, onChange: picked }),
          h('div', { className: 'sendpick' },
            h(Btn, { kind: 'sec', small: true, disabled: !!reading, onClick: () => picAlbum.current?.click() }, I('image'), '从相册选'),
            h(Btn, { kind: 'sec', small: true, disabled: !!reading, onClick: () => picAny.current?.click() }, I('folder'), '从手机文件里选'),
            h(Btn, { kind: 'link', small: true, onClick: () => push({ kind: 'files' }) }, '从 App 的文件里挑')),
          reading ? h('div', { className: 'xfer' }, h('span', { className: 'rowic' }, I('arrow-up')), h('div', { className: 'xftxt' }, h('b', null, reading.name), h('small', null, '正在读取 · ' + reading.pct + '%' + (reading.left > 1 ? ' · 还有 ' + (reading.left - 1) + ' 个' : '')), h('span', { className: 'asrbar' }, h('i', { style: { width: reading.pct + '%' } })))) : null),
        h(Card, { key: 'dn', title: '从电脑拿文件' },
          h('div', { className: 'row2' }, h('input', { className: 'in', value: rp, placeholder: '电脑工作目录里的路径，比如 报告/总结.pdf', onChange: (e) => setRp(e.target.value), 'aria-label': '电脑上的文件路径' }), h(Btn, { small: true, disabled: !rp.trim(), onClick: () => { go('down', rp.trim()); setRp('') } }, '拿过来')),
          h(Hint, null, '能拿连接器工作目录和“下载 › 鱼Sho”里的文件；拿到的放在手机“文件 › 来自电脑”。')),
        h(Card, { key: 'push', title: '电脑发来的文件' }, h(Hint, null, '在电脑上点“发给手机”的文件会自动收下，放在“文件 › 来自电脑”，收好了会通知你。'),
          ask === null ? null : h(Toggle, { label: '用流量时，超过 100 MB 先问我', sub: '手机没连 Wi-Fi 时，大文件先不传，等你在这里点“收下”。直连不经过服务器，但会用手机流量', on: ask, onChange: setAskCell })),
        s.list.length ? h('div', { key: 'l', className: 'list' }, s.list.map((x) => {
          const pct = x.size ? Math.floor((x.done / x.size) * 100) : 0, ok = /^已/.test(x.state), bad = /^没/.test(x.state)
          return h('div', { key: x.id, className: 'xfer' + (ok ? ' ok' : bad ? ' bad' : '') },
            h('span', { className: 'rowic' }, I(x.dir === 'up' ? 'arrow-up' : 'download')), // 电脑发来的（push）也是 download
            h('div', { className: 'xftxt' }, h('b', null, x.name), h('small', null, (bad ? x.error : x.state + (ok ? ({ lan: ' · 局域网直连', p2p: ' · 远程直连', relay: ' · 经服务器中转' }[x.route] ?? '') : ' · ' + pct + '%' + (x.speed ? ' · ' + fmtB(x.speed) + '/秒' : ''))) + ' · ' + fmtB(x.size) + ' · ' + x.pc),
              ok || bad ? null : h('span', { className: 'asrbar' }, h('i', { style: { width: pct + '%' } }))),
            ok && x.dir === 'down' && x.path ? h('button', { className: 'link', onClick: () => push({ kind: 'file', p: x.path, name: x.name }) }, '打开') : null,
            x.waiting ? h('span', { className: 'xfask' }, h(Btn, { small: true, onClick: () => go2({ op: 'answer', id: x.id, yes: true }) }, '收下'), h(Btn, { kind: 'link', small: true, onClick: () => go2({ op: 'answer', id: x.id, yes: false }) }, '不要')) : null)
        })) : null]))
}

// ── 后台收消息：安卓各家会把后台的 App 停掉，停掉后就收不到消息。这里按手机品牌一步步带用户把鱼Sho 放进白名单
const BG_K = 'yusho-bg-steps'
const bgBrand = (b) => { b = String(b || '').toLowerCase(); return /xiaomi|redmi|poco/.test(b) ? 'mi' : /honor/.test(b) ? 'honor' : /huawei/.test(b) ? 'huawei' : /oppo|oneplus|realme/.test(b) ? 'oppo' : /vivo|iqoo/.test(b) ? 'vivo' : /samsung/.test(b) ? 'samsung' : 'other' }
const BG_GUIDE = {
  mi: { name: '小米 / Redmi', auto: '在“自启动管理”里打开鱼Sho', power: '设置 › 应用设置 › 应用管理 › 鱼Sho › 省电策略，选“无限制”', lock: '在最近任务里按住鱼Sho 的卡片，点小锁' },
  huawei: { name: '华为', auto: '在“应用启动管理”里找到鱼Sho，关掉“自动管理”，再打开“允许自启动”“允许关联启动”“允许后台活动”', power: '设置 › 电池 › 更多电池设置，打开“休眠时始终保持网络连接”', lock: '在最近任务里把鱼Sho 的卡片往下拉，锁住' },
  honor: { name: '荣耀', auto: '在“应用启动管理”里找到鱼Sho，关掉“自动管理”，再打开三个“允许”', power: '设置 › 电池 › 更多电池设置，打开“休眠时始终保持网络连接”', lock: '在最近任务里把鱼Sho 的卡片往下拉，锁住' },
  oppo: { name: 'OPPO / 一加 / realme', auto: '在“自启动管理”里打开鱼Sho', power: '设置 › 电池 › 应用耗电管理 › 鱼Sho，打开“允许完全后台行为”', lock: '在最近任务里点鱼Sho 卡片右上角的“⋮”，选“锁定”' },
  vivo: { name: 'vivo / iQOO', auto: '在“自启动”里打开鱼Sho', power: '设置 › 电池 › 后台耗电管理 › 鱼Sho，选“允许后台高耗电”', lock: '在最近任务里把鱼Sho 的卡片往下拉，锁住' },
  samsung: { name: '三星', auto: '设置 › 电池 › 后台使用限制，把鱼Sho 从“深度睡眠应用”里移出来', power: '设置 › 应用程序 › 鱼Sho › 电池，选“不受限制”', lock: '在最近任务里点鱼Sho 的图标，选“保持打开”' },
  other: { name: '你的手机', auto: '在系统的“自启动”或“应用启动管理”里允许鱼Sho', power: '在应用详情 › 电池里选“不受限制”或“允许后台运行”', lock: '在最近任务里把鱼Sho 锁住（各家叫法不同：加锁、锁定、保持打开）' },
}
function BgPage({ pop }) {
  const [st, setSt] = useState(null), [done, setDone] = useState(() => { try { return JSON.parse(localStorage.getItem(BG_K) || '{}') } catch { return {} } })
  const refresh = () => { if (IN_APP()) location.href = 'shoal://bg-status' }
  useEffect(() => { window.__yuBg = setSt; refresh(); const on = () => { if (document.visibilityState === 'visible') refresh() }; document.addEventListener('visibilitychange', on); return () => { document.removeEventListener('visibilitychange', on); window.__yuBg = null } }, [])
  const mark = (k, v) => { const d = { ...done, [k]: v }; setDone(d); localStorage.setItem(BG_K, JSON.stringify(d)) }
  const g = BG_GUIDE[bgBrand(st?.brand)]
  const step = (k, ok, title, how, btn, url) => h('div', { key: k, className: 'bgstep' + (ok ? ' ok' : '') },
    h('span', { className: 'bgdot', 'aria-hidden': true }, I(ok ? 'circle-check' : 'circle-dot')),
    h('div', { className: 'bgtxt' }, h('b', null, title), h('small', null, how),
      h('div', { className: 'bgact' }, url ? h(Btn, { small: true, kind: ok ? 'sec' : undefined, onClick: () => { location.href = url } }, btn) : null,
        ok === undefined || (k !== 'notif' && k !== 'battery') ? h('button', { className: 'link', onClick: () => mark(k, !done[k]) }, done[k] ? '还没弄好' : '我弄好了') : null)))
  return h('div', { className: 'page' }, h(Top, { title: '后台收消息', onBack: pop }),
    h('div', { className: 'body' },
      h(Hint, null, '安卓手机会把放在后台的 App 停掉省电，停掉以后好友的消息、助理的提醒就要等你打开 App 才收到。按下面几步把鱼Sho 放进白名单，锁屏时也能及时收到。'),
      !IN_APP() ? h(Hint, null, '这页要在手机 App 里打开。') : !st ? h(Hint, null, '正在看你的手机…') : [
        h('p', { key: 'b', className: 'lxmeta' }, (bgBrand(st.brand) === 'other' ? '按通用的设置来' : '按' + g.name + '的设置来') + '（' + st.brand + ' ' + st.model + '）'),
        h('div', { key: 's', className: 'bgsteps' },
          step('notif', st.notif, '允许通知', st.notif ? '已经开了' : '不开通知，消息来了不会提醒你', st.notif ? '看看通知设置' : '去打开通知', 'shoal://notif-settings'),
          step('battery', st.battery, '不受电池优化限制', st.battery ? '已经设好了' : '系统会弹一个框，选“允许”', st.battery ? '再看看' : '去设置', 'shoal://battery-settings'),
          step('auto', done.auto ? true : undefined, '允许自启动、后台运行', g.auto, '去设置', 'shoal://autostart-settings'),
          step('power', done.power ? true : undefined, '省电策略', g.power, '打开鱼Sho 的系统设置', 'shoal://app-settings'),
          step('lock', done.lock ? true : undefined, '在最近任务里锁住', g.lock, null, null)),
        h('div', { key: 'sb', className: 'list' }, h(Row, { icon: 'bell-off', title: '通知栏的“后台待命”', sub: (st.standby === false ? '已经关掉了' : '现在显示着') + ' · 这条常驻通知可以在系统里单独关，别的通知不受影响，后台照常收消息', onClick: () => { location.href = 'shoal://standby-settings' } })),
        h(Hint, { key: 'n' }, '自启动和省电这两步系统不告诉 App 设没设好，弄完点“我弄好了”打个勾就行。以后换了手机、系统升级后，可能要再来一遍。')]))
}
// 会话页顶上提醒一次：通知或电池优化没设好时，带去“后台收消息”
function BgNudge({ push }) {
  const [st, setSt] = useState(null), [hide, setHide] = useState(() => localStorage.getItem('yusho-bg-nudge') === 'off')
  useEffect(() => { if (hide || !IN_APP()) return; const prev = window.__yuBg; window.__yuBg = (s) => { setSt(s); prev?.(s) }; const t = setTimeout(() => { location.href = 'shoal://bg-status' }, 1500); return () => { clearTimeout(t); if (window.__yuBg !== prev) window.__yuBg = prev } }, [hide])
  if (hide || !st || (st.notif && st.battery)) return null
  return h('div', { className: 'bgnudge', role: 'status' }, I('bell'), h('span', null, h('b', null, '锁屏后可能收不到消息'), h('small', null, '花一分钟把鱼Sho 放进后台白名单')),
    h(Btn, { small: true, onClick: () => push({ kind: 'bg' }) }, '去设置'), h('button', { className: 'ib', 'aria-label': '不再提醒', onClick: () => { localStorage.setItem('yusho-bg-nudge', 'off'); setHide(true) } }, I('x')))
}

// ── 语音识别：手机自带的识别，或者下载离线模型（SenseVoice，约 230 MB，听写不联网）
function AsrPage({ pop }) {
  const [s, setS] = useState(null), [err, setErr] = useState(''), [arm, setArm] = useState(false)
  const load = () => api('GET', '/api/asr').then(setS).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  useEffect(() => { if (!s?.downloading) return; const t = setTimeout(load, 1000); return () => clearTimeout(t) }, [s])
  const post = async (op) => { setErr(''); try { setS(await api('POST', '/api/asr', { op })) } catch (e) { setErr(e.message) } }
  const pct = s ? Math.floor((s.got / s.total) * 100) : 0
  return h('div', { className: 'page' }, h(Top, { title: '语音识别', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      h(Hint, null, '按住说话、语音通话时，把你说的话变成字。默认用手机自带的识别；下载离线模型后，听写全在手机上做，不联网、声音不离开手机，中文、英文、粤语、日语、韩语都认。'),
      !s ? h(Hint, null, '读取中…') : [
        h(Card, { key: 'm', title: '离线识别模型（SenseVoice）' },
          s.ready ? [h(Toggle, { key: 't', label: '用离线识别', sub: s.on ? '现在按住说话用的是离线模型' : '现在用的是手机自带的识别', on: s.on, onChange: (v) => post(v ? 'on' : 'off') }),
            h(Btn, { key: 'd', kind: 'link', small: true, onClick: () => (arm ? (setArm(false), post('remove')) : setArm(true)) }, arm ? '再点一次：删掉模型（' + s.sizeMB + ' MB）' : '删掉模型，腾出空间')]
          : s.downloading ? [h('div', { key: 'p', className: 'asrbar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: pct + '%' } })),
            h('p', { key: 'n', className: 'lxmeta' }, pct + '% · ' + fmtB(s.got) + ' / ' + fmtB(s.total) + (s.speed ? ' · ' + fmtB(s.speed) + '/秒' : '') + (s.source ? ' · 从 ' + s.source : '')),
            h(Btn, { key: 'c', kind: 'sec', small: true, onClick: () => post('cancel') }, '取消')]
          : [h(Hint, { key: 'h' }, '约 ' + s.sizeMB + ' MB，建议连 Wi-Fi 下载。先从国内的 ModelScope 下，不行再换别的地方；每个文件都核对校验值。断了能接着下。'),
            s.error ? h(Err, { key: 'e', msg: '没下完：' + s.error }) : null,
            h(Btn, { key: 'b', onClick: () => post('download') }, s.got ? '接着下载' : '下载离线模型')]),
        h(Hint, { key: 'l' }, '模型：阿里通义实验室 SenseVoice-Small（FunASR 模型许可），由 sherpa-onnx 在手机上运行。')]))
}

// ── 内置 Linux：助理跑命令的地方（proot + Alpine）。第一次用时自动装；这里看状态、加软件、试命令、重置
function LinuxPage({ pop }) {
  const [s, setS] = useState(null), [err, setErr] = useState(''), [pkgs, setPkgs] = useState(''), [cmd, setCmd] = useState('uname -a; bash --version | head -1; git --version; node -v; python3 -V'), [out, setOut] = useState(null), [busy, setBusy] = useState(false), [arm, setArm] = useState(false)
  const load = () => api('GET', '/api/linux').then(setS).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])
  useEffect(() => { if (!s?.phase) return; const t = setTimeout(load, 1500); return () => clearTimeout(t) }, [s])
  const post = async (b) => { setBusy(true); setErr(''); try { const r = await api('POST', '/api/linux', b); await load(); return r } catch (e) { setErr(e.message) } finally { setBusy(false) } }
  const working = !!s?.phase
  return h('div', { className: 'page' }, h(Top, { title: '内置 Linux', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      !s ? h(Hint, null, '读取中…') : !s.supported ? h(Hint, null, '这台设备上用不了内置 Linux。要跑命令的活，助理会交给你电脑上的 Agent。') : [
        h(Hint, { key: 'h' }, '助理在这里跑命令：bash、git、node、python 都有，还能用 apk、pip、npm 装更多。它和电脑隔开，只看得到 App 自己的文件；要用电脑上的软件、账号或大算力时，助理会把活交给电脑。'),
        h(Card, { key: 'st', title: s.ready ? '已经装好' : working ? (s.phase === 'extracting' ? '正在解开基础系统…' : '正在下载软件…') : '还没装' },
          s.ready ? h('p', { className: 'lxmeta' }, fmtB(s.size) + ' · ' + s.pkgs.length + ' 个软件包' + (s.mirror ? (UI_LANG === 'en' ? ' · mirror: ' : ' · 从 ') + s.mirror.replace(/^https:\/\//, '').split('/')[0] + ' 装的' : '')) : h(Hint, null, '第一次装大约要下载 40 MB（走国内镜像），之后不用网也能跑命令。助理第一次跑命令时也会自动装。'),
          working || (!s.ready && s.log.length) ? h('pre', { className: 'lxlog', 'aria-live': 'polite' }, s.log.join('\n')) : null,
          s.error ? h(Err, { msg: '没装成：' + s.error }) : null,
          !s.ready ? h(Btn, { disabled: busy || working, onClick: () => post({ op: 'install' }) }, working ? '在装…' : s.error ? '再试一次' : '现在装') : null),
        s.ready ? h(Card, { key: 'add', title: '加软件包' },
          h('div', { className: 'row2' }, h('input', { className: 'in', value: pkgs, placeholder: '比如 ffmpeg imagemagick', onChange: (e) => setPkgs(e.target.value), 'aria-label': '软件包名' }), h(Btn, { small: true, disabled: busy || !pkgs.trim(), onClick: async () => { if (await post({ op: 'add', pkgs })) setPkgs('') } }, busy ? '在装…' : '装')),
          h(Hint, null, '包名按 Alpine 的写法；也可以直接跟助理说“帮我装个 ffmpeg”。')) : null,
        s.ready ? h(Card, { key: 'run', title: '试一条命令' },
          h('textarea', { className: 'in lxcmd', rows: 2, value: cmd, onChange: (e) => setCmd(e.target.value), 'aria-label': '命令', spellCheck: false }),
          h(Btn, { small: true, kind: 'sec', disabled: busy || !cmd.trim(), onClick: async () => { setOut(null); const r = await post({ op: 'run', command: cmd }); if (r) setOut(r) } }, busy ? '在跑…' : '运行'),
          out ? h('pre', { className: 'lxlog' }, out.out || '（没有输出）', out.code ? '\n[退出码 ' + out.code + ']' : '') : null) : null,
        s.ready || s.error ? h('div', { key: 'rs', className: 'list danger' }, h(Row, { icon: 'rotate-ccw', title: arm ? '再点一次：删掉整个 Linux' : '重置内置 Linux', sub: '删掉装的软件和 Linux 里的设置，App 的文件不动；下次用时重新装', onClick: () => (arm ? (setArm(false), post({ op: 'reset' })) : setArm(true)) })) : null]))
}

// ── 备份与恢复：加密导出（聊天记录、好友和群、助理的记忆和角色、小应用、设置、身份），导入恢复
function BackupPage({ pop }) {
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [files, setFiles] = useState(false), [keys, setKeys] = useState(false), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [out, setOut] = useState(null)
  const [imp, setImp] = useState(null), [ipw, setIpw] = useState(''), [prog, setProg] = useState(0)
  const doExport = async () => { if (pw.length < 8) return setErr('备份密码至少 8 位'); if (pw !== pw2) return setErr('两次密码不一样'); setBusy('export'); setErr(''); try { setOut(await api('POST', '/api/backup/export', { password: pw, files, keys })) } catch (e) { setErr(e.message) } setBusy('') }
  // 选备份文件：分块传进 App（每块 3 MB），不受 20 MB 的限制
  const choose = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; setErr(''); setBusy('upload'); setProg(0)
    try { const CH = 3 * 1048576; let r; for (let i = 0, k = 0; i < f.size || k === 0; i += CH, k++) { const b = new Uint8Array(await f.slice(i, i + CH).arrayBuffer()); let s2 = ''; for (let j = 0; j < b.length; j += 0x8000) s2 += String.fromCharCode(...b.subarray(j, j + 0x8000)); r = await api('POST', '/api/upload-chunk', { name: f.name, idx: k, data: btoa(s2) }); setProg(Math.min(1, (i + CH) / f.size)) } setImp({ path: r.path, name: f.name, size: f.size }) } catch (e) { setErr(e.message) } setBusy('') }; inp.click() }
  const doImport = async () => { setBusy('import'); setErr(''); try { const r = await api('POST', '/api/backup/import', { path: imp.path, password: ipw }); if (r.restart) { setStore({ switching: Date.now() }); restartKernel() } } catch (e) { setErr(e.message); setBusy('') } }
  return h('div', { className: 'page' }, h(Top, { title: '备份与恢复', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      h(Card, { title: '导出备份' },
        h(Hint, null, '包括：聊天记录、好友和群、助理的记忆、日记和角色、工作秘书、小应用和它们的数据、设置，还有你的身份（鱼Sho号的钥匙）。用你设的密码加密，没有密码谁也打不开——包括我们。'),
        h(Field, { id: 'bp1', label: '备份密码（至少 8 位，忘了就打不开）', type: 'password', autoComplete: 'new-password', value: pw, onChange: (e) => setPw(e.target.value) }),
        h(Field, { id: 'bp2', label: '再输一次', type: 'password', autoComplete: 'new-password', value: pw2, onChange: (e) => setPw2(e.target.value) }),
        h(Toggle, { label: '连工作目录里的文件一起', sub: '成果、笔记、收到的文件；会大很多', on: files, onChange: setFiles }),
        h(Toggle, { label: '连模型密钥一起', sub: '换手机后不用重新填；备份文件要保管好', on: keys, onChange: setKeys }),
        h(Btn, { disabled: !!busy, onClick: doExport }, busy === 'export' ? '正在打包…' : '导出备份'),
        out ? h('div', { className: 'bkout' }, h(Hint, null, '做好了：' + out.path + '（' + fmtB(out.bytes) + '，' + out.files + ' 个文件）。存到别处才算备份好了：'),
          h('div', { className: 'row2' }, h(Btn, { kind: 'sec', small: true, onClick: () => shareFile(out.path, 'save') }, '存到“下载”'), h(Btn, { kind: 'sec', small: true, onClick: () => shareFile(out.path, 'share') }, '发到别的 App'))) : null),
      h(Card, { title: '从备份恢复' },
        h(Hint, null, '会用备份里的内容替换这部手机上现在的聊天记录、身份和设置（备份里没有的不动）。恢复完内核会重启一下。'),
        !imp ? h(Btn, { kind: 'sec', disabled: !!busy, onClick: choose }, busy === 'upload' ? '正在读取… ' + Math.round(prog * 100) + '%' : '选备份文件（.yusho）') : [
          h(Hint, { key: 'n' }, '选好了：' + imp.name + '（' + fmtB(imp.size) + '）'),
          h(Field, { key: 'p', id: 'bip', label: '备份密码', type: 'password', autoComplete: 'off', value: ipw, onChange: (e) => setIpw(e.target.value) }),
          h('div', { key: 'b', className: 'row2' }, h(Btn, { kind: 'sec', disabled: !!busy, onClick: () => setImp(null) }, '换一个'), h(Btn, { disabled: !!busy || !ipw, onClick: doImport }, busy === 'import' ? '正在解开…' : '恢复'))]),
      h(Hint, null, '只想换手机、不要聊天记录：用“导出身份”或“恢复密码”就能找回鱼Sho号。')))
}

// ── 通知（以前叫“鱼讯”）：点赞、评论、鱼Sho 小助手的公告和新版本。设置里可以不显示红点和数字（照样收，只是不提醒）
const OFFICIAL_NAME = '鱼Sho 小助手'
function NoticesPage({ pop, push }) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [quiet, setQuiet] = useState(localStorage.getItem('yu-notice-quiet') === '1'), [tab, setTab] = useState('all')
  const load = () => api('GET', '/api/social/notices').then(setD).catch((e) => setErr(e.message))
  useEffect(() => { load().then(() => api('POST', '/api/social/notices-read', {}).then(() => poll()).catch(() => {})) }, [])
  const items = (d?.items ?? []).filter((x) => tab === 'all' || (tab === 'official' ? x.kind === 'official' : x.kind !== 'official'))
  const del = async (id) => { try { await api('POST', '/api/social/notice-delete', { id }); load() } catch (e) { setErr(e.message) } }
  const icon = (x) => (x.kind === 'like' ? 'heart' : x.kind === 'comment' ? 'message-circle' : x.kind === 'official' ? (x.okind === 'update' || x.okind === 'beta' ? 'download' : x.okind === 'survey' ? 'list-checks' : 'sparkles') : 'bell')
  const row = (x) => x.kind === 'official'
    ? h('div', { key: x.id, className: 'ncard official' + (x.read ? '' : ' unread') },
        h('div', { className: 'nhead' }, h('span', { className: 'nav' }, h(Av, { kind: 'official', name: '鱼', src: shoImg('avatar') })), h('span', null, h('b', null, OFFICIAL_NAME), h('small', null, ago(x.at) + (x.to === 'me' ? ' · 发给你的' : ' · 全体'))), h('button', { className: 'ib', onClick: () => del(x.id), 'aria-label': '删掉这条' }, I('x'))),
        h('p', { className: 'ntitle' }, x.kind === 'official' && x.version ? '新版本 ' + x.version + '：' + x.title : x.title), x.body ? h('p', { className: 'nbody' }, h(Linkify, { text: x.body })) : null,
        x.okind === 'update' || x.okind === 'beta' ? h(Btn, { kind: 'pri', small: true, onClick: () => push({ kind: 'settings' }) }, I('download'), '立即更新' + (x.version ? ' ' + x.version : ''))
          : x.link ? h(Btn, { kind: 'sec', small: true, onClick: () => openUrl(x.link) }, '打开链接') : null)
    : h('button', { key: x.id, className: 'nrow' + (x.read ? '' : ' unread'), onClick: () => { circleSeg = 'feed'; pop() } }, h('span', { className: 'nic ' + x.kind }, I(icon(x))),
        h('span', { className: 'rowt' }, h('b', null, x.who + (x.kind === 'like' ? ' 赞了你的动态' : ' 评论了你的动态')), x.kind === 'comment' ? h('small', { className: 'nq' }, '“' + x.text + '”') : null, x.post || x.text ? h('small', null, '你的动态：' + (x.kind === 'like' ? x.text : x.post)) : null), h('small', { className: 'nat' }, ago(x.at)))
  return h('div', { className: 'page' }, h(Top, { title: '通知', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      h('div', { className: 'chips filt one' }, [['all', '全部'], ['social', '互动'], ['official', '官方']].map(([k, l]) => h('button', { key: k, className: 'chip', 'aria-pressed': tab === k, onClick: () => setTab(k) }, l))),
      !d ? h(Hint, null, '读取中…') : !items.length ? h('div', { className: 'empty' }, I('bell', 'big'), h('b', null, '这里还很安静'), h(Hint, null, '有人点赞、评论你的动态，鱼Sho 小助手发公告、新版本，都会出现在这里。')) : h('div', { className: 'nlist' }, items.map(row)),
      h('div', { className: 'list' }, h(Toggle, { icon: 'bell-off', label: '不显示红点和数字', sub: '照样收，只是圈子左上角不再提醒', on: quiet, onChange: (v) => { if (v) localStorage.setItem('yu-notice-quiet', '1'); else localStorage.removeItem('yu-notice-quiet'); setQuiet(v); setStore({ cfRev: Date.now() }) } }))))
}

// ── App 更新：关于页的卡片；会话页顶上的提示条。点“更新”在 App 里下载、核对，再交给系统安装器
let updateCache = null
const loadUpdate = (force) => api(force ? 'POST' : 'GET', '/api/update', force ? {} : undefined).then((j) => (updateCache = j))
function useUpdateProgress() {
  const [p, setP] = useState(null)
  useEffect(() => { window.__yuUpdate = (e) => setP(e); return () => { delete window.__yuUpdate } }, [])
  return [p, setP]
}
const startUpdate = (u, setP) => { if (!IN_APP()) return openUrl(u.url); setP({ type: 'progress', pct: 0 }); location.href = 'shoal://install-update?u=' + encodeURIComponent(u.url) + '&sha=' + u.sha256 }
/** 更新内容：拆成一条一条的列表（按换行、句号、分号拆），默认只露前 3 条，点“查看全部”展开 */
function UpdNotes({ text }) {
  const [all, setAll] = useState(false)
  const items = String(text ?? '').split(/\n+|。|；/).map((x) => x.replace(/^(?:[\s·•\-]+|\d{1,2}[.、)）]\s*)/, '').trim()).filter((x) => x.length > 1)
  if (!items.length) return null
  const shown = all ? items : items.slice(0, 3)
  return h('div', { className: 'updnotes2' }, h('ul', null, shown.map((x, i) => h('li', { key: i }, x))),
    items.length > 3 ? h('button', { className: 'link', onClick: () => setAll(!all) }, all ? '收起' : '查看全部（' + items.length + ' 条）', I(all ? 'chevron-down' : 'chevron-right')) : null)
}
function UpdateCard() {
  const [u, setU] = useState(updateCache), [busy, setBusy] = useState(false), [p, setP] = useUpdateProgress()
  useEffect(() => { loadUpdate(true).then((x) => { setU(x); if (window.__yuAutoUpdate && x?.available) { window.__yuAutoUpdate = false; startUpdate(x, setP) } }).catch(() => {}) }, []) // 从通知点“立即更新”进来：直接开始下载
  const check = async () => { setBusy(true); try { setU(await loadUpdate(true)) } catch {} setBusy(false) }
  const mb = (n) => (n ? (n / 1048576).toFixed(0) + ' MB' : '')
  const st = store.status, ver = st?.appVersion || u?.current || ''
  // 最上面：App 名字和版本；下面是更新（这一版更新了什么 → 是不是最新 → 检查更新）
  return h(Card, null,
    h('div', { className: 'verhead' }, h('img', { className: 'verlogo', src: shoImg('avatar') || '', alt: '' }), h('span', null, h('b', null, '鱼Sho'), h('small', null, ver ? ver + (st?.appChannel === 'beta' || u?.channel === 'beta' ? ' 内测版' : '') : '…'))),
    // 电脑版、网页版、插件版不走手机的更新（服务器回 notApp），不显示这一块
    u?.notApp ? null : h('p', { className: 'sec' }, '更新'),
    u?.notApp ? null : u?.available ? [h('p', { key: 't', className: 'updtitle' }, I('download'), '新版本 ' + u.latest + (u.channel === 'beta' ? '（内测）' : '')), u.notes ? h(UpdNotes, { key: 'n', text: u.notes }) : null,
      p?.type === 'progress' ? h('div', { key: 'p', className: 'updbar' }, h('i', { style: { width: (p.pct || 2) + '%' } }), h('small', null, '正在下载 ' + (p.pct || 0) + '%')) : p?.type === 'error' || p?.type === 'need-permission' ? h(Hint, { key: 'e' }, p.msg) : null,
      p?.type !== 'progress' ? h(Btn, { key: 'b', onClick: () => startUpdate(u, setP) }, (p?.type === 'need-permission' ? '再点一次：安装 ' : '更新到 ') + u.latest + (u.size ? '（' + mb(u.size) + '）' : '')) : null,
      h(Hint, { key: 'h' }, '下载完会核对安装包，再交给手机的安装器；聊天记录、设置都在，不用卸载。')]
    : [u?.notes && u.latest === u.current ? h(UpdNotes, { key: 'n', text: u.notes }) : null,
      h('p', { key: 'c', className: 'updok' }, I('circle-check'), u?.checkedAt ? (UI_LANG === 'en' ? "You're up to date · checked " + ago(u.checkedAt) : '已经是最新版了 · ' + ago(u.checkedAt) + '查过') : '打开 App 后会自动检查'), h(Btn, { key: 'b', kind: 'sec', small: true, disabled: busy, onClick: check }, busy ? '正在检查…' : '检查更新')])
}
/** 会话页顶上：有新版本时一条提示（点了进设置，更新卡片在最上面；可以先不更新） */
function UpdateBar({ push }) {
  const [u, setU] = useState(updateCache), [hide, setHide] = useState(sessionStorage.getItem('yu-upd-hide'))
  useEffect(() => { const t = setTimeout(() => loadUpdate().then(setU).catch(() => {}), 25000); return () => clearTimeout(t) }, [])
  if (!u?.available || hide === u.latest) return null
  return h('div', { className: 'updbar2' }, h('button', { className: 'updgo', onClick: () => push({ kind: 'settings' }) }, I('download'), h('span', null, '鱼Sho ' + u.latest + ' 可以更新了'), I('chevron-right')), h('button', { className: 'ib', onClick: () => { sessionStorage.setItem('yu-upd-hide', u.latest); setHide(u.latest) }, 'aria-label': '先不更新' }, I('x')))
}
