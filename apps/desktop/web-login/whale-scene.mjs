/**
 * 「鲸灵」— the flagship login animation.
 *
 * A WebGL particle field. Thousands of glowing motes drift in a curl-noise
 * current, then school together into the DeepSeek whale, which swims with a
 * body wave; later they re-form into the page title and (when one is uploaded)
 * the operator's logo. The scene listens to the login form:
 *   focus    the current shape holds while you type
 *   input    each keystroke sends a ripple out from the password field
 *   error    a red shockwave scatters the shape
 *   success  everything implodes into the card, flashes, and bursts outward
 *
 * The browser half is the `scene` function below. It is serialized with
 * Function.prototype.toString, so it must stay self-contained: no imports, no
 * closures over module scope. Node parses it like any other code, which keeps
 * syntax errors out of the served page.
 *
 * Budget: positions update on the CPU in typed arrays (≈2–4 ms for 9k motes on
 * a laptop); drawing is one points call with additive blending. Falls back to
 * the 2D「深海鲸游」scene without WebGL, renders one still frame under
 * prefers-reduced-motion, pauses while the tab is hidden.
 */

import { FISH_LOGO_PATH, FISH_LOGO_VIEWBOX } from './brand.mjs'

/* eslint-disable no-var */
function scene(cfg) {
  var canvas = document.getElementById('bg-gl')
  if (!canvas) return
  var fallback = function () {
    canvas.hidden = true
    if (typeof window.__startDeepsea === 'function') window.__startDeepsea()
  }
  var gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, powerPreference: 'high-performance' })
  if (!gl) { fallback(); return }

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  var css = getComputedStyle(document.body)
  var accentRGB = (css.getPropertyValue('--accent-rgb').trim() || '99,102,241').split(',').map(function (v) { return Number(v) / 255 })
  var DPR = Math.min(window.devicePixelRatio || 1, 2)
  var W = 0, H = 0

  // ---------------------------------------------------------------- shaders
  function compile(type, src) {
    var s = gl.createShader(type)
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader')
    return s
  }
  function program(vs, fs) {
    var p = gl.createProgram()
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs))
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs))
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link')
    return p
  }

  var bgProg, ptProg
  try {
    bgProg = program(
      'attribute vec2 p; varying vec2 v; void main(){ v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }',
      [
        'precision mediump float;',
        'varying vec2 v; uniform float t; uniform vec2 res; uniform vec3 acc; uniform float flash; uniform float alarm;',
        'float h(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }',
        'float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }',
        'void main(){',
        '  vec2 uv = v; float asp = res.x / res.y;',
        '  vec3 deep = vec3(0.006, 0.014, 0.04); vec3 mid = vec3(0.02, 0.07, 0.15);',
        '  vec3 col = mix(deep, mid, smoothstep(0.0, 1.1, uv.y));',
        '  col += acc * 0.06 * smoothstep(0.5, 1.0, uv.y);',
        // God rays: a few slanted bands breathing with low-frequency noise.
        '  float x = (uv.x - 0.5) * asp + (1.0 - uv.y) * 0.32;',
        '  float rays = 0.0;',
        '  for (int k = 0; k < 4; k++) { float fk = float(k);',
        '    float c = (fk - 1.5) * 0.42 + sin(t * 0.05 + fk * 1.9) * 0.08;',
        '    float w = 0.05 + 0.03 * sin(t * 0.07 + fk);',
        '    rays += smoothstep(w, 0.0, abs(x - c)) * (0.5 + 0.5 * n(vec2(fk * 3.1, uv.y * 3.0 - t * 0.12))); }',
        '  col += vec3(0.30, 0.55, 0.85) * rays * 0.085 * smoothstep(0.05, 1.0, uv.y);',
        // Caustic shimmer near the surface.
        '  float c1 = n(vec2(uv.x * asp * 7.0 + t * 0.15, uv.y * 7.0 - t * 0.1));',
        '  float c2 = n(vec2(uv.x * asp * 11.0 - t * 0.12, uv.y * 11.0 + t * 0.08));',
        '  col += vec3(0.2, 0.45, 0.7) * pow(c1 * c2, 3.0) * 0.5 * smoothstep(0.55, 1.0, uv.y);',
        '  col = mix(col, vec3(0.32, 0.03, 0.05), alarm * 0.45 * (1.0 - uv.y * 0.5));',
        '  col += vec3(0.85, 0.92, 1.0) * flash;',
        '  float vig = smoothstep(1.25, 0.25, length((uv - 0.5) * vec2(asp, 1.0)));',
        '  col *= mix(0.55, 1.0, vig);',
        '  col += (h(uv * res + t) - 0.5) / 255.0;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}',
      ].join('\n'))
    ptProg = program(
      [
        'attribute vec2 pos; attribute float size; attribute vec4 col;',
        'uniform vec2 res; uniform float dpr; varying vec4 vc;',
        'void main(){ vc = col; gl_PointSize = size * dpr;',
        '  gl_Position = vec4(pos / res * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0); }',
      ].join('\n'),
      [
        'precision mediump float; varying vec4 vc;',
        'void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0;',
        '  if (r > 1.0) discard;',
        '  float core = exp(-r * r * 14.0); float halo = exp(-r * r * 3.2) * 0.28;',
        '  gl_FragColor = vec4(vc.rgb * (core + halo), vc.a * (core + halo)); }',
      ].join('\n'))
  } catch (e) { fallback(); return }

  var quad = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  var bgLoc = { p: gl.getAttribLocation(bgProg, 'p'), t: gl.getUniformLocation(bgProg, 't'), res: gl.getUniformLocation(bgProg, 'res'), acc: gl.getUniformLocation(bgProg, 'acc'), flash: gl.getUniformLocation(bgProg, 'flash'), alarm: gl.getUniformLocation(bgProg, 'alarm') }
  var ptLoc = { pos: gl.getAttribLocation(ptProg, 'pos'), size: gl.getAttribLocation(ptProg, 'size'), col: gl.getAttribLocation(ptProg, 'col'), res: gl.getUniformLocation(ptProg, 'res'), dpr: gl.getUniformLocation(ptProg, 'dpr') }

  // -------------------------------------------------------------- particles
  var N = 0, px, py, vx, vy, seed, edge, tx, ty, slot, buf, vbo = gl.createBuffer()
  var STRIDE = 7 // x, y, size, r, g, b, a

  function alloc() {
    var area = W * H
    var mobile = Math.min(W, H) < 600
    N = Math.round(Math.max(3200, Math.min(mobile ? 4800 : 9000, area / 115)))
    px = new Float32Array(N); py = new Float32Array(N); vx = new Float32Array(N); vy = new Float32Array(N)
    seed = new Float32Array(N); edge = new Float32Array(N); tx = new Float32Array(N); ty = new Float32Array(N)
    slot = new Uint32Array(N); buf = new Float32Array(N * STRIDE)
    for (var i = 0; i < N; i++) {
      px[i] = Math.random() * W; py[i] = Math.random() * H
      seed[i] = Math.random(); slot[i] = (Math.random() * 1e9) >>> 0
    }
  }

  // ----------------------------------------------------------------- shapes
  // A shape is a set of sample points normalized to [0,1]² plus its aspect.
  var shapes = []
  function sample(draw, cw, ch, opaqueTest) {
    var c = document.createElement('canvas')
    c.width = cw; c.height = ch
    var g = c.getContext('2d', { willReadFrequently: true })
    draw(g, cw, ch)
    var d
    try { d = g.getImageData(0, 0, cw, ch).data } catch (e) { return null }
    var test = opaqueTest || function (k) { return d[k + 3] > 128 }
    var inside = [], border = []
    var step = 2
    for (var y = step; y < ch - step; y += step) {
      for (var x = step; x < cw - step; x += step) {
        var k = (y * cw + x) * 4
        if (!test(k, d)) continue
        var isEdge = !test(k - step * 4, d) || !test(k + step * 4, d) || !test(k - step * cw * 4, d) || !test(k + step * cw * 4, d)
        ;(isEdge ? border : inside).push(x / cw, y / ch)
      }
    }
    if (inside.length + border.length < 40) return null
    return { inside: new Float32Array(inside), border: new Float32Array(border), aspect: cw / ch }
  }

  function addWhale() {
    var fish = new Path2D(cfg.fish)
    var cw = 460, ch = Math.round(460 * cfg.fh / cfg.fw)
    var s = sample(function (g) { g.scale(cw / cfg.fw, ch / cfg.fh); g.fill(fish) }, cw, ch)
    if (s) { s.kind = 'whale'; shapes.push(s) }
  }
  function addTitle() {
    var text = String(cfg.title || '').slice(0, 24)
    if (!text) return
    var font = '700 120px -apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Segoe UI", sans-serif'
    var probe = document.createElement('canvas').getContext('2d')
    probe.font = font
    var tw = Math.ceil(probe.measureText(text).width) + 40
    var s = sample(function (g, w, h) { g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(text, w / 2, h / 2 + 6) }, tw, 160)
    if (s) { s.kind = 'text'; shapes.push(s) }
  }
  function addLogo() {
    if (!cfg.logo) return
    var img = new Image()
    img.onload = function () {
      var ar = img.naturalWidth / Math.max(1, img.naturalHeight) || 1
      var cw = ar >= 1 ? 240 : Math.round(240 * ar), ch = ar >= 1 ? Math.round(240 / ar) : 240
      var s = sample(function (g, w, h) { g.drawImage(img, 0, 0, w, h) }, cw, ch, function (k, d) {
        // Opaque logos: compare against the corner colour instead of alpha.
        if (d[3] > 200 && d[k + 3] > 200) return Math.abs(d[k] - d[0]) + Math.abs(d[k + 1] - d[1]) + Math.abs(d[k + 2] - d[2]) > 90
        return d[k + 3] > 128
      })
      if (s) { s.kind = 'logo'; shapes.push(s) }
    }
    img.src = cfg.logo
  }

  // Free rectangles around the login card; each shape takes the one where it
  // can be drawn largest.
  function freeRects() {
    var card = document.getElementById('login-form')
    var r = card ? card.getBoundingClientRect() : { left: W / 2, right: W / 2, top: H / 2, bottom: H / 2 }
    var m = Math.min(W, H) * 0.05
    return [
      { x: m, y: m, w: r.left - 2 * m, h: H - 2 * m },
      { x: r.right + m, y: m, w: W - r.right - 2 * m, h: H - 2 * m },
      { x: m, y: m, w: W - 2 * m, h: r.top - 2 * m },
      { x: m, y: r.bottom + m, w: W - 2 * m, h: H - r.bottom - 2 * m },
    ].filter(function (q) { return q.w > 60 && q.h > 40 })
  }
  function placeFor(shape, prefer) {
    var rects = freeRects()
    var best = null
    for (var i = 0; i < rects.length; i++) {
      var q = rects[i]
      var cap = shape.kind === 'text' ? 0.92 : 0.86
      var w = Math.min(q.w * cap, q.h * cap * shape.aspect, shape.kind === 'text' ? W * 0.7 : Math.max(W, H) * 0.42)
      var score = w * (i === prefer ? 1.15 : 1)
      if (!best || score > best.score) best = { score: score, w: w, cx: q.x + q.w / 2, cy: q.y + q.h / 2 }
    }
    if (!best || best.w < 120) {
      // Nowhere roomy enough: swim behind the frosted card.
      var w2 = Math.min(W * 0.9, H * 0.7 * shape.aspect)
      best = { w: w2, cx: W / 2, cy: H * 0.42 }
    }
    return { cx: best.cx, cy: best.cy, w: best.w, h: best.w / shape.aspect }
  }

  // ------------------------------------------------------------------ state
  var phase = 'flow' // flow | form | burst
  var current = null, place = null, shapeIndex = -1, side = 0
  var phaseAt = 0, holdUntil = 0, focused = false
  var pulses = [] // {x, y, t0, strength, red}
  var flash = 0, alarm = 0, fade = 0
  var mouse = { x: -1e5, y: -1e5, active: false }

  function assignTargets() {
    var pts = current.inside, edgePts = current.border
    var ni = pts.length / 2, ne = edgePts.length / 2
    for (var i = 0; i < N; i++) {
      // ~30% of motes trace the outline, which gives the shape a crisp rim.
      var onEdge = ne > 0 && (seed[i] < 0.3 || ni === 0)
      var arr = onEdge ? edgePts : pts
      var n = onEdge ? ne : ni
      var j = (slot[i] % n) * 2
      tx[i] = arr[j]; ty[i] = arr[j + 1]
      edge[i] = onEdge ? 1 : 0
    }
  }
  function startForm(now) {
    if (shapes.length === 0) return
    shapeIndex = (shapeIndex + 1) % shapes.length
    current = shapes[shapeIndex]
    side = 1 - side
    place = placeFor(current, current.kind === 'text' ? 2 : side)
    assignTargets()
    phase = 'form'; phaseAt = now
    holdUntil = now + (current.kind === 'text' ? 9000 : 12000)
  }
  function startFlow(now, kick) {
    phase = 'flow'; phaseAt = now
    for (var i = 0; i < N; i++) {
      var a = seed[i] * 6.2832 + now * 0.001
      vx[i] += Math.cos(a) * kick; vy[i] += Math.sin(a) * kick
    }
  }

  // ------------------------------------------------------------------- noise
  // Cheap divergence-free-ish flow: rotate a smooth angle field.
  function flowAngle(x, y, t) {
    return Math.sin(x * 0.0032 + t * 0.00011) * 1.7 + Math.cos(y * 0.0041 - t * 0.00009) * 1.6 + Math.sin((x + y) * 0.0017 + t * 0.00007) * 1.2
  }

  // ---------------------------------------------------------------- physics
  function step(now, dt) {
    var k = dt / 16.67
    var forming = phase === 'form'
    var swim = forming && current.kind === 'whale'
    var formAge = now - phaseAt
    var pull = forming ? Math.min(1, formAge / 1600) : 0
    var driftX = 0, driftY = 0
    if (forming) {
      driftX = Math.sin(now * 0.00023) * place.w * 0.05
      driftY = Math.sin(now * 0.00031 + 1.3) * place.h * 0.06
    }
    var mx = mouse.x, my = mouse.y, mr = 170, mr2 = mr * mr
    var npulse = pulses.length
    for (var i = 0; i < N; i++) {
      var x = px[i], y = py[i], ax = 0, ay = 0
      if (forming) {
        var u = tx[i], v = ty[i]
        var gx = place.cx - place.w / 2 + u * place.w + driftX
        var gy = place.cy - place.h / 2 + v * place.h + driftY
        if (swim) {
          // Body wave: the tail (right side of the mark, u→1) swings most.
          var amp = Math.pow(u, 2.2) * place.h * 0.085
          gy += Math.sin(now * 0.0034 - u * 4.2) * amp
          gx += Math.cos(now * 0.0034 - u * 4.2) * amp * 0.25
        } else {
          gy += Math.sin(now * 0.0021 + u * 7.0) * place.h * 0.025
        }
        // Each mote breathes around its slot so the shape shimmers, not freezes.
        gx += Math.sin(now * 0.0017 + seed[i] * 40.0) * 2.2
        gy += Math.cos(now * 0.0013 + seed[i] * 53.0) * 2.2
        var spring = (0.0045 + seed[i] * 0.004) * pull
        ax += (gx - x) * spring
        ay += (gy - y) * spring
      }
      var ang = flowAngle(x, y, now)
      var fs = forming ? 0.006 * (1 - pull * 0.85) : 0.028
      ax += Math.cos(ang) * fs; ay += Math.sin(ang) * fs - (forming ? 0 : 0.004)
      // Pointer vortex: swirl around the cursor, with a little push.
      var dx = x - mx, dy = y - my, d2 = dx * dx + dy * dy
      if (d2 < mr2) {
        var d = Math.sqrt(d2) + 0.001, f = (1 - d / mr)
        ax += (-dy / d * 0.55 + dx / d * 0.22) * f
        ay += (dx / d * 0.55 + dy / d * 0.22) * f
      }
      for (var p = 0; p < npulse; p++) {
        var P = pulses[p]
        var age = (now - P.t0) / 1000
        var radius = age * P.speed
        var ddx = x - P.x, ddy = y - P.y
        var dd = Math.sqrt(ddx * ddx + ddy * ddy) + 0.001
        var band = Math.abs(dd - radius)
        if (band < 70) {
          var s = (1 - band / 70) * P.strength * Math.max(0, 1 - age / P.life)
          ax += ddx / dd * s; ay += ddy / dd * s
        }
      }
      var damp = forming ? 0.9 : 0.955
      var nvx = (vx[i] + ax * k) * Math.pow(damp, k)
      var nvy = (vy[i] + ay * k) * Math.pow(damp, k)
      vx[i] = nvx; vy[i] = nvy
      x += nvx * k; y += nvy * k
      if (!forming) {
        if (x < -30) x = W + 30; else if (x > W + 30) x = -30
        if (y < -30) y = H + 30; else if (y > H + 30) y = -30
      }
      px[i] = x; py[i] = y
    }
    for (var q = pulses.length - 1; q >= 0; q--) if ((now - pulses[q].t0) / 1000 > pulses[q].life) pulses.splice(q, 1)
  }

  function writeBuffer(now) {
    var ar = accentRGB[0], ag = accentRGB[1], ab = accentRGB[2]
    var forming = phase === 'form'
    var pull = forming ? Math.min(1, (now - phaseAt) / 1600) : 0
    var red = alarm, white = flash
    for (var i = 0; i < N; i++) {
      var s = seed[i]
      var sp = Math.min(1, Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]) * 0.35)
      // Palette: accent → cyan → white, by seed; speed brightens.
      var mixC = s < 0.55 ? s / 0.55 : 1
      var r = ar + (0.35 - ar) * mixC * 0.7, g = ag + (0.85 - ag) * mixC * 0.7, b = ab + (1.0 - ab) * mixC * 0.7
      if (s > 0.9) { r = 0.9; g = 0.97; b = 1.0 }
      var tw = 0.65 + 0.35 * Math.sin(now * 0.003 + s * 90.0)
      var lum = (0.48 + sp * 0.6) * tw
      if (forming) lum += (edge[i] > 0 ? 0.75 : 0.18) * pull
      r += (1.0 - r) * red * 0.2; g *= 1 - red * 0.75; b *= 1 - red * 0.8
      r += (1.0 - r) * white; g += (1.0 - g) * white; b += (1.0 - b) * white
      var size = (s > 0.93 ? 7.5 : 3.2 + s * 3.4) * (forming && edge[i] > 0 ? 1.2 : 1)
      var o = i * STRIDE
      buf[o] = px[i]; buf[o + 1] = py[i]; buf[o + 2] = size
      buf[o + 3] = r * lum; buf[o + 4] = g * lum; buf[o + 5] = b * lum; buf[o + 6] = fade
    }
  }

  function draw(now) {
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.disable(gl.BLEND)
    gl.useProgram(bgProg)
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.enableVertexAttribArray(bgLoc.p)
    gl.vertexAttribPointer(bgLoc.p, 2, gl.FLOAT, false, 0, 0)
    gl.uniform1f(bgLoc.t, now / 1000)
    gl.uniform2f(bgLoc.res, canvas.width, canvas.height)
    gl.uniform3f(bgLoc.acc, accentRGB[0], accentRGB[1], accentRGB[2])
    gl.uniform1f(bgLoc.flash, flash * 0.35)
    gl.uniform1f(bgLoc.alarm, alarm)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.disableVertexAttribArray(bgLoc.p)

    writeBuffer(now)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
    gl.useProgram(ptProg)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW)
    var B = 4 * STRIDE
    gl.enableVertexAttribArray(ptLoc.pos); gl.vertexAttribPointer(ptLoc.pos, 2, gl.FLOAT, false, B, 0)
    gl.enableVertexAttribArray(ptLoc.size); gl.vertexAttribPointer(ptLoc.size, 1, gl.FLOAT, false, B, 8)
    gl.enableVertexAttribArray(ptLoc.col); gl.vertexAttribPointer(ptLoc.col, 4, gl.FLOAT, false, B, 12)
    gl.uniform2f(ptLoc.res, W, H)
    gl.uniform1f(ptLoc.dpr, DPR)
    gl.drawArrays(gl.POINTS, 0, N)
  }

  // ------------------------------------------------------------- lifecycle
  // The scene runs on its own clock in fixed sub-steps, so a slow device
  // (or a software renderer) sees the same motion at a lower frame rate
  // instead of everything moving in slow motion.
  var clock = 0, last = 0, raf = 0, stats = { frames: 0, stepMs: 0 }
  function advance(dt) {
    clock += dt
    fade = Math.min(1, clock / 1400)
    flash *= Math.pow(0.9, dt / 16.67)
    alarm *= Math.pow(0.955, dt / 16.67)
    if (phase === 'flow' && clock > 1100 && clock - phaseAt > (shapeIndex < 0 ? 0 : 6500)) startForm(clock)
    else if (phase === 'form' && !focused && clock > holdUntil) startFlow(clock, 1.6)
    step(clock, dt)
  }
  function tick(now) {
    var raw = last === 0 ? 16.67 : Math.min(100, now - last)
    last = now
    var n = Math.min(4, Math.max(1, Math.round(raw / 16.67)))
    var a = performance.now()
    for (var i = 0; i < n; i++) advance(raw / n)
    stats.stepMs = stats.stepMs * 0.95 + (performance.now() - a) / n * 0.05
    stats.frames++
    draw(clock)
    raf = requestAnimationFrame(tick)
  }

  function resize() {
    W = window.innerWidth; H = window.innerHeight
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR)
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px'
    if (!px) alloc()
    if (current) place = placeFor(current, current.kind === 'text' ? 2 : side)
  }

  // ------------------------------------------------------------------ events
  addEventListener('pointermove', function (e) { mouse.x = e.clientX; mouse.y = e.clientY }, { passive: true })
  document.addEventListener('pointerleave', function () { mouse.x = mouse.y = -1e5 })
  var fieldCenter = function () {
    var el = document.getElementById('password')
    var r = el ? el.getBoundingClientRect() : { left: W / 2, width: 0, top: H / 2, height: 0 }
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 }
  }
  addEventListener('dsh-login', function (e) {
    var now = clock
    var kind = e.detail && e.detail.type
    if (kind === 'focus') { focused = true; if (phase === 'form') holdUntil = Math.max(holdUntil, now + 4000) }
    else if (kind === 'blur') { focused = false; holdUntil = Math.max(holdUntil, now + 3000) }
    else if (kind === 'input') {
      var c = fieldCenter()
      pulses.push({ x: c.x + (Math.random() - 0.5) * 40, y: c.y, t0: now, speed: 520, strength: 0.6, life: 1.4 })
      if (pulses.length > 6) pulses.shift()
    } else if (kind === 'error') {
      var c2 = fieldCenter()
      alarm = 1
      pulses.push({ x: c2.x, y: c2.y, t0: now, speed: 900, strength: 3.2, life: 1.6 })
      if (phase === 'form') { holdUntil = now + 2600 }
      for (var i = 0; i < N; i++) { vx[i] += (Math.random() - 0.5) * 6; vy[i] += (Math.random() - 0.5) * 6 }
    } else if (kind === 'success') {
      // Implode into the card, flash, then burst outward.
      var card = document.getElementById('login-form').getBoundingClientRect()
      current = { kind: 'core', inside: new Float32Array([0.5, 0.5]), border: new Float32Array(0), aspect: 1 }
      place = { cx: card.left + card.width / 2, cy: card.top + card.height / 2, w: 6, h: 6 }
      assignTargets(); phase = 'form'; phaseAt = now - 1200; holdUntil = now + 1e6
      setTimeout(function () {
        flash = 1
        var n2 = clock
        pulses.push({ x: place.cx, y: place.cy, t0: n2, speed: 1400, strength: 9, life: 1.2 })
        phase = 'burst'
        for (var j = 0; j < N; j++) { var aa = seed[j] * 6.2832 * 7; var sp = 8 + seed[j] * 18; vx[j] = Math.cos(aa) * sp; vy[j] = Math.sin(aa) * sp }
      }, 380)
    }
  })

  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); cancelAnimationFrame(raf); fallback() })

  addWhale(); addTitle(); addLogo()
  resize()
  var resizeTimer
  addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 120) })

  // Test/preview hooks (harmless in production: no state leaves the page).
  window.__whale = {
    stats: stats,
    form: function (kind) { for (var i = 0; i < shapes.length; i++) if (shapes[i].kind === kind) { shapeIndex = i - 1; startForm(clock); return true } return false },
    // Fast-forward the simulation (inspection / screenshots).
    advance: function (ms) { for (var t = 0; t < ms; t += 16.67) advance(16.67); draw(clock); return Math.round(clock) },
    phase: function () { return phase + ':' + (current ? current.kind : '-') },
  }

  if (reduce) {
    // One composed still: the whale, fully formed.
    if (shapes.length) { shapeIndex = -1; startForm(0) }
    holdUntil = 1e12
    for (var it = 0; it < 240; it++) advance(16.67)
    fade = 1
    draw(clock)
    return
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0 } else if (raf === 0) { last = 0; raf = requestAnimationFrame(tick) }
  })
  raf = requestAnimationFrame(tick)
}
/* eslint-enable no-var */

/**
 * The inline script for the whale scene.
 * @param {{title: string, logo?: string}} options - page-specific inputs.
 * @returns {string} script source (without the <script> tag).
 */
export function whaleScript({ title, logo }) {
  const cfg = { fish: FISH_LOGO_PATH, fw: FISH_LOGO_VIEWBOX.width, fh: FISH_LOGO_VIEWBOX.height, title, logo: logo ?? null }
  // JSON in a script element: escape '<' so a title can never close the tag.
  const json = JSON.stringify(cfg).replace(/</gu, '\\u003c').replace(/\u2028/gu, '\\u2028').replace(/\u2029/gu, '\\u2029')
  // Leading ';' — this is concatenated after another IIFE, and without it
  // `})()\n(function…)` parses as a call of the previous expression's result.
  return `;(${scene.toString()})(${json});`
}
