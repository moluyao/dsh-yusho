// ── 动态形象（LivLiv 导出的分层立绘 .livliv）：自己写的小渲染器，不用第三方库。
// 做的事：呼吸、头轻轻晃（左右、前后、歪头）、头发跟着慢半拍飘、自己眨眼、眼珠到处看（被眼白遮住）、
// 说话时嘴型换帧、开心时换笑脸。状态：idle 待机 / listen 在听（看着你）/ think 在想（往上看）/ speak 在说 / happy 开心
// 和 app.js 拼在同一个作用域里（yusho-ui/build.mjs 会查重名）
const LIVE = {} // id#rev -> Promise<{ m, tex }>
async function liveFetch(path) {
  const r = await fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path }) })
  if (!r.ok) throw new Error('取不到 ' + path); return r
}
function liveLoad(id, rev) {
  const k = id + '#' + rev
  return (LIVE[k] ??= (async () => {
    const q = (f) => '/api/companion/live?id=' + id + '&f=' + encodeURIComponent(f)
    const m = await (await liveFetch(q('model.json'))).json()
    if (m.format !== 'livliv-model') throw new Error('不是 LivLiv 的模型')
    const files = new Set(); for (const L of m.layers) { for (const x of [L.texture, L.mask, L.talk, ...(L.frames ?? [])]) if (x) files.add(x) }
    const tex = {}
    await Promise.all([...files].map(async (f) => { try { tex[f] = await createImageBitmap(await (await liveFetch(q(f))).blob()) } catch {} }))
    return { m, tex }
  })().catch((e) => { delete LIVE[k]; throw e }))
}
const HEAD_GROUPS = new Set(['head', 'hair_front', 'hair_side', 'hair_inner', 'hair_back'])
const HAIR_K = { hair_front: 0.5, hair_side: 0.9, hair_back: 1.2, hair_inner: 0.4 }
/** 画一帧。s = 动画状态（时间、视线、眨眼、嘴型…） */
function liveDraw(c, rig, s) {
  const { m, tex } = rig, [W, H] = m.canvas, A = m.anchors, R = m.rig ?? {}
  const hd = A.head, pivX = hd.cx, pivY = A.neck_y ?? hd.cy + hd.ry, rootY = A.hair_root_y ?? hd.cy - hd.ry
  c.clearRect(0, 0, W, H)
  const t = s.t
  // 呼吸：身体轻微上下伸缩；头跟着身体起伏
  const br = Math.sin(t * 1.7) * (R.breath ?? 0.6), bodyS = 1 + br * 0.006, lift = -br * 4
  // 头：慢慢晃 + 状态（在想往上看、在听微微前倾）
  const want = s.state === 'think' ? { yaw: -0.5, pitch: -0.6 } : s.state === 'listen' ? { yaw: 0, pitch: 0.25 } : { yaw: Math.sin(t * 0.37) * 0.6, pitch: Math.sin(t * 0.29 + 1) * 0.4 }
  s.yaw += (want.yaw - s.yaw) * 0.04; s.pitch += (want.pitch - s.pitch) * 0.04
  const roll = (Math.sin(t * 0.53) * 0.025 + (s.state === 'think' ? 0.05 : 0) + (s.state === 'speak' ? Math.sin(t * 5) * 0.008 : 0)) * (R.roll ?? 0.5) * 2
  const yawPx = s.yaw * 14 * (R.yaw ?? 0.3) * 3, pitchPx = s.pitch * 10 * (R.pitch ?? 0.2) * 3
  // 眼珠：看着某处（随便看 / 看你 / 往上看）
  const look = s.state === 'think' ? [-0.6, -0.7] : s.state === 'listen' || s.state === 'speak' ? [0, 0] : s.look
  s.lx += (look[0] - s.lx) * 0.12; s.ly += (look[1] - s.ly) * 0.12
  const smile = s.state === 'happy', blink = s.blink > 0
  // 开心：换整张笑脸（盖住眼睛和嘴）；眨眼：换闭眼；平时：睁眼 + 眼珠 + 嘴
  const skip = (L) => (blink || smile ? L.role === 'eye_L' || L.role === 'eye_R' || L.role === 'iris_L' || L.role === 'iris_R' : L.role === 'lid_L' || L.role === 'lid_R') || (smile && (L.role === 'mouth' || L.role === 'lid_L' || L.role === 'lid_R')) || (L.role === 'expr' && !smile)
  for (const L of m.layers) {
    if (skip(L)) continue
    const img = L.role === 'mouth' ? tex[L.frames?.[s.mouth] ?? L.texture] ?? tex[L.texture] : tex[L.texture]
    if (!img) continue
    c.save()
    if (L.group === 'body') { c.translate(pivX, A.bottom_y ?? H); c.scale(1, bodyS); c.translate(-pivX, -(A.bottom_y ?? H))
      if (L.bones?.length) { const ch = R.chains?.find((x) => x.id === L.bones[0]); if (ch) { const [px, py] = ch.points[0]; c.translate(px, py); c.rotate(Math.sin(t * (ch.freq ?? 0.6) * 2.2 + px) * 0.03 * (ch.drive ?? 2) / 3); c.translate(-px, -py) } } }
    else if (HEAD_GROUPS.has(L.group)) {
      const depth = L.depth ?? 0
      c.translate(pivX + yawPx * (1 + depth * 2), pivY + pitchPx * (1 + depth) + lift); c.rotate(roll); c.translate(-pivX, -pivY)
      const hk = HAIR_K[L.group]; if (hk) { const sway = (Math.sin(t * 1.1 + hk) * 0.012 * (R.wind ?? 1) - roll * 0.4) * hk; c.translate(pivX, rootY); c.rotate(sway); c.translate(-pivX, -rootY) }
    }
    if ((L.role === 'iris_L' || L.role === 'iris_R') && L.clip) {
      // 眼珠：画在离屏画布上，用眼白的遮罩裁掉眼眶外面的部分
      const eye = m.layers.find((x) => x.id === L.clip), mask = eye && tex[eye.mask]
      if (mask) {
        const o = s.off ??= new OffscreenCanvas(256, 256); o.width = eye.w; o.height = eye.h; const oc = o.getContext('2d')
        const [rx, ry] = L.range ?? [20, 15]
        oc.clearRect(0, 0, eye.w, eye.h); oc.drawImage(img, L.x - eye.x + s.lx * rx, L.y - eye.y + s.ly * ry, L.w, L.h)
        oc.globalCompositeOperation = 'destination-in'; oc.drawImage(mask, 0, 0, eye.w, eye.h); oc.globalCompositeOperation = 'source-over'
        c.drawImage(o, eye.x, eye.y); c.restore(); continue
      }
    }
    c.drawImage(img, L.x, L.y, L.w, L.h)
    c.restore()
  }
}
/** 当前角色有没有动态形象：{ id, rev } 或 null */
// 老网页视图（安卓 10 一类自带的 Chrome 74～89）画动态形象会走样（脸部变形、晃动不对），也没法升级内核：这些手机上一律用静态头像
const LIVE_OK = (() => { const m = /Chrome\/(\d+)/.exec(navigator.userAgent); return !m || Number(m[1]) >= 90 })()
const liveOf = (comp) => { const c = comp?.chars?.find((x) => x.id === comp.char); return LIVE_OK && c?.live && !liveBroken[c.id + '#' + c.liveRev] ? { id: c.id, rev: c.liveRev } : null }
const liveBroken = {}
/** 动态形象组件。id：角色；rev：模型版本（换了文件就变）；state：idle/listen/think/speak/happy；onFail：模型读不了时（退回静态图） */
function LiveAvatar({ id, rev, state = 'idle', className, onFail, label }) {
  const cv = useRef(null), st = useRef(null), stateRef = useRef(state)
  stateRef.current = state
  useEffect(() => {
    let rig = null, raf = 0, gone = false, last = 0
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const s = st.current = { t: 0, yaw: 0, pitch: 0, lx: 0, ly: 0, look: [0, 0], blink: 0, nextBlink: 2, nextLook: 1, mouth: 0, nextMouth: 0, state, smileTalk: false }
    liveLoad(id, rev).then((r) => {
      if (gone) return; rig = r
      const c = cv.current, [W, H] = r.m.canvas; c.width = W / 2; c.height = H / 2
      const ctx = c.getContext('2d'); ctx.scale(0.5, 0.5)
      const frame = (now) => {
        if (gone) return
        raf = requestAnimationFrame(frame)
        const dt = Math.min(0.1, (now - last) / 1000 || 0.016); if (stateRef.current === 'idle' && now - last < 32) return // 待机时 30 帧就够，省电
        last = now; s.t += reduce ? 0 : dt; s.state = stateRef.current
        // 眨眼：每 2–6 秒一次，0.12 秒
        if (s.blink > 0) s.blink -= dt; else if ((s.nextBlink -= dt) <= 0) { s.blink = 0.12; s.nextBlink = 2 + Math.random() * 4 }
        if ((s.nextLook -= dt) <= 0) { s.look = [Math.random() * 1.6 - 0.8, Math.random() * 1.2 - 0.6]; s.nextLook = 1.5 + Math.random() * 3 }
        if (s.state === 'speak') { if ((s.nextMouth -= dt) <= 0) { s.mouth = [1, 2, 3, 4, 2, 1, 0][Math.floor(Math.random() * 7)]; s.nextMouth = 0.07 + Math.random() * 0.08 } } else s.mouth = 0
        liveDraw(ctx, rig, s)
      }
      raf = requestAnimationFrame(frame)
    }).catch(() => onFail?.())
    return () => { gone = true; cancelAnimationFrame(raf) }
  }, [id, rev])
  return h('canvas', { ref: cv, className: 'livecv ' + (className ?? ''), role: 'img', 'aria-label': label ?? '动态形象' })
}
