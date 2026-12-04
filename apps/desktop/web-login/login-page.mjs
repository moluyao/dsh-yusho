/**
 * Server-side rendering of the login gate's own pages (login, banned,
 * preview). Everything the page needs ships inline — styles, the form
 * behaviour, and the built-in animated backgrounds — so the page works before
 * authentication and loads nothing from a CDN.
 *
 * Every inline <script> carries a per-response CSP nonce; the response's
 * Content-Security-Policy admits only those, so even a markup-injection bug
 * elsewhere could not run script on this origin.
 *
 * Contract with /usr/local/bin/dsh-gate-check: the login page must keep
 * `id="login-form"` and must never contain `__DSH_TRANSPORT__` or
 * `/assets/index-` (those mark the real app, and the watchdog stops the
 * service if an anonymous request appears to receive it).
 */

import { FISH_LOGO_PATH, FISH_LOGO_VIEWBOX } from './brand.mjs'
import { BACKGROUND_PRESETS, MEDIA_PATHS } from './login-store.mjs'
import { whaleScript } from './whale-scene.mjs'
import { yushoScript, YUSHO_SCENE_HTML, YUSHO_SCENE_CSS } from './yusho-scene.mjs'

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/gu, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

/** Escape a value for use inside a CSS `url("...")`. */
function escapeCssUrl(value) {
  return String(value).replace(/[\r\n\f]/gu, '').replace(/[\\"'()]/gu, (c) => `\\${c}`)
}

/** Darken (factor < 1) or lighten (factor > 1) a #rgb/#rrggbb colour. */
function shade(hex, factor) {
  const full = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex
  const channels = [1, 3, 5].map((at) => parseInt(full.slice(at, at + 2), 16))
  const mixed = channels.map((c) => Math.round(factor < 1 ? c * factor : c + (255 - c) * (factor - 1)))
  return `#${mixed.map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('')}`
}

function rgbTriplet(hex) {
  const full = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex
  return [1, 3, 5].map((at) => parseInt(full.slice(at, at + 2), 16)).join(',')
}

/**
 * Headers for every page this plugin renders itself. The CSP is strict
 * because the page is reachable by anyone on the internet before login.
 * @param {string} nonce - the per-response script nonce.
 * @returns {Record<string, string>} the headers.
 */
export function pageSecurityHeaders(nonce) {
  return {
    'content-security-policy': [
      "default-src 'none'",
      `script-src 'nonce-${nonce}'`,
      // Inline style attributes carry the operator's colours and media URLs.
      "style-src 'unsafe-inline'",
      "img-src 'self' data: https: http:",
      "media-src 'self' https:",
      "connect-src 'self'",
      "font-src 'self' data:",
      "form-action 'self'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "object-src 'none'",
    ].join('; '),
    'x-frame-options': 'DENY',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'cross-origin-opener-policy': 'same-origin',
  }
}

function lockSvg(size) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`
}

function brandSvg(width) {
  const height = (width * FISH_LOGO_VIEWBOX.height) / FISH_LOGO_VIEWBOX.width
  return `<svg width="${width.toFixed(2)}" height="${height.toFixed(2)}" viewBox="0 0 ${FISH_LOGO_VIEWBOX.width} ${FISH_LOGO_VIEWBOX.height}" fill="none" aria-hidden="true"><path d="${FISH_LOGO_PATH}" fill="#fff"/></svg>`
}

/**
 * The mark shown above the login form.
 * @param {{mode: string, value: string}} logo - the stored setting.
 * @param {string|undefined} uploadedUrl - versioned URL of the uploaded logo, when present.
 * @returns {string} badge markup, or '' when the mark is disabled.
 */
export function logoMarkup(logo, uploadedUrl) {
  if (logo.mode === 'none') return ''
  if (logo.mode === 'image' || logo.mode === 'url') {
    const source = logo.mode === 'image' ? uploadedUrl : logo.value
    if (source !== undefined) return `<div class="badge badge-image"><img src="${escapeHtml(source)}" alt=""></div>`
  }
  if (logo.mode === 'yusho') return '<div class="badge badge-image badge-yusho"><img src="/_web-login/brand/icon.webp" alt="鱼Sho"></div>'
  return `<div class="badge">${logo.mode === 'lock' ? lockSvg(24) : brandSvg(26)}</div>`
}

/** Base gradient under every media background, visible while media loads. */
function presetValue(id) {
  return (BACKGROUND_PRESETS.find((entry) => entry.id === id) ?? BACKGROUND_PRESETS[0]).value
}

/**
 * The background layers for one configuration.
 * @returns {{html: string, script: string}} markup and any animation script body.
 */
function backgroundLayers(background, appearance, media) {
  const blur = appearance.blur > 0 ? ` style="filter:blur(${appearance.blur}px);transform:scale(1.06)"` : ''
  const blurStyle = appearance.blur > 0 ? `filter:blur(${appearance.blur}px);transform:scale(1.06);` : ''
  const base = `<div class="bg" style="background-image:${presetValue('midnight')}"></div>`
  switch (background.mode) {
    case 'color':
      return { html: `<div class="bg" style="background-color:${escapeHtml(background.value)}"></div>`, script: '' }
    case 'image': {
      if (media.background === undefined) break
      return { html: `${base}<div class="bg bg-media" style="${blurStyle}background-image:url(&quot;${escapeHtml(escapeCssUrl(media.background))}&quot;)"></div>`, script: '' }
    }
    case 'url':
      return { html: `${base}<div class="bg bg-media" style="${blurStyle}background-image:url(&quot;${escapeHtml(escapeCssUrl(background.value))}&quot;)"></div>`, script: '' }
    case 'video': {
      const source = background.value === MEDIA_PATHS.video ? media.video : background.value
      if (source === undefined) break
      return {
        html: `${base}<video class="bg bg-video" id="bg-video" autoplay muted loop playsinline preload="auto" aria-hidden="true"${blur}><source src="${escapeHtml(source)}"${media.videoType ? ` type="${escapeHtml(media.videoType)}"` : ''}></video>`,
        script: VIDEO_SCRIPT,
      }
    }
    case 'animation': {
      if (background.value === 'yusho') {
        // 鱼Sho 的「深海·Sho 酱」：IP logo + 气泡、光束、星星（2D 画布，不要 WebGL）
        return { html: `<style>${YUSHO_SCENE_CSS}</style>${YUSHO_SCENE_HTML}`, script: yushoScript() }
      }
      if (background.value === 'whale') {
        // WebGL scene, with the 2D deep-sea scene parked behind it as the fallback.
        return {
          html: `<div class="bg" style="background-image:radial-gradient(120% 90% at 50% -10%,#0e4f78 0%,#06243f 45%,#020814 100%)"></div><canvas class="bg" id="bg-canvas" data-anim="deepsea" data-deferred="1" hidden aria-hidden="true"${blur}></canvas><canvas class="bg" id="bg-gl" aria-hidden="true"${blur}></canvas>`,
          script: `${CANVAS_SCRIPT}\n${whaleScript({ title: appearance.title, logo: media.logo })}`,
        }
      }
      if (background.value === 'aurora') {
        return { html: `<div class="bg aurora"${blur}><span></span><span></span><span></span><span></span></div>`, script: '' }
      }
      const tint = background.value === 'deepsea'
        ? 'radial-gradient(120% 90% at 50% -10%,#0e4f78 0%,#06243f 45%,#020814 100%)'
        : 'radial-gradient(120% 120% at 50% 0%,#151a3a 0%,#080a18 60%,#030409 100%)'
      return {
        html: `<div class="bg" style="background-image:${tint}"></div><canvas class="bg" id="bg-canvas" data-anim="${escapeHtml(background.value)}" aria-hidden="true"${blur}></canvas>`,
        script: CANVAS_SCRIPT,
      }
    }
    default:
      break
  }
  const preset = background.mode === 'preset' ? background.value : 'aurora'
  return { html: `<div class="bg" style="background-image:${presetValue(preset)}"></div>`, script: '' }
}

const BASE_CSS = `
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    padding: 24px; overflow: hidden; background: #0a0a0f; color: #f4f4f7;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  }
  body.layout-left { justify-content: flex-start; padding-left: max(24px, 8vw); }
  body.layout-right { justify-content: flex-end; padding-right: max(24px, 8vw); }
  @media (max-width: 760px) { body.layout-left, body.layout-right { justify-content: center; padding: 24px; } }
  .bg { position: fixed; inset: 0; width: 100%; height: 100%; z-index: 0; background-size: cover; background-position: center; pointer-events: none; }
  .bg-video { object-fit: cover; }
  .veil { position: fixed; inset: 0; z-index: 0; pointer-events: none; }
  [hidden] { display: none !important; }

  .badge.badge-yusho { background: #EEF3FF !important; box-shadow: 0 8px 24px -8px rgba(77,107,254,.7) !important; overflow: hidden; }
  .badge.badge-yusho img { width: 100%; height: 100%; object-fit: cover; }
  .card { position: relative; z-index: 2; width: min(92vw, 380px); padding: 34px 30px 30px; border-radius: 18px; }
  .card-glass { background: rgba(20,20,28,.58); border: 1px solid rgba(255,255,255,.13); backdrop-filter: blur(22px) saturate(1.4); -webkit-backdrop-filter: blur(22px) saturate(1.4); box-shadow: 0 24px 70px rgba(0,0,0,.55); }
  .card-solid { background: #14151d; border: 1px solid rgba(255,255,255,.07); box-shadow: 0 30px 80px rgba(0,0,0,.6); }
  .card-minimal { background: transparent; border: 0; box-shadow: none; padding-left: 8px; padding-right: 8px; text-shadow: 0 1px 3px rgba(0,0,0,.65); }
  /* No panel behind the minimal card, so a soft halo keeps text readable over busy backgrounds. */
  .card-minimal::before { content: ''; position: absolute; inset: -60px -80px; z-index: -1; pointer-events: none;
                          background: radial-gradient(closest-side, rgba(3,5,12,.72), rgba(3,5,12,.45) 55%, transparent); }
  .card-minimal input.pw { background: transparent; border: 0; border-bottom: 1px solid rgba(255,255,255,.35); border-radius: 0; padding-left: 2px; }
  .card-minimal input.pw:focus { box-shadow: none; border-bottom-color: var(--accent); }
  .card-neon { background: rgba(8,8,16,.78); border: 1px solid rgba(var(--accent-rgb),.55); box-shadow: 0 0 0 1px rgba(var(--accent-rgb),.25), 0 0 34px rgba(var(--accent-rgb),.45), inset 0 0 24px rgba(var(--accent-rgb),.12); animation: neon 3.2s ease-in-out infinite alternate; }
  @keyframes neon { to { box-shadow: 0 0 0 1px rgba(var(--accent-rgb),.4), 0 0 52px rgba(var(--accent-rgb),.65), inset 0 0 30px rgba(var(--accent-rgb),.2); } }

  .badge { width: 46px; height: 46px; border-radius: 13px; margin-bottom: 18px; display: flex; align-items: center; justify-content: center;
           background: linear-gradient(135deg, var(--accent), var(--accent-2)); box-shadow: 0 8px 24px rgba(var(--accent-rgb),.45); }
  .badge-image { background: rgba(255,255,255,.06); box-shadow: 0 8px 24px rgba(0,0,0,.35); overflow: hidden; }
  .badge-image img { width: 100%; height: 100%; object-fit: cover; display: block; }
  h1 { margin: 0 0 6px; font-size: 19px; font-weight: 600; letter-spacing: .2px; }
  p.sub { margin: 0 0 22px; font-size: 13px; color: #a1a1b5; }
  label { display: block; font-size: 12px; color: #b6b6c8; margin-bottom: 8px; }
  .field { position: relative; }
  input.pw { width: 100%; padding: 12px 44px 12px 14px; font-size: 15px; color: #f4f4f7; background: rgba(0,0,0,.32);
             border: 1px solid rgba(255,255,255,.16); border-radius: 11px; outline: none; transition: border-color .15s, box-shadow .15s; }
  input.pw:focus { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(var(--accent-rgb),.28); }
  .eye { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); width: 34px; height: 34px; padding: 0; margin: 0;
         display: flex; align-items: center; justify-content: center; border: 0; border-radius: 8px; background: transparent; color: #a1a1b5; cursor: pointer; }
  .eye:hover { color: #fff; background: rgba(255,255,255,.07); }
  .caps { margin: 8px 0 0; font-size: 12px; color: #fcd34d; }
  .submit { position: relative; width: 100%; margin-top: 16px; padding: 12px 14px; font-size: 15px; font-weight: 600; color: #fff;
            background: linear-gradient(135deg, var(--accent), var(--accent-2)); border: 0; border-radius: 11px; cursor: pointer;
            transition: filter .15s, transform .05s, background .3s; }
  .submit:hover { filter: brightness(1.08); }
  .submit:active { transform: translateY(1px); }
  .submit:disabled { cursor: default; filter: saturate(.7); }
  .submit .spin { display: inline-block; width: 14px; height: 14px; margin-right: 8px; vertical-align: -2px; border-radius: 50%;
                  border: 2px solid rgba(255,255,255,.35); border-top-color: #fff; animation: spin .7s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .error { margin: 0 0 16px; padding: 10px 12px; font-size: 13px; color: #fecaca; background: rgba(239,68,68,.16);
           border: 1px solid rgba(239,68,68,.35); border-radius: 10px; }
  .muted { margin: 14px 0 0; font-size: 12px; color: #8b8ba0; text-align: center; }
  .preview-banner { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); z-index: 5; padding: 6px 14px; border-radius: 999px;
                    font-size: 12px; background: rgba(250,204,21,.16); border: 1px solid rgba(250,204,21,.45); color: #fde68a; }

  .intro-rise { animation: rise .7s cubic-bezier(.2,.8,.2,1) both; }
  .intro-zoom { animation: zoom .6s cubic-bezier(.2,.9,.25,1.15) both; }
  .intro-fade { animation: fade .8s ease both; }
  .card-neon.intro-rise, .card-neon.intro-zoom, .card-neon.intro-fade { animation-name: var(--intro), neon; animation-duration: .7s, 3.2s;
                    animation-iteration-count: 1, infinite; animation-direction: normal, alternate; animation-delay: 0s, .7s; }
  .intro-rise > *, .intro-zoom > *, .intro-fade > * { animation: rise-child .6s cubic-bezier(.2,.8,.2,1) both; }
  .intro-rise > *:nth-child(2), .intro-zoom > *:nth-child(2), .intro-fade > *:nth-child(2) { animation-delay: .06s; }
  .intro-rise > *:nth-child(3), .intro-zoom > *:nth-child(3), .intro-fade > *:nth-child(3) { animation-delay: .12s; }
  .intro-rise > *:nth-child(n+4), .intro-zoom > *:nth-child(n+4), .intro-fade > *:nth-child(n+4) { animation-delay: .18s; }
  @keyframes rise { from { opacity: 0; transform: translateY(26px) scale(.98); } to { opacity: 1; transform: none; } }
  @keyframes zoom { from { opacity: 0; transform: scale(.86); } to { opacity: 1; transform: none; } }
  @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes rise-child { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
  .shake { animation: shake .42s cubic-bezier(.36,.07,.19,.97) both !important; }
  @keyframes shake { 10%,90% { transform: translateX(-2px); } 20%,80% { transform: translateX(4px); } 30%,50%,70% { transform: translateX(-8px); } 40%,60% { transform: translateX(8px); } }
  .success { animation: success .55s ease .25s forwards !important; }
  .success .submit { background: linear-gradient(135deg, #22c55e, #16a34a); }
  @keyframes success { to { opacity: 0; transform: scale(1.04) translateY(-8px); filter: blur(4px); } }

  .aurora { background: #050816; overflow: hidden; }
  .aurora span { position: absolute; width: 75vmax; height: 75vmax; border-radius: 50%; filter: blur(70px); opacity: .55; mix-blend-mode: screen; will-change: transform; }
  .aurora span:nth-child(1) { background: radial-gradient(circle, var(--accent) 0%, transparent 62%); top: -30%; left: -20%; animation: drift1 19s ease-in-out infinite alternate; }
  .aurora span:nth-child(2) { background: radial-gradient(circle, #22d3ee 0%, transparent 62%); top: 10%; right: -30%; animation: drift2 23s ease-in-out infinite alternate; }
  .aurora span:nth-child(3) { background: radial-gradient(circle, #db2777 0%, transparent 62%); bottom: -40%; left: 5%; animation: drift3 27s ease-in-out infinite alternate; }
  .aurora span:nth-child(4) { background: radial-gradient(circle, #10b981 0%, transparent 60%); top: 30%; left: 30%; opacity: .35; animation: drift4 31s ease-in-out infinite alternate; }
  @keyframes drift1 { to { transform: translate(28vw, 18vh) rotate(40deg) scale(1.15); } }
  @keyframes drift2 { to { transform: translate(-32vw, 12vh) rotate(-30deg) scale(.9); } }
  @keyframes drift3 { to { transform: translate(22vw, -26vh) rotate(25deg) scale(1.2); } }
  @keyframes drift4 { to { transform: translate(-18vw, -14vh) scale(1.3); } }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: .001s !important; animation-iteration-count: 1 !important; transition: none !important; }
    .aurora span { animation: none !important; }
  }
`

/** Login form behaviour: in-place errors, shake, success transition, eye toggle, Caps Lock hint. */
const FORM_SCRIPT = `
(() => {
  const form = document.getElementById('login-form')
  const input = document.getElementById('password')
  const errorBox = document.getElementById('login-error')
  const button = document.getElementById('login-button')
  const eye = document.getElementById('toggle-password')
  const caps = document.getElementById('caps-hint')
  const label = button.textContent
  const preview = form.dataset.preview === '1'
  const emit = (type) => dispatchEvent(new CustomEvent('dsh-login', { detail: { type } }))
  input.addEventListener('focus', () => emit('focus'))
  input.addEventListener('blur', () => emit('blur'))
  input.addEventListener('input', () => emit('input'))
  const show = (message) => { errorBox.textContent = message; errorBox.hidden = false }
  const shake = () => { form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake') }
  const busy = (on, text) => {
    button.disabled = on
    button.textContent = ''
    if (on) { const s = document.createElement('span'); s.className = 'spin'; button.append(s) }
    button.append(text)
  }
  eye.addEventListener('click', () => {
    const hidden = input.type === 'password'
    input.type = hidden ? 'text' : 'password'
    eye.setAttribute('aria-label', hidden ? '隐藏密码' : '显示密码')
    eye.dataset.on = hidden ? '1' : '0'
    input.focus()
  })
  const capsCheck = (event) => { if (event.getModifierState) caps.hidden = !event.getModifierState('CapsLock') }
  input.addEventListener('keydown', capsCheck)
  input.addEventListener('keyup', capsCheck)
  // Drop the intro class once it has played: otherwise removing .shake hands the
  // animation property back to the intro, and the card fades in all over again.
  form.addEventListener('animationend', (event) => {
    if (event.target !== form) return
    if (event.animationName === 'shake') form.classList.remove('shake')
    if (event.animationName === 'rise' || event.animationName === 'zoom' || event.animationName === 'fade') {
      form.classList.remove('intro-rise', 'intro-zoom', 'intro-fade')
    }
  })
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (preview) {
      // Preview: an empty field plays the failure, anything typed plays the success.
      if (input.value === '') { show('预览：输错密码的效果'); shake(); emit('error'); return }
      errorBox.hidden = true
      busy(true, '欢迎回来')
      form.classList.add('success')
      emit('success')
      setTimeout(() => { form.classList.remove('success'); busy(false, label); input.value = '' }, 2400)
      return
    }
    errorBox.hidden = true
    busy(true, '验证中…')
    try {
      const response = await fetch(form.getAttribute('action'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({ password: input.value }),
      })
      const data = await response.json().catch(() => ({}))
      if (data.ok === true && typeof data.redirect === 'string') {
        busy(true, '欢迎回来')
        form.classList.add('success')
        emit('success')
        setTimeout(() => location.replace(data.redirect), document.getElementById('bg-gl') ? 1100 : 650)
        return
      }
      show(typeof data.message === 'string' ? data.message : '密码不正确，请重试')
      shake()
      emit('error')
      if (data.fatal === true) {
        busy(true, '已封禁')
        input.disabled = true
        return
      }
      input.select()
    } catch {
      show('网络错误，请重试')
      shake()
    }
    busy(false, label)
  })
})()
`

/** Autoplay can be refused (data saver, iOS low power): fall back to the poster gradient quietly. */
const VIDEO_SCRIPT = `
(() => {
  const video = document.getElementById('bg-video')
  if (!video) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { video.removeAttribute('autoplay'); video.pause(); return }
  const attempt = () => { const p = video.play(); if (p && p.catch) p.catch(() => {}) }
  video.addEventListener('error', () => { video.hidden = true }, true)
  document.addEventListener('visibilitychange', () => { document.hidden ? video.pause() : attempt() })
  attempt()
})()
`

/**
 * Canvas animations. One loop, two scenes; each scene is (init, frame).
 * The loop caps DPR at 2, pauses while the tab is hidden, and draws a single
 * still frame under prefers-reduced-motion.
 */
const CANVAS_SCRIPT = `
(() => {
  const canvas = document.getElementById('bg-canvas')
  if (!canvas) return
  const g = canvas.getContext('2d')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const accent = getComputedStyle(document.body).getPropertyValue('--accent-rgb').trim() || '99,102,241'
  let w = 0, h = 0, t = 0, last = 0, raf = 0
  const mouse = { x: -1e4, y: -1e4 }
  addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY }, { passive: true })
  addEventListener('pointerleave', () => { mouse.x = mouse.y = -1e4 })
  const rand = (a, b) => a + Math.random() * (b - a)

  const constellation = {
    pts: [],
    init() {
      const n = Math.round(Math.min(150, Math.max(40, (w * h) / 10000)))
      this.pts = Array.from({ length: n }, () => ({ x: rand(0, w), y: rand(0, h), vx: rand(-.3, .3), vy: rand(-.3, .3), r: rand(.6, 2.1), p: rand(0, 6.28) }))
    },
    frame(dt) {
      g.clearRect(0, 0, w, h)
      const pts = this.pts, link = Math.min(140, Math.max(90, w / 12))
      for (const p of pts) {
        const dx = mouse.x - p.x, dy = mouse.y - p.y, d2 = dx * dx + dy * dy
        if (d2 < 200 * 200) { p.vx += dx * 0.000035 * dt; p.vy += dy * 0.000035 * dt }
        p.vx *= 0.995; p.vy *= 0.995
        const sp = Math.hypot(p.vx, p.vy); if (sp < 0.08) { p.vx += rand(-.02, .02); p.vy += rand(-.02, .02) }
        p.x += p.vx * dt * 0.06; p.y += p.vy * dt * 0.06
        if (p.x < -20) p.x = w + 20; else if (p.x > w + 20) p.x = -20
        if (p.y < -20) p.y = h + 20; else if (p.y > h + 20) p.y = -20
      }
      g.lineWidth = 1
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]
        for (let j = i + 1; j < pts.length; j++) {
          const b = pts[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy)
          if (d < link) { g.strokeStyle = 'rgba(' + accent + ',' + ((1 - d / link) * 0.42).toFixed(3) + ')'; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke() }
        }
        const md = Math.hypot(a.x - mouse.x, a.y - mouse.y)
        if (md < 180) { g.strokeStyle = 'rgba(255,255,255,' + ((1 - md / 180) * 0.35).toFixed(3) + ')'; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(mouse.x, mouse.y); g.stroke() }
      }
      for (const p of pts) {
        const tw = 0.55 + 0.45 * Math.sin(t * 0.002 + p.p)
        g.fillStyle = 'rgba(255,255,255,' + (0.35 + 0.6 * tw).toFixed(3) + ')'
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.2832); g.fill()
      }
    },
  }

  const fish = new Path2D(${JSON.stringify(FISH_LOGO_PATH)})
  const FW = ${FISH_LOGO_VIEWBOX.width}, FH = ${FISH_LOGO_VIEWBOX.height}
  const deepsea = {
    bubbles: [], snow: [], whales: [],
    spawnWhale(far, initial) {
      const size = far ? rand(.07, .11) * Math.max(w, 700) : rand(.14, .2) * Math.max(w, 700)
      return { far, size, x: initial ? rand(w * .3, w * 1.1) : w + size * 1.2, y: rand(h * .18, h * .78), speed: (far ? .010 : .022) * (size / 120 + .6), phase: rand(0, 6.28) }
    },
    init() {
      this.bubbles = Array.from({ length: Math.round(Math.max(24, w / 28)) }, () => this.bubble(true))
      this.snow = Array.from({ length: Math.round(Math.max(40, (w * h) / 16000)) }, () => ({ x: rand(0, w), y: rand(0, h), r: rand(.4, 1.4), v: rand(.004, .014), a: rand(.15, .5) }))
      this.whales = [this.spawnWhale(true, true), this.spawnWhale(false, true)]
    },
    bubble(initial) {
      return { x: rand(0, w), y: initial ? rand(0, h) : h + rand(10, 80), r: rand(1.5, 6.5), v: rand(.025, .07), wob: rand(0, 6.28), k: rand(.6, 1.6) }
    },
    frame(dt) {
      g.clearRect(0, 0, w, h)
      // Light shafts from the surface, swaying slowly.
      g.save(); g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 5; i++) {
        const cx = w * (0.15 + i * 0.18) + Math.sin(t * 0.00025 + i * 1.7) * w * 0.05
        const spread = w * (0.05 + 0.025 * Math.sin(t * 0.0004 + i))
        const grad = g.createLinearGradient(0, 0, 0, h * 0.95)
        grad.addColorStop(0, 'rgba(140,210,255,' + (0.10 + 0.04 * Math.sin(t * 0.0006 + i * 2)).toFixed(3) + ')')
        grad.addColorStop(1, 'rgba(140,210,255,0)')
        g.fillStyle = grad
        g.beginPath(); g.moveTo(cx - spread * .3, -10); g.lineTo(cx + spread * .3, -10); g.lineTo(cx + spread * 2.4, h); g.lineTo(cx - spread * 1.2, h); g.closePath(); g.fill()
      }
      g.restore()
      // Marine snow.
      for (const s of this.snow) {
        s.y += s.v * dt; s.x += Math.sin(t * 0.0005 + s.y * 0.01) * 0.05
        if (s.y > h + 4) { s.y = -4; s.x = rand(0, w) }
        g.fillStyle = 'rgba(200,230,255,' + s.a + ')'; g.beginPath(); g.arc(s.x, s.y, s.r, 0, 6.2832); g.fill()
      }
      // Whales: the far one first, faint and slow; the near one larger.
      for (let i = 0; i < this.whales.length; i++) {
        const wh = this.whales[i]
        wh.x -= wh.speed * dt
        if (wh.x < -wh.size * 1.3) this.whales[i] = this.spawnWhale(wh.far, false)
        const bob = Math.sin(t * 0.0012 + wh.phase) * (wh.far ? 4 : 9)
        const tilt = Math.cos(t * 0.0012 + wh.phase) * 0.045
        const scale = wh.size / FW
        g.save()
        g.translate(wh.x, wh.y + bob); g.rotate(tilt); g.scale(scale, scale); g.translate(-FW / 2, -FH / 2)
        g.shadowColor = 'rgba(' + accent + ',.55)'; g.shadowBlur = wh.far ? 10 : 26
        g.fillStyle = wh.far ? 'rgba(150,200,255,.16)' : 'rgba(170,215,255,.30)'
        g.fill(fish)
        g.restore()
      }
      // Rising bubbles with a highlight.
      for (let i = 0; i < this.bubbles.length; i++) {
        const b = this.bubbles[i]
        b.y -= b.v * dt * b.k; b.wob += 0.002 * dt
        const x = b.x + Math.sin(b.wob) * 6
        if (b.y < -12) { this.bubbles[i] = this.bubble(false); continue }
        g.strokeStyle = 'rgba(190,230,255,.45)'; g.lineWidth = 1
        g.beginPath(); g.arc(x, b.y, b.r, 0, 6.2832); g.stroke()
        g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(x - b.r * .35, b.y - b.r * .35, b.r * .28, 0, 6.2832); g.fill()
      }
    },
  }

  const scene = canvas.dataset.anim === 'deepsea' ? deepsea : constellation
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2)
    w = innerWidth; h = innerHeight
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    scene.init()
    if (reduce) scene.frame(16)
  }
  const loop = (now) => {
    const dt = Math.min(48, last === 0 ? 16 : now - last)
    last = now; t = now
    scene.frame(dt)
    raf = requestAnimationFrame(loop)
  }
  const start = () => {
    canvas.hidden = false
    let resizeTimer
    addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 120) })
    resize()
    if (reduce) return
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0 } else if (raf === 0) { last = 0; raf = requestAnimationFrame(loop) }
    })
    raf = requestAnimationFrame(loop)
  }
  // Parked as the WebGL scene's fallback: start only when asked.
  if (canvas.dataset.deferred === '1') window.__startDeepsea = start
  else start()
})()
`

const EYE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"></path><circle cx="12" cy="12" r="3"></circle></svg>'

function pageShell({ title, nonce, appearance, layers, body, scripts }) {
  const accent = appearance.accent
  const vars = `--accent:${accent};--accent-2:${shade(accent, 0.72)};--accent-rgb:${rgbTriplet(accent)};--intro:${appearance.intro === 'none' ? 'none' : appearance.intro};`
  const overlay = appearance.overlay > 0 ? `<div class="veil" style="background:rgba(4,5,12,${(appearance.overlay / 100).toFixed(2)})"></div>` : ''
  const scriptTags = scripts.filter(Boolean).map((source) => `<script nonce="${nonce}">${source}</script>`).join('\n')
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)}</title>
<link rel="icon" href="/favicon.svg">
<style>${BASE_CSS}</style>
</head>
<body class="layout-${escapeHtml(appearance.layout)}" style="${vars}">
${layers}
${overlay}
${body}
${scriptTags}
</body>
</html>`
}

/**
 * Render the login page.
 * @param {object} options - render inputs.
 * @param {string} options.nonce - CSP nonce for this response.
 * @param {{mode: string, value: string}} options.background - the background setting.
 * @param {object} options.appearance - the appearance setting.
 * @param {string} options.logo - badge markup from {@link logoMarkup}.
 * @param {{background?: string, video?: string, videoType?: string}} options.media - versioned upload URLs.
 * @param {string} [options.errorMessage] - an error to show up front (no-JS path).
 * @param {boolean} [options.preview] - render the operator preview (form never submits).
 * @returns {string} the HTML document.
 */
export function loginPage({ nonce, background, appearance, logo, media, errorMessage, preview = false }) {
  const layers = backgroundLayers(background, appearance, media)
  const error = errorMessage === undefined ? '' : escapeHtml(errorMessage)
  const errorHidden = errorMessage === undefined ? ' hidden' : ''
  const intro = appearance.intro === 'none' ? '' : ` intro-${appearance.intro}`
  const subtitle = appearance.subtitle.trim() === '' ? '' : `<p class="sub">${escapeHtml(appearance.subtitle)}</p>`
  return pageShell({
    title: `登录 · ${appearance.title}`,
    nonce,
    appearance,
    layers: layers.html,
    scripts: [FORM_SCRIPT, layers.script],
    body: `${preview ? '<div class="preview-banner">预览模式 · 密码不会被提交 · 空着点登录看失败效果，随便输点内容看成功效果</div>' : ''}
  <form class="card card-${escapeHtml(appearance.card)}${intro}" id="login-form" method="POST" action="/"${preview ? ' data-preview="1"' : ''}>
    ${logo}
    <div><h1>${escapeHtml(appearance.title)}</h1>${subtitle}</div>
    <p class="error" id="login-error" role="alert"${errorHidden}>${error}</p>
    <div>
      <label for="password">访问密码</label>
      <div class="field">
        <input class="pw" id="password" name="password" type="password" autocomplete="current-password" autofocus required maxlength="256">
        <button class="eye" id="toggle-password" type="button" aria-label="显示密码">${EYE_ICON}</button>
      </div>
      <p class="caps" id="caps-hint" hidden>大写锁定已开启</p>
    </div>
    <button class="submit" type="submit" id="login-button">登录</button>
  </form>`,
  })
}

/** Format a remaining ban duration for display. */
export function formatRemaining(remainingMs) {
  if (remainingMs === null) return '永久'
  const minutes = Math.ceil(remainingMs / 60000)
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.ceil(minutes / 60)
  return hours < 48 ? `${hours} 小时` : `${Math.ceil(hours / 24)} 天`
}

/**
 * Render the "address banned" page. Uses a static background: a banned
 * client does not get to pull the operator's video on every retry.
 */
export function bannedPage({ nonce, appearance, ban, ip }) {
  const remaining = formatRemaining(ban.remainingMs)
  const until = ban.permanent ? '' : `（至 ${escapeHtml(new Date(ban.until).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }))}）`
  return pageShell({
    title: `访问受限 · ${appearance.title}`,
    nonce,
    appearance: { ...appearance, overlay: 0, intro: 'fade' },
    layers: `<div class="bg" style="background-image:${presetValue('graphite')}"></div>`,
    scripts: [],
    body: `  <div class="card card-solid intro-fade">
    <div class="badge" style="background:linear-gradient(135deg,#ef4444,#b91c1c);box-shadow:0 8px 24px rgba(239,68,68,.45)">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M4.9 4.9l14.2 14.2"></path></svg>
    </div>
    <h1>访问已封禁</h1>
    <p class="sub">你的地址因多次密码错误已被封禁</p>
    <p class="error">剩余时间：${escapeHtml(remaining)}${until}</p>
    <p class="muted">来源地址：${escapeHtml(ip)}</p>
  </div>`,
  })
}
