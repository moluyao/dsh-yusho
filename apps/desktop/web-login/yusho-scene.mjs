/**
 * 「深海·Sho 酱」— 鱼Sho 风格的登录页（和「鲸灵」并列，鲸灵原样保留）。
 *
 * 主角是我们自己的 IP：完整的鱼Sho logo（Sho 酱 + 立体字，深色底版本）浮在左边，登录卡片在右边。
 * Sho 酱是鲸鱼娘：画面里只用水、气泡、光和星星，不出现鱼形（IP 设定：动物元素只用鲸鱼）。
 *
 * 背景：深海蓝渐变 + 斜照的光束 + 水面光斑（CSS），一张 2D 画布画三层景深的上浮气泡和闪烁的星星。
 * 和登录框的互动：
 *   input    密码框上冒出几个小气泡
 *   error    一圈红色波纹从密码框推开，气泡被冲散（卡片自己会抖）
 *   success  Sho 酱头顶的呆毛喷出一道水柱、一大串气泡往上涌，画面一亮
 * prefers-reduced-motion：只画一帧；标签页切走时暂停。
 *
 * 浏览器那半是 scene 函数，用 Function.prototype.toString 序列化进页面，必须自包含。
 */

/* eslint-disable no-var */
function scene(cfg) {
  var cv = document.getElementById('yu-cv'), hero = document.getElementById('yu-hero')
  if (!cv) return
  var g = cv.getContext('2d')
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  var DPR = Math.min(window.devicePixelRatio || 1, 2)
  var W = 0, H = 0
  var bubbles = [], stars = [], waves = [], spout = null
  var flash = 0, alarm = 0, clock = 0, last = 0, raf = 0

  function rnd(a, b) { return a + Math.random() * (b - a) }
  // 三层景深：远（小、慢、淡、模糊感）→ 近（大、快、亮）
  function bubble(x, y, depth, burst) {
    var d = depth == null ? Math.random() : depth
    return { x: x, y: y, r: 1.6 + d * d * 9 + Math.random() * 2, d: d, vy: -(0.25 + d * 0.9 + Math.random() * 0.4) * (burst ? 2.4 : 1), vx: burst ? rnd(-1.6, 1.6) : 0, ph: Math.random() * 6.28, wob: 0.4 + Math.random() * 0.9, life: burst ? rnd(1400, 2600) : Infinity, age: 0 }
  }
  function star(x, y, warm) { return { x: x, y: y, s: warm ? rnd(3, 5) : rnd(4, 9), warm: !!warm, ph: Math.random() * 6.28, sp: rnd(0.0012, 0.0026) } }

  function heroBox() {
    var r = hero && getComputedStyle(hero).display !== 'none' ? hero.getBoundingClientRect() : null // fixed 定位的元素 offsetParent 一直是 null，不能拿它判断
    return r && r.width > 40 ? r : null
  }
  function seed() {
    bubbles = []; stars = []
    var n = Math.round(Math.min(110, Math.max(46, W * H / 16000)))
    for (var i = 0; i < n; i++) bubbles.push(bubble(Math.random() * W, Math.random() * H))
    // 星星：大多在 Sho 酱周围（和 logo 上的星星一样，白的多、橙的少），其余散在画面上
    var hb = heroBox()
    for (var k = 0; k < 16; k++) {
      var near = hb && k < 10
      var x = near ? hb.left + rnd(-0.05, 1.05) * hb.width : Math.random() * W
      var y = near ? hb.top + rnd(-0.05, 0.75) * hb.height : Math.random() * H * 0.8
      stars.push(star(x, y, k % 4 === 3))
    }
  }

  function drawBubble(b, a) {
    var r = b.r, x = b.x, y = b.y
    // 透明的泡：边缘一圈亮、里面几乎透明，左上角一个高光点（和 logo 上的气泡同一种画法）
    var grd = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r)
    grd.addColorStop(0, 'rgba(190,215,255,' + (0.10 * a) + ')')
    grd.addColorStop(0.72, 'rgba(120,160,255,' + (0.10 * a) + ')')
    grd.addColorStop(0.93, 'rgba(170,200,255,' + (0.55 * a) + ')')
    grd.addColorStop(1, 'rgba(170,200,255,0)')
    g.fillStyle = grd
    g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill()
    g.fillStyle = 'rgba(255,255,255,' + (0.85 * a) + ')'
    g.beginPath(); g.ellipse(x - r * 0.38, y - r * 0.42, r * 0.22, r * 0.14, -0.6, 0, 6.2832); g.fill()
  }
  function drawStar(s, t) {
    var tw = 0.5 + 0.5 * Math.sin(t * s.sp * 1000 / 16.67 * 0.06 + s.ph)
    var a = 0.25 + tw * 0.75, sz = s.s * (0.75 + tw * 0.35)
    g.save(); g.translate(s.x, s.y); g.globalAlpha = a
    g.fillStyle = s.warm ? '#FF8A4C' : '#FFFFFF'
    g.shadowColor = s.warm ? 'rgba(255,138,76,.9)' : 'rgba(200,220,255,.9)'; g.shadowBlur = 8
    // 四角星（logo 上的那种）：四条内凹的弧
    g.beginPath(); g.moveTo(0, -sz)
    g.quadraticCurveTo(0, 0, sz, 0); g.quadraticCurveTo(0, 0, 0, sz); g.quadraticCurveTo(0, 0, -sz, 0); g.quadraticCurveTo(0, 0, 0, -sz)
    g.fill(); g.restore()
  }

  function step(dt) {
    var k = dt / 16.67
    for (var i = bubbles.length - 1; i >= 0; i--) {
      var b = bubbles[i]
      b.age += dt
      b.ph += 0.03 * k
      b.x += (Math.sin(b.ph) * b.wob * 0.35 + b.vx) * k
      b.y += b.vy * k
      b.vx *= Math.pow(0.97, k)
      for (var w = 0; w < waves.length; w++) {
        var W0 = waves[w], dx = b.x - W0.x, dy = b.y - W0.y, dd = Math.sqrt(dx * dx + dy * dy) + 0.001
        var band = Math.abs(dd - W0.r)
        if (band < 60) { var f = (1 - band / 60) * W0.str * (1 - W0.age / W0.life); b.vx += dx / dd * f * 0.5 * k; b.y += dy / dd * f * 0.6 * k }
      }
      if (b.age > b.life) { bubbles.splice(i, 1); continue }
      if (b.y < -20 && b.life === Infinity) { b.y = H + rnd(10, 60); b.x = Math.random() * W }
      if (b.x < -20) b.x = W + 10; else if (b.x > W + 20) b.x = -10
    }
    for (var q = waves.length - 1; q >= 0; q--) { var v = waves[q]; v.age += dt; v.r += v.sp * k; if (v.age > v.life) waves.splice(q, 1) }
    if (spout) {
      spout.age += dt
      var hb = heroBox()
      if (hb && spout.age < 1300) for (var s2 = 0; s2 < 4; s2++) { var nb = bubble(spout.x + rnd(-14, 14), spout.y, rnd(0.3, 0.9), true); nb.vy = -rnd(5, 11); nb.vx = rnd(-1.8, 1.8); bubbles.push(nb) }
      if (spout.age > 2400) spout = null
    }
    flash *= Math.pow(0.92, k); alarm *= Math.pow(0.94, k)
  }

  function draw(t) {
    g.setTransform(DPR, 0, 0, DPR, 0, 0)
    g.clearRect(0, 0, W, H)
    // 远处的泡先画
    bubbles.sort(function (a, b) { return a.d - b.d })
    for (var i = 0; i < bubbles.length; i++) {
      var b = bubbles[i], a = 0.35 + b.d * 0.65
      if (b.life !== Infinity) a *= Math.max(0, 1 - b.age / b.life)
      drawBubble(b, a)
    }
    for (var k = 0; k < stars.length; k++) drawStar(stars[k], t)
    for (var w = 0; w < waves.length; w++) {
      var v = waves[w], al = (1 - v.age / v.life)
      g.strokeStyle = v.red ? 'rgba(255,90,110,' + (0.55 * al) + ')' : 'rgba(170,200,255,' + (0.45 * al) + ')'
      g.lineWidth = 2; g.beginPath(); g.arc(v.x, v.y, v.r, 0, 6.2832); g.stroke()
    }
    if (spout) {
      // 水柱：从呆毛往上一道发亮的水
      var p = Math.min(1, spout.age / 300), fade = Math.max(0, 1 - Math.max(0, spout.age - 1300) / 1000)
      var hgt = Math.min(spout.y, 320) * p
      var gr = g.createLinearGradient(0, spout.y, 0, spout.y - hgt)
      gr.addColorStop(0, 'rgba(160,205,255,' + (0.85 * fade) + ')'); gr.addColorStop(1, 'rgba(160,205,255,0)')
      g.fillStyle = gr
      g.shadowColor = 'rgba(170,210,255,.9)'; g.shadowBlur = 18
      g.beginPath(); g.moveTo(spout.x - 12, spout.y); g.quadraticCurveTo(spout.x, spout.y - hgt * 0.6, spout.x - 4, spout.y - hgt)
      g.lineTo(spout.x + 4, spout.y - hgt); g.quadraticCurveTo(spout.x, spout.y - hgt * 0.6, spout.x + 12, spout.y); g.fill(); g.shadowBlur = 0
    }
    document.body.style.setProperty('--yu-flash', flash.toFixed(3))
    document.body.style.setProperty('--yu-alarm', alarm.toFixed(3))
  }

  function tick(now) {
    var dt = last === 0 ? 16.67 : Math.min(60, now - last); last = now
    clock += dt; step(dt); draw(clock)
    raf = requestAnimationFrame(tick)
  }
  function resize() {
    W = window.innerWidth; H = window.innerHeight
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR)
    cv.style.width = W + 'px'; cv.style.height = H + 'px'
    seed()
  }
  function field() { var el = document.getElementById('password'); var r = el ? el.getBoundingClientRect() : { left: W / 2, width: 0, top: H / 2, height: 0 }; return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5, l: r.left, w: r.width, t: r.top } }

  addEventListener('dsh-login', function (e) {
    var kind = e.detail && e.detail.type
    if (kind === 'input') {
      var f = field()
      for (var i = 0; i < 3; i++) { var b = bubble(f.l + rnd(0.15, 0.85) * f.w, f.t + 4, rnd(0.25, 0.6), true); b.vy = -rnd(1.2, 2.4); b.life = rnd(900, 1500); bubbles.push(b) }
    } else if (kind === 'error') {
      var f2 = field(); alarm = 1
      waves.push({ x: f2.x, y: f2.y, r: 10, sp: 14, str: 2.6, age: 0, life: 900, red: true })
    } else if (kind === 'success') {
      var hb = heroBox(); flash = 1
      // 呆毛在 logo 上大约 (50%, 10%) 的位置
      if (hb) spout = { x: hb.left + hb.width * 0.5, y: hb.top + hb.height * 0.1, age: 0 }
      var c = field(); waves.push({ x: c.x, y: c.y, r: 10, sp: 18, str: 1.4, age: 0, life: 900 })
      for (var j = 0; j < bubbles.length; j++) bubbles[j].vy -= rnd(1.5, 4)
    } else if (kind === 'focus') {
      document.body.classList.add('yu-focus')
    } else if (kind === 'blur') {
      document.body.classList.remove('yu-focus')
    }
  })

  resize()
  var rt; addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(resize, 120) })
  // logo 图片加载完位置才准：再撒一次星星
  if (hero && !hero.complete) hero.addEventListener('load', seed, { once: true })

  window.__yushoScene = {
    advance: function (ms) { for (var t = 0; t < ms; t += 16.67) { clock += 16.67; step(16.67) } draw(clock); return Math.round(clock) },
    emit: function (type) { dispatchEvent(new CustomEvent('dsh-login', { detail: { type: type } })) },
    count: function () { return bubbles.length },
  }
  if (reduce) { for (var it = 0; it < 120; it++) step(16.67); draw(0); return }
  document.addEventListener('visibilitychange', function () { if (document.hidden) { cancelAnimationFrame(raf); raf = 0 } else if (raf === 0) { last = 0; raf = requestAnimationFrame(tick) } })
  raf = requestAnimationFrame(tick)
}
/* eslint-enable no-var */

/** 画面的层：深海渐变、光束、水面光斑、气泡画布、Sho 酱的 logo；还有让卡片靠右的版式 */
export const YUSHO_SCENE_HTML = `<div class="bg yu-sea" aria-hidden="true"><i class="yu-ray r1"></i><i class="yu-ray r2"></i><i class="yu-ray r3"></i><i class="yu-caustic"></i><i class="yu-glow"></i><i class="yu-flash"></i></div><canvas class="bg" id="yu-cv" aria-hidden="true"></canvas><img id="yu-hero" class="yu-hero" src="/_web-login/brand/logo.svg" alt="鱼Sho">`

export const YUSHO_SCENE_CSS = `
  .yu-sea { background: radial-gradient(120% 80% at 30% 0%, #2a46c8 0%, #142a8f 28%, #0b1757 58%, #060b2c 100%); overflow: hidden; }
  .yu-ray { position: absolute; top: -20%; width: 22vw; height: 140%; background: linear-gradient(180deg, rgba(150,185,255,.20), rgba(150,185,255,0) 70%); filter: blur(18px); transform-origin: top center; mix-blend-mode: screen; }
  .yu-ray.r1 { left: 8%; transform: rotate(18deg); animation: yu-sway 13s ease-in-out infinite alternate; }
  .yu-ray.r2 { left: 34%; width: 14vw; transform: rotate(12deg); opacity: .7; animation: yu-sway 17s ease-in-out -4s infinite alternate; }
  .yu-ray.r3 { left: 62%; width: 18vw; transform: rotate(22deg); opacity: .55; animation: yu-sway 21s ease-in-out -9s infinite alternate; }
  @keyframes yu-sway { from { transform: rotate(10deg) translateX(-2vw); } to { transform: rotate(24deg) translateX(2vw); } }
  .yu-caustic { position: absolute; inset: 0 0 55% 0; background:
      radial-gradient(40% 18% at 20% 10%, rgba(170,200,255,.16), transparent 70%),
      radial-gradient(30% 14% at 60% 4%, rgba(170,200,255,.12), transparent 70%),
      radial-gradient(36% 16% at 85% 12%, rgba(170,200,255,.10), transparent 70%);
    animation: yu-caustic 9s ease-in-out infinite alternate; }
  @keyframes yu-caustic { from { transform: translateX(-3%) scaleY(1); } to { transform: translateX(3%) scaleY(1.15); } }
  .yu-glow { position: absolute; left: var(--yu-hx, 27%); top: 58%; width: 44vmin; height: 12vmin; transform: translate(-50%, -50%); background: radial-gradient(closest-side, rgba(110,150,255,.55), transparent); filter: blur(10px); }
  .yu-flash { position: absolute; inset: 0; background: radial-gradient(70% 60% at 30% 40%, rgba(220,232,255,1), rgba(220,232,255,0) 70%); opacity: calc(var(--yu-flash, 0) * .55); }
  .yu-sea::after { content: ''; position: absolute; inset: 0; background: rgba(255,40,70,.5); opacity: calc(var(--yu-alarm, 0) * .35); }
  .yu-hero { position: fixed; z-index: 1; left: 27%; top: 46%; width: min(44vw, 640px); transform: translate(-50%, -50%); pointer-events: none; user-select: none;
    filter: drop-shadow(0 18px 40px rgba(5,10,40,.55)); animation: yu-float 6s ease-in-out infinite; }
  @keyframes yu-float { 0%, 100% { transform: translate(-50%, -50%); } 50% { transform: translate(-50%, calc(-50% - 10px)); } }
  body.yu-focus .yu-hero { filter: drop-shadow(0 18px 40px rgba(5,10,40,.55)) drop-shadow(0 0 28px rgba(120,160,255,.45)); }
  body:has(#yu-hero) { justify-content: flex-end; padding-right: max(24px, 9vw); }
  body:has(#yu-hero) .card-glass { background: rgba(14,22,70,.55); border-color: rgba(160,190,255,.22); box-shadow: 0 30px 80px rgba(3,8,40,.6), inset 0 1px 0 rgba(255,255,255,.08); }
  @media (max-width: 900px) {
    body:has(#yu-hero) { justify-content: center; padding: 24px; align-items: flex-end; padding-bottom: 8vh; }
    .yu-hero { left: 50%; top: 24%; width: min(78vw, 420px); }
    .yu-glow { left: 50%; top: 34%; }
  }
  @media (prefers-reduced-motion: reduce) { .yu-ray, .yu-caustic, .yu-hero { animation: none !important; } }
`

/**
 * 「深海·Sho 酱」的内联脚本。
 * @returns {string} 脚本源码（不带 <script>）。
 */
export function yushoScript() {
  return `;(${scene.toString()})({});`
}
