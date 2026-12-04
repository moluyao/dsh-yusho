// ── 语音（第 5 批下）：按住说话（上滑取消）、和助理语音通话（字幕、静音、挂断）
// App 里用安卓外壳的系统语音识别（shoal://stt-*，结果从 window.__yuStt 回来）；电脑浏览器里有 webkitSpeechRecognition 就用它
// 和 app.js 拼在同一个作用域里（yusho-ui/build.mjs 会查重名）

const IN_APP = () => navigator.userAgent.includes('; wv)')
let sttHandler = null
window.__yuStt = (e) => sttHandler?.(e)
const STT_ERR = { '-3': '可以用麦克风了，再按住说一次。', '-1': '这部手机没有可用的系统语音识别。可以先用输入法键盘上的话筒说话。', '-2': '鱼Sho 还没有麦克风权限。', 1: '网络超时', 2: '网络不通，听不了', 3: '录音出错', 5: '识别被打断了', 6: '没听到声音', 7: '没听清，再说一次', 8: '识别服务忙，等一下再试', 9: '手机的语音识别服务没有麦克风权限。' }
/** 去系统设置开权限：pkg 为空 = 鱼Sho 自己；不然是手机的语音识别服务（错误 9 时外壳把它的包名带回来） */
const openAppSettings = (pkg) => { location.href = 'shoal://app-settings' + (pkg ? '?pkg=' + encodeURIComponent(pkg) : '') }
/** 听一次：返回 { start, stop, cancel }。onPartial(文字) 边听边给；onFinal(文字) 说完；onError(说明)；onLevel(0–1) 音量 */
function sttListen({ lang = 'zh-CN', auto = false, onPartial, onFinal, onError, onLevel, onEnd }) {
  let done = false
  const finish = (fn, x) => { if (done) return; done = true; sttHandler = null; fn?.(x); onEnd?.() }
  if (IN_APP()) {
    sttHandler = (e) => {
      if (e.type === 'partial') onPartial?.(e.text)
      else if (e.type === 'level') onLevel?.(Math.max(0, Math.min(1, (e.level + 2) / 12)))
      else if (e.type === 'final') finish(onFinal, e.text)
      else if (e.type === 'error') { if (done) return; done = true; sttHandler = null; onError?.(STT_ERR[e.code] ?? '没听清（' + e.code + '）', e.code, e.text); onEnd?.() }
      else if (e.type === 'end') finish(null)
    }
    location.href = 'shoal://stt-start?lang=' + encodeURIComponent(lang) + (auto ? '&auto=1' : '') // auto：打电话时停顿就算说完（离线识别要靠它；手机自带的识别本来就会）
    return { stop: () => { location.href = 'shoal://stt-stop' }, cancel: () => { done = true; sttHandler = null; location.href = 'shoal://stt-cancel'; onEnd?.() } }
  }
  const R = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!R) { setTimeout(() => finish(onError, '这个浏览器不能语音识别。'), 0); return { stop() {}, cancel() {} } }
  const r = new R(); r.lang = lang; r.interimResults = true; r.continuous = false
  let last = ''
  r.onresult = (ev) => { const t = [...ev.results].map((x) => x[0].transcript).join(''); last = t; if (ev.results[ev.results.length - 1].isFinal) finish(onFinal, t); else onPartial?.(t) }
  r.onerror = (ev) => { if (done) return; done = true; onError?.(ev.error === 'not-allowed' ? STT_ERR['-2'] : ev.error === 'no-speech' ? STT_ERR[6] : '没听清（' + ev.error + '）', ev.error === 'not-allowed' ? -2 : ev.error === 'no-speech' ? 6 : 0); onEnd?.() }
  r.onend = () => finish(last ? onFinal : null, last)
  r.start()
  return { stop: () => r.stop(), cancel: () => { done = true; r.abort(); onEnd?.() } }
}

/** 按住说话：按住开始听，松开结束；手指往上滑 70px 再松开 = 取消。听到的字交给 onText。
 *  long：用在输入框上——按住 0.4 秒（期间手指没怎么动）才开始，轻点照常打字、滑动照常滚动和选字 */
function useHoldTalk({ onText, disabled, long }) {
  const [on, setOn] = useState(false), [text, setText] = useState(''), [cancel, setCancel] = useState(false), [level, setLevel] = useState(0), [err, setErr] = useState(''), [fix, setFix] = useState(null)
  const ses = useRef(null), y0 = useRef(0), x0 = useRef(0), cancelRef = useRef(false), timer = useRef(0), onRef = useRef(false), elRef = useRef(null)
  const start = (el, id) => {
    try { el?.setPointerCapture?.(id) } catch {}
    if (long) { el?.blur?.() } // 别弹键盘
    cancelRef.current = false; setCancel(false); setText(''); setErr(''); setOn(true); onRef.current = true; navigator.vibrate?.(long ? 18 : 10)
    ses.current = sttListen({ onPartial: setText, onLevel: setLevel, onFinal: (t) => { setOn(false); onRef.current = false; if (!cancelRef.current && t.trim()) onText(t.trim()) }, onError: (m, code, pkg) => { setOn(false); onRef.current = false; setErr(m); setFix(code === 9 || code === -2 ? { pkg: code === 9 ? pkg : '' } : null) }, onEnd: () => { setOn(false); onRef.current = false } })
  }
  const down = (e) => {
    if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return
    y0.current = e.clientY; x0.current = e.clientX
    if (!long) { e.preventDefault(); start(e.currentTarget, e.pointerId); return }
    const el = e.currentTarget, id = e.pointerId; elRef.current = el
    clearTimeout(timer.current); timer.current = setTimeout(() => start(el, id), 400)
  }
  const move = (e) => {
    if (!onRef.current) { if (timer.current && Math.hypot(e.clientX - x0.current, e.clientY - y0.current) > 10) { clearTimeout(timer.current); timer.current = 0 } return }
    const c = y0.current - e.clientY > 70; cancelRef.current = c; setCancel(c)
  }
  const up = (e) => {
    clearTimeout(timer.current); timer.current = 0
    if (!ses.current) return
    if (long) { e?.preventDefault?.(); const el = elRef.current; setTimeout(() => el?.blur?.(), 30); setTimeout(() => el?.blur?.(), 300) } // 说完松手不要把键盘弹出来（安卓自己的长按会让输入框拿到焦点）
    if (cancelRef.current) ses.current.cancel(); else ses.current.stop(); ses.current = null
  }
  useEffect(() => { if (!err) return; const t = setTimeout(() => { setErr(''); setFix(null) }, fix ? 9000 : 4000); return () => clearTimeout(t) }, [err])
  useEffect(() => () => { clearTimeout(timer.current); ses.current?.cancel() }, [])
  const handlers = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up, onContextMenu: (e) => { if (long ? timer.current || onRef.current : true) { e.preventDefault(); if (long) e.currentTarget.blur?.() } } }
  const overlay = h(TalkOverlay, { on, cancel, level, text, err, fix })
  return { on, handlers, overlay }
}
function TalkOverlay({ on, cancel, level, text, err, fix }) {
  return h(React.Fragment, null,
    on ? h('div', { className: 'talk' + (cancel ? ' cancel' : ''), role: 'status' },
      h('div', { className: 'talkwave', style: { '--lv': level } }, h('i'), h('i'), h('i'), h('i'), h('i')),
      h('p', { className: 'talktext' }, text || (cancel ? '' : '在听…')),
      h('small', null, cancel ? '松开手指，取消' : '松开结束，手指上滑取消')) : null,
    err ? h('div', { className: 'talkerr', role: 'alert' }, err, fix && IN_APP() ? h('button', { className: 'link', onClick: () => openAppSettings(fix.pkg) }, fix.pkg ? '去打开它的麦克风权限' : '去打开') : null) : null)
}
/** 按住说话的按钮（还有地方在用） */
function HoldToTalk({ onText, label = '按住说话', disabled, bar }) {
  const t = useHoldTalk({ onText, disabled })
  return h('span', { className: 'htt' },
    h('button', { className: (bar ? 'holdbar' : 'ib tbtn') + (t.on ? ' on' : ''), disabled, ...t.handlers, 'aria-label': label }, bar ? (t.on ? '松开 结束' : '按住 说话') : I('mic')),
    t.overlay)
}

/** 通话页中间的形象：当前角色的图。Sho 酱没换图时按状态换图（在听 / 在想 / 在说），换了图的角色用动作表现状态；
 *  光晕跟着你说话的音量变大变小。工作秘书用它的头像 */
const CALL_FACE = { listen: 'listen', think: 'work', speak: 'done', idle: 'idle' }
function CallStage({ phase, life, level }) {
  const comp = useCompanion(), lv = life ? liveOf(comp) : null, own = life ? customAvatar(comp?.hasAvatar) : null
  if (lv && ROOM_GL && !callBroken[lv.id + '#' + lv.rev]) return h('div', { className: 'callstage live room ' + phase, 'aria-hidden': true }, h(CallLive, { lv, phase, level, onFail: () => { callBroken[lv.id + '#' + lv.rev] = 1; setStore({}) } }))
  if (lv) return h('div', { className: 'callstage live ' + phase, style: { '--lv': phase === 'listen' ? level : 0 }, 'aria-hidden': true }, h('i', { className: 'halo' }), h(LiveAvatar, { id: lv.id, rev: lv.rev, state: phase, onFail: () => { liveBroken[lv.id + '#' + lv.rev] = 1; setStore({}) } }))
  if (life && !own) for (const f of Object.values(CALL_FACE)) shoImg(f)
  const src = life ? own ?? shoImg(CALL_FACE[phase]) ?? shoImg('idle') : null
  return h('div', { className: 'callstage ' + phase + (src ? '' : ' round'), style: { '--lv': phase === 'listen' ? level : 0 }, 'aria-hidden': true },
    h('i', { className: 'halo' }), h('i', { className: 'halo h2' }),
    src ? h('img', { className: 'callimg', src, alt: '' }) : h(Av, { kind: 'sho' }))
}

// 通话页的她：和助理页同一个 LivLiv 播放器和行为层。在听：你说话音量大时往前探、点头；在想：看向一边；在说：嘴跟着声音动。通话中也能摸摸她
const callBroken = {}
function CallLive({ lv, phase, level, onFail }) {
  const cv = useRef(null), fx = useRef(null), st = useRef(null), ph = useRef(phase)
  ph.current = phase
  const apply = () => { const s = st.current; if (!s) return; const p = ph.current; s.setState(p === 'think' ? 'think' : p === 'listen' ? 'listen' : p === 'speak' ? 'talk' : 'idle'); s.setSpeaking(p === 'speak', sayLevel) }
  useEffect(() => {
    let gone = false; sayLevelHook()
    roomStage({ canvas: cv.current, fx: fx.current, id: lv.id, rev: lv.rev, on: () => {} }).then((s) => { if (gone) return s.destroy(); st.current = s; apply() }).catch(() => { if (!gone) onFail?.() })
    return () => { gone = true; st.current?.destroy(); st.current = null }
  }, [lv.id, lv.rev])
  useEffect(apply, [phase])
  useEffect(() => { st.current?.setLevel(level) }, [level])
  return h('div', { className: 'callroom' }, h('canvas', { ref: cv, className: 'roomcv' }), h('canvas', { ref: fx, className: 'roomfx' }))
}

// 打电话的接通动画开关（默认开）
const CALL_DIAL_K = 'yu-call-dial', callDialOn = () => localStorage.getItem(CALL_DIAL_K) !== '0'
// 打电话的背景跟助理页一样（默认开；关了是原来的深蓝）
const CALL_BG_K = 'yu-call-bg', callBgOn = () => localStorage.getItem(CALL_BG_K) !== '0'
// 回铃音（嘟——）和接通的提示音：用 WebAudio 现场合成，音量很小
function dialTones() {
  let ac = null, timer = null, stopped = false
  try { ac = new (window.AudioContext || window.webkitAudioContext)() } catch {}
  const tone = (f, at, len, vol = 0.05) => { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.04); g.gain.setValueAtTime(vol, at + len - 0.08); g.gain.linearRampToValueAtTime(0, at + len); o.connect(g); g.connect(ac.destination); o.start(at); o.stop(at + len + 0.02) }
  const ring = () => { if (stopped || !ac) return; const t = ac.currentTime + 0.02; tone(450, t, 1.0); timer = setTimeout(ring, 3000) }
  return {
    start() { ac?.resume?.().catch(() => {}); ring() },
    connected() { stopped = true; clearTimeout(timer); if (!ac) return; const t = ac.currentTime + 0.02; tone(660, t, 0.12, 0.06); tone(880, t + 0.13, 0.18, 0.06); setTimeout(() => ac.close().catch(() => {}), 800) },
    stop() { stopped = true; clearTimeout(timer); ac?.close?.().catch(() => {}) },
  }
}

/** 和助理语音通话：她听 → 想 → 说（字幕跟着走），说完接着听。
 *  按钮固定三个位置：静音 / 中间随状态变（说完了 · 打断 · 继续说）/ 挂断，不会因为状态变化跳来跳去。
 *  没听到声音最多自己再听两次，之后停下等你点；没有麦克风权限时说清楚去哪开，不反复重试 */
// 打电话：设置 › 声音 › 实时语音 打开并填好了，就用实时语音模型（边听边说、能插话）；不然用原来的“听完 → 回答 → 读出来”
let callModeLast = null
function CallPage(p) {
  const [mode, setMode] = useState(callModeLast)
  useEffect(() => { api('GET', '/api/rt').then((j) => { callModeLast = j.ready ? 'rt' : 'text'; setMode(callModeLast) }).catch(() => { callModeLast = 'text'; setMode('text') }) }, [])
  if (!mode) return h('div', { className: 'page callpage' })
  return mode === 'rt' ? h(RtCallPage, { ...p, onFallback: () => setMode('text') }) : h(PlainCallPage, p)
}
// ── 实时语音通话：麦克风的声音（降到 16k、16 位）每 0.1 秒推给内核，内核转给实时语音模型；她说的声音（24k）按顺序排进播放队列。
//    你一开口，服务端检测到就让她停，这边把还没放的声音清掉（flush 编号变了就清）
const b64ofBytes = (u8) => { let b = ''; for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(b) }
function RtCallPage({ lane = 'life', pop, onFallback }) {
  const comp = useCompanion(), life = lane === 'life'
  const name = life ? comp?.persona?.name ?? 'Sho 酱' : workName()
  const [phase, setPhase] = useState('connecting'), [mine, setMine] = useState(''), [hers, setHers] = useState(''), [muted, setMuted] = useState(false), [err, setErr] = useState(null), [secs, setSecs] = useState(0), [level, setLevel] = useState(0)
  const R = useRef({ alive: true, id: null, ac: null, stream: null, proc: null, out: [], outLen: 0, srcs: [], nextT: 0, flush: 0, levels: [], muted: false })
  const stopPlayback = () => { const r = R.current; for (const x of r.srcs) { try { x.stop() } catch {} } r.srcs = []; r.levels = []; r.nextT = 0 }
  const play = (b64) => {
    const r = R.current, ac = r.ac; if (!ac) return
    const bin = atob(b64), n = bin.length >> 1; if (!n) return
    const buf = ac.createBuffer(1, n, 24000), ch = buf.getChannelData(0); let sum = 0
    for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v >= 32768) v -= 65536; const f = v / 32768; ch[i] = f; sum += f * f }
    const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination)
    const t0 = Math.max(ac.currentTime + 0.04, r.nextT); src.start(t0); r.nextT = t0 + buf.duration
    r.srcs.push(src); src.onended = () => { r.srcs = r.srcs.filter((x) => x !== src) }
    r.levels.push([t0, r.nextT, Math.min(1, Math.sqrt(sum / n) * 3)]); if (r.levels.length > 200) r.levels.splice(0, 100)
  }
  // 她的嘴：按正在放的那段声音的大小动
  useEffect(() => { window.__yuStreamLevel = () => { const r = R.current, t = r.ac?.currentTime ?? 0; const x = r.levels.find(([a, b]) => t >= a && t < b); return x ? x[2] : r.srcs.length ? 0 : null }; return () => { window.__yuStreamLevel = null } }, [])
  useEffect(() => {
    const r = R.current, t = setInterval(() => setSecs((x) => x + 1), 1000)
    ;(async () => {
      try {
        r.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
      } catch (e) { setErr({ msg: '拿不到麦克风：' + (e?.message || e?.name || e), mic: true }); setPhase('idle'); return }
      if (!r.alive) { r.stream.getTracks().forEach((x) => x.stop()); return }
      const AC = window.AudioContext || window.webkitAudioContext; r.ac = new AC(); await r.ac.resume().catch(() => {})
      const inRate = r.ac.sampleRate, ratio = inRate / 16000, mic = r.ac.createMediaStreamSource(r.stream), proc = r.ac.createScriptProcessor(2048, 1, 1)
      let carry = 0
      proc.onaudioprocess = (e) => {
        const d = e.inputBuffer.getChannelData(0); let s2 = 0; for (let i = 0; i < d.length; i += 4) s2 += d[i] * d[i]; setLevel(Math.min(1, Math.sqrt(s2 / (d.length / 4)) * 4))
        if (r.muted) return
        const out = new Int16Array(Math.floor((d.length - carry) / ratio) + 1); let k = 0
        for (let p = carry; p < d.length; p += ratio) { const v = Math.max(-1, Math.min(1, d[Math.floor(p)])); out[k++] = v < 0 ? v * 32768 : v * 32767 }
        carry = (carry + k * ratio) - d.length; if (carry < 0) carry = 0
        r.out.push(new Uint8Array(out.buffer, 0, k * 2)); r.outLen += k * 2
        e.outputBuffer.getChannelData(0).fill(0)
      }
      mic.connect(proc); proc.connect(r.ac.destination); r.proc = proc
      try { r.id = (await api('POST', '/api/rt/start', { lane })).id } catch (e) { setErr({ msg: e.message }); setPhase('idle'); return }
      setPhase('listen')
      // 每 0.1 秒：推上去攒下的麦克风声音，取回她说的声音和字幕
      while (r.alive) {
        const parts = r.out; r.out = []; const len = r.outLen; r.outLen = 0
        let audio = null; if (len) { const all = new Uint8Array(len); let o = 0; for (const p of parts) { all.set(p, o); o += p.length } audio = b64ofBytes(all) }
        let j
        try { j = await api('POST', '/api/rt/io', { id: r.id, audio }) } catch (e) { setErr({ msg: e.message }); setPhase('idle'); break }
        if (!r.alive) break
        if (j.flush !== r.flush) { r.flush = j.flush; stopPlayback() }
        for (const a of j.audio ?? []) play(a)
        if (j.user) setMine(j.user)
        setHers(speakable(j.ai || ''))
        const talking = r.ac && r.nextT > r.ac.currentTime
        setPhase(talking ? 'speak' : j.state === 'think' ? 'think' : j.state === 'closed' ? 'idle' : 'listen')
        if (j.error) setErr({ msg: j.error })
        if (j.closed) break
        await new Promise((ok) => setTimeout(ok, 100))
      }
    })()
    return () => { r.alive = false; clearInterval(t); stopPlayback(); try { r.proc?.disconnect() } catch {} ; r.stream?.getTracks().forEach((x) => x.stop()); r.ac?.close().catch(() => {}); if (r.id) api('POST', '/api/rt/stop', { id: r.id }).catch(() => {}) }
  }, [])
  const toggleMute = () => { const m = !muted; setMuted(m); R.current.muted = m }
  const cut = () => { stopPlayback(); if (R.current.id) api('POST', '/api/rt/io', { id: R.current.id, cancel: true }).catch(() => {}) }
  const hang = () => { R.current.alive = false; pop() }
  const PH = { connecting: '正在接通', listen: muted ? '已静音' : '在听你说', think: '思考中', speak: '在说 · 直接开口就能打断', idle: '停着' }
  const [rbg] = useRoomBg(), withBg = life && callBgOn()
  return h('div', { className: 'page callpage' + (withBg ? ' withbg' : '') }, withBg ? h(RoomBg, { bg: rbg }) : null,
    h('div', { className: 'callhead' }, h('small', null, '实时语音 · ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0'))),
    h('div', { className: 'callme ' + (phase === 'connecting' ? 'idle' : phase) }, h(CallStage, { phase: phase === 'connecting' ? 'idle' : phase, life, level }), h('b', null, name), h('span', { className: 'callst', role: 'status' }, PH[phase], phase === 'think' || phase === 'connecting' ? h('span', { className: 'typing' }, h('span'), h('span'), h('span')) : null)),
    h('div', { className: 'subs', 'aria-live': 'polite' }, mine ? h('p', { className: 'subme' }, mine) : null, hers ? h('p', { className: 'subher' }, hers) : null,
      err ? h('p', { className: 'suberr' }, err.msg, err.mic && IN_APP() ? h('button', { className: 'callfix', onClick: () => openAppSettings('') }, '去打开麦克风权限') : null, h('button', { className: 'callfix', onClick: () => { R.current.alive = false; onFallback() } }, '改用普通通话')) : null),
    h('div', { className: 'callbar' },
      h('button', { className: 'callbtn' + (muted ? ' on' : ''), onClick: toggleMute, 'aria-pressed': muted, 'aria-label': muted ? '取消静音' : '静音' }, I(muted ? 'mic-off' : 'mic'), h('span', null, muted ? '取消静音' : '静音')),
      h('button', { className: 'callbtn main', onClick: phase === 'speak' ? cut : undefined, disabled: phase !== 'speak', 'aria-label': '打断' }, I(phase === 'speak' ? 'hand' : phase === 'think' ? 'loader-circle' : 'audio-lines'), h('span', null, phase === 'speak' ? '打断' : phase === 'think' ? '思考中…' : '直接说')),
      h('button', { className: 'callbtn hang', onClick: hang, 'aria-label': '挂断' }, I('phone-off'), h('span', null, '挂断'))))
}
function PlainCallPage({ lane = 'life', pop }) {
  const comp = useCompanion(), life = lane === 'life'
  const name = life ? comp?.persona?.name ?? 'Sho 酱' : workName()
  const [phase, setPhase] = useState('listen'), [mine, setMine] = useState(''), [hers, setHers] = useState(''), [muted, setMuted] = useState(false), [err, setErr] = useState(null), [secs, setSecs] = useState(0), [level, setLevel] = useState(0), [note, setNote] = useState('')
  const bgReady = useRef([]), bgRun = useRef(0), [bgN, setBgN] = useState(0)
  const alive = useRef(true), ses = useRef(null), mutedRef = useRef(false), misses = useRef(0), retry = useRef(null), speakTok = useRef(0)
  useEffect(() => { const t = setInterval(() => setSecs((s) => s + 1), 1000); return () => { clearInterval(t); clearTimeout(retry.current); alive.current = false; ses.current?.cancel(); try { player?.pause() } catch {} } }, [])
  const later = (fn, ms) => { clearTimeout(retry.current); retry.current = setTimeout(fn, ms) }
  const listen = () => {
    if (!alive.current || mutedRef.current) return
    clearTimeout(retry.current); ses.current?.cancel()
    setPhase('listen'); setMine(''); setLevel(0)
    ses.current = sttListen({ auto: true, onPartial: setMine, onLevel: setLevel,
      onFinal: (t) => { ses.current = null; if (t.trim()) { misses.current = 0; think(t.trim()) } else miss('没听到声音') },
      onError: (m, code, pkg) => {
        ses.current = null
        if (code === 6 || code === 7) return miss(m)
        if ((code === 5 || code === 8) && misses.current < 2) { misses.current++; return later(listen, 1500) }
        if (code === -3) return later(listen, 400) // 刚给了权限：接着听
        setPhase('idle'); setErr({ msg: m, fix: code === 9 || code === -2 ? { pkg: code === 9 ? pkg : '' } : null })
      } })
  }
  // 没听到：自己再听两次（间隔越来越长），还没有就停下来等你点“继续说”
  const miss = (m) => { misses.current++; if (misses.current <= 2) later(listen, 700 * misses.current); else { misses.current = 0; setPhase('idle'); setErr({ msg: m + '。准备好了点“继续说”。' }) } }
  // 打电话直连模型（不走 DSH 会话）：边收字边切成半句、一句，切出来马上去合成声音，一段放完接下一段。
  // 第一段只要有个逗号、五六个字就开口，后面的按整句。打断、挂断都用 speakTok 作废这一轮
  const think = async (t, bgId) => {
    setPhase('think'); setErr(null); setHers(''); setNote('')
    const tok = ++speakTok.current, live = () => alive.current && tok === speakTok.current, t0 = Date.now()
    let id
    try { ({ id } = bgId ? await api('POST', '/api/call/report', { id: bgId }) : await api('POST', '/api/call/say', { text: t, lane })) } catch (e) { if (bgId) { listen(); return } setErr({ msg: e.message }); setPhase('idle'); return }
    let got = '', used = 0, done = false, fail = null, wake = null
    const segs = [], ping = () => { wake?.(); wake = null }
    const cut = (final) => {
      for (;;) {
        const rest = got.slice(used); if (!rest.trim()) return
        const first = !segs.length, re = first ? /[，,、。！？!?；;…~\n]/g : /[。！？!?；;…~\n]/g
        let end = -1, m
        while ((m = re.exec(rest))) { if (m.index + 1 >= (first ? 5 : 8)) { end = m.index + 1; break } }
        if (end < 0 && first && rest.length >= 22) end = 22
        if (end < 0 && !final) return
        if (end < 0) end = rest.length
        while (end < rest.length && /[。！？!?…~”"）)\s]/.test(rest[end])) end++
        const seg = speakable(rest.slice(0, end)); used += end
        if (seg) { segs.push({ t: seg, r: ttsFetch(seg, '').catch((e) => ({ sysWhy: e.message })) }); ping() }
      }
    }
    // 取字：每 0.12 秒问一次内核
    ;(async () => {
      while (live() && !done) {
        try { const j = await api('GET', '/api/call/live?id=' + id + '&from=' + got.length); got += j.text || ''; done = j.done; fail = j.error } catch (e) { fail = e.message; done = true }
        if (!live()) return
        setHers(speakable(got)); cut(done)
        if (!done) await new Promise((ok) => setTimeout(ok, 80))
      }
      ping()
    })()
    // 放：按顺序一段一段
    let via = null
    for (let i = 0; ; i++) {
      while (live() && i >= segs.length && !done) await new Promise((ok) => { wake = ok; setTimeout(ok, 300) })
      if (!live()) return
      if (i >= segs.length) break
      const r = await segs[i].r; if (!live()) return
      const p = await playFetched(r, segs[i].t, '').catch((e) => ({ via: 'none', why: e.message, done: Promise.resolve() }))
      if (!live()) return
      if (i === 0) { setPhase('speak'); window.__yuCallMs = Date.now() - t0; via = p }
      await p.done
    }
    if (!live()) return
    if (!got.trim()) { setErr({ msg: fail || '她没说话' }); setPhase('idle'); return }
    setNote(via?.via === 'system' ? '用的是手机自带的声音：' + String(via.why ?? '').slice(0, 60) : via?.via === 'none' ? '没读出来：' + String(via.why ?? '').slice(0, 60) : '')
    poll(); if (!tellBg()) listen()
  }
  // 秘书做完了：她在听你说话但你还没开口时，插一句告诉你（用 /api/call/report 起一轮，和普通的一轮一样边收边读）
  const tellBg = () => {
    const j = bgReady.current.shift(); if (!j) return false
    ses.current?.cancel(); ses.current = null
    think(null, j.id); return true
  }
  useEffect(() => { const t = setInterval(async () => { if (!alive.current) return; try { const r = await api('GET', '/api/call/bg'); bgRun.current = r.jobs.filter((j) => j.status === 'run').length; setBgN(bgRun.current); for (const j of r.jobs) if (j.status !== 'run' && !j.told && !bgReady.current.some((x) => x.id === j.id)) bgReady.current.push(j); if (bgReady.current.length && ses.current && !mine) tellBg() } catch {} }, 4000); return () => clearInterval(t) }, [mine])
  // 接通动画（设置 › 声音 里能关）：先“正在呼叫”约 1.4 秒，同时在后台预热模型和声音的连接；接通后再开始听
  const [dial, setDial] = useState(() => callDialOn() ? 'calling' : null)
  // 像真打电话：响一阵（每次 1.2–4 秒不等）再接通；有回铃音，接通时“叮”一声、震一下
  useEffect(() => { api('POST', '/api/call/warm', { lane }).catch(() => {}); if (!dial) { listen(); return } const tn = dialTones(); tn.start(); navigator.vibrate?.(15); const wait = 1200 + Math.random() * 2800
    const t1 = setTimeout(() => { if (!alive.current) return; tn.connected(); setDial('connected'); navigator.vibrate?.([12, 50, 12]) }, wait), t2 = setTimeout(() => { if (!alive.current) return; setDial(null); listen() }, wait + 700)
    return () => { clearTimeout(t1); clearTimeout(t2); tn.stop() } }, [])
  const toggleMute = () => { const m = !muted; setMuted(m); mutedRef.current = m; if (m) { clearTimeout(retry.current); ses.current?.cancel(); ses.current = null; setPhase('idle') } else { setErr(null); listen() } }
  const hang = () => { alive.current = false; clearTimeout(retry.current); ses.current?.cancel(); stopSay(); pop() }
  // 中间的按钮：在听 → 说完了；在说 → 打断她，换你说；停着 → 继续说
  const main = phase === 'listen' ? ['square', '说完了', () => ses.current?.stop()]
    : phase === 'speak' ? ['hand', '打断', () => { speakTok.current++; stopSay(); misses.current = 0; listen() }]
    : phase === 'think' ? ['loader-circle', '思考中…', null]
    : ['mic', muted ? '已静音' : '继续说', muted ? null : () => { misses.current = 0; setErr(null); listen() }]
  const PH = { listen: '在听你说', think: '思考中', speak: '在说', idle: muted ? '已静音' : '停着' }
  if (dial) PH.listen = PH.think = PH.speak = PH.idle = dial === 'calling' ? '正在呼叫 ' + name : '已接通'
  const [rbg] = useRoomBg(), withBg = life && callBgOn()
  return h('div', { className: 'page callpage' + (withBg ? ' withbg' : '') }, withBg ? h(RoomBg, { bg: rbg }) : null,
    h('div', { className: 'callhead' }, h('small', null, Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0'))),
    h('div', { className: 'callme ' + phase + (dial ? ' dialing ' + dial : '') }, dial ? h('div', { className: 'dialrings', 'aria-hidden': true }, h('i'), h('i'), h('i')) : null, h(CallStage, { phase: dial ? 'idle' : phase, life, level }), h('b', null, name), h('span', { className: 'callst', role: 'status' }, PH[phase], dial === 'calling' ? h('span', { className: 'dialdots' }, h('i', null, '.'), h('i', null, '.'), h('i', null, '.')) : null, phase === 'think' && !dial ? h('span', { className: 'typing' }, h('span'), h('span'), h('span')) : null), note ? h('small', { className: 'callnote' }, note) : null, bgN ? h('small', { className: 'callnote' }, '秘书在办 ' + bgN + ' 件事，好了会告诉你') : null),
    h('div', { className: 'subs', 'aria-live': 'polite' }, mine ? h('p', { className: 'subme' }, mine) : null, hers ? h('p', { className: 'subher' }, hers) : null,
      err ? h('p', { className: 'suberr' }, err.msg, err.fix && IN_APP() ? h('button', { className: 'callfix', onClick: () => openAppSettings(err.fix.pkg) }, err.fix.pkg ? '去打开它的麦克风权限' : '去打开麦克风权限') : null) : null,
      null),
    h('div', { className: 'callbar' },
      h('button', { className: 'callbtn' + (muted ? ' on' : ''), onClick: toggleMute, 'aria-pressed': muted, 'aria-label': muted ? '取消静音' : '静音' }, I(muted ? 'mic-off' : 'mic'), h('span', null, muted ? '取消静音' : '静音')),
      h('button', { className: 'callbtn main' + (phase === 'think' ? ' busy' : ''), onClick: main[2] ?? undefined, disabled: !main[2], 'aria-label': main[1] }, I(main[0]), h('span', null, main[1])),
      h('button', { className: 'callbtn hang', onClick: hang, 'aria-label': '挂断' }, I('phone-off'), h('span', null, '挂断'))))
}
