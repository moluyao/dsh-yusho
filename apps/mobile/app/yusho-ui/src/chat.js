// ── 聊天和群（第 3 批）：输入框（+ 照片 / 拍照 / 文件、@ 人和 Agent、草稿）、消息（文件、Agent 的回答）、日期分隔、
//    好友页、群聊页（群头像、谁在做）、群资料（头像、简介、群昵称、免打扰、置顶、人和 Agent 分开、带上我的 Agent、退群说明）、
//    建群三步（类型 → 成员 → 名字和头像）、好友资料（免打扰、置顶）
// 和 app.js 拼在同一个作用域里（yusho-ui/build.mjs 会查重名）

const GCOLORS = ['#3A58EE', '#0E7C86', '#7A5FD6', '#C2410C', '#15703C', '#B83232', '#A86400', '#475569']
/** 群头像：颜色 + 首字 / 成员拼图（前 4 个人的首字）/ 照片 */
function GroupAv({ g, size = 44 }) {
  useStore()
  const av = g?.avatar, st = { width: size, height: size }
  if (av?.kind === 'img' && av.sha) { const u = mediaUrl(av.sha); if (u) return h('span', { className: 'gav img', style: st, 'aria-hidden': true }, h('img', { src: u, alt: '' })) }
  if (av?.kind === 'color') return h('span', { className: 'gav', style: { ...st, background: GCOLORS[av.c] ?? GCOLORS[0] }, 'aria-hidden': true }, (g.count ?? g.members?.length ?? 2) <= 1 ? I('bot') : String(g.name ?? '群').replace(/^我的\s*/, '').slice(0, 1)) // 只有我和 Agent 的群：画个机器人
  const n = g?.count ?? g?.members?.length ?? 2
  if (n <= 1) return h('span', { className: 'gav agents', style: st, 'aria-hidden': true }, I('users')) // 群用多人图标；机器人是 Agent
  return h('span', { className: 'gav def', style: st, 'aria-hidden': true }, I('users-round'))
}
const Toggle = ({ label, sub, on, onChange, icon }) => h('label', { className: 'tog' }, icon ? h('span', { className: 'rowic' }, I(icon)) : null, h('span', { className: 'rowt' }, h('b', null, label), sub ? h('small', null, sub) : null), h('input', { type: 'checkbox', role: 'switch', checked: !!on, onChange: (e) => onChange(e.target.checked) }))

/** 选文件（任意类型），读成 base64；camera：直接拍照 */
function pickFile({ accept = '', camera = false } = {}) {
  return new Promise((ok, no) => {
    const inp = document.createElement('input'); inp.type = 'file'; if (accept) inp.accept = accept; if (camera) inp.capture = 'environment'
    inp.onchange = async () => {
      const file = inp.files?.[0]; if (!file) return ok(null)
      if (file.size > 20_000_000) return no(new Error('文件太大（超过 20 MB）'))
      try { const b = new Uint8Array(await file.arrayBuffer()); let s2 = ''; for (let i = 0; i < b.length; i += 0x8000) s2 += String.fromCharCode(...b.subarray(i, i + 0x8000)); ok({ name: file.name || 'file', type: file.type || 'application/octet-stream', size: file.size, data: btoa(s2) }) }
      catch (e) { no(new Error('这个文件读不了：' + e.message)) }
    }
    inp.click()
  })
}
const kb = (n) => (n == null ? '' : n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB')

// 草稿：离开对话再回来，没发出去的字还在；群资料里点“在这里叫”也是往草稿里放 @Agent
const DRAFT = {}
/** 聊天输入框 v2：左边“+”（照片 / 拍照 / 文件）、贴纸；输入 @ 弹出可以 @ 的人和 Agent */
function ChatComposer({ onSend, onImage, onFile, onMySticker, placeholder, label, stickers = true, mentionList, draftKey }) {
  const [voice, setVoice] = useState(false), [text, setText0] = useState(() => DRAFT[draftKey] ?? ''), [tray, setTray] = useState(false), [plus, setPlus] = useState(false), [packs, setPacks] = useState(packsCache), [sending, setSending] = useState(false)
  useEffect(() => { const f = (e) => { if (e.detail?.key === draftKey) setText((t) => (t && !/\s$/.test(t) ? t + ' ' : t) + e.detail.text) }; addEventListener('yu-insert', f); return () => removeEventListener('yu-insert', f) }, [draftKey])
  const box = useRef(null)
  const setText = (t) => { setText0(t); if (draftKey) DRAFT[draftKey] = t }
  const talk = useHoldTalk({ long: true, onText: (t) => setText0((cur) => { const n = (cur && !/\s$/.test(cur) ? cur + ' ' : cur) + t; if (draftKey) DRAFT[draftKey] = n; return n }) })
  useEffect(() => { if (draftKey && DRAFT[draftKey]) setTimeout(() => box.current?.focus(), 50) }, [])
  useStore()
  useEffect(() => { if (tray && !packs) api('GET', '/api/stickers').then((j) => { packsCache = j.packs; setPacks(j.packs) }).catch(() => setPacks([])) }, [tray])
  const send = async (t) => { t = (t ?? text).trim(); if (!t) return; if (t === text.trim()) setText(''); const ok = await onSend(t); if (ok === false) setText(t) }
  const attach = async (kind) => {
    setPlus(false)
    try {
      if (kind === 'photo' || kind === 'camera') { const p = kind === 'camera' ? await pickFile({ accept: 'image/*', camera: true }).then((f) => f && { b64: f.data, type: f.type || 'image/jpeg' }) : null; if (kind === 'camera') { if (!p) return; setSending(true); await onImage(p) } else { const ps = await pickImages(9); if (!ps.length) return; setSending(true); for (const x of ps) await onImage(x) } }
      else { const f = await pickFile(); if (!f) return; setSending(true); await onFile(f) }
    } catch (e) { alert(e.message) }
    setSending(false)
  }
  // @：输入框最后是“@”或“@几个字”时，列出匹配的人和 Agent
  const at = mentionList ? /(?:^|\s)@([^\s@]{0,12})$/.exec(text) : null
  const cands = at ? mentionList.filter((x) => !at[1] || x.label.toLowerCase().includes(at[1].toLowerCase())).slice(0, 8) : []
  const pick = (x) => { setText(text.slice(0, text.length - at[1].length) + x.label + ' '); box.current?.focus() }
  return h('div', { className: 'composerwrap' }, talk.overlay,
    cands.length ? h('div', { className: 'mentions', role: 'listbox', 'aria-label': '可以 @ 的人' },
      ['agent', 'person'].map((k) => { const xs = cands.filter((x) => x.kind === k); return xs.length ? h('div', { key: k }, h('p', { className: 'sec' }, k === 'agent' ? 'Agent' : '人'), xs.map((x) => h('button', { key: x.key, role: 'option', className: 'mrow', onClick: () => pick(x) }, x.kind === 'agent' ? (x.a ? h(GroupAgentAv, { a: x.a, size: 28 }) : h(AgentAv, { name: x.agent, size: 28 })) : h(Av, { name: x.label }), h('span', null, h('b', null, '@' + x.label), x.sub ? h('small', null, x.sub) : null)))) : null })) : null,
    plus ? h('div', { className: 'plusmenu', role: 'menu' },
      onImage ? h('button', { role: 'menuitem', onClick: () => attach('photo') }, h('span', { className: 'rowic' }, I('image')), '照片') : null,
      onImage ? h('button', { role: 'menuitem', onClick: () => attach('camera') }, h('span', { className: 'rowic' }, I('camera')), '拍照') : null,
      onFile ? h('button', { role: 'menuitem', onClick: () => attach('file') }, h('span', { className: 'rowic' }, I('file-text')), '文件') : null) : null,
    tray ? h(EmojiTray, { packs, onEmoji: (e) => { setText(text + e); box.current?.focus() }, onMine: (id) => { setTray(false); onMySticker?.(id) }, onSticker: (nm) => { setTray(false); send('[贴纸:' + nm + ']') } }) : null,
    IS_PC ? h('div', { className: 'composer pcc' }, // 电脑版（v6）：上面一大块写字，下面一排：表情、图片、文件、@、按住说话；右边发送
      h('textarea', { ref: box, value: text, rows: 2, placeholder: placeholder || '发消息', enterKeyHint: 'send', onFocus: () => { setTray(false); setPlus(false) }, onChange: (e) => setText(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send() } }, 'aria-label': label }),
      h('div', { className: 'pcc-bar' },
        stickers ? h('button', { className: 'ib' + (tray ? ' on' : ''), onClick: () => { setTray(!tray); setPlus(false) }, 'aria-label': '表情和贴纸', title: tr('表情和贴纸'), 'aria-expanded': tray }, I('smile')) : null,
        onImage ? h('button', { className: 'ib', disabled: sending, onClick: () => attach('photo'), 'aria-label': '发图片', title: tr('发图片') }, I('image')) : null,
        onFile ? h('button', { className: 'ib', disabled: sending, onClick: () => attach('file'), 'aria-label': '发文件', title: tr('发文件') }, I('file-text')) : null,
        mentionList ? h('button', { className: 'ib pcc-at', onClick: () => { setText(text + (text && !/\s$/.test(text) ? ' @' : '@')); box.current?.focus() }, 'aria-label': '@ 一个人或 Agent', title: tr('@ 一个人或 Agent') }, '@') : null,
        h('button', { className: 'ib', ...talk.handlers, 'aria-label': '按住说话', title: tr('按住说话') }, I('mic')),
        h('span', { className: 'pcc-sp' }),
        sending ? h('span', { className: 'pcc-tip' }, I('loader-circle'), '发送中') : h('span', { className: 'pcc-tip' }, 'Enter 发送，Shift + Enter 换行'),
        h('button', { className: 'btn pri s pcc-send', disabled: !text.trim(), onClick: () => send() }, I('send'), '发送')))
    : h('div', { className: 'composer v3' },
      // 左：语音 / 键盘切换。语音模式下中间是一整条“按住 说话”，说完的字放进输入框，看一眼再发
      // 长按输入框说话：说完的字放进输入框，看一眼再发（不再单独放麦克风按钮）
      h('textarea', { ref: box, value: text, rows: 1, placeholder: IS_PC ? (placeholder || '发消息') : placeholder ? placeholder + '（长按说话）' : '长按说话', ...(IS_PC ? {} : talk.handlers), // 电脑上按住鼠标是选字，不是说话
      enterKeyHint: 'send', onFocus: () => { setTray(false); setPlus(false) }, onChange: (e) => setText(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send() } }, 'aria-label': label }),
      stickers ? h('button', { className: 'ib tbtn' + (tray ? ' on' : ''), onClick: () => { setTray(!tray); setPlus(false); setVoice(false) }, 'aria-label': '表情和贴纸', 'aria-expanded': tray }, I('smile')) : null,
      // 右：没字时是“+”（照片、拍照、文件），有字时变成发送
      text.trim() ? h('button', { className: 'send', onClick: () => send(), 'aria-label': '发送' }, I('arrow-up'))
        : onImage || onFile ? h('button', { className: 'ib tbtn' + (plus ? ' on' : ''), disabled: sending, onClick: () => { setPlus(!plus); setTray(false) }, 'aria-label': sending ? '发送中' : '发照片、拍照、发文件', 'aria-expanded': plus }, I(sending ? 'loader-circle' : 'plus')) : null))
}

/** 分享来的小应用：一张卡片（图标、名字、介绍、要的权限、谁做的）；点“打开”先装成“试用”，权限由自己决定给不给 */
function AppCardMsg({ a, f, mine, who }) {
  // 电脑版不放小应用：只说一声是什么，在手机上打开
  if (IS_PC) return h('div', { className: 'filemsg' + (mine ? ' me' : '') }, h('span', { className: 'rowic' }, I('app-window')), h('span', { className: 'rowt' }, h('b', null, a.title), h('small', null, '小应用 · 在手机上打开')))
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const open = async () => { setBusy(true); setErr(''); try { const r = await api('POST', '/api/apps/install', { sha: f.sha, from: mine ? null : (a.by || who || null) }); window.__yuPush?.({ kind: 'app', id: r.id }) } catch (e) { setErr(e.message) } setBusy(false) }
  return h('div', { className: 'appcard' + (mine ? ' me' : '') },
    h('div', { className: 'achead' }, h('span', { className: 'acic', 'aria-hidden': true }, a.icon || I('app-window')), h('span', { className: 'actxt' }, h('b', null, a.title), h('small', null, '小应用' + (a.by ? ' · ' + a.by + ' 做的' : '')))),
    a.description ? h('p', { className: 'acdesc' }, a.description) : null,
    h('div', { className: 'acperms' }, a.permissions.length ? a.permissions.map((p) => h('span', { key: p, className: 'acperm' }, { ai: '问 AI', storage: '存数据', speak: '朗读', card: '副屏卡片' }[p] ?? p)) : h('span', { className: 'acperm none' }, '不要任何权限')),
    err ? h('small', { className: 'acerr' }, err) : null,
    h('button', { className: 'acbtn', disabled: busy, onClick: open }, busy ? '正在打开…' : mine ? '看看' : '打开试用'))
}
/** 收到 / 发出的文件：名字、大小；“存进我的文件”后助理也能读 */
function FileMsg({ f, mine }) {
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const save = async () => { setBusy(true); try { const r = await api('POST', '/api/social/file-save', { sha: f.sha, name: f.name }); setMsg('存好了：文件 › ' + r.path) } catch (e) { setMsg(e.message) } setBusy(false) }
  return h('div', { className: 'filemsg' + (mine ? ' me' : '') }, h('span', { className: 'rowic' }, I('file-text')), h('span', { className: 'rowt' }, h('b', null, f.name), h('small', null, kb(f.size) + (msg ? ' · ' + msg : ''))),
    msg ? null : h('button', { className: 'link', disabled: busy, onClick: save }, '存进我的文件'))
}
/** 一条消息 v2：图片、文件、贴纸、文字；Agent 的回答带它的头像和“谁的” */
/** 消息长按：复制、转发、给工作秘书看、撤回（群里）、删除（只删这部手机上的） */
function ChatMsg(p) {
  if (p.m?.recalled) return h('p', { className: 'sys' }, (p.mine ? '你' : (p.m.who || '有人')) + '撤回了一条消息')
  if (p.m?.sys) return h('p', { className: 'sys notice' }, p.m.text)
  const body = p.hold ? h(MsgHold, { ...p.hold, m: p.m, mine: p.mine }, h(ChatMsgInner, p)) : h(ChatMsgInner, p)
  return p.m?.failed ? [body, h('small', { key: 'f', className: 'msgfail' }, I('circle-alert'), '没发出去 · 长按重发')] : body
}
function MsgHold({ m, mine, kind, id, canRecall, onDone, children }) {
  const [open, setOpen] = useState(false), t = useRef(0), fired = useRef(false), y0 = useRef(0)
  const down = (e) => { fired.current = false; y0.current = e.clientY; clearTimeout(t.current); t.current = setTimeout(() => { fired.current = true; navigator.vibrate?.(12); setOpen(true) }, 450) }
  const up = () => clearTimeout(t.current)
  return h('div', { className: 'msghold' + (open ? ' held' : ''), onPointerDown: down, onPointerUp: up, onPointerLeave: up, onPointerCancel: up, onPointerMove: (e) => { if (Math.abs(e.clientY - y0.current) > 8) up() }, onContextMenu: (e) => { e.preventDefault(); setOpen(true) }, onClickCapture: (e) => { if (fired.current) { e.stopPropagation(); e.preventDefault(); fired.current = false } } },
    children, open ? h(MsgSheet, { m, mine, kind, id, canRecall, onClose: () => setOpen(false), onDone }) : null)
}
function MsgSheet({ m, mine, kind, id, canRecall, onClose, onDone }) {
  const [arm, setArm] = useState(false), [fwd, setFwd] = useState(false), [err, setErr] = useState(''), [ok, setOk] = useState(''), text = String(m.text ?? '')
  const plain = !!text && !m.img && !m.file
  const done = (msg) => { setOk(msg); setTimeout(() => { onClose(); onDone?.() }, 650) }
  const copy = async () => { try { await navigator.clipboard.writeText(text) } catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove() } done('复制好了') }
  const run = async (f, msg) => { setErr(''); try { await f(); done(msg) } catch (e) { setErr(e.message) } }
  const it = (icon, t, f, bad) => h('button', { className: 'actit' + (bad ? ' bad' : ''), onClick: f }, I(icon), t)
  if (fwd) return h(ForwardSheet, { text, onClose, onSent: (to) => done('转发给' + to + '了') })
  return onTop(h('div', { className: 'sheet msheet', role: 'dialog', 'aria-label': '这条消息' },
    h('div', { className: 'scrim', onClick: onClose }),
    h('div', { className: 'sheetbody' }, h('div', { className: 'grab' }),
      plain ? h('p', { className: 'msgquote' }, text.length > 120 ? text.slice(0, 120) + '…' : text) : null,
      ok ? h('p', { className: 'okmsg', role: 'status' }, I('check'), ok) : null, h(Err, { msg: err }),
      h('div', { className: 'actlist' },
        plain ? it('file-text', '复制', copy) : null,
        plain ? it('forward', '转发给好友或群', () => setFwd(true)) : null,
        plain ? it('bot', '给工作秘书看看', () => { DRAFT['a:work'] = '帮我看看这条消息：\n「' + text.slice(0, 1500) + '」\n'; onClose(); navPush?.({ kind: 'assistant', lane: 'work' }) }) : null,
        m.failed && plain && kind === 'group' ? it('refresh-cw', '重发', () => run(async () => { await api('POST', '/api/social/group-send', { gid: id, text, mentions: [] }); await api('POST', '/api/social/msg-delete', { kind, id, mid: m.id }) }, '重发了')) : null,
        canRecall ? it('rotate-ccw', '撤回（群里所有人那边都撤掉）', () => run(() => api('POST', '/api/social/group-recall', { gid: id, mid: m.id }), '撤回了')) : null,
        it('circle-x', arm ? '再点一次：只删掉我这里的' : '删除（只删这部手机上的）', () => (arm ? run(() => api('POST', '/api/social/msg-delete', { kind, id, mid: m.id ?? m.at }), '删掉了') : setArm(true)), true)))))
}
/** 转发文字给好友或群 */
function ForwardSheet({ text, onClose, onSent }) {
  const { net } = useStore(), S = net?.social, [busy, setBusy] = useState(null), [err, setErr] = useState('')
  const go = async (kind, id, name) => { setBusy(id); setErr(''); try { if (kind === 'group') await api('POST', '/api/social/group-send', { gid: id, text, mentions: [] }); else await api('POST', '/api/social/send', { pk: id, text }); poll(); onSent(name) } catch (e) { setErr(e.message); setBusy(null) } }
  return onTop(h('div', { className: 'sheet msheet', role: 'dialog', 'aria-label': '转发给谁' },
    h('div', { className: 'scrim', onClick: onClose }),
    h('div', { className: 'sheetbody' }, h('div', { className: 'grab' }), h('h3', null, '转发给谁'), h(Err, { msg: err }),
      h('div', { className: 'list sendlist' },
        (S?.groups ?? []).filter((g) => !g.blocked).map((g) => h(Row, { key: g.gid, av: h(GroupAv, { g }), title: g.name, sub: busy === g.gid ? '正在发…' : '群聊', onClick: () => !busy && go('group', g.gid, g.name) })),
        (S?.friends ?? []).filter((f) => !f.blocked).map((f) => h(Row, { key: f.pk, av: h(Av, { name: fname(f), sha: f.avatar }), title: fname(f), sub: busy === f.pk ? '正在发…' : '好友', onClick: () => !busy && go('friend', f.pk, fname(f)) }))))))
}
/** 文字里的链接能点（用系统浏览器打开） */
const URL_RE = /(https?:\/\/[^\s<>"'，。！？；、）】」]+)/g
function Linkify({ text }) {
  const parts = String(text ?? '').split(URL_RE)
  return parts.length === 1 ? text : parts.map((p, i) => (i % 2 ? h('a', { key: i, href: p, className: 'msglink', onClick: (e) => { e.preventDefault(); e.stopPropagation(); openUrl(p) } }, p) : p))
}
// 电脑版：谁发的（名字 +“我的 Agent · 这台电脑”）放在气泡上面一行，不塞进气泡里（v6 的样子）
function ChatMsgInner(p) {
  useStore()
  if (!IS_PC) return ChatMsgBody(p, false)
  const { m, mine, who, agentTag } = p
  const head = m.agent ? h('div', { className: 'pcwho' }, h('b', null, m.agent), agentTag ? h('span', { className: 'pctg' }, agentTag) : null) : who ? h('div', { className: 'pcwho' }, who) : null
  const el = ChatMsgBody(p, true)
  return head ? h(React.Fragment, null, head, el) : el
}
function ChatMsgBody({ m, mine, who, time = true }, pcMode) {
  const agentHead = pcMode ? null : m.agent ? h('small', { className: 'who agentwho' }, AGENT_NAME[agentKey(m.agent)] ? h(AgentAv, { name: m.agent, size: 18 }) : null, m.agent + (m.who && m.who !== '我' ? '（' + m.who + ' 的）' : mine ? '（我的）' : '')) : who ? h('small', { className: 'who' }, who) : null
  if (m.img && m.sticker) { const u = mediaUrl(m.img.sha); return h('div', { className: 'msgst' + (mine ? ' me' : '') }, agentHead, u ? h('img', { className: 'sticker', src: u, alt: '表情' }) : h('span', { className: 'sticker ph' }), time ? h('time', null, hm(m.at)) : null) }
  if (m.img) return h('div', { className: 'msgst' + (mine ? ' me' : '') }, agentHead, h(MediaImg, { img: m.img }), time ? h('time', null, hm(m.at)) : null)
  if (m.file && m.app) return h('div', { className: 'msgst' + (mine ? ' me' : '') }, agentHead, h(AppCardMsg, { a: m.app, f: m.file, mine, who }), time ? h('time', null, hm(m.at)) : null)
  if (m.file) return h('div', { className: 'msgst' + (mine ? ' me' : '') }, agentHead, h(FileMsg, { f: m.file, mine }), time ? h('time', null, hm(m.at)) : null)
  const st = STICKER.exec(m.text ?? '')
  if (st) { const k = st[1].trim(); return h('div', { className: 'msgst' + (mine ? ' me' : '') }, agentHead, stickerUrl(k) ? h('img', { className: 'sticker', src: STK[k], alt: '贴纸：' + k }) : h('span', { className: 'sticker ph' }), time ? h('time', null, hm(m.at)) : null) }
  return h('div', { className: 'bub' + (mine && !m.agent ? ' me' : '') + (m.agent ? ' agentbub' : '') }, agentHead, m.agent ? h(Md, { text: m.text }) : h(Linkify, { text: m.text }), time ? h('time', null, hm(m.at)) : null)
}
/** 一行消息：头像 + 消息。first = 这个人连着发的第一条（只有它带头像，后面的留出同样的空位对齐） */
function MsgRow({ av, mine, first, onAv, onAvHold, children }) {
  const t = useRef(0), held = useRef(false)
  const hold = onAvHold ? { onPointerDown: () => { held.current = false; clearTimeout(t.current); t.current = setTimeout(() => { held.current = true; navigator.vibrate?.(12); onAvHold() }, 450) }, onPointerUp: () => clearTimeout(t.current), onPointerLeave: () => clearTimeout(t.current), onContextMenu: (e) => { e.preventDefault(); onAvHold() } } : {}
  return h('div', { className: 'msgrow' + (mine ? ' me' : '') + (first ? '' : ' cont') },
    first ? (onAv ? h('button', { className: 'mav', ...hold, onClick: () => { if (held.current) { held.current = false; return } onAv() }, 'aria-label': onAvHold ? '看资料（按住 @ TA）' : '看资料' }, av) : h('span', { className: 'mav' }, av)) : h('span', { className: 'mav' }),
    h('div', { className: 'mcol' }, children))
}
const firstOfRun = (ms, i) => i === 0 || ms[i - 1].from !== ms[i].from || !!ms[i - 1].agent !== !!ms[i].agent || ms[i - 1].agent !== ms[i].agent || ms[i - 1].from === 'system' || (ms[i].at ?? 0) - (ms[i - 1].at ?? 0) > 10 * 60_000 || dayKey(ms[i].at ?? 0) !== dayKey(ms[i - 1].at ?? 0)
/** 日期分隔：今天 / 昨天 / 11月20日 周四 */
const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate() }
function dayLabel(t) {
  const d = new Date(t), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1)
  if (dayKey(t) === dayKey(now)) return '今天'; if (dayKey(t) === dayKey(y)) return '昨天'
  if (UI_LANG === 'en') return EN_DAY[d.getDay()] + ', ' + EN_MON[d.getMonth()] + ' ' + d.getDate() + (d.getFullYear() !== now.getFullYear() ? ', ' + d.getFullYear() : '')
  return (d.getFullYear() !== now.getFullYear() ? d.getFullYear() + '年' : '') + (d.getMonth() + 1) + '月' + d.getDate() + '日 周' + '日一二三四五六'[d.getDay()]
}
/** 把消息列表按天切开，每天前面插一条日期 */
function withDays(list, render) {
  const out = []; let last = null
  list.forEach((m, i) => { if (m.at) { const k = dayKey(m.at); if (k !== last) { out.push(h('p', { key: 'd' + k + i, className: 'daysep' }, h('span', null, dayLabel(m.at)))); last = k } } out.push(render(m, i)) })
  return out
}
const EncNote = ({ text }) => h('p', { className: 'encnote' }, I('lock'), text)

function FriendPage({ pk, pop, push }) {
  const { net } = useStore()
  const f = net?.social?.friends?.find((x) => x.pk === pk)
  const [msgs, setMsgs] = useState([]), [err, setErr] = useState('')
  const load = useCallback(async () => { try { setMsgs((await api('GET', '/api/social/chat?pk=' + pk)).messages) } catch {} }, [pk])
  useEffect(() => { load() }, [load, f?.last?.at])
  const [end, jump] = useFollow([msgs.length])
  const after = () => { load(); poll() }
  const send = async (t) => { setErr(''); if (isOffline()) return queueOut('/api/social/send', { pk, text: t }, 'f:' + pk); try { await api('POST', '/api/social/send', { pk, text: t }); after() } catch (e) { setErr(e.message); return false } }
  return h('div', { className: 'page' }, h(Top, { title: f ? h('span', { className: 'ttlmute' }, fname(f) + (f.presence?.mode === 'busy' ? ' · 忙碌' + (f.presence.text ? '：' + f.presence.text : '') : ''), f.muted ? I('bell-off') : null) : '好友', onBack: pop, right: f && push ? h('span', { className: 'topbtns' }, f.agent ? h('button', { className: 'ib', onClick: () => push({ kind: 'fagent', pk }), 'aria-label': '和 ' + fname(f) + ' 的 Agent 聊' }, I('bot')) : null, h('button', { className: 'ib', onClick: () => push({ kind: 'contact', pk }), 'aria-label': '好友资料' }, I('ellipsis'))) : null }),
    h('div', { className: 'body chat' },
      h(OfflineBar),
      h(EncNote, { text: '消息端到端加密，只有你们两个人看得到。' }),
      msgs.length ? withDays(msgs, (m, i) => { const mine = m.from === 'me', me = net?.social?.me ?? {}; return h(MsgRow, { key: i, mine, first: firstOfRun(msgs, i), av: mine ? h(MyAv) : h(Av, { name: f ? fname(f) : '?', sha: f?.avatar }), onAv: !mine && push ? () => push({ kind: 'contact', pk }) : null }, h(ChatMsg, { m, mine, time: lastOfRun(msgs, i), hold: { kind: 'friend', id: pk, onDone: load } })) }) : h(Hint, null, '还没有消息，打个招呼吧。'),
      h(Pending, { where: 'f:' + pk }),
      h(Err, { msg: err }), h('div', { ref: end }), jump),
    h(ChatComposer, { draftKey: 'f:' + pk, onSend: send, placeholder: '发消息', label: '发给好友的消息',
      onImage: async (p) => { setErr(''); try { await api('POST', '/api/social/send-image', { pk, image: p.b64, imageType: p.type }); after() } catch (e) { setErr(e.message) } },
      onFile: async (x) => { setErr(''); try { await api('POST', '/api/social/send-file', { pk, data: x.data, name: x.name, type: x.type }); after() } catch (e) { setErr(e.message) } },
      onMySticker: async (id) => { setErr(''); try { await api('POST', '/api/social/send-image', { pk, mySticker: id }); after() } catch (e) { setErr(e.message) } } }))
}

function GroupPage({ gid, pop, push, tail }) { // tail：电脑版在消息最后插的东西（群里叫 Agent 等你批的卡）
  const { net } = useStore(), g0 = (net?.social?.groups ?? []).find((x) => x.gid === gid)
  const [d, setD] = useState(null), [err, setErr] = useState('')
  const load = useCallback(async () => { try { setD(await api('GET', '/api/social/group?gid=' + gid)) } catch (e) { setErr(e.message) } }, [gid])
  useEffect(() => { load() }, [load, g0?.last?.at])
  const busy = (d?.group?.agents ?? []).filter((a) => a.busy)
  useEffect(() => { if (!busy.length) return; const t = setInterval(load, 2500); return () => clearInterval(t) }, [busy.length]) // 有 Agent 在做：勤快点刷新
  const [end, jump] = useFollow([d?.messages?.length, busy.length])
  const after = () => { load(); poll() }
  const ms = d?.group?.members ?? [], ags = d?.group?.agents ?? []
  const mentionList = [...ags.map((a) => ({ key: a.key, kind: 'agent', agent: a.agent, a, label: a.name, sub: (a.mine ? '我的' : a.byName + ' 的') + (a.computer ? ' · ' + a.computer : '') })), ...ms.filter((m) => !m.me).map((m) => ({ key: m.pk, kind: 'person', pk: m.pk, label: m.name }))]
  const mentionsOf = (t) => ms.filter((m) => !m.me && t.includes('@' + m.name)).map((m) => m.pk)
  const send = async (t) => { setErr(''); const body = { gid, text: t, mentions: mentionsOf(t) }; if (isOffline()) return queueOut('/api/social/group-send', body, 'g:' + gid); try { await api('POST', '/api/social/group-send', body); after() } catch (e) { setErr(e.message); return false } }
  const g = d?.group ?? g0
  // 电脑版：Agent 消息上标“我的 Agent · 这台电脑”/“阿青的 Agent · 她的电脑名”
  const pcAgentTag = (m) => { if (!IS_PC || !m.agent) return null; const a = ags.find((x) => x.name === m.agent && (m.mine ? x.mine : x.by === m.from)) ?? ags.find((x) => x.name === m.agent); if (!a) return null; const where = a.phone ? '手机' : a.to && a.to === net?.pcLogin?.deviceId ? '这台电脑' : a.computer; return (a.mine ? '我的 Agent' : (a.byName || m.who || '') + ' 的 Agent') + (where ? ' · ' + where : '') }
  const onlyAgents = d && ms.length === 1 && ags.length
  return h('div', { className: 'page' }, h(Top, { title: h('span', { className: 'ttlmute' }, (g?.name ?? '群聊') + (d ? '（' + (ms.length + ags.length) + '）' : ''), g?.muted ? I('bell-off') : null), onBack: pop, right: h('button', { className: 'ib', onClick: () => push({ kind: 'groupinfo', gid }), 'aria-label': '群资料' }, I('ellipsis')) }),
    h('div', { className: 'body chat' },
      h(OfflineBar),
      g?.notice?.text ? h('button', { className: 'noticebar', onClick: () => push({ kind: 'groupinfo', gid }) }, I('bell'), h('span', null, h('b', null, '群公告 '), g.notice.text)) : null,
      h(EncNote, { text: onlyAgents ? '这是你和你电脑上的 Agent 的群。@ 谁就交给谁做；它的回答里 @ 别的 Agent，就接力给它。' : '群消息端到端加密，只有群成员看得到。' + (ags.length ? '@ 群里的 Agent 就会干活，由带它进来的人的电脑去做。' : '') }),
      !d ? h(Hint, null, err || '读取中…') : withDays(d.messages, (m, i) => { if (m.from === 'system') return h('p', { key: i, className: 'sys' }, m.text); if (m.recalled) return h('p', { key: i, className: 'sys' }, (m.mine ? '你' : m.who || '有人') + '撤回了一条消息'); if (m.sys) return h('p', { key: i, className: 'sys notice' }, m.text); const first = firstOfRun(d.messages, i), mine = m.mine && !m.agent, mem = ms.find((x) => x.pk === m.from)
        return h(MsgRow, { key: i, mine, first, onAvHold: !m.mine && !m.agent && m.who ? () => window.dispatchEvent(new CustomEvent('yu-insert', { detail: { key: 'g:' + gid, text: '@' + m.who + ' ' } })) : null, av: m.agent ? h(GroupAgentAv, { a: groupMsgAgent(ags, m) }) : m.mine ? h(MyAv) : h(Av, { name: m.who, sha: m.av }), onAv: !m.mine && !m.agent && mem?.friend ? () => push({ kind: 'contact', pk: m.from }) : null }, h(ChatMsg, { m, mine: m.mine, agentTag: pcAgentTag(m), who: m.mine || !first ? null : m.who, time: lastOfRun(d.messages, i), hold: { kind: 'group', id: gid, canRecall: !!m.id && ((m.mine && Date.now() - m.at < 24 * 3600_000) || d.group.role === 'owner' || d.group.role === 'admin'), onDone: load } })) }),
      busy.map((a) => h('div', { key: a.key, className: 'bub doing' }, h(GroupAgentAv, { a, size: 20 }), h('span', { className: 'typing' }, h('span', null), h('span', null), h('span', null)), h('small', null, a.phone ? a.name + ' 在想…' : a.name + ' 在你的电脑上做…'))),
      tail ?? null,
      h(Pending, { where: 'g:' + gid }),
      h(Err, { msg: err }), h('div', { ref: end }), jump),
    d?.group?.silencedMe ? h('div', { className: 'mutedbar', role: 'status' }, I('mic-off'), '你被群主或管理员禁言了，暂时不能发言。') : h(ChatComposer, { draftKey: 'g:' + gid, onSend: send, mentionList, placeholder: ags.length ? '@ Agent 让它干活' : '发消息', label: '群消息',
      onImage: async (p) => { setErr(''); try { await api('POST', '/api/social/group-send', { gid, image: p.b64, imageType: p.type }); after() } catch (e) { setErr(e.message) } },
      onFile: async (x) => { setErr(''); try { await api('POST', '/api/social/group-send', { gid, file: x }); after() } catch (e) { setErr(e.message) } },
      onMySticker: async (id) => { setErr(''); try { await api('POST', '/api/social/group-send', { gid, mySticker: id }); after() } catch (e) { setErr(e.message) } } }))
}

/** 我能带进群的 Agent：手机上的助理、工作秘书，加上连着的电脑上的 */
function myAgents(net, comp) {
  const me = net?.pk
  return [...(me ? [{ to: me, agent: 'life', name: comp?.persona?.name ?? '助理', computer: '手机', phone: true }, { to: me, agent: 'work', name: workName(), computer: '手机', phone: true }] : []),
    ...(net?.members ?? []).flatMap((m) => m.agents.map((a) => ({ to: m.pk, agent: a, name: { codex: 'Codex', claude: 'Claude', dsh: 'DSH' }[a] ?? a, computer: m.name })))]
}
/** 群里 Agent 的头像：我的助理用她现在的形象，工作秘书用它的头像；别人的手机助理用名字的字；电脑上的用 Agent 图标 */
/** 群消息是哪个 Agent 发的：先按名字和主人找；我的工作秘书改过名、或者群记录里没有它时，按“我的工作秘书”画，不画成名字首字 */
function groupMsgAgent(ags, m) {
  const ag = ags.find((x) => x.name === m.agent && (m.mine ? x.mine : x.by === m.from)) ?? ags.find((x) => x.name === m.agent)
  if (ag) return m.mine ? { ...ag, mine: true } : ag
  const myPhone = ags.filter((x) => x.mine && x.phone)
  if (m.mine && m.agent === workName()) return { agent: 'work', phone: true, mine: true, name: m.agent }
  if (m.mine && myPhone.length === 1) return { ...myPhone[0], name: m.agent } // 群里只有我一个手机上的 Agent：就是它（改过名）
  return { agent: m.agent, name: m.agent }
}
function GroupAgentAv({ a, size = 40 }) {
  const comp = useCompanion()
  if (!a) return h(Av, { name: '?' })
  if (!a.phone) return h(AgentAv, { name: a.agent, size })
  if (!a.mine) return h(Av, { name: a.name })
  if (a.agent === 'work') return h(Av, { kind: 'sho' })
  const u = customAvatar(comp?.hasAvatar) ?? shoImg('avatar')
  return h('span', { className: 'av img', 'aria-hidden': true }, u ? h('img', { src: u, alt: '' }) : String(a.name).slice(0, 1))
}
const POLS = [['me', '只有我'], ['ask', '别人叫要我批'], ['members', '群里都能叫']]
const polText = (a, pub) => { const p = a.policy ?? (a.phone ? 'members' : 'ask'); return !a.phone && pub && p === 'members' ? '别人叫要我批（公开的群）' : (POLS.find(([k]) => k === p) ?? POLS[1])[1] }
/** 群资料 */
/** 群公告：编辑、发布、撤掉 */
function NoticeCard({ g, onSave }) {
  const [t, setT] = useState(g.notice?.text ?? ''), [busy, setBusy] = useState(false)
  const save = async (v) => { setBusy(true); await onSave(v); setBusy(false) }
  return h(Card, { title: '群公告' },
    h('textarea', { className: 'in', rows: 3, maxLength: 1000, value: t, placeholder: '写给全群的话：群规、活动、通知…', onChange: (e) => setT(e.target.value) }),
    h('div', { className: 'row2' }, g.notice?.text ? h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: () => { setT(''); save('') } }, '撤掉公告') : null, h(Btn, { small: true, disabled: busy || !t.trim() || t.trim() === g.notice?.text, onClick: () => save(t.trim()) }, g.notice?.text ? '更新公告' : '发布公告')),
    g.notice?.text ? h('small', { className: 'mmhint' }, '上次发布：' + ago(g.notice.at)) : h('small', { className: 'mmhint' }, '发布后群里每个人都会收到提醒，聊天页顶上一直显示。'))
}
function GroupInfoPage({ gid, pop, push }) {
  const { net } = useStore(), comp = useCompanion(), [menu, setMenu] = useState(null), [d, setD] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState('')
  const [adding, setAdding] = useState(false), [sel, setSel] = useState([]), [arm, setArm] = useState(false), [edit, setEdit] = useState(null)
  const load = () => api('GET', '/api/social/group?gid=' + gid).then((x) => { setD(x); return x }).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [gid])
  if (!d) return h('div', { className: 'page' }, h(Top, { title: '群资料', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, err || '读取中…')))
  const g = d.group, mine = myAgents(net, comp), mgr = g.role === 'owner' || g.role === 'admin'
  const inGroup = (x) => g.agents.some((a) => a.mine && a.to === x.to && a.agent === x.agent)
  const act = async (fn, ok) => { setErr(''); setMsg(''); try { await fn(); await load(); poll(); if (ok) setMsg(ok) } catch (e) { setErr(e.message) } }
  const info = (b, ok) => act(() => api('POST', '/api/social/group-info', { gid, ...b }), ok)
  const flags = (b) => act(() => api('POST', '/api/social/flags', { kind: 'group', id: gid, ...b }))
  const toggleAgent = (x) => act(() => api('POST', '/api/social/group-agents', { gid, agents: inGroup(x) ? g.agents.filter((a) => a.mine && !(a.to === x.to && a.agent === x.agent)) : [...g.agents.filter((a) => a.mine), x] }))
  const setPolicy = (a, policy) => act(() => api('POST', '/api/social/group-agents', { gid, agents: g.agents.filter((x) => x.mine).map((x) => (x.key === a.key ? { ...x, policy } : x)) }), a.name + '：' + (POLS.find(([k]) => k === policy) ?? [])[1])
  const member = (what, m, on) => act(() => api('POST', '/api/social/group-member', { gid, pk: m.pk, what, on }), what === 'kick' ? '已经把 ' + m.name + ' 移出了群' : on ? '已禁言 ' + m.name : '已解除 ' + m.name + ' 的禁言')
  const admin = (m, on) => act(() => api('POST', '/api/social/group-admin', { gid, pk: m.pk, on }), on ? m.name + ' 成了管理员' : '取消了 ' + m.name + ' 的管理员')
  // 点一个成员：我能管他（群主管所有人；管理员管普通成员）就弹管理浮窗，不然打开好友资料
  const canManage = (m) => !m.me && !m.owner && (g.role === 'owner' || (g.role === 'admin' && !m.admin))
  const memberMenu = (m) => [m.friend ? ['看资料', () => push({ kind: 'contact', pk: m.pk })] : null, g.role === 'owner' ? [m.admin ? '取消管理员' : '设为管理员', () => admin(m, !m.admin)] : null, [m.silenced ? '解除禁言' : '禁言', () => member('mute', m, !m.silenced)], ['移出群', () => member('kick', m), true, '确认移出 ' + m.name]]
  const tapMember = (e, m) => { if (canManage(m)) { lpAnchor = { x: e.clientX, y: e.clientY, el: e.currentTarget.closest('.lp') ?? e.currentTarget, at: Date.now() }; setMenu(m) } else if (!m.me && m.friend) push({ kind: 'contact', pk: m.pk }) }
  const can = (net?.social?.friends ?? []).filter((f) => !g.members.some((m) => m.pk === f.pk))
  const add = () => act(async () => { await api('POST', '/api/social/group-add', { gid, pks: sel }); setAdding(false); setSel([]) })
  const leave = async () => { if (!arm) return setArm(true); try { await api('POST', '/api/social/group-leave', { gid }); poll(); pop(); pop() } catch (e) { setErr(e.message) } }
  const callHere = (a) => { DRAFT['g:' + gid] = '@' + a.name + ' '; pop() }
  const people = g.members, others = people.filter((m) => !m.me)
  const leaveWhat = [g.circle ? '退出兴趣圈后，要重新申请才能回来。' : '', g.owner && others.length ? '你是群主，退出后群主转给 ' + others[0].name + '。' : '', g.agents.some((a) => a.mine) ? '你带进来的 Agent（' + g.agents.filter((a) => a.mine).map((a) => a.name).join('、') + '）会一起离开。' : '', '聊天记录留在你手机上。'].filter(Boolean).join('')
  return h('div', { className: 'page' }, h(Top, { title: g.circle ? '兴趣圈资料' : '群资料', onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'hero' }, h(GroupAv, { g: { ...g, faces: people.map((m) => m.name), count: people.length }, size: 72 }), h('b', null, g.name), h('small', null, (people.length + g.agents.length) + (UI_LANG === 'en' ? ' members' + (g.agents.length ? ' (' + g.agents.length + ' agents)' : '') + ' · Owner: ' + (g.owner ? 'you' : g.ownerName) : ' 个成员' + (g.agents.length ? '（含 ' + g.agents.length + ' 个 Agent）' : '') + ' · 群主 ' + (g.owner ? '是你' : g.ownerName)) + (g.role === 'admin' ? ' · 你是管理员' : '')),
        g.number ? h('button', { className: 'gnochip', onClick: async () => { if (await copyText(g.number)) setMsg('群号复制好了：' + g.number) }, 'aria-label': '复制群号 ' + g.number }, (g.circle ? '圈号 ' : '群号 ') + g.number, h('span', { className: 'gnocp' }, '复制')) : null),
      g.owner ? h(Card, { title: '群头像' }, h('div', { className: 'swatches' },
        h('button', { className: 'sw collage' + (!g.avatar || g.avatar.kind === 'collage' ? ' on' : ''), onClick: () => info({ avatar: { kind: 'collage' } }), 'aria-label': '成员拼图' }, h(GroupAv, { g: { faces: people.map((m) => m.name), count: people.length }, size: 36 })),
        GCOLORS.map((c, i) => h('button', { key: c, className: 'sw' + (g.avatar?.kind === 'color' && g.avatar.c === i ? ' on' : ''), style: { background: c }, onClick: () => info({ avatar: { kind: 'color', c: i } }), 'aria-label': '颜色 ' + (i + 1) })),
        h('button', { className: 'sw photo', onClick: async () => { try { const p = await pickImage(); if (p) info({ avatar: { kind: 'img', data: p.b64, type: p.type } }, '换好了') } catch (e) { setErr(e.message) } }, 'aria-label': '从相册选' }, I('image')))) : null,
      h(Card, { title: '群名和简介' },
        edit ? [h('input', { key: 'n', className: 'in', value: edit.name, maxLength: 32, onChange: (e) => setEdit({ ...edit, name: e.target.value }), 'aria-label': '群名' }), h('textarea', { key: 'i', className: 'in', rows: 3, value: edit.intro, maxLength: 200, placeholder: '群简介：这个群是干什么的', onChange: (e) => setEdit({ ...edit, intro: e.target.value }), 'aria-label': '群简介' }),
          h('div', { key: 'b', className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => setEdit(null) }, '取消'), h(Btn, { onClick: () => { info({ name: edit.name, intro: edit.intro }, '改好了'); setEdit(null) } }, '保存'))]
          : [h('p', { key: 'i', className: 'pre' }, g.intro || '还没有简介'), g.owner ? h(Btn, { key: 'e', kind: 'link', onClick: () => setEdit({ name: g.name, intro: g.intro }) }, '改群名和简介') : h(Hint, { key: 'h' }, '只有群主能改。')]),
      g.circle ? h(Card, { title: '兴趣圈' },
        h(Hint, null, g.circle.category + ' · ' + (g.circle.open ? '谁搜到都能直接加入' : '要圈主同意才能加入')),
        g.owner ? [h(Toggle, { key: 'o', label: '直接加入', sub: '关掉后，想进的人要等你同意', on: g.circle.open, onChange: (v) => info({ circle: { open: v } }) }),
          (g.joinReqs ?? []).length ? h('p', { key: 'rl', className: 'sec' }, '入圈申请（' + g.joinReqs.length + '）') : null,
          (g.joinReqs ?? []).map((r) => h('div', { key: r.pk, className: 'memrow' }, h('span', null, (r.name || '鱼Sho号 ' + (r.number ?? '')) + (r.note ? '：' + r.note : ''), h('small', null, ago(r.at))),
            h('button', { className: 'link', onClick: () => act(() => api('POST', '/api/social/circle-answer', { gid, pk: r.pk, ok: false })) }, '不同意'),
            h('button', { className: 'link', onClick: () => act(() => api('POST', '/api/social/circle-answer', { gid, pk: r.pk, ok: true }), '已同意') }, '同意')))] : null) : null,
      g.owner ? h(Card, { title: (g.circle ? '谁能找到这个圈' : '谁能找到这个群') }, h(VisPick, { vis: visOfG(g), circle: !!g.circle, onPick: (v) => info({ vis: v }, VIS_DONE[v]) }),
        visOfG(g) !== 'private' && g.agents.some((a) => a.mine && !a.phone) ? h(Hint, null, '公开的群里有陌生人：你电脑上的 Agent 被别人叫时，一律先问你。') : null,
        // 分类：普通群也能选（兴趣圈的分类在建圈时选、圈资料里改）；在“发现”里按分类找得到
        !g.circle ? [h('p', { key: 'cl', className: 'sec' }, '分类'), h('div', { key: 'cc', className: 'chips' }, [null, ...(g.categories ?? [])].map((c) => h('button', { key: String(c), className: 'chip', 'aria-pressed': (g.category ?? null) === c, onClick: () => info({ category: c }, '分类：' + (c ?? '不分类')) }, c ?? '不分类')))] : null) : null,
      // 群公告：群主、管理员发；发了以后群里置顶一条横条，每个人都会收到提醒
      h('div', { key: 'qr', className: 'list' }, h(Row, { icon: 'qr-code', title: (g.circle ? '圈' : '群') + '二维码', sub: (g.number ? (g.circle ? '圈号 ' : '群号 ') + g.number + ' · ' : '') + '别人扫了申请加入' + (g.circle && g.circle.open ? '（公开的圈直接进）' : '，' + (g.circle ? '圈主' : '群主') + '同意了才进'), onClick: () => push({ kind: 'groupqr', gid }) })),
      // 群里我的工作秘书：只在被 @ 时说话，还是主动看群消息（必要时回复；它是管理员助手时也会管）。只管自己带进群的秘书，谁都能设
      g.agents.some((a) => a.mine && a.phone && a.agent === 'work') ? h(Card, { key: 'amode', title: workName() + '在群里怎么说话' },
        h('div', { className: 'mseg', role: 'radiogroup', 'aria-label': workName() + '在群里怎么说话' }, [['mention', '被 @ 时才说'], ['active', '主动看消息']].map(([v, t]) => h('button', { key: v, role: 'radio', 'aria-checked': (g.agentMgr?.mode ?? 'mention') === v, className: (g.agentMgr?.mode ?? 'mention') === v ? 'on' : '', onClick: () => act(() => api('POST', '/api/social/group-agentmgr', { gid, mode: v }), v === 'active' ? '它会主动看群消息了' : '只在被 @ 时说话') }, t))),
        h(Hint, null, (g.agentMgr?.mode ?? 'mention') === 'active' ? '它会看群里的新消息（每个群最多 2 分钟看一次），有需要才回复；值得记的会记在这个群的小本子里。会多用一些模型额度。' : '只有群里有人 @ 它时才回答。')) : null,
      mgr ? h(Card, { key: 'am', title: UI_LANG === 'en' ? tr(workName()) + ' helps manage the group' : workName() + '帮忙管群' }, h(Toggle, { label: UI_LANG === 'en' ? 'Let ' + tr(workName()) + ' manage the group' : '让' + workName() + '管群', sub: '你或管理员在群里 @ 它，就能让它撤回某条消息、发公告。它不会自己决定撤回谁', on: !!g.agentMgr?.on, onChange: (v) => act(() => api('POST', '/api/social/group-agentmgr', { gid, on: v, auto: false }), v ? '开了：在群里 @ ' + workName() + ' 说要做什么' : '关了') }),
        g.agentMgr?.on ? h(Toggle, { label: '自动巡查', sub: '每条新消息它都看一眼，明显是广告、辱骂、色情、诈骗、刷屏就撤回并在群里说一声。会多用一些模型额度；拿不准的不撤', on: !!g.agentMgr?.auto, onChange: (v) => act(() => api('POST', '/api/social/group-agentmgr', { gid, on: true, auto: v }), v ? '自动巡查开了' : '自动巡查关了') }) : null,
        g.agentMgr?.on && !g.agents.some((a) => a.mine && a.phone && a.agent === 'work') ? h(Hint, null, '还要把' + workName() + '带进群（上面“群里的 Agent”）才能 @ 它。') : null) : null,
      mgr ? h(NoticeCard, { key: 'nt', g, onSave: (t) => act(() => api('POST', '/api/social/group-notice', { gid, text: t }), t ? '公告发出去了' : '公告撤掉了') }) : g.notice?.text ? h(Card, { key: 'nt', title: '群公告' }, h('p', { className: 'noticefull' }, g.notice.text), h('small', { className: 'mmhint' }, ago(g.notice.at))) : null,
      !g.circle && g.owner && (g.joinReqs ?? []).length ? h(Card, { title: '加群申请（' + g.joinReqs.length + '）' }, g.joinReqs.map((r) => h('div', { key: r.pk, className: 'memrow' }, h('span', null, (r.name || '鱼Sho号 ' + (r.number ?? '')) + (r.note ? '：' + r.note : ''), h('small', null, ago(r.at))),
        h('button', { className: 'link', onClick: () => act(() => api('POST', '/api/social/circle-answer', { gid, pk: r.pk, ok: false })) }, '不同意'),
        h('button', { className: 'link', onClick: () => act(() => api('POST', '/api/social/circle-answer', { gid, pk: r.pk, ok: true }), '已同意') }, '同意')))) : null,
      h(Card, { title: g.circle ? '我在本圈的昵称' : '我在本群的昵称' }, h(Hint, null, '群里的人会看到这个名字（他们给你的备注优先）。'), h(NickEdit, { value: g.myNick, onSave: (v) => act(() => api('POST', '/api/social/group-nick', { gid, nick: v }), '改好了') })),
      h('div', { className: 'list' }, h(Toggle, { icon: 'bell-off', label: '消息免打扰', sub: '收消息但不弹通知；有人 @ 你还是会提醒', on: g.muted, onChange: (v) => flags({ muted: v }) }), h(Toggle, { icon: 'pin', label: '置顶', sub: '在会话列表里排最上面', on: g.pinned, onChange: (v) => flags({ pinned: v }) })),
      h('p', { className: 'sec' }, '人（' + people.length + '）' + (mgr ? ' · 点成员可以设管理员、禁言、移出' : '')),
      h('div', { className: 'list' }, people.map((m) => h(LP, { key: m.pk, onLong: () => { if (canManage(m)) setMenu(m) } }, h(Row, { av: h(Av, { name: m.name, sha: m.avatar }), title: h('span', { className: 'rtitle' }, m.name + (m.me ? '（我）' : ''), m.owner ? h('i', { className: 'role owner' }, '群主') : m.admin ? h('i', { className: 'role' }, '管理员') : null, m.silenced ? h('i', { className: 'role muted' }, '禁言中') : null), sub: m.me ? (m.silenced ? '你被禁言了' : '') : m.friend ? '好友' : '不是好友', onClick: !m.me && (m.friend || canManage(m)) ? (e) => tapMember(e, m) : undefined })))),
      menu ? h(ActionSheet, { title: menu.name, items: memberMenu(menu), onClose: () => setMenu(null) }) : null,
      mgr && can.length ? (adding ? h(Card, { title: '拉好友进群' }, can.map((f) => h('label', { key: f.pk, className: 'opt' + (sel.includes(f.pk) ? ' on' : '') }, h('input', { type: 'checkbox', checked: sel.includes(f.pk), onChange: () => setSel(sel.includes(f.pk) ? sel.filter((x) => x !== f.pk) : [...sel, f.pk]) }), h('span', null, fname(f)))), h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => setAdding(false) }, '取消'), h(Btn, { disabled: !sel.length, onClick: add }, '拉进群'))) : h(Btn, { kind: 'link', onClick: () => setAdding(true) }, '拉好友进群')) : null,
      h('p', { className: 'sec' }, 'Agent（' + g.agents.length + '）'),
      g.agents.length ? h('div', { className: 'list' }, g.agents.map((a) => h('div', { key: a.key, className: 'agrow' }, h(Row, { av: h(GroupAgentAv, { a, size: 44 }), title: a.name, sub: (a.mine ? '我的' : a.byName + ' 的') + (a.computer ? ' · ' + a.computer : '') + (a.busy ? ' · 在做' : '') + (a.mine ? ' · ' + polText(a, g.searchable) : ''), right: h('button', { className: 'link', onClick: () => callHere(a) }, '在这里叫') }),
        a.mine ? h('div', { className: 'polseg', role: 'group', 'aria-label': '谁能叫 ' + a.name }, POLS.map(([k, t]) => { const off = !a.phone && visOfG(g) !== 'private' && k === 'members'; return h('button', { key: k, 'aria-pressed': (a.policy ?? (a.phone ? 'members' : 'ask')) === k, disabled: off, title: off ? '公开的群里不能让陌生人直接叫电脑上的 Agent' : undefined, onClick: () => setPolicy(a, k) }, t) })) : null))) : h(Hint, null, '群里还没有 Agent。'),
      mine.length ? h(Card, { title: '带上我的 Agent' }, h(Hint, null, '群里的人 @ 它就会回答，回答发进群里。助理、工作秘书在群里只看得到群聊，碰不到你的记忆、文件和任务；电脑上的 Agent 被别人叫时默认要你先批。回答发出前会遮住像密码、密钥的内容。'), mine.map((x) => h(Toggle, { key: x.to + x.agent, label: x.name, sub: x.phone ? '这部手机 · ' + (x.agent === 'life' ? '助理' : '工作秘书') : x.computer, on: inGroup(x), onChange: () => toggleAgent(x) }))) : null,
      msg ? h(Hint, null, msg) : null, h(Err, { msg: err }),
      h(ClearChatBtn, { note: '只清掉你这部手机上的群聊记录，群里其他人不受影响。', onClear: () => api('POST', '/api/social/clear-chat', { kind: 'group', id: gid }) }),
      arm ? h(Card, { need: true }, h(Hint, null, leaveWhat), h('div', { className: 'row2' }, h(Btn, { kind: 'sec', onClick: () => setArm(false) }, '不退了'), h(Btn, { onClick: leave }, '退出群聊'))) : h(Btn, { kind: 'link', onClick: leave }, '退出群聊')))
}
function NickEdit({ value, onSave }) {
  const [v, setV] = useState(value ?? '')
  return h('div', { className: 'nick' }, h('input', { className: 'in', value: v, maxLength: 20, placeholder: '不填就用你的昵称', onChange: (e) => setV(e.target.value), 'aria-label': '群昵称' }), h(Btn, { kind: 'sec', small: true, disabled: v === (value ?? ''), onClick: () => onSave(v) }, '保存'))
}

/** 建群：三步。① 什么群（和好友 / 只有我和我的 Agent）② 选人、带上我的 Agent ③ 群名和头像 */
function NewGroupPage({ pop, push }) {
  const { net } = useStore(), fr = net?.social?.friends ?? [], comp = useCompanion()
  const mine = myAgents(net, comp), [vis0, setVis] = useState(null)
  const [cat, setCat] = useState('学习'), [open, setOpen] = useState(true)
  const [step, setStep] = useState(1), [type, setType] = useState(fr.length ? 'friends' : 'agents'), [sel, setSel] = useState([]), [ags, setAgs] = useState([]), [name, setName] = useState(''), [intro, setIntro] = useState(''), [av, setAv] = useState({ kind: 'collage' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const has = (x) => ags.some((a) => a.to === x.to && a.agent === x.agent)
  const flip = (x) => setAgs(has(x) ? ags.filter((a) => !(a.to === x.to && a.agent === x.agent)) : [...ags, x])
  const ok2 = type === 'agents' ? ags.length > 0 : type === 'circle' ? true : sel.length > 0
  const create = async () => { setBusy(true); setErr(''); try { const j = await api('POST', '/api/social/group-create', { name, intro, pks: type === 'agents' ? [] : sel, agents: ags, avatar: av, vis: vis0 ?? (type === 'circle' ? 'public' : 'private'), searchable: (vis0 ?? (type === 'circle' ? 'public' : 'private')) === 'public', ...(type === 'circle' ? { circle: { category: cat, open } } : {}) }); poll(); pop(); push({ kind: 'group', gid: j.gid }) } catch (e) { setErr(e.message) } setBusy(false) }
  const faces = ['我', ...fr.filter((f) => sel.includes(f.pk)).map(fname)]
  const steps = h('ol', { className: 'steps3', 'aria-label': '第 ' + step + ' 步，共 3 步' }, ['什么群', '谁在群里', '名字和头像'].map((t, i) => h('li', { key: t, className: i + 1 === step ? 'on' : i + 1 < step ? 'done' : '' }, t)))
  return h('div', { className: 'page' }, h(Top, { title: '发起群聊', onBack: step > 1 ? () => setStep(step - 1) : pop }),
    h('div', { className: 'body' }, steps,
      step === 1 ? [
        h('button', { key: 'f', className: 'pick' + (type === 'friends' ? ' on' : ''), 'aria-pressed': type === 'friends', onClick: () => setType('friends') }, h('span', { className: 'rowic' }, I('users-round')), h('span', { className: 'rowt' }, h('b', null, '和好友的群'), h('small', null, fr.length ? '拉一个或几个好友，也可以带上你的 Agent' : '你还没有好友，先去加好友'))),
        h('button', { key: 'a', className: 'pick' + (type === 'agents' ? ' on' : ''), 'aria-pressed': type === 'agents', onClick: () => setType('agents') }, h('span', { className: 'rowic' }, I('bot')), h('span', { className: 'rowt' }, h('b', null, '我的 Agent 群'), h('small', null, mine.length ? '只有你和你电脑上的 Agent：@ 谁谁做，它们之间能接力' : '先接入电脑上的 Agent'))),
        h('button', { key: 'c', className: 'pick' + (type === 'circle' ? ' on' : ''), 'aria-pressed': type === 'circle', onClick: () => setType('circle') }, h('span', { className: 'rowic' }, I('compass')), h('span', { className: 'rowt' }, h('b', null, '兴趣圈'), h('small', null, '公开能搜到，同好自己来加入（直接加入或要你同意）；聊天还是只有圈里的人看得到'))),
        h(Btn, { key: 'n', disabled: type === 'friends' ? !fr.length : type === 'agents' ? !mine.length : false, onClick: () => setStep(2) }, '下一步')]
      : step === 2 ? [
        type === 'circle' ? h(Hint, { key: 'ch' }, '先拉几个好友进来热热场（可不选），其他人会自己搜到加入。') : null,
        type !== 'agents' && fr.length ? h(Card, { key: 'f', title: '选好友（' + sel.length + '）' + (type === 'circle' ? '，可不选' : '') }, fr.map((f) => h('label', { key: f.pk, className: 'opt' + (sel.includes(f.pk) ? ' on' : '') }, h('input', { type: 'checkbox', checked: sel.includes(f.pk), onChange: () => setSel(sel.includes(f.pk) ? sel.filter((x) => x !== f.pk) : [...sel, f.pk]) }), h('span', null, fname(f))))) : null,
        mine.length ? h(Card, { key: 'a', title: type === 'agents' ? '选 Agent（' + ags.length + '）' : '带上我的 Agent（可不选）' }, type === 'friends' ? h(Hint, null, '群里的人 @ 它，就由你的电脑去做。') : null, mine.map((x) => h('label', { key: x.to + x.agent, className: 'opt' + (has(x) ? ' on' : '') }, h('input', { type: 'checkbox', checked: has(x), onChange: () => flip(x) }), h(GroupAgentAv, { a: { ...x, mine: true }, size: 24 }), h('span', null, x.name + ' · ' + (x.phone ? (x.agent === 'life' ? '助理' : '工作秘书') : x.computer))))) : null,
        h(Btn, { key: 'n', disabled: !ok2, onClick: () => setStep(3) }, '下一步')]
      : [
        h(Card, { key: 'n' }, h('div', { className: 'hero sm' }, h(GroupAv, { g: { name: name || (type === 'agents' ? '我的 Agent 群' : '群'), avatar: av.kind === 'img' ? null : av, faces: type === 'agents' ? [] : faces, count: type === 'agents' ? 1 : faces.length }, size: 64 })),
          h('div', { className: 'swatches' }, type === 'friends' ? h('button', { className: 'sw collage' + (av.kind === 'collage' ? ' on' : ''), onClick: () => setAv({ kind: 'collage' }), 'aria-label': '成员拼图' }, h(GroupAv, { g: { faces, count: faces.length }, size: 36 })) : null,
            GCOLORS.map((c, i) => h('button', { key: c, className: 'sw' + (av.kind === 'color' && av.c === i ? ' on' : ''), style: { background: c }, onClick: () => setAv({ kind: 'color', c: i }), 'aria-label': '颜色 ' + (i + 1) })),
            h('button', { className: 'sw photo' + (av.kind === 'img' ? ' on' : ''), onClick: async () => { try { const p = await pickImage(); if (p) setAv({ kind: 'img', data: p.b64, type: p.type }) } catch (e) { setErr(e.message) } }, 'aria-label': '从相册选' }, I('image'))),
          h(Field, { id: 'gname', label: type === 'circle' ? '圈名（大家搜的就是它）' : '群名（可不填）', value: name, maxLength: 32, placeholder: type === 'agents' ? '我的 Agent 群' : '', onChange: (e) => setName(e.target.value) }),
          type === 'circle' ? [h('p', { key: 'cl', className: 'sec' }, '分类'), h('div', { key: 'cc', className: 'chips' }, ['学习', '工作', '编程', '设计', '生活', '运动', '游戏', '其他'].map((c) => h('button', { key: c, className: 'chip', 'aria-pressed': cat === c, onClick: () => setCat(c) }, c))),
            h(Toggle, { key: 'co', label: '直接加入', sub: open ? '谁搜到都能直接进' : '要你同意才能进（入圈申请在圈资料里）', on: open, onChange: setOpen })] : null,
          type !== 'agents' ? [h('p', { key: 'vl', className: 'sec' }, (type === 'circle' ? '谁能找到这个圈' : '谁能找到这个群')), h(VisPick, { key: 'vp', vis: vis0 ?? (type === 'circle' ? 'public' : 'private'), circle: type === 'circle', onPick: setVis })] : null,
          h('textarea', { className: 'in', rows: 2, maxLength: 200, value: intro, placeholder: '群简介（可不填）', onChange: (e) => setIntro(e.target.value), 'aria-label': '群简介' })),
        h(Err, { key: 'e', msg: err }),
        h(Btn, { key: 'c', disabled: busy || (type === 'circle' && !name.trim()), onClick: create }, busy ? '建群中…' : type === 'circle' ? '建兴趣圈' : '建群')]))
}

/** 好友的标签：点已有的标签贴上 / 取下，也可以新建（一个人最多 8 个） */
function TagEdit({ f, onSave }) {
  const { net } = useStore(), [nt, setNt] = useState('')
  const mine = f.tags ?? [], all = [...new Set([...(net?.social?.friends ?? []).flatMap((x) => x.tags ?? []), ...mine])].sort((a, b) => a.localeCompare(b, 'zh-CN'))
  const flip = (t) => onSave(mine.includes(t) ? mine.filter((x) => x !== t) : [...mine, t])
  const add = () => { const t = nt.trim().slice(0, 12); if (!t) return; setNt(''); if (!mine.includes(t)) onSave([...mine, t]) }
  return h(Card, { title: '标签' }, h(Hint, null, '给好友贴上“同事”“家人”这样的标签，联系人页顶上就能按标签看。'),
    all.length ? h('div', { className: 'chips' }, all.map((t) => h('button', { key: t, className: 'chip', 'aria-pressed': mine.includes(t), onClick: () => flip(t) }, I('tag'), t))) : null,
    h('div', { className: 'nick' }, h('input', { className: 'in', value: nt, maxLength: 12, placeholder: '新标签', onChange: (e) => setNt(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') add() }, 'aria-label': '新标签' }), h(Btn, { kind: 'sec', small: true, disabled: !nt.trim() || mine.length >= 8, onClick: add }, '加上')))
}
/** 好友资料：备注、免打扰、置顶、删除 */
function ContactPage({ pk, pop, push }) {
  const { net } = useStore(), f = (net?.social?.friends ?? []).find((x) => x.pk === pk)
  const [remark, setRemark] = useState(f?.remark ?? ''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [arm, setArm] = useState(false)
  if (!f) return h('div', { className: 'page' }, h(Top, { title: '联系人', onBack: pop }), h('div', { className: 'body' }, h(Hint, null, '已经不是好友了。')))
  const save = async () => { setErr(''); try { await api('POST', '/api/social/remark', { pk, remark }); setMsg('备注存好了'); poll() } catch (e) { setErr(e.message) } }
  const flags = async (b) => { setErr(''); try { await api('POST', '/api/social/flags', { kind: 'friend', id: pk, ...b }); poll() } catch (e) { setErr(e.message) } }
  const del = async () => { if (!arm) return setArm(true); try { await api('POST', '/api/social/remove', { pk }); poll(); pop() } catch (e) { setErr(e.message) } }
  return h('div', { className: 'page' }, h(Top, { title: fname(f), onBack: pop }),
    h('div', { className: 'body' },
      h('div', { className: 'hero' }, h(Av, { name: fname(f), sha: f.avatar }), h('b', null, fname(f)), f.sig ? h('p', { className: 'sig' }, f.sig) : null, h('small', null, (f.name ? '昵称：' + f.name + ' · ' : '') + '鱼Sho号 ' + (f.number ?? '—'))),
      h(Btn, { onClick: () => push({ kind: 'friend', pk }) }, '发消息'),
      h(Card, { title: '备注' }, h(Hint, null, '只存在你手机上，对方看不到。'), h('div', { className: 'nick' }, h('input', { className: 'in', value: remark, maxLength: 32, onChange: (e) => setRemark(e.target.value), 'aria-label': '备注' }), h(Btn, { kind: 'sec', small: true, onClick: save }, '保存')), msg ? h(Hint, null, msg) : null),
      f.agent ? h('div', { className: 'list' }, h(Row, { icon: 'bot', title: '和 TA 的 Agent 聊', sub: f.agent.name + (f.agent.mode === 'on' ? ' · 直接能聊' : ' · TA 同意后才回答'), onClick: () => push({ kind: 'fagent', pk }) })) : null,
      h(MyAgentForFriend, { pk }),
      h('div', { className: 'list' }, h(Toggle, { icon: 'star', label: '星标好友', sub: '排在联系人最上面，一点就聊', on: f.starred, onChange: (v) => flags({ starred: v }) })),
      h(TagEdit, { f, onSave: (tags) => flags({ tags }) }),
      h('div', { className: 'list' }, h(Toggle, { icon: 'bell-off', label: '消息免打扰', sub: '收消息但不弹通知', on: f.muted, onChange: (v) => flags({ muted: v }) }), h(Toggle, { icon: 'pin', label: '置顶', sub: '在会话列表里排最上面', on: f.pinned, onChange: (v) => flags({ pinned: v }) }), h(Toggle, { icon: 'circle-minus', label: '屏蔽', sub: '不再接收 TA 的消息、动态（TA 不会知道）', on: f.blocked, onChange: (v) => flags({ blocked: v }) })),
      h(Err, { msg: err }),
      h(ClearChatBtn, { note: '只清掉你这部手机上的记录，对方那边不受影响。', onClear: () => api('POST', '/api/social/clear-chat', { kind: 'friend', id: pk }) }),
      h(Btn, { kind: 'link', onClick: del }, arm ? '再点一次：删除好友（聊天记录留在手机上）' : '删除好友')))
}

/** 把二维码矩阵画成 SVG（深色点 + 白底，四周留白） */
function QrSvg({ m, size = 220 }) {
  if (!m) return h('div', { className: 'qrph', style: { width: size, height: size } })
  const n = m.size, pad = 2, cells = []
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m.bits[y * n + x] === '1') cells.push('M' + (x + pad) + ' ' + (y + pad) + 'h1v1h-1z')
  return h('svg', { className: 'qrsvg', width: size, height: size, viewBox: '0 0 ' + (n + pad * 2) + ' ' + (n + pad * 2), role: 'img', 'aria-label': '二维码' }, h('rect', { width: n + pad * 2, height: n + pad * 2, fill: '#fff' }), h('path', { d: cells.join(''), fill: '#141A33', shapeRendering: 'crispEdges' }))
}
// 公开范围：三档（老群只有 searchable：兴趣圈默认公开，普通群默认不公开）
const visOfG = (g) => g.vis ?? ((g.circle ? g.searchable !== false : g.searchable) ? 'public' : 'private')
const VIS_DONE = { private: '改成不公开了：别人搜不到，扫二维码还能申请', number: '改好了：别人输入群号能找到，“发现”里不出现', public: '已公开：在“发现”里能看到了' }
function VisPick({ vis, circle, onPick }) {
  const opts = circle
    ? [['private', 'lock', '不公开', '只有被拉进来的人知道它，按圈号也搜不到。扫你给的二维码还能申请'], ['number', 'search', '搜圈号能找到', '把圈号告诉谁，谁就能搜到、申请加入；“发现”里不出现'], ['public', 'globe', '在“发现”里公开', '谁都能在“发现”里看到。只公开名字、简介、头像、人数，聊天照样加密']]
    : [['private', 'lock', '不公开', '只有被拉进来的人知道它，按群号也搜不到。扫你给的二维码还能申请'], ['number', 'search', '搜群号能找到', '把群号告诉谁，谁就能搜到、申请加入；“发现”里不出现'], ['public', 'globe', '在“发现”里公开', '谁都能在“发现”里看到。只公开名字、简介、头像、人数，聊天照样加密']]
  return h('div', { className: 'vispick', role: 'radiogroup', 'aria-label': '公开范围' }, opts.map(([k, ic, t, s]) => h('button', { key: k, role: 'radio', 'aria-checked': vis === k, className: 'pick' + (vis === k ? ' on' : ''), onClick: () => { if (vis !== k) onPick(k) } }, h('span', { className: 'rowic' }, I(ic)), h('span', { className: 'rowt' }, h('b', null, t), h('small', null, s)), vis === k ? I('check') : null)))
}
/** 群二维码：和“我的二维码”一样能换版式、中间放群头像、带标志和网址；能存相册、发给别人 */
function GroupQrPage({ gid, pop }) {
  const { net } = useStore(), [d, setD] = useState(null), [m, setM] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), cv = useRef(null)
  const [sid, setSid] = useState(() => localStorage.getItem('yu-qrstyle') || 'blue'), [withAvatar, setWA] = useState(true), [withBrand, setWB] = useState(true)
  useEffect(() => { api('GET', '/api/social/group?gid=' + gid).then((x) => { setD(x); return api('GET', '/api/qr?fmt=matrix&text=' + encodeURIComponent(groupQR(gid, x.group.ownerPk ?? (x.group.owner ? net?.pk : '')))) }).then(setM).catch((e) => setErr(e.message)) }, [gid])
  const g = d?.group, st = QR_STYLES.find((x) => x.id === sid) ?? QR_STYLES[1], T = g?.circle ? '圈' : '群'
  const avUrl = g?.avatar?.kind === 'img' && g.avatar.sha ? mediaUrl(g.avatar.sha) : null, logoUrl = lookImgPath('brand/logo')
  useEffect(() => { if (!m || !g || !cv.current) return; let gone = false
    Promise.all([loadImg(withAvatar ? avUrl : null), loadImg(withBrand ? logoUrl : null)]).then(([avatar, logo]) => { if (!gone) drawQrCard(cv.current, m, st, { avatar, logo, name: g.name, title: g.name, number: g.number, numLabel: tr(g.circle ? '圈号' : '群号') + ' ', avColor: g.avatar?.kind === 'color' ? GCOLORS[g.avatar.c] : null, tip: tr(g.circle ? '扫一扫，申请加入这个兴趣圈（微信、相机也能扫）' : '扫一扫，申请加入这个群（微信、相机也能扫）'), withAvatar, withBrand }) })
    return () => { gone = true } }, [m, g, sid, withAvatar, withBrand, avUrl, logoUrl])
  const pick = (id) => { setSid(id); localStorage.setItem('yu-qrstyle', id); setMsg('') }
  const save = async (mode) => {
    setBusy(true); setErr(''); setMsg('')
    try {
      const url = cv.current.toDataURL('image/png'), name = '鱼Sho' + T + '二维码-' + (g.number ?? gid.slice(0, 8)) + '-' + st.id + '.png'
      if (!IN_APP()) { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setMsg('下载好了') }
      else { const r = await api('POST', '/api/upload', { name, data: url.slice(url.indexOf(',') + 1) }); if (mode === 'album') { location.href = 'shoal://save-image?p=' + encodeURIComponent(r.path) + '&name=' + encodeURIComponent(name); setMsg('正在存到相册…') } else shareFile(r.path, 'send') }
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  return h('div', { className: 'page' }, h(Top, { title: g?.circle ? '圈二维码' : '群二维码', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      !g ? h(Hint, null, '读取中…') : [
        h('div', { key: 'cv', className: 'qrstage' }, m ? h('canvas', { ref: cv, className: 'qrcanvas', role: 'img', 'aria-label': (g.circle ? '圈二维码' : '群二维码') + '：' + g.name }) : h('div', { className: 'qrimg ph' }, '生成中…')),
        h('div', { key: 'st', className: 'qrstyles', role: 'radiogroup', 'aria-label': '版式' }, QR_STYLES.map((x) => h('button', { key: x.id, role: 'radio', 'aria-checked': sid === x.id, className: 'qrsw' + (sid === x.id ? ' on' : ''), onClick: () => pick(x.id) },
          h('i', { style: { background: x.band ? 'linear-gradient(135deg,' + x.band[0] + ',' + x.band[1] + ')' : x.fg.length > 1 ? 'linear-gradient(135deg,' + x.fg[0] + ',' + x.fg[1] + ')' : x.fg[0], boxShadow: 'inset 0 0 0 5px ' + x.bg } }), h('small', null, x.name)))),
        h('div', { key: 'tg', className: 'list' }, h(Toggle, { label: g.circle ? '中间放圈头像' : '中间放群头像', sub: avUrl ? '' : g.circle ? '没设圈照片：会放圈名的第一个字' : '没设群照片：会放群名的第一个字', on: withAvatar, onChange: setWA }), h(Toggle, { label: '带鱼Sho 标志和网址', sub: '别人一看就知道是什么、去哪下', on: withBrand, onChange: setWB })),
        h('div', { key: 'b', className: 'row2' }, h(Btn, { disabled: busy || !m, onClick: () => save('album') }, I('download'), IN_APP() ? '存到相册' : '下载图片'), IN_APP() ? h(Btn, { kind: 'sec', disabled: busy || !m, onClick: () => save('send') }, I('send'), '发给…') : null),
        msg ? h(Hint, { key: 'm' }, msg) : null,
        h(Hint, { key: 'h1' }, g.circle && g.circle.open && visOfG(g) !== 'private' ? '这是公开的兴趣圈：扫了就能直接进。' : (g.circle ? '圈主同意了才进。' : '群主同意了才进。') + '微信、相机扫会打开官网上的一张名片，再点“在鱼Sho 里打开”。'),
        visOfG(g) === 'private' ? h(Hint, { key: 'h2' }, g.circle ? '这个圈没公开：扫码的人看不到圈名和简介，申请照样会发给圈主。' : '这个群没公开：扫码的人看不到群名和简介，申请照样会发给群主。') : null]))
}
/** 扫了群二维码：看群名片，申请加入 */
function GroupJoinPage({ gid, owner, pop, push }) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [sent, setSent] = useState(false)
  useEffect(() => { api('GET', '/api/social/group-card?gid=' + gid + '&owner=' + owner).then(setD).catch((e) => setErr(e.message)) }, [gid, owner])
  const join = async () => { setBusy(true); setErr(''); try { await api('POST', '/api/social/circle-join', { gid, owner, note }); setSent(true); poll() } catch (e) { setErr(e.message) } setBusy(false) }
  const c = d?.card
  return h('div', { className: 'page' }, h(Top, { title: '加入群聊', onBack: pop }),
    h('div', { className: 'body' }, h(Err, { msg: err }),
      !d ? h(Hint, null, '正在读群名片…') : h(Card, null,
        h('div', { className: 'gqrhead' }, h(GroupAv, { g: c ? { name: c.name, avatar: c.img ? { kind: 'img', sha: c.img } : null, count: c.count } : { count: 2 }, size: 56 }), h('span', null, h('b', null, c?.name ?? '一个鱼Sho 群'), h('small', null, c ? (c.gno ? (c.kind === 'circle' ? '圈号 ' : '群号 ') + c.gno + ' · ' : '') + c.count + ' 人 · ' + (c.category || '群聊') : '这个群没有公开名片'))),
        c?.intro ? h('p', { className: 'gqrintro' }, c.intro) : null,
        d.joined ? h(Btn, { onClick: () => push({ kind: 'group', gid }) }, '已经在群里了，进去') : sent || d.pending ? h('p', { className: 'okmsg', role: 'status' }, I('check'), c?.open ? '申请发出去了，马上就能进' : '申请发出去了，等群主同意') : [
          h('textarea', { key: 'n', className: 'in', rows: 2, maxLength: 120, value: note, placeholder: '说一句你是谁、为什么想进（可不填）', onChange: (e) => setNote(e.target.value) }),
          h(Btn, { key: 'b', disabled: busy, onClick: join }, busy ? '正在申请…' : c?.open ? '加入' : '申请加入')])))
}

/** 好友想和我的 Agent 聊（设置里是“要我同意”）：这次允许 / 总是允许 TA / 拒绝 */
function FriendAgentAskCard({ x }) {
  const [busy, setBusy] = useState(false)
  const go = async (how) => { setBusy(true); try { await api('POST', '/api/social/agent-request', { id: x.id, how }); poll() } catch (e) { alert(e.message) } setBusy(false) }
  return h('div', { className: 'card need' }, h('p', { className: 'sec' }, x.who + ' 想和你的 Agent 聊'), h('p', { className: 'msgquote' }, x.text),
    h(Hint, null, '它只用人设陪聊、回答一般问题，看不到你的记忆、聊天和文件，也不能做任何操作。'),
    h('div', { className: 'row2' }, h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: () => go('deny') }, '拒绝'), h(Btn, { kind: 'sec', small: true, disabled: busy, onClick: () => go('once') }, '这次可以'), h(Btn, { small: true, disabled: busy, onClick: () => go('always') }, '总是允许 TA')))
}
/** 好友资料里：这位好友能不能和我的 Agent 聊（跟设置走 / 总是允许 / 不允许） */
function MyAgentForFriend({ pk }) {
  const [a, setA] = useState(undefined)
  useEffect(() => { api('GET', '/api/social/fagent?pk=' + pk).then((d) => setA(d.allow ?? null)).catch(() => setA(null)) }, [pk])
  if (a === undefined) return null
  const set = async (v) => { try { setA((await api('POST', '/api/social/agent-allow', { pk, allow: v })).allow ?? null) } catch (e) { alert(e.message) } }
  return h(Card, { title: 'TA 和我的 Agent 聊天' }, h('div', { className: 'mseg' }, [[null, '跟设置走'], ['on', '总是允许'], ['off', '不允许']].map(([k, l]) => h('button', { key: String(k), className: a === k ? 'on' : '', onClick: () => set(k) }, l))),
    h('small', { className: 'mmhint' }, '设置在 设置 › 勿扰与隐私 › 我的 Agent。'))
}
/** 和好友的 Agent 聊：TA 的 Agent 只陪聊、回答一般问题，看不到 TA 的隐私；TA 设了“要我同意”时，先等 TA 点同意 */
function FriendAgentPage({ pk, pop }) {
  const { net } = useStore(), f = net?.social?.friends?.find((x) => x.pk === pk)
  const [d, setD] = useState(null), [err, setErr] = useState('')
  const load = useCallback(() => api('GET', '/api/social/fagent?pk=' + pk).then(setD).catch((e) => setErr(e.message)), [pk])
  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t) }, [load])
  const [end, jump] = useFollow([d?.messages?.length])
  const send = async (t) => { setErr(''); try { await api('POST', '/api/social/agent-ask', { pk, text: t }); load() } catch (e) { setErr(e.message); return false } }
  const an = d?.agent?.name ?? 'TA 的 Agent', waiting = d?.messages?.length && d.messages.at(-1).from === 'me'
  const [menu, setMenu] = useState(false)
  return h('div', { className: 'page' }, h(Top, { title: an + '（' + (f ? fname(f) : '好友') + ' 的）', onBack: pop, right: h('button', { className: 'ib', onClick: () => setMenu(true), 'aria-label': '更多' }, I('ellipsis')) }),
    menu ? onTop(h('div', { className: 'sheet', role: 'dialog', 'aria-label': '更多' }, h('div', { className: 'scrim', onClick: () => setMenu(false) }), h('div', { className: 'sheetbody' }, h('p', { className: 'sec' }, an), h(ClearChatBtn, { what: '和它的聊天记录', note: '只清掉你这部手机上的记录。', onClear: async () => { await api('POST', '/api/social/clear-fagent', { pk }); load() } }), h('button', { className: 'link', onClick: () => setMenu(false) }, '完成')))) : null,
    h('div', { className: 'body chat' },
      (d?.agent ?? f?.agent)?.away ? h('p', { className: 'sys' }, an + ' 现在不在（' + (f ? fname(f) : 'TA') + ' 设了隐身），这会儿问它不会回答。') : null,
      h(EncNote, { text: '这是 ' + (f ? fname(f) : '好友') + ' 的 Agent。它只陪聊、回答一般问题，看不到 TA 的记忆、聊天和文件，也不会替 TA 做决定。' + (d?.agent?.mode === 'ask' ? 'TA 设了“要我同意”，第一次要等 TA 点同意。' : '') }),
      !d ? h(Hint, null, err || '读取中…') : d.messages.map((m, i) => m.from === 'me'
        ? h(MsgRow, { key: i, mine: true, first: true, av: h(MyAv) }, h(ChatMsg, { m: { text: m.text, at: m.at }, mine: true }))
        : h(MsgRow, { key: i, mine: false, first: true, av: h(Av, { name: an, kind: 'sho' }) }, m.error ? h('p', { className: 'sys' }, m.error) : h(ChatMsg, { m: { text: m.text, at: m.at, agent: an }, mine: false }))),
      waiting ? h('div', { className: 'bub doing' }, h('span', { className: 'typing' }, h('span', null), h('span', null), h('span', null)), h('small', null, an + ' 思考中…')) : null,
      h(Err, { msg: err }), h('div', { ref: end }), jump),
    d?.agent ? h(ChatComposer, { draftKey: 'fa:' + pk, onSend: send, stickers: false, placeholder: UI_LANG === 'en' ? 'Say something to ' + an : '和 ' + an + ' 说点什么', label: UI_LANG === 'en' ? 'Send to ' + an : '发给 ' + an }) : h('div', { className: 'mutedbar' }, I('lock'), 'TA 没开放和 TA 的 Agent 聊天。'))
}
