// ── 助理标签（重构版）：她就是界面。形象铺满，摸、戳、抱、喂都直接在她身上做；拇指区放“和她说话”、打电话、饭碗（拖到嘴边喂）；
//    顶栏只有名字、此刻的心情、关系；右上角“装扮”（换角色、换背景：预设 / 自己的图片 / 自己的视频）；
//    低频的（日记、主动找你、角色与人设、记忆、App 设置）收进上拉的“她的小本子”。
//    画角色用 LivLiv 官方播放器（Apache-2.0，内核按文件给），行为层是我们自己的：每帧现算，不放录好的动作，反应都在本地立刻发生。
//    老网页视图（没有 WebGL2、Chrome 90 以下）退回静态图，互动换成点一下摸摸。
//    和 app.js 拼在同一个作用域里（yusho-ui/build.mjs 会查重名），所以名字都带 room 前缀

let ROOM_LIB = null
/** 官方播放器：从内核取来，变成一个模块再 import（App 里没有能直接 GET 的地址） */
function roomLib() {
  return (ROOM_LIB = ROOM_LIB || (async () => {
    const r = await liveFetch('/api/asset/livliv/player.mjs')
    const u = URL.createObjectURL(new Blob([await r.text()], { type: 'text/javascript' }))
    return import(/* @vite-ignore */ u)
  })().catch((e) => { ROOM_LIB = null; throw e }))
}
const ROOM_GL = (() => { try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false } })()
const ROOM_VIEW = { y: 0.06, zoom: 0.86 }
const roomRnd = (a, b) => a + Math.random() * (b - a)
const roomClamp = (v, a, b) => Math.max(a, Math.min(b, v))
const roomEase = (cur, to, k, dt) => cur + (to - cur) * Math.min(1, k * dt)

/** 舞台：画角色 + 行为层。on(事件) 交给页面：pet / hug / poke-face / dizzy / poke / feed / idle */
// 喂她的东西分三种动作：bite 咬一口嚼（小鱼、米饭、零食）、sip 端起来抿一口（茶、咖啡、奶）、coin 叼住金币亮一下（金币、宝石）
const roomFoodKind = (f) => { const t = String((f?.name ?? '') + (f?.icon ?? '')); return /茶|咖啡|奶|饮|汁|水|酒|汤|☕|🫖|🍵|🧋|🥤|🍷|🍶|🥛/.test(t) ? 'sip' : /币|宝石|钻|🪙|💰|💎/.test(t) ? 'coin' : /鱼|🐟|🐠|🍣/.test(t) ? 'fish' : /饭|面|粥|🍚|🍜|🍙/.test(t) ? 'rice' : 'snack' }
async function roomStage({ canvas, fx, id, rev, on, food }) {
  const { Player } = await roomLib()
  const p = new Player(canvas, { followPointer: false, maxPixelRatio: 2 })
  const blob = await (await liveFetch('/api/companion/live?id=' + id + '&f=raw&rev=' + rev)).blob()
  await p.load(blob)
  // 人物稍微缩小、往上挪：画布最下面留一条透明的边放 LivLiv 标记（免费版条款要求保留），人物截断的腰线在它上面淡掉
  p.view = Object.assign({ x: 0, y: 0, zoom: 1, head: false }, globalThis.__roomView ?? ROOM_VIEW); globalThis.__roomPlayer = p
  const A = p.seen().model.anchors, H = A.head, F = A.face, g = fx.getContext('2d')
  const S = { t: 0, sip: 0, mood: 1, state: 'idle', pat: 0, patTo: 0, patDir: 0, patLast: 0, patScore: 0, blush: 0, hug: 0, hugTo: 0, dizzy: 0, flinch: { x: 0, v: 0 }, surprise: 0, eat: 0, gape: 0, talkUntil: 0, vowelT: 0, tilt: { x: 0, y: 0 }, tiltS: { x: 0, y: 0 }, body: 0, bodyV: 0, nextAct: roomRnd(6, 12), quiet: 0, yawn: 0, hum: 0, look: null, lookUntil: 0, sleep: 0, headX: 0, wasLooking: false, wx: 0, wxTo: 0, nextWander: roomRnd(5, 9), joy: 0, wakeT: -9, hr: new Date().getHours(), hrAt: 0, lvIn: 0, lvTo: 0, lastNod: 0, speaking: false, lip: null, lipS: 0 }
  const parts = []
  const view = () => p.seen().lastView
  const toClient = (mx, my) => { const [sx, sy, tx, ty] = view(), r = canvas.getBoundingClientRect(); return [((mx * sx + tx) + 1) / 2 * r.width, ((my * sy + ty) + 1) / 2 * r.height] }
  const toModel = (e) => { const r = canvas.getBoundingClientRect(); return p.canvasToModel(e.clientX - r.left, e.clientY - r.top) }
  const mouthM = [H.cx, (A.jaw.top + A.jaw.chin) / 2]
  // 人物截断的下沿在画布上的位置（0–1）交给样式：从那往上一点开始淡掉，正好盖住截断线；最下面一条留给 LivLiv 标记
  const markBottom = () => { try { const r = canvas.getBoundingClientRect(); if (!r.height) return; const y = toClient(H.cx, A.bottom_y)[1] / r.height; canvas.parentElement.style.setProperty('--mb', Math.max(0.3, Math.min(1, y)).toFixed(3)) } catch {} }
  setTimeout(markBottom, 120); setTimeout(markBottom, 800); addEventListener('resize', markBottom)
  const cheeks = A.eyes?.length === 2 ? [[(A.eyes[0][0] + A.eyes[0][2]) / 2 - 10, A.eyes[0][3] + 40], [(A.eyes[1][0] + A.eyes[1][2]) / 2 + 10, A.eyes[1][3] + 40]] : []
  const browY = A.brows?.[0]?.[1] ?? H.cy - H.ry * 0.15
  function zoneOf([x, y]) {
    const inHead = ((x - H.cx) / H.rx) ** 2 + ((y - H.cy) / H.ry) ** 2 <= 1
    if (inHead && y < browY + 10) return 'head'
    if (F && x >= F[0] && x <= F[2] && y >= F[1] && y <= F[3]) return 'face'
    if (y > A.neck_y - 20 && y < A.bottom_y && Math.abs(x - H.cx) < (A.chest?.rx ?? H.rx) + 60) return 'body'
    if (y > A.top_y && y < A.neck_y + 200 && Math.abs(x - H.cx) < H.rx * 1.35) return 'hair'
    return null
  }
  function burst(kind, mx, my, n = 1) { const [x, y] = toClient(mx, my); for (let i = 0; i < n; i++) parts.push({ kind, x: x + roomRnd(-20, 20), y: y + roomRnd(-10, 10), vx: roomRnd(-18, 18), vy: kind === 'crumb' ? roomRnd(10, 40) : roomRnd(-60, -30), life: 0, max: kind === 'crumb' ? 0.8 : roomRnd(1.1, 1.6), s: roomRnd(0.8, 1.2) }) }
  // ── 喂她：每种东西一套自己的动作（时间轴在 S.feed 里，人物的姿态在 update 里按它算，东西在特效层画）
  //   fish  小鱼：游过来 → 张大嘴“啊呜”一口吞 → 嚼两下 → 眯眼笑
  //   rice  白米饭：碗端到下巴前 → 低头一口、两口、三口 → 碗放下 → 满足
  //   snack 零食：到嘴边咬一口 → 嚼
  //   sip   茶、咖啡：杯子端到嘴边 → 先吹一吹（热气被吹开）→ 闭眼仰头慢慢喝 → 放下、呼一口气、哼一声
  //   coin  金币、宝石：不进嘴——转着飞过来，她眼睛跟着、眼里放光 → 收进怀里（金光一圈）→ 开心地蹦一下
  const FEED_DUR = { fish: 1.7, rice: 2.7, snack: 1.6, sip: 3.1, coin: 2.1 }
  let foodNow = food ?? null
  const ease = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3
  const chestM = () => [H.cx, A.neck_y + (A.bottom_y - A.neck_y) * 0.22]
  function coinAt(t, r) {
    const F = S.feed, sz = r.width / 360, [cx, cy] = toClient(...chestM()), e = ease(t / 0.7), mx0 = (F.x0 + cx) / 2, my0 = Math.min(F.y0, cy) - 90 * sz
    if (t < 0.7) { const u = e, a = (1 - u) ** 2, b = 2 * u * (1 - u), c = u * u; return [a * F.x0 + b * mx0 + c * cx, a * F.y0 + b * my0 + c * cy] }
    return [cx, cy + Math.sin((t - 0.7) * 9) * 3 * sz]
  }
  function feed(from) {
    const kind = roomFoodKind(foodNow), r = canvas.getBoundingClientRect(), [mx, my] = toClient(...mouthM)
    const ch = kind === 'sip' && /🫖|🍶/.test(foodNow?.icon ?? '🫖') ? '☕' : foodNow?.icon || (kind === 'coin' ? '🪙' : '🍪') // 喝的是一杯，不端着茶壶喝
    S.feed = { kind, ch, t0: S.t, x0: from ? from[0] - r.left : mx, y0: from ? from[1] - r.top : my + r.height * 0.32 }
    S.quiet = 0; S.look = [0, 0.1]; S.lookUntil = S.t + 0.6
    const sz = r.width / 360, at = (sec, fn) => setTimeout(() => { if (S.feed && S.feed.t0 <= S.t) fn() }, sec * 1000)
    if (kind === 'fish' || kind === 'snack') { at(1.3, () => burst('heart', H.cx, H.cy - H.ry * 0.4, 2)); if (kind === 'fish') at(1.35, () => p.act('nod')) }
    else if (kind === 'rice') { at(2.25, () => burst('heart', H.cx, H.cy - H.ry * 0.4, 2)) }
    else if (kind === 'sip') {
      // 吹一吹：热气往旁边散；喝的时候热气慢慢往上；放下后哼一声
      for (let k = 0; k < 4; k++) at(0.45 + k * 0.13, () => { const [cx, cy] = toClient(...mouthM); parts.push({ kind: 'steam', x: cx + 30 * sz, y: cy + 6 * sz, vx: 40 + k * 8, vy: -10, life: 0, max: 0.9, ph: k * 1.7, s: 1 }) })
      for (let k = 0; k < 3; k++) at(1.1 + k * 0.4, () => { const [cx, cy] = toClient(...mouthM); parts.push({ kind: 'steam', x: cx + 26 * sz, y: cy + 2 * sz, vx: 0, vy: -18, life: 0, max: 1.4, ph: k * 2, s: 1 }) })
      at(2.5, () => { burst('note', H.cx + H.rx * 0.6, H.cy - H.ry * 0.5); burst('heart', H.cx, H.cy - H.ry * 0.4, 1) })
    } else if (kind === 'coin') {
      at(0.2, () => { S.surprise = 0.7 })
      at(1.05, () => { const [x, y] = chestM(); burst('star', x, y, 4); S.joy = 1.4 })
      at(1.15, () => p.act('hop')); at(1.6, () => p.act('tilt'))
    }
  }
  /** 人物的姿态（每帧）：嘴、眼睛、低头抬头、眉毛、视线 */
  function feedPose(P, add, r) {
    const F = S.feed; if (!F) return
    const t = S.t - F.t0; if (t > FEED_DUR[F.kind]) { S.feed = null; return }
    const shut = (k) => { P.eyeLOpen *= 1 - k; P.eyeROpen *= 1 - k }
    if (F.kind === 'fish' || F.kind === 'snack') {
      const gulp = F.kind === 'fish'
      if (t > 0.22 && t < 0.5) P.mouthOpen = Math.max(P.mouthOpen, (gulp ? 0.9 : 0.5) * Math.min(1, (t - 0.22) / 0.12)) // 张嘴等着
      if (t >= 0.5 && t < 1.2) { const c = Math.abs(Math.sin((t - 0.5) * 13)); P.mouthOpen = Math.max(P.mouthOpen, 0.2 * c); add.angleY -= 1.5 * c; P.smile = Math.max(P.smile, 0.6) } // 嚼
      if (t >= 0.5) S.blush = Math.max(S.blush, 0.5)
      if (t >= 1.2) { const w = Math.min(1, (t - 1.2) / 0.2); P.smile = Math.max(P.smile, w); shut(0.7 * w) } // 眯眼笑
    } else if (F.kind === 'rice') {
      if (t > 0.35 && t < 2.0) { S.look = [0, 0.55]; S.lookUntil = S.t + 0.2 } // 看着碗
      for (const b of [0.55, 1.05, 1.55]) { const d = t - b; if (d > 0 && d < 0.42) { const w = Math.sin(d / 0.42 * Math.PI); add.angleY -= 8 * w; P.mouthOpen = Math.max(P.mouthOpen, 0.32 * Math.sin(Math.min(1, d / 0.16) * Math.PI)) } } // 低头扒一口
      if (t > 0.55 && t < 2.0) S.blush = Math.max(S.blush, 0.35)
      if (t >= 2.0) { const w = Math.min(1, (t - 2.0) / 0.3); P.smile = Math.max(P.smile, w); shut(0.85 * w); S.blush = Math.max(S.blush, 0.6 * w) } // 吃饱了
    } else if (F.kind === 'sip') {
      if (t > 0.4 && t < 1.0) P.mouthOpen = Math.max(P.mouthOpen, 0.12) // 吹一吹
      if (t >= 1.0 && t < 2.2) { const w = Math.sin((t - 1.0) / 1.2 * Math.PI); shut(0.85 * w); add.angleY += 6 * w; P.mouthOpen = Math.max(P.mouthOpen, 0.05) } // 闭眼仰头慢慢喝
      if (t >= 2.3) { const w = Math.min(1, (t - 2.3) / 0.3); P.smile = Math.max(P.smile, w); shut(0.6 * w); S.blush = Math.max(S.blush, 0.6 * w) } // 放下，呼一口气
    } else if (F.kind === 'coin') {
      if (t < 1.1) { const [x, y] = coinAt(t, r); S.look = [roomClamp(x / r.width * 2 - 1, -1, 1), roomClamp(y / r.height * 2 - 1, -1, 1)]; S.lookUntil = S.t + 0.25 } // 眼睛跟着金币
      if (t > 0.15 && t < 1.2) { add.browLY = (add.browLY ?? 0) + 0.5; add.browRY = add.browLY } // 眉毛扬起来
      if (t >= 1.05) { P.smile = Math.max(P.smile, 1); S.blush = Math.max(S.blush, 0.5) }
    }
  }
  /** 东西本身（特效层） */
  function drawFeed(r) {
    const F = S.feed; if (!F) return
    const t = S.t - F.t0, sz = r.width / 360, [mx, my] = toClient(...mouthM)
    const put = (x, y, sc = 1, rot = 0, a = 1, sx = 1) => { if (a <= 0 || sc <= 0) return; g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(rot); g.scale(sc * sx, sc); g.font = Math.round(38 * sz) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(F.ch, 0, 0); g.restore() }
    if (F.kind === 'fish' || F.kind === 'snack') {
      if (t < 0.56) { const e = ease(t / 0.48); put(F.x0 + (mx - F.x0) * e, F.y0 + (my - F.y0) * e, t < 0.48 ? 1 : Math.max(0, 1 - (t - 0.48) / 0.08), F.kind === 'fish' ? Math.sin(t * 26) * 0.35 : 0) }
    } else if (F.kind === 'rice') {
      const hx = mx, hy = my + 24 * sz, /* 碗端到下巴前，不是胸口 */ e = ease(t / 0.38), eaten = [0.75, 1.25, 1.75].filter((b) => t > b).length
      const x = F.x0 + (hx - F.x0) * e, y = (F.y0 + (hy - F.y0) * e) + (t > 2.0 ? (t - 2.0) * 60 * sz : 0)
      put(x, y, 1 - eaten * 0.04, 0, t > 2.0 ? Math.max(0, 1 - (t - 2.0) / 0.4) : 1)
    } else if (F.kind === 'sip') {
      const up = ease(t / 0.4), tilt = t < 1.0 ? 0 : t < 2.2 ? Math.sin((t - 1.0) / 1.2 * Math.PI) : 0, down = t > 2.2 ? Math.min(1, (t - 2.2) / 0.4) : 0
      put(mx + (32 - 9 * tilt) * sz, my + (18 + 34 * (1 - up) - 10 * tilt + 26 * down) * sz, 1, -0.6 * tilt, up * (1 - down))
    } else if (F.kind === 'coin') {
      if (t < 1.18) { const [x, y] = coinAt(t, r), sc = t < 1.0 ? 1 : Math.max(0, 1 - (t - 1.0) / 0.18); put(x, y, sc * 0.85, 0, 1, Math.max(0.15, Math.abs(Math.cos(t * 14)))) }
      // 收进怀里：一圈金光
      if (t > 1.0 && t < 1.6) { const [x, y] = toClient(...chestM()), k = (t - 1.0) / 0.6; g.save(); g.strokeStyle = 'rgba(255,214,92,' + (0.8 * (1 - k)) + ')'; g.lineWidth = 3 * sz; g.beginPath(); g.arc(x, y, (8 + 46 * k) * sz, 0, 7); g.stroke(); g.restore() }
      // 眼里放光
      if (t > 0.25 && t < 1.4 && A.eyes?.length === 2) for (const [i, e] of A.eyes.entries()) { const [x, y] = toClient(i ? e[2] - 6 : e[0] + 6, e[1] + 8), tw = 0.5 + 0.5 * Math.sin(t * 16 + i * 2); g.save(); g.globalAlpha = tw; g.fillStyle = '#FFF4C2'; g.font = Math.round(13 * sz) + 'px sans-serif'; g.textAlign = 'center'; g.fillText('✦', x, y); g.restore() }
    }
  }
  function heart(x, y, s) { g.beginPath(); g.moveTo(x, y + 3 * s); g.bezierCurveTo(x - 8 * s, y - 4 * s, x - 4 * s, y - 10 * s, x, y - 5 * s); g.bezierCurveTo(x + 4 * s, y - 10 * s, x + 8 * s, y - 4 * s, x, y + 3 * s); g.fill() }
  function drawFx(dt) {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1)
    if (fx.width !== Math.round(r.width * dpr) || fx.height !== Math.round(r.height * dpr)) { fx.width = Math.round(r.width * dpr); fx.height = Math.round(r.height * dpr) }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height)
    if (S.blush > 0.01) for (const [cx, cy] of cheeks) { const [x, y] = toClient(cx + S.headX * 4, cy), rr = 26 * (r.width / 360); const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(255,120,150,' + (0.42 * S.blush) + ')'); gr.addColorStop(1, 'rgba(255,120,150,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rr * 1.3, rr * 0.8, 0, 0, 7); g.fill() }
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i]; q.life += dt; if (q.life > q.max) { parts.splice(i, 1); continue }
      if (q.kind !== 'item') { q.x += q.vx * dt; q.y += q.vy * dt }
      g.globalAlpha = Math.min(1, (q.max - q.life) * 3) * Math.min(1, q.life * 8)
      if (q.kind === 'heart') { g.fillStyle = '#FF6F91'; heart(q.x, q.y, 1.3 * q.s) }
      else if (q.kind === 'item') drawItem(q, r)
      else if (q.kind === 'steam') { const k = q.life / q.max, sz = r.width / 360; g.strokeStyle = 'rgba(255,255,255,' + (0.55 * (1 - k)) + ')'; g.lineWidth = 2.2 * sz; g.lineCap = 'round'; g.beginPath(); for (let j = 0; j <= 8; j++) { const yy = q.y - j * 3.2 * sz, xx = q.x + Math.sin(j * 0.8 + q.life * 5 + q.ph) * 3.5 * sz; j ? g.lineTo(xx, yy) : g.moveTo(xx, yy) } g.stroke() }
      else { g.fillStyle = q.kind === 'star' ? '#FFD45C' : q.kind === 'note' ? '#6E8DFF' : '#A9B6E2'; g.font = (q.kind === 'z' ? '600 ' : '') + Math.round((q.kind === 'z' ? 14 : 17) * q.s) + 'px sans-serif'; g.fillText(q.kind === 'star' ? '✦' : q.kind === 'note' ? '♪' : 'z', q.x, q.y) }
      g.globalAlpha = 1
    }
    drawFeed(r)
    if (S.dizzy > 0.05) { const [x, y] = toClient(H.cx, H.cy - H.ry * 0.95); g.fillStyle = '#FFD45C'; g.font = '15px sans-serif'; g.globalAlpha = Math.min(1, S.dizzy * 1.5); for (let k = 0; k < 3; k++) { const a = S.t * 4 + k * 2.1; g.fillText('✦', x + Math.cos(a) * 34 - 6, y + Math.sin(a) * 9) } g.globalAlpha = 1 }
  }
  // 作息：深夜（23–6 点）没人理她 25 秒就打瞌睡，白天发呆 4 分钟也会眯一会儿；深夜、午后更爱打哈欠，早上更爱蹦
  const late = () => S.hr >= 23 || S.hr < 6, dozy = () => !busy() && !pointer.on && S.state === 'idle' && (late() ? S.quiet > 25 : S.quiet > 240)
  const IDLE = [
    { id: 'nod', w: 2, run: () => p.act('nod') }, { id: 'tilt', w: 2, run: () => p.act('tilt') }, { id: 'hop', w: () => (S.hr >= 6 && S.hr < 10 ? 3 : 1), run: () => p.act('hop') },
    { id: 'look', w: 3, run: () => { S.look = [roomRnd(-0.9, 0.9), roomRnd(-0.6, 0.3)]; S.lookUntil = S.t + roomRnd(1.2, 2.4) } },
    { id: 'yawn', w: () => (late() || S.hr === 13 || S.hr === 14 || S.hr >= 22 ? 4 : 1), run: () => { S.yawn = 1.8 } }, { id: 'hum', w: 1, run: () => { S.hum = 3.2 } },
  ]
  const wOf = (x) => (typeof x.w === 'function' ? x.w() : x.w)
  const pickIdle = () => { const tot = IDLE.reduce((a, x) => a + wOf(x), 0); let r = Math.random() * tot; for (const x of IDLE) { r -= wOf(x); if (r <= 0) return x } return IDLE[0] }
  const pointer = { on: false, look: [0, 0], down: null, moved: 0, last: null, lp: 0, taps: [], hugging: false }
  const drag = { on: false, look: [0, 0], near: false }
  const busy = () => !!S.feed || S.pat > 0.05 || S.hug > 0.05 || S.dizzy > 0.05 || S.eat > 0.05 || S.sip > 0.05 || S.t < S.talkUntil || drag.on
  p.use({ order: 50, update(fr) {
    const dt = Math.min(0.05, fr.dt || 0.016); S.t += dt; const P = fr.params
    if (S.t - S.hrAt > 20) { S.hr = new Date().getHours(); S.hrAt = S.t }
    const energy = 0.45 + 0.55 * S.mood
    const want = drag.on ? drag.look : pointer.on ? pointer.look : S.state === 'think' ? [-0.55, -0.75] : S.state === 'listen' ? [0, 0.05] : S.look && S.t < S.lookUntil ? S.look : null
    if (want) p.lookAt(want[0], want[1]); else if (S.wasLooking) p.lookAt(null)
    S.wasLooking = !!want
    S.tiltS.x = roomEase(S.tiltS.x, S.tilt.x, 3, dt); S.tiltS.y = roomEase(S.tiltS.y, S.tilt.y, 3, dt)
    const bodyTo = want ? want[0] * 5 : 0
    S.bodyV += ((bodyTo - S.body) * 18 - S.bodyV * 6) * dt; S.body += S.bodyV * dt; S.headX = want ? want[0] : 0
    const add = { bodyX: S.body * energy, bodyZ: -S.tiltS.x * 7 + Math.sin(S.t * 0.7) * 1.2 * energy, angleZ: -S.tiltS.x * 10, angleX: 0, angleY: 0 }
    fr.move.x -= S.tiltS.x * 0.022; fr.move.y -= S.tiltS.y * 0.012 // 陀螺仪：往低处挪一点，头发、配饰的物理跟着甩
    // 闲着的时候在水里慢慢游：隔几秒换个位置，先看过去再挪；有人碰她、在忙、在睡就回到中间
    const free = S.state === 'idle' && !busy() && !pointer.on && S.sleep < 0.3
    if (!free) S.wxTo = 0; else if (S.quiet > 3 && (S.nextWander -= dt) <= 0) { const to = Math.random() < 0.35 ? 0 : roomRnd(-1, 1) * 0.06; if (Math.abs(to - S.wx) > 0.02) { S.look = [Math.sign(to - S.wx) * 0.7, roomRnd(-0.25, 0.1)]; S.lookUntil = S.t + 1.3 } S.wxTo = to; S.nextWander = roomRnd(7, 15) }
    S.wx = roomEase(S.wx, S.wxTo, 0.7, dt); fr.move.x += S.wx; fr.move.y += Math.sin(S.t * 0.9) * 0.004 // 在水里轻轻浮着
    add.bodyZ += (S.wxTo - S.wx) * 60 // 往哪边游，身子往哪边歪一点
    // 听你说话：音量大时身子往前探一点，时不时点一下头（嗯、嗯）
    S.lvIn = roomEase(S.lvIn, S.state === 'listen' ? S.lvTo : 0, 6, dt)
    if (S.state === 'listen') { add.angleY -= 3 + S.lvIn * 5; if (S.lvIn > 0.3 && S.t - S.lastNod > 2.4) { S.lastNod = S.t; p.act('nod') } }
    S.joy = Math.max(0, S.joy - dt * 0.6)
    S.pat = roomEase(S.pat, S.patTo, S.patTo > S.pat ? 8 : 2.5, dt); if (S.t - S.patLast > 0.35) S.patTo = 0
    S.hug = roomEase(S.hug, S.hugTo, S.hugTo > S.hug ? 5 : 2, dt)
    S.flinch.v += (-S.flinch.x * 90 - S.flinch.v * 9) * dt; S.flinch.x += S.flinch.v * dt; S.surprise = Math.max(0, S.surprise - dt * 1.6)
    S.dizzy = Math.max(0, S.dizzy - dt * 0.3); S.eat = Math.max(0, S.eat - dt / 3); S.sip = Math.max(0, (S.sip ?? 0) - dt); S.yawn = Math.max(0, S.yawn - dt); S.hum = Math.max(0, S.hum - dt)
    S.blush = roomEase(S.blush, Math.max(S.pat, S.hug, S.eat > 0 || S.sip > 0 ? 0.5 : 0, S.surprise * 0.6), 3, dt)
    const sipK = S.sip > 0 ? Math.sin(Math.min(1, (2.4 - S.sip) / 1.9) * Math.PI) : 0 // 0 → 1 → 0：端起来、喝、放下
    const yawnK = S.yawn > 0 ? Math.sin(Math.min(1, (1.8 - S.yawn) / 1.8) * Math.PI) : 0
    const close = Math.max(S.pat * 0.85, S.hug * 0.9, S.eat * 0.55, sipK * 0.8, yawnK * 0.9, S.sleep)
    if (close > 0.01) { P.eyeLOpen *= 1 - close; P.eyeROpen *= 1 - close }
    if (S.dizzy > 0.05) { P.eyeLOpen = Math.min(P.eyeLOpen, 0.35); P.eyeROpen = Math.min(P.eyeROpen, 0.35); add.angleZ += Math.sin(S.t * 8) * 11 * S.dizzy; add.angleX += Math.cos(S.t * 6.5) * 9 * S.dizzy; P.eyeBallX = Math.cos(S.t * 9); P.eyeBallY = Math.sin(S.t * 9) }
    add.angleZ += S.patDir * 9 * S.pat + Math.sin(S.t * 2.2) * 5 * S.hug + (S.hum > 0 ? Math.sin(S.t * 3.4) * 4 : 0) + 5 * S.sleep
    add.angleX += S.flinch.x * 14
    add.angleY += S.flinch.x * -4 + S.hug * 3 - yawnK * 6 - 9 * S.sleep
    add.browLY = S.surprise * 0.8 - S.hug * 0.2; add.browRY = add.browLY
    P.smile = Math.max(P.smile, S.pat, S.hug * 0.8, S.eat, S.sip > 0 ? 0.7 : 0, S.hum > 0 ? 0.6 : 0, Math.min(1, S.joy))
    S.gape = roomEase(S.gape, drag.on && drag.near && roomFoodKind(foodNow) !== 'coin' ? 0.75 : 0, 6, dt) // 金币拖过来不张嘴
    // 打电话时她在说：嘴跟着真实的声音大小动（拿得到的话）；拿不到就假装说
    if (S.speaking) { const v = S.lip?.(); S.vowelT += dt * 9; if (v != null) { S.lipS = roomEase(S.lipS, Math.min(1, v * 4.5), 18, dt); P.mouthOpen = Math.max(P.mouthOpen, S.lipS * 0.9); P.vowel = Math.sin(S.vowelT * 0.37) * 0.8 } else { P.mouthOpen = Math.max(P.mouthOpen, 0.2 + 0.5 * Math.abs(Math.sin(S.vowelT))) } add.angleY += Math.sin(S.t * 4) * 1.5; P.smile = Math.max(P.smile, 0.35) }
    else if (S.t < S.talkUntil) { S.vowelT += dt * 11; P.mouthOpen = Math.max(P.mouthOpen, 0.25 + 0.55 * Math.abs(Math.sin(S.vowelT))); P.vowel = Math.sin(S.vowelT * 0.37) * 0.8; add.angleY += Math.sin(S.t * 5) * 2 }
    if (S.eat > 0) P.mouthOpen = Math.max(P.mouthOpen, 0.35 * (0.5 + 0.5 * Math.sin(S.t * 15)) * Math.min(1, S.eat * 3))
    if (sipK > 0) P.mouthOpen = Math.max(P.mouthOpen, 0.12 * sipK)
    P.mouthOpen = Math.max(P.mouthOpen, S.gape, yawnK * 0.9, S.surprise * 0.3)
    feedPose(P, add, canvas.getBoundingClientRect())
    if (S.hum > 0 && Math.random() < dt * 1.5) burst('note', H.cx + H.rx * 0.7, H.cy - H.ry * 0.6)
    if (S.sleep > 0.5 && Math.random() < dt * 0.6) burst('z', H.cx + H.rx * 0.6, H.cy - H.ry * 0.7)
    S.sleep = roomEase(S.sleep, S.state === 'sleep' || dozy() ? 1 : 0, S.sleep > 0.5 && !dozy() ? 4 : 0.5, dt) // 慢慢睡着，一碰就醒
    fr.add(add)
    if (busy() || pointer.on || S.state !== 'idle') S.quiet = 0; else S.quiet += dt
    if (S.state === 'idle' && S.quiet > 2 && (S.nextAct -= dt * energy) <= 0) { const x = pickIdle(); x.run(); on('idle', x.id); S.nextAct = roomRnd(11, 26) }
    drawFx(dt)
  } })
  const norm = (e) => { const r = canvas.getBoundingClientRect(); return [roomClamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1), roomClamp((e.clientY - r.top) / r.height * 2 - 1, -1, 1)] }
  const onDown = (e) => {
    try { canvas.setPointerCapture(e.pointerId) } catch {}
    const m = toModel(e)
    if (S.sleep > 0.4) { S.wakeT = S.t; S.surprise = 1; S.quiet = 0; setTimeout(() => p.act('shake'), 250); on('wake') } // 把她弄醒了
    pointer.on = true; pointer.look = norm(e); pointer.down = { at: S.t, zone: zoneOf(m), m, cx: e.clientX, cy: e.clientY }; pointer.moved = 0; pointer.last = [e.clientX, e.clientY]; S.patScore = 0
    clearTimeout(pointer.lp)
    if (pointer.down.zone && pointer.down.zone !== 'head') pointer.lp = setTimeout(() => { if (pointer.down && pointer.moved < 14) { S.hugTo = 1; p.act('shy'); burst('heart', H.cx, H.cy - H.ry * 0.5, 4); pointer.hugging = true; navigator.vibrate?.(12); on('hug') } }, 650)
  }
  const onMove = (e) => {
    pointer.look = norm(e); if (e.pointerType === 'mouse') pointer.on = true
    if (!pointer.down) return
    const dx = e.clientX - pointer.last[0], dy = e.clientY - pointer.last[1]; pointer.last = [e.clientX, e.clientY]; pointer.moved += Math.hypot(dx, dy)
    const m = toModel(e), z = zoneOf(m)
    if (z === 'head' || (pointer.down.zone === 'head' && z === 'face')) { if (pointer.moved > 18) { S.patTo = 1; S.patLast = S.t; S.patDir = -roomClamp((m[0] - H.cx) / H.rx, -1, 1); S.patScore++; if (S.patScore % 6 === 0) burst('heart', m[0], m[1] - 40, 2); if (S.patScore === 8) on('pet') } }
    else if ((z === 'hair' || z === 'body') && Math.hypot(dx, dy) > 3) p.poke(m[0], m[1], roomClamp(Math.hypot(dx, dy) / 12, 0.4, 2.2))
  }
  const onUp = (e) => {
    clearTimeout(pointer.lp); const d = pointer.down; pointer.down = null
    if (pointer.hugging) { pointer.hugging = false; S.hugTo = 0 }
    else if (d && pointer.moved < 12 && S.t - d.at < 0.35) tap(d)
    if (e.pointerType !== 'mouse') pointer.on = false
  }
  const onLeave = () => { if (!pointer.down) pointer.on = false }
  function tap(d) {
    if (S.t - S.wakeT < 0.8) return
    pointer.taps = pointer.taps.filter((t) => S.t - t < 1.1); pointer.taps.push(S.t)
    if (pointer.taps.length >= 3 && d.zone) { pointer.taps = []; S.dizzy = 1; burst('star', H.cx, H.cy - H.ry, 3); on('dizzy'); return }
    if (d.zone === 'face') { S.flinch.v += (d.m[0] < H.cx ? 1 : -1) * 6; S.surprise = 1; on('poke-face') }
    else if (d.zone === 'head' || d.zone === 'hair') { S.patTo = 0.6; S.patLast = S.t; p.act('nod'); burst('heart', d.m[0], d.m[1] - 30); on('pat') } // 轻点头顶也算摸摸
    else if (d.zone === 'body') { p.poke(d.m[0], d.m[1], 1.6); if (d.zone === 'body' && Math.random() < 0.4) p.act('hop'); on('poke') }
    else { S.look = pointer.look; S.lookUntil = S.t + 1.4; dispatchEvent(new CustomEvent('yu-ripple', { detail: { x: d.cx, y: d.cy } })) } // 点到水：推开涟漪，她看过去
  }
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp); canvas.addEventListener('pointerleave', onLeave)
  let shakeE = 0
  const tb = { x: null, y: 0 } // 平时拿手机的角度（慢慢跟上），歪是相对它算的
  const onTilt = (e) => { if (e.gamma == null) return; const g = e.gamma, b = e.beta ?? 45; if (tb.x == null) { tb.x = g; tb.y = b } tb.x += (g - tb.x) * 0.003; tb.y += (b - tb.y) * 0.003; S.tilt.x = roomClamp((g - tb.x) / 30, -1, 1); S.tilt.y = roomClamp((b - tb.y) / 35, -1, 1) }
  const onMotion = (e) => {
    const a = e.acceleration; if (!a || a.x == null) return; const m = Math.hypot(a.x, a.y, a.z)
    if (m > 6) { p.poke(H.cx + roomRnd(-200, 200), H.cy + roomRnd(-100, 200), roomClamp(m / 8, 0.5, 2.5)); shakeE += m * 0.02 }
    shakeE = Math.max(0, shakeE - 0.01); if (shakeE > 1.2) { S.dizzy = 1; shakeE = 0; on('dizzy') }
  }
  addEventListener('deviceorientation', onTilt); addEventListener('devicemotion', onMotion)
  return {
    setState(s) { S.state = s }, setMood(v) { S.mood = roomClamp(v, 0, 1) },
    setLevel(v) { S.lvTo = roomClamp(v, 0, 1) }, setSpeaking(on, lip) { S.speaking = !!on; S.lip = lip ?? null },
    // 回答好了：开心地蹦一下、冒爱心
    excited() { S.joy = 1.4; S.quiet = 0; p.act('hop'); burst('heart', H.cx, H.cy - H.ry * 0.6, 3) },
    // 你回来了：（睡着的先醒）看着你，蹦一下
    greet() { S.quiet = 0; const w = S.sleep > 0.4; if (w) { S.wakeT = S.t; S.surprise = 1 } S.look = [0, 0]; S.lookUntil = S.t + 2; S.joy = 1.2; setTimeout(() => { p.act('hop'); burst('heart', H.cx, H.cy - H.ry * 0.6, 2) }, w ? 700 : 250) },
    say(text) { S.talkUntil = S.t + Math.min(8, String(text).length * 0.16 + 0.3) },
    dragTo(x, y) { const r = canvas.getBoundingClientRect(); drag.on = true; drag.look = [roomClamp((x - r.left) / r.width * 2 - 1, -1, 1), roomClamp((y - r.top) / r.height * 2 - 1, -1, 1)]; const [mx, my] = toClient(...(roomFoodKind(foodNow) === 'coin' ? chestM() : mouthM)); drag.near = Math.hypot(x - r.left - mx, y - r.top - my) < r.width * (roomFoodKind(foodNow) === 'coin' ? 0.3 : 0.2); return drag.near }, // 金币拖到她怀里，吃的喝的拖到嘴边
    dragEnd(x, y) { const was = drag.near; drag.on = false; drag.near = false; if (was) feed(x != null ? [x, y] : null); return was },
    eatNow() { feed(null) }, setFood(f) { foodNow = f ?? null },
    destroy() { removeEventListener('resize', markBottom); removeEventListener('deviceorientation', onTilt); removeEventListener('devicemotion', onMotion); for (const [k, f] of [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['pointerleave', onLeave]]) canvas.removeEventListener(k, f); try { p.dispose() } catch {} },
  }
}

// ── 状态栏、导航栏的颜色跟着页面走（和页面顶上、底下同色，就没有接缝）：一般页面用页面底色；助理页看得见时用背景顶上的颜色
const ROOM_BAR_OF = { sea: '#1A57B8', night: '#0F2966', dawn: '#FFD9B8', sakura: '#FFF1F5', plain: '#EEF2FF' }
const ROOM_NAV_OF = { sea: '#050B24', night: '#030512', dawn: '#6D7FD8', sakura: '#C98AB8', plain: '#DCE4FB' } // 背景最底下的颜色 = 导航栏色（助理页铺满全屏）
let ROOM_NAV = null
let ROOM_BAR = null, roomBarsLast = ''
const roomHex = (c) => { c = String(c || '').trim(); if (/^#[0-9a-f]{6}$/i.test(c)) return c; const m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c); if (m) return '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3]; const r = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c); return r ? '#' + [r[1], r[2], r[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('') : null }
const roomDark = (c) => { const n = parseInt(String(c).slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 150 }
function syncBars() {
  const page = roomHex(getComputedStyle(document.documentElement).getPropertyValue('--page-top')) ?? '#F4F6FB'
  const room = document.querySelector('.roompage'), onRoom = ROOM_BAR && room && room.offsetParent !== null
  const call = [...document.querySelectorAll('.callpage')].find((x) => x.offsetParent !== null)
  const pageBottom = (() => { const v = getComputedStyle(document.documentElement).getPropertyValue('--page'); const hs = String(v).match(/#[0-9a-f]{3,8}\b/gi); return roomHex(hs?.at(-1) ?? '') ?? page })()
  // 页面最外层的底色跟着当前页面底部走：底栏的玻璃模糊在屏幕边上会采样到页面外面，外面是浅色就会让底栏下半截发白
  const rootBg = onRoom ? (ROOM_NAV ?? '') : ''; if (document.documentElement.style.backgroundColor !== rootBg) { document.documentElement.style.backgroundColor = rootBg; document.body.style.backgroundColor = rootBg }
  if (!IN_APP()) return
  const c = call ? (call.classList.contains('withbg') && ROOM_BAR ? ROOM_BAR : '#1C2554') : onRoom ? ROOM_BAR : page, n = call ? '#0B1026' : onRoom ? ROOM_NAV ?? page : pageBottom, q = 'c=' + encodeURIComponent(c) + '&n=' + encodeURIComponent(n) + '&d=' + (roomDark(c) ? 1 : 0) + '&nd=' + (roomDark(n) ? 1 : 0)
  if (q === roomBarsLast) return; roomBarsLast = q; location.href = 'shoal://bars?' + q
}
if (IN_APP()) { new MutationObserver(() => setTimeout(syncBars, 30)).observe(document.documentElement, { attributes: true }); setInterval(syncBars, 600) }

// ── 背景：预设（会动的海、夜海、晨光、樱花、素色）或自己的图片、视频
const ROOM_BGS = [['theme', '跟随主题'], ['sea', '海底'], ['night', '夜海'], ['dawn', '晨光'], ['sakura', '樱花'], ['plain', '素色']]
// 跟随主题：主题给了 --room-top 就用，没给就用主色的浅底；状态栏、导航栏跟着它
const roomVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
const themeTop = () => roomHex(roomVar('--room-top') || roomVar('--brand-soft') || '#E8EEFF'), themeBottom = () => roomHex(roomVar('--brand') || '#3A58EE')
const roomBgUrl = {}
function useRoomBg() {
  const [bg, setBg] = useState(null)
  const load = () => api('GET', '/api/companion/bg').then(async (j) => {
    if (j.kind === 'image' || j.kind === 'video') { const k = j.rev; if (!roomBgUrl[k]) { try { roomBgUrl[k] = URL.createObjectURL(await (await liveFetch('/api/companion/bg-file?rev=' + k)).blob()) } catch { j = { kind: 'preset', preset: 'sea' } } } j.url = roomBgUrl[k] }
    setBg(j)
  }).catch(() => setBg({ kind: 'preset', preset: 'sea' }))
  useEffect(() => { load() }, [])
  return [bg, load]
}
// 会动的水：WebGL 着色器（官网首页那一套）。分辨率压低、30 帧、看不见就停，省电；画不出来就留着下面的渐变
const ROOM_WATER_FS = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nuniform vec2 r;uniform float t;uniform float night;uniform vec2 tl;uniform vec3 rp[3];' +
  'float bub(vec2 a,float tt){vec2 g=a*9.;g.y-=tt*.28;vec2 id=floor(g);vec2 f=fract(g)-.5;float h=fract(sin(dot(id,vec2(127.1,311.7)))*43758.5);if(h<.94)return 0.;f.x+=sin(tt*1.2+h*30.)*.18;float rr=.04+.06*fract(h*7.);float d=length(f);return smoothstep(rr,rr-.03,d)*.08+smoothstep(rr+.01,rr,d)*smoothstep(rr-.025,rr,d)*.35;}' +
  'float c(vec2 uv,float tt){vec2 p=mod(uv*6.2831,6.2831)-250.;vec2 i=p;float s=1.,k=.005;for(int n=0;n<5;n++){float q=tt*(1.-3.5/float(n+1));i=p+vec2(cos(q-i.x)+sin(q+i.y),sin(q-i.y)+cos(q+i.x));s+=1./length(vec2(p.x/(sin(i.x+q)/k),p.y/(cos(i.y+q)/k)));}s/=5.;s=1.17-pow(s,1.4);return pow(abs(s),5.);}' +
  'void main(){vec2 uv=gl_FragCoord.xy/r;float asp=r.x/r.y;vec2 a=vec2(uv.x*asp,uv.y);float depth=uv.y;' +
  'vec2 w=a+.012*vec2(sin(a.y*7.+t*.8),cos(a.x*6.-t*.7))+tl*.035;float rg=0.;' +
  'for(int k=0;k<3;k++){float age=t-rp[k].z;if(rp[k].z>0.&&age>0.&&age<2.6){vec2 d=a-vec2(rp[k].x*asp,rp[k].y);float dist=length(d),ring=age*.32;float e=exp(-age*1.3)*smoothstep(.07,0.,abs(dist-ring));float wv=sin((dist-ring)*90.);w+=d/(dist+.001)*wv*.02*e;rg+=e*(.55+.45*wv);}}' + // 涟漪：一圈一圈往外推，越远越淡
  'float l=c(w*.5+vec2(0.,t*.01),mod(t,6000.)*.3);' +
  'vec3 deep=mix(vec3(.02,.045,.14),vec3(.012,.02,.07),night),mid=mix(vec3(.05,.14,.38),vec3(.03,.07,.2),night),top=mix(vec3(.10,.34,.72),vec3(.06,.16,.40),night);' +
  'vec3 col=mix(deep,mid,smoothstep(0.,.65,depth));col=mix(col,top,smoothstep(.55,.9,depth));' +
  'float edge=1.-smoothstep(.80,.93,depth);' + // 最顶上留一条纯色，和状态栏接得上
  'float rays=pow(max(0.,sin((uv.x+uv.y*.35)*9.+t*.25)*.5+.5),6.)*smoothstep(.2,1.,depth)*.18*edge;' +
  'col+=vec3(.55,.85,1.)*(l*.45*smoothstep(.05,1.,depth)*edge*mix(1.,.55,night)+rays);' +
  'col+=vec3(.7,.9,1.)*(bub(a+tl*.07,t)+bub(a*1.7+3.1+tl*.02,t*1.3)*.6)*smoothstep(0.,.5,depth)*edge;' +
  'col+=vec3(.6,.85,1.)*rg*.6*edge;' +
  'gl_FragColor=vec4(col,1.);}'
function RoomWater({ night }) {
  const cv = useRef(null)
  useEffect(() => {
    const c = cv.current, gl = c?.getContext('webgl', { antialias: false, alpha: false }); if (!gl) return
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x }
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}')); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, ROOM_WATER_FS)); gl.linkProgram(pr)
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return
    gl.useProgram(pr)
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const lp = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0)
    const ur = gl.getUniformLocation(pr, 'r'), ut = gl.getUniformLocation(pr, 't'), un = gl.getUniformLocation(pr, 'night'), utl = gl.getUniformLocation(pr, 'tl'), urp = gl.getUniformLocation(pr, 'rp')
    // 歪手机：近处的气泡挪得多、远处的少、光斑居中，看着像隔着鱼缸看水。点水面（她身边空的地方）：那里推开一圈涟漪
    // 歪多少按“相对你平时拿手机的角度”算：基准慢慢跟上，拿着不动就回到正中
    const tilt = { x: 0, y: 0, sx: 0, sy: 0, bx: null, by: null }, rips = new Float32Array(9); let rk = 0
    const onTilt = (e) => { if (e.gamma == null) return; const g = e.gamma, b = e.beta ?? 45; if (tilt.bx == null) { tilt.bx = g; tilt.by = b } tilt.bx += (g - tilt.bx) * 0.005; tilt.by += (b - tilt.by) * 0.005; tilt.x = Math.max(-1, Math.min(1, (g - tilt.bx) / 25)); tilt.y = Math.max(-1, Math.min(1, (b - tilt.by) / 25)) }
    const onRip = (e) => { const r = c.getBoundingClientRect(); if (!r.width) return; const i = (rk++ % 3) * 3; rips[i] = (e.detail.x - r.left) / r.width; rips[i + 1] = 1 - (e.detail.y - r.top) / r.height; rips[i + 2] = (performance.now() - t0) / 1000 }
    addEventListener('deviceorientation', onTilt); addEventListener('yu-ripple', onRip)
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0, last = 0, gone = false; const t0 = performance.now()
    const size = () => { const d = Math.min(1, 0.85 * (devicePixelRatio > 2.5 ? 0.8 : 1)); c.width = Math.max(1, Math.round(c.clientWidth * d)); c.height = Math.max(1, Math.round(c.clientHeight * d)); gl.viewport(0, 0, c.width, c.height) }
    size(); addEventListener('resize', size)
    const draw = (now) => {
      if (gone) return; raf = requestAnimationFrame(draw)
      if (now - last < 33 || document.hidden || c.offsetParent === null) return; last = now // 30 帧；切走、切到后台就停
      gl.uniform2f(ur, c.width, c.height); gl.uniform1f(ut, reduce ? 12 : (performance.now() - t0) / 1000); // 和涟漪用同一个钟（WebView 里 rAF 的时间和 performance.now 对不上） gl.uniform1f(un, night ? 1 : 0)
      tilt.sx += (tilt.x - tilt.sx) * 0.08; tilt.sy += (tilt.y - tilt.sy) * 0.08; gl.uniform2f(utl, reduce ? 0 : tilt.sx, reduce ? 0 : -tilt.sy); gl.uniform3fv(urp, rips)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    raf = requestAnimationFrame(draw)
    return () => { gone = true; cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('deviceorientation', onTilt); removeEventListener('yu-ripple', onRip); gl.getExtension('WEBGL_lose_context')?.loseContext() }
  }, [night])
  return h('canvas', { ref: cv, className: 'roomwater' })
}
function RoomBg({ bg }) {
  const el = useRef(null)
  // 歪手机：背景往反方向错开一点（视差），人物在前、背景在后
  useEffect(() => { const f = (e) => { if (e.gamma == null || !el.current) return; el.current.style.transform = 'translate3d(' + (-e.gamma / 5).toFixed(1) + 'px,' + (-((e.beta ?? 45) - 45) / 9).toFixed(1) + 'px,0) scale(1.06)' }; addEventListener('deviceorientation', f); return () => removeEventListener('deviceorientation', f) }, [])
  const k = bg?.kind
  return h('div', { className: 'roombg', ref: el, 'aria-hidden': true },
    k === 'image' && bg.url ? h('img', { src: bg.url, alt: '' })
      : k === 'video' && bg.url ? h('video', { src: bg.url, autoPlay: true, muted: true, loop: true, playsInline: true })
        : h('div', { className: 'roompreset ' + (bg?.preset ?? 'sea') }, (bg?.preset ?? 'sea') === 'sea' || bg?.preset === 'night' ? h(RoomWater, { night: bg?.preset === 'night' }) : null, h('i', { className: 'rays' }), h('i', { className: 'glow' }), h('span', { className: 'motes' }, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => h('b', { key: i, style: { left: (i * 13 + 5) % 100 + '%', animationDelay: -i * 1.7 + 's', animationDuration: 9 + (i % 4) * 2.5 + 's' } })))))
}
/** 装扮：换角色（去“角色与人设”）、换背景 */
/** 换背景（在小本子最下面“装扮”）：预设 / 我的图片 / 我的视频 */
function RoomBgPicker({ bg, onBg }) {
  const [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const setPreset = async (p) => { setErr(''); setBusy(p); try { await api('POST', '/api/companion/bg', { kind: 'preset', preset: p }); await onBg() } catch (e) { setErr(e.message) } setBusy('') }
  const upload = (kind) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = kind === 'image' ? 'image/*' : 'video/mp4,video/webm,video/*'
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return
      if (f.size > 30_000_000) { setErr('文件太大（超过 30 MB），换个小一点的'); return }
      setErr(''); setBusy(kind)
      try { const b = new Uint8Array(await f.arrayBuffer()); let s2 = ''; for (let i = 0; i < b.length; i += 0x8000) s2 += String.fromCharCode(...b.subarray(i, i + 0x8000)); await api('POST', '/api/companion/bg', { kind, type: f.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg'), data: btoa(s2) }); await onBg() } catch (e) { setErr(e.message) }
      setBusy('')
    }
    inp.click()
  }
  const cur = bg?.kind === 'preset' ? bg.preset : bg?.kind
  return h('div', { className: 'roombgbox' },
      h('div', { className: 'roombgs' }, ROOM_BGS.map(([id, t]) => h('button', { key: id, className: 'roombgpick' + (cur === id ? ' on' : ''), onClick: () => setPreset(id), disabled: !!busy, 'aria-pressed': cur === id }, h('span', { className: 'roomswatch ' + id }), h('small', null, busy === id ? '换中…' : t))),
        h('button', { className: 'roombgpick' + (cur === 'image' ? ' on' : ''), onClick: () => upload('image'), disabled: !!busy }, h('span', { className: 'roomswatch own' }, I('image')), h('small', null, busy === 'image' ? '上传中…' : '我的图片')),
        h('button', { className: 'roombgpick' + (cur === 'video' ? ' on' : ''), onClick: () => upload('video'), disabled: !!busy }, h('span', { className: 'roomswatch own' }, I('camera')), h('small', null, busy === 'video' ? '上传中…' : '我的视频'))),
      h(Hint, null, '图片和视频只存在这部手机上；视频静音循环播放，最大 30 MB。'), h(Err, { msg: err }))
}
/** 她的小本子：日记、主动找你、角色与人设、记忆，最下面是装扮（背景）。App 的设置在助理页右上角，这里不重复 */
function RoomBook({ comp, net, push, onClose, name, bg, onBg }) {
  const [more, setMore] = useState(false)
  const go = (k) => { onClose(); push({ kind: k }) }
  return onTop(h('div', { className: 'sheet msheet roomsheet', role: 'dialog', 'aria-label': '她的小本子' }, h('div', { className: 'scrim', onClick: onClose }),
    h('div', { className: 'sheetbody' }, h('div', { className: 'grab' }), h('h3', null, name + ' 的小本子'),
      comp?.diary?.length ? h(Card, { title: '日记' }, (more ? comp.diary : comp.diary.slice(0, 1)).map((d) => h('div', { key: d.date, className: 'diary' }, h('small', null, d.date + ' · ' + (d.who || name)), h('p', null, d.text))), comp.diary.length > 1 ? h(Btn, { kind: 'link', onClick: () => setMore(!more) }, more ? '收起' : '看以前的') : null)
        : h(Card, null, h(Hint, null, name + ' 想写的时候会写日记，写不写、写多少由她自己定。')),
      h('div', { className: 'list' },
        h(Row, { icon: 'bell', title: '主动找你与惦记的事', sub: comp?.prefs?.reachOut === false ? '关着：' + name + '不会主动发消息' : ({ high: '主动：有事、有念头就来找你', mid: '适中：有点事才来找你', low: '克制：真有事才来找你', custom: '自定义' })[comp?.prefs?.reachLevel] ?? '主动', onClick: () => go('reach') }),
        h(Row, { icon: 'user-round-pen', title: '角色与人设', sub: '现在是 ' + name + ' · 共 ' + (comp?.chars?.length ?? 2) + ' 个角色', onClick: () => go('persona') }),
        h(Row, { icon: 'brain', title: '记忆', sub: (net?.memoryKept ?? 0) + ' 条' + (net?.memoryPending?.length ? ' · ' + net.memoryPending.length + ' 条等你确认' : '') + ' · 能看、能删', onClick: () => go('memory') })),
      h('p', { className: 'sec' }, '装扮 · 背景'),
      h(RoomBgPicker, { bg, onBg }))))
}
// 她对互动的反应（摸摸、喂饭的台词由内核按角色给；这几样是本地的短句）
const ROOM_LINES = { 'poke-face': ['呀！', '别戳我脸啦', '唔，干嘛～'], dizzy: ['晕、晕了……', '转圈圈～'], hug: ['……唔', '突然抱过来，会害羞的'], poke: ['嗯？', '在呢'], yawn: ['哈——欠'], hum: ['♪ 哼哼～'] }
const ROOM_MOOD = { happy: 1, calm: 0.8, miss: 0.7, low: 0.4, hungry: 0.3 }
Object.assign(ROOM_LINES, { wake: ['唔……你来啦', '嗯？我没睡，我在想事情', '被你吵醒啦'], done: ['好啦，回你了～', '想好啦，去看看？'] })
// 隔了半小时以上再来：按时间打招呼
function roomHello(gap) {
  const hr = new Date().getHours(), pick = (a) => a[Math.floor(Math.random() * a.length)]
  if (gap > 2 * 86400_000) return pick(['好久不见！想你了', '你可算来了，好想你'])
  if (hr >= 23 || hr < 5) return pick(['这么晚还没睡呀', '夜猫子，早点睡哦'])
  if (hr < 10) return pick(['早呀～睡得好吗', '早上好！今天也要加油'])
  if (hr >= 11 && hr < 14) return pick(['你来啦，吃饭了没？', '中午啦，记得吃饭'])
  if (hr >= 18) return pick(['回来啦，今天辛苦了', '晚上好呀，今天怎么样？'])
  return pick(['你来啦～', '嘿，你来啦'])
}
const ROOM_SEEN_K = 'yu.roomSeen'

function MeTab({ push }) {
  const { status, net } = useStore(), c0 = useCompanion()
  const [c, setC] = useState(null), comp = c0 ?? c
  const [bubble, setBubble] = useState(null), [sheet, setSheet] = useState(null), [mode, setMode] = useState('loading'), [ghost, setGhost] = useState(null), [act, setAct] = useState(null), [blink, setBlink] = useState(false)
  const [hint, setHint] = useState(() => { try { return !localStorage.getItem('yu.roomHinted') } catch { return false } })
  const [bg, reloadBg] = useRoomBg()
  const skinNow = store.cfRev // 换了皮肤，跟随主题的背景和状态栏跟着重算
  useEffect(() => { const th = bg?.kind === 'preset' && bg.preset === 'theme'; ROOM_BAR = bg ? (th ? themeTop() : bg.kind === 'preset' ? ROOM_BAR_OF[bg.preset] ?? ROOM_BAR_OF.sea : '#1A2340') : null; ROOM_NAV = bg ? (th ? themeBottom() : bg.kind === 'preset' ? ROOM_NAV_OF[bg.preset] ?? ROOM_NAV_OF.sea : '#0B1026') : null; syncBars() }, [bg?.kind, bg?.preset, bg?.rev, skinNow])
  const cv = useRef(null), fx = useRef(null), st = useRef(null), bowl = useRef(null)
  const doing = net?.askingLife, needs = (net?.localQs?.length ?? 0) + (net?.localAsks?.length ?? 0) + (net?.tasks ?? []).filter(liveAsk).length
  const bd = comp?.bond, name = comp?.persona?.name ?? 'Sho 酱'
  const lv = ROOM_GL ? liveOf(comp) : null
  const say = (t) => { if (!t) return; setBubble(t); st.current?.say(t); if (roomVoiceOn()) sayAloud(t).catch(() => {}); clearTimeout(say.t); say.t = setTimeout(() => setBubble(null), 3200) }
  const seen = () => { if (hint) { setHint(false); try { localStorage.setItem('yu.roomHinted', '1') } catch {} } }
  const kernel = async (what) => { try { const j = await api('POST', '/api/companion/' + what); setC(j.state); bumpComp(); say(j.say); return j } catch (e) { say(e.message); return null } }
  // 她的台词（角色与人设 › 摸摸、喂她吃东西时说的话）：进页面取一次，她自己改了或你改了，下次进来就是新的
  const [myLines, setMyLines] = useState(null)
  useEffect(() => { if (mode === 'live') api('GET', '/api/companion/lines').then(setMyLines).catch(() => {}) }, [mode, comp?.char])
  const onEv = (e, x) => {
    if (e !== 'idle') seen()
    if (e === 'pet' || e === 'pat') return kernel('pet')
    const face = comp?.mood?.face, mk = e !== 'idle' && myLines?.['m_' + face]?.length && Math.random() < (face === 'happy' ? 0.3 : ['hungry', 'low', 'miss'].includes(face) ? 0.5 : 0) ? 'm_' + face : null // 她现在的心情盖过动作本身的话
    const k = e === 'idle' ? x : e, mine = mk ? myLines[mk] : myLines?.[{ 'poke-face': 'poke', poke: 'poke', dizzy: 'dizzy', hug: 'hug', wake: 'wake' }[k]], l = mine?.length ? mine : ROOM_LINES[k]; if (l && (e !== 'idle' || Math.random() < 0.5)) say(l[Math.floor(Math.random() * l.length)])
  }
  const onEvRef = useRef(onEv); onEvRef.current = onEv
  // 舞台：角色换了（或换了模型文件）就重建；读不了就退回静态图
  useEffect(() => {
    if (!comp) return
    if (!lv) { setMode('still'); return }
    let gone = false; setMode('loading')
    roomStage({ canvas: cv.current, fx: fx.current, id: lv.id, rev: lv.rev, on: (e, x) => onEvRef.current(e, x), food: comp?.persona?.food })
      .then((s) => { if (gone) return s.destroy(); st.current = s; setMode('live') })
      .catch(() => { if (!gone) { liveBroken[lv.id + '#' + lv.rev] = true; setMode('still') } })
    return () => { gone = true; st.current?.destroy(); st.current = null }
  }, [lv?.id, lv?.rev, !!comp])
  useEffect(() => { st.current?.setState(doing ? 'think' : needs ? 'listen' : 'idle') }, [!!doing, !!needs, mode])
  useEffect(() => { st.current?.setFood?.(comp?.persona?.food) }, [comp?.persona?.food?.name, comp?.persona?.food?.icon, mode])
  // 回答好了（在做 → 不在做）：开心一下
  const wasDoing = useRef(false)
  useEffect(() => { if (wasDoing.current && !doing && mode === 'live') { st.current?.excited(); onEvRef.current('done') } wasDoing.current = !!doing }, [!!doing, mode])
  // 隔了半小时以上再打开（或者从后台切回来）：她看着你打招呼。看着这页时每分钟记一次“来过”
  useEffect(() => {
    if (mode !== 'live') return
    const mark = () => { try { localStorage.setItem(ROOM_SEEN_K, String(Date.now())) } catch {} }
    const hello = () => { const last = Number(localStorage.getItem(ROOM_SEEN_K) || 0); if (last && Date.now() - last > 30 * 60_000) { st.current?.greet(); setTimeout(() => say(roomHello(Date.now() - last)), 400) } mark() }
    hello(); const t = setInterval(() => { if (!document.hidden) mark() }, 60_000)
    const vis = () => { if (!document.hidden) hello() }; document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); mark() }
  }, [mode])
  useEffect(() => { st.current?.setMood(ROOM_MOOD[comp?.mood?.face] ?? 0.8) }, [comp?.mood?.face, mode])
  // 开了“互动时出声”：进助理页就在后台把她的台词一句句合成好（摸摸、喂饭的台词 + 戳脸、晕了这些），点她马上出声
  useEffect(() => { if (mode !== 'live' || !roomVoiceOn()) return; const t = setTimeout(() => { api('GET', '/api/companion/lines').then((L) => sayPrefetch([...Object.values(ROOM_LINES).flat(), ...(L.pet ?? []), ...(L.feed ?? []), ...(L.petBusy ?? []), ...(L.feedBusy ?? [])])).catch(() => {}) }, 3000); return () => clearTimeout(t) }, [mode])
  useEffect(() => { const t = setInterval(() => { setBlink(true); setTimeout(() => setBlink(false), 180) }, 4200); return () => clearInterval(t) }, [])
  // 喂：点一下饭碗就喂；也可以按住拖到她嘴边喂。金币是“送”给她（收进怀里，不吃），茶是“泡”给她
const feedVerb = (comp) => { const k = roomFoodKind(comp?.persona?.food); return k === 'coin' ? '送' : k === 'sip' ? '泡' : '喂' }
  const feedDown = (e) => {
    if (bd && !bd.treats) { say('今天吃饱啦，陪我做点事就有新的'); return }
    if (mode !== 'live') { kernel('feed').then((j) => { if (j?.ok) { setAct('eat'); setTimeout(() => setAct(null), 2600) } }); return }
    e.preventDefault(); seen()
    const x0 = e.clientX, y0 = e.clientY, t0 = Date.now(); let far = false, lx = x0, ly = y0
    const mv = (ev) => { lx = ev.clientX; ly = ev.clientY; if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 12) far = true; if (far) setGhost({ x: ev.clientX, y: ev.clientY, near: st.current?.dragTo(ev.clientX, ev.clientY) ?? false }) }
    const end = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); setGhost(null)
      if (!far && Date.now() - t0 < 600) { st.current?.eatNow(); kernel('feed') } // 点一下
      else if (st.current?.dragEnd(lx, ly)) kernel('feed') // 拖到嘴边
    }
    addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  }
  const line = doing ? null : needs ? '有事要你看一眼' : !status ? '…' : !status.ready ? '还没设置模型，先去小本子里的“设置”' : comp?.status?.text ?? comp?.mood?.line ?? '在你的手机里待着' // 她自己设的状态优先
  const face = needs ? 'need' : act ?? (comp?.mood?.face === 'hungry' ? 'eat' : blink ? 'idle-blink' : 'idle')
  const custom = customAvatar(comp?.hasAvatar), still = charStateImg(comp, doing ? 'work' : face) ?? custom ?? shoImg(doing ? 'work' : face) ?? shoImg('idle')
  const lightBg = bg?.kind === 'preset' && (['dawn', 'sakura', 'plain'].includes(bg.preset) || (bg.preset === 'theme' && !roomDark(themeTop()))) // 浅色背景上顶栏的字换成深色
  return h('div', { className: 'page roompage' + (lightBg ? ' light' : '') + (bg?.kind === 'image' || bg?.kind === 'video' ? ' custom' : '') },
    h(RoomBg, { bg }),
    h('div', { className: 'roomstage', onPointerDown: seen },
      lv ? h('canvas', { key: lv.id + '#' + lv.rev, ref: cv, className: 'roomcv', role: 'img', 'aria-label': name + '（摸摸头、戳戳脸、长按抱抱）' }) : null,
      lv ? h('canvas', { key: 'fx' + lv.id + '#' + lv.rev, ref: fx, className: 'roomfx', 'aria-hidden': true }) : null,
      mode === 'still' ? h('button', { className: 'roomstill', onClick: () => { seen(); kernel('pet').then((j) => { if (j?.ok) { setAct('listen'); setTimeout(() => setAct(null), 1600) } }) }, 'aria-label': '摸摸 ' + name }, h('img', { src: still, alt: name })) : null,
      mode === 'loading' ? h('div', { className: 'roomload' }, h('span', { className: 'typing' }, h('span'), h('span'), h('span'))) : null),
    h('header', { className: 'roomtop' },
      h('button', { className: 'roomwho', onClick: () => setSheet('book') }, h('b', null, name), h('span', null, line ?? '', bd ? h('i', { className: 'roombond' }, I('heart'), bd.title) : null)),
      h('button', { className: 'roomib', onClick: () => push({ kind: 'settings' }), 'aria-label': '设置' }, I('settings'))),
    doing ? h('button', { className: 'roomdoing', onClick: () => push({ kind: 'assistant', lane: 'life' }) }, h('i'), h('span', null, '在做：' + String(doing.text).slice(0, 16)), I('chevron-right')) : null,
    bubble ? h('p', { className: 'roomsay', role: 'status' }, bubble) : null,
    hint && mode === 'live' ? h('p', { className: 'roomhint' }, '摸摸她的头、戳戳脸、长按抱抱；点一下左下角的按钮，或者把它拖到她跟前，就能' + feedVerb(comp) + treatOf(comp)[1]) : null,
    h('button', { className: 'roompull', onClick: () => setSheet('book') }, name + ' 的小本子', I('chevron-down')),
    h('div', { className: 'roomdock' },
      h('button', { ref: bowl, className: 'roomact roombowl' + (bd && !bd.treats ? ' empty' : ''), onPointerDown: feedDown, 'aria-label': feedVerb(comp) + treatOf(comp)[1] + (mode === 'live' ? '（点一下，或者按住拖到她跟前）' : '') + (bd ? '，还有 ' + bd.treats + ' ' + treatOf(comp)[2] : '') }, h('span', { 'aria-hidden': true }, treatOf(comp)[0]), bd ? h('i', { className: 'cnt' }, bd.treats) : null),
      h('button', { className: 'roommain', onClick: () => push({ kind: 'assistant', lane: 'life' }) }, I('message-circle'), UI_LANG === 'en' ? 'Talk to ' + name : '和 ' + name + ' 说话'),
      h('button', { className: 'roomact', onClick: () => push({ kind: 'call', lane: 'life' }), 'aria-label': '和 ' + name + ' 打电话' }, I('phone'))),
    ghost ? onTop(h('div', { className: 'roomghost' + (ghost.near ? ' near' : ''), style: { left: ghost.x + 'px', top: ghost.y + 'px' } }, treatOf(comp)[0])) : null,
    sheet === 'book' ? h(RoomBook, { comp, net, push, name, bg, onBg: reloadBg, onClose: () => setSheet(null) }) : null)
}
