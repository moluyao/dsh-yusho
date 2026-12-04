/**
 * dsh-web-login — a password gate with a settings surface for `dsh web`.
 *
 * Registers an exact '/' route, which the webserver matches ahead of the
 * frontend-static fallback that normally serves the SPA index. It therefore
 * owns the root path and can:
 *   - GET/HEAD '/' without a session  -> render the password form
 *   - POST '/'                        -> check the password and mint the session
 *                                        cookie server-side (the launch token
 *                                        never appears in a URL, so it never
 *                                        reaches the nginx access log)
 *   - GET/HEAD '/?token=...'          -> honoured only for direct loopback
 *                                        requests (not through the proxy)
 *   - GET/HEAD '/' with a session     -> serve the real app index
 *
 * It also owns the '/_web-login' prefix:
 *   - GET  /_web-login/bg | /logo | /video     uploaded media (public: the login
 *                                              page needs them before auth)
 *   - GET  /_web-login/preview                 operator preview of the login page
 *   - GET  /_web-login/api/settings            settings, ledger, audit trail
 *   - POST /_web-login/api/settings            background / appearance / logo / ban policy
 *   - POST /_web-login/api/password            change the password
 *   - POST /_web-login/api/password/reset      install a random password, shown once
 *   - POST /_web-login/api/{background,logo,video}/upload   replace one upload
 *   - POST /_web-login/api/video/remove        delete the uploaded video
 *   - POST /_web-login/api/bans/unban          drop a ban
 *   - POST /_web-login/api/sessions/revoke-all rotate the session key and restart
 * Everything under /api and /preview requires an authenticated session.
 *
 * Abuse controls on POST '/': per-address rate limit, a global throttle for
 * addresses that never logged in, a bounded scrypt queue, exponential reply
 * delay after failures, and the ban ledger.
 *
 * The boot password is DSH_WEB_LOGIN_PASSWORD, else this plugin's `password`
 * config value; that plaintext is only a fallback for a store that has no hash
 * yet (see login-store.mjs). A missing password leaves the gate closed.
 */

import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ANIMATIONS,
  BACKGROUND_PRESETS,
  BAN_DURATIONS,
  BAN_THRESHOLDS,
  CARD_STYLES,
  INTROS,
  LAYOUTS,
  LOGO_MODES,
  LoginStore,
  MAX_PASSWORD_LENGTH,
  MEDIA_PATHS,
  MIN_PASSWORD_LENGTH,
  ipKey,
} from './login-store.mjs'
import { bannedPage, formatRemaining, loginPage, logoMarkup, pageSecurityHeaders } from './login-page.mjs'

/** Stable Cordis plugin name. */
export const name = 'web-login'

/** Services required before the login gate can claim the root route. */
export const inject = ['webServer', 'connection', 'connection.authentication']

/** Upper bound on a submitted form / JSON body, in bytes. */
const MAX_BODY_BYTES = 16 * 1024

/** Per-slot upload policy: byte cap and accepted media kinds. */
const UPLOAD_SLOTS = {
  background: { max: 20 * 1024 * 1024, kinds: ['png', 'jpg', 'webp', 'gif', 'avif', 'svg'] },
  logo: { max: 2 * 1024 * 1024, kinds: ['png', 'jpg', 'webp', 'gif', 'avif', 'svg'] },
  video: { max: 100 * 1024 * 1024, kinds: ['mp4', 'webm'] },
}

const MIME_BY_EXT = new Map([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['webp', 'image/webp'],
  ['gif', 'image/gif'],
  ['avif', 'image/avif'],
  ['svg', 'image/svg+xml'],
  ['mp4', 'video/mp4'],
  ['webm', 'video/webm'],
])

/** Rate limits on password attempts. */
const PER_IP_WINDOW_MS = 60 * 1000
const PER_IP_MAX = 8
const GLOBAL_UNKNOWN_WINDOW_MS = 60 * 1000
const GLOBAL_UNKNOWN_MAX = 30
/** Concurrent scrypt verifications, and how many may wait behind them. */
const VERIFY_CONCURRENCY = 2
const VERIFY_QUEUE = 16
/** Reply delay after the n-th failure: 400ms doubling, capped. */
const FAILURE_DELAY_BASE_MS = 400
const FAILURE_DELAY_MAX_MS = 5000

const HERE = dirname(fileURLToPath(import.meta.url))
// 鱼Sho：密码哈希、封禁和访问记录、上传的背景都放在数据目录（YUSHO_WEB_LOGIN_DIR，yusho 命令设），装在 npm 目录里会被更新清掉
const DATA_DIR = process.env.YUSHO_WEB_LOGIN_DIR || HERE
const STATE_FILE = join(DATA_DIR, 'state.json')
const UPLOAD_DIR = join(DATA_DIR, 'assets')

const API_PREFIX = '/_web-login'
/** 随包的品牌图：地址里的名字 → 文件 */
const BRAND_FILES = new Map([['logo.svg', { name: 'logo-dark.svg', type: 'image/svg+xml' }], ['icon.webp', { name: 'icon-192.webp', type: 'image/webp' }]])
/** 进程里自己发的那一次 token 交换（发 cookie 用），中间件看到它直接放过 */
const INTERNAL = Symbol('yusho-web-login.internal')
const PREVIEW_PATH = `${API_PREFIX}/preview`
const MEDIA_SLOT_BY_PATH = new Map(Object.entries(MEDIA_PATHS).map(([slot, path]) => [path, slot]))

const require = createRequire(import.meta.url)

function resolveDistIndex() {
  const pkg = require.resolve('@deepseek-ai/dsh-web-frontend/package.json')
  return join(dirname(pkg), 'dist', 'index.html')
}

function configuredPassword(config) {
  const env = process.env.DSH_WEB_LOGIN_PASSWORD
  if (typeof env === 'string' && env.length > 0) return env
  if (config && typeof config.password === 'string' && config.password.length > 0) return config.password
  return undefined
}

function headerValue(req, name) {
  const value = req.headers[name]
  return Array.isArray(value) ? value[0] : value
}

/**
 * Whether the request arrived through the reverse proxy. The dsh server
 * listens on loopback only; nginx always sets X-Real-IP, a direct local
 * client (curl on the host, the restart verifier) does not.
 */
function isProxied(req) {
  return headerValue(req, 'x-real-ip') !== undefined || headerValue(req, 'x-forwarded-for') !== undefined
}

/**
 * The client address to key the ban ledger on.
 *
 * nginx sets `X-Real-IP` from `$remote_addr` (not client controlled) and
 * appends the real peer as the LAST `X-Forwarded-For` entry. A client-supplied
 * `X-Forwarded-For` arrives *prepended*, so its first element is
 * attacker-controlled and must never be trusted here.
 * @param {import('node:http').IncomingMessage} req - the request.
 * @returns {string} the address, or 'unknown'.
 */
function clientIpOf(req) {
  const real = headerValue(req, 'x-real-ip')
  if (typeof real === 'string' && real.trim().length > 0) return real.trim()
  const forwarded = req.headers['x-forwarded-for']
  const forwardedValue = Array.isArray(forwarded) ? forwarded.join(',') : forwarded
  if (typeof forwardedValue === 'string' && forwardedValue.length > 0) {
    const parts = forwardedValue.split(',').map((part) => part.trim()).filter(Boolean)
    const last = parts[parts.length - 1]
    if (last !== undefined) return last
  }
  return req.socket?.remoteAddress ?? 'unknown'
}

/**
 * Read a small request body up to a byte cap.
 * @returns {Promise<Buffer>} the raw body.
 */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        req.removeAllListeners('data')
        req.resume()
        reject(Object.assign(new Error('request body too large'), { tooLarge: true }))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

async function readJson(req) {
  const payload = await readBody(req, MAX_BODY_BYTES)
  return JSON.parse(payload.toString('utf8'))
}

const BASE_HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }

function sendJson(res, status, value, extra = {}) {
  const body = `${JSON.stringify(value)}\n`
  res.writeHead(status, {
    ...BASE_HEADERS,
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    ...extra,
  })
  res.end(body)
}

function sendHtml(res, status, html, nonce, method, extra = {}) {
  res.writeHead(status, { ...BASE_HEADERS, ...pageSecurityHeaders(nonce), 'content-type': 'text/html; charset=utf-8', ...extra })
  res.end(method === 'HEAD' ? undefined : html)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Consume and discard whatever is left of a request body. */
function drain(req) {
  return new Promise((resolve) => {
    if (req.readableEnded) { resolve(); return }
    req.on('end', resolve)
    req.on('error', resolve)
    req.resume()
  })
}

/** Sliding-window counter keyed by string, with a hard cap on tracked keys. */
class WindowCounter {
  #hits = new Map()
  #window
  #cap
  constructor(windowMs, cap = 20000) {
    this.#window = windowMs
    this.#cap = cap
  }

  /** Record one hit; returns the hits inside the window including this one. */
  hit(key, now = Date.now()) {
    const recent = (this.#hits.get(key) ?? []).filter((at) => now - at < this.#window)
    recent.push(now)
    this.#hits.delete(key)
    this.#hits.set(key, recent)
    if (this.#hits.size > this.#cap) this.#hits.delete(this.#hits.keys().next().value)
    return recent.length
  }

  /** Milliseconds until the oldest hit in the window for `key` expires. */
  retryAfter(key, now = Date.now()) {
    const recent = this.#hits.get(key) ?? []
    return recent.length === 0 ? 0 : Math.max(0, this.#window - (now - recent[0]))
  }
}

/** A counting semaphore with a bounded wait queue. */
class Gate {
  #active = 0
  #queue = []
  #limit
  #depth
  constructor(limit, depth) {
    this.#limit = limit
    this.#depth = depth
  }

  /** Run `task` under the gate, or return undefined at once when the queue is full. */
  async run(task) {
    if (this.#active >= this.#limit) {
      if (this.#queue.length >= this.#depth) return { rejected: true }
      await new Promise((resolve) => this.#queue.push(resolve))
    }
    this.#active += 1
    try {
      return { value: await task() }
    } finally {
      this.#active -= 1
      this.#queue.shift()?.()
    }
  }
}

/** Identify an upload by its first bytes; the declared content type is not trusted. */
function sniffMedia(head) {
  if (head.length >= 8 && head.readUInt32BE(0) === 0x89504e47) return 'png'
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpg'
  if (head.length >= 6 && /^GIF8[79]a/u.test(head.subarray(0, 6).toString('latin1'))) return 'gif'
  if (head.length >= 12 && head.subarray(0, 4).toString('latin1') === 'RIFF' && head.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp'
  if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return 'webm'
  if (head.length >= 12 && head.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = head.subarray(8, 12).toString('latin1')
    if (brand === 'avif' || brand === 'avis') return 'avif'
    if (/^(isom|iso[2-9]|mp4[12]|avc1|dash|MSNV|M4V |mp71)$/u.test(brand)) return 'mp4'
    return undefined
  }
  const text = head.subarray(0, 512).toString('utf8').replace(/^\uFEFF/u, '').trimStart()
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/iu.test(text)) return 'svg'
  return undefined
}

/** SVG can carry script; refuse the constructs that execute, even though it is served sandboxed. */
function svgIsInert(text) {
  return !/<script|<foreignObject|javascript:|\son[a-z]+\s*=|<iframe|<embed|<object/iu.test(text)
}

export function apply(ctx, config) {
  const password = configuredPassword(config)
  if (password === undefined) {
    ctx.logger?.warn('web-login: no password configured (set DSH_WEB_LOGIN_PASSWORD); the gate stays closed')
  }
  // Honouring ?token= through the proxy re-opens the door this gate exists to
  // close; it stays off unless the operator opts in.
  const allowProxiedToken = config?.allowProxiedToken === true

  const store = new LoginStore({
    file: typeof config?.stateFile === 'string' && config.stateFile.length > 0 ? config.stateFile : STATE_FILE,
    fallbackPassword: password,
  })
  const uploadDir = typeof config?.uploadDir === 'string' && config.uploadDir.length > 0 ? config.uploadDir : UPLOAD_DIR
  const ready = store.load()

  const perIp = new WindowCounter(PER_IP_WINDOW_MS)
  const globalUnknown = new WindowCounter(GLOBAL_UNKNOWN_WINDOW_MS, 1)
  const verifyGate = new Gate(VERIFY_CONCURRENCY, VERIFY_QUEUE)

  /**
   * Security events go to stderr as well as the plugin logger: `ctx.logger`
   * output does not reach journald (see /opt/dsh-local/INCIDENTS.md), and an
   * operator investigating an incident should find them with
   * `journalctl -u dsh-web | grep web-login`.
   */
  const audit = (level, message) => {
    ctx.logger?.[level]?.(`web-login: ${message}`)
    process.stderr.write(`web-login[${level}]: ${message}\n`)
  }

  // DSH 0.2.3：登录状态由 connection.authentication 判断（浏览器 cookie、API 凭据都算）
  const isAuthenticated = (req) => {
    try { const a = ctx.connection.authentication.authenticate({ headers: req.headers, method: req.method, url: req.url }); return a !== undefined && a.peer !== undefined } catch { return false }
  }
  /** 这个进程的启动口令（DSH 的 token 登录地址里那个），只在进程里用，不放进任何地址 */
  const launchToken = () => {
    let base = 'http://127.0.0.1/'
    try { base = ctx.webServer.getOrigin() + '/' } catch {}
    const entries = []
    try { ctx.emit(ctx.webServer, 'webserver/entry-url', base, entries) } catch {}
    for (const e of entries) { try { const t = new URL(e.url).searchParams.get('token'); if (t) return t } catch {} }
    return undefined
  }

  /**
   * Mint the browser-session cookie without sending the launch token anywhere.
   * BrowserAuth only mints through its `?token=` exchange, so the exchange is
   * run in-process against a captured response.
   * @returns {string|undefined} the Set-Cookie value.
   */
  const mintSessionCookie = async (req) => {
    const token = launchToken()
    if (token === undefined) return undefined
    let captured
    const sink = {
      destroyed: false, headersSent: false, writableEnded: false,
      writeHead(status, headers) { captured = { status, headers: headers ?? {} }; sink.headersSent = true; return sink },
      setHeader() {}, getHeader() { return undefined }, end() { sink.writableEnded = true }, write() { return true },
      on() { return sink }, once() { return sink }, off() { return sink },
    }
    const fake = { method: 'GET', url: `/?token=${encodeURIComponent(token)}`, headers: { ...req.headers }, [INTERNAL]: true }
    await ctx.waterfall(ctx.webServer, 'webserver/request', fake, sink, async () => {})
    const raw = captured?.status === 303 ? captured.headers['set-cookie'] ?? captured.headers['Set-Cookie'] : undefined
    const list = (Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : []).filter((c) => typeof c === 'string')
    if (list.length === 0) return undefined
    // 公网的请求只经 https 的反向代理进来，cookie 可以要求 TLS
    return isProxied(req) ? list.map((c) => (/;\s*Secure/iu.test(c) ? c : `${c}; Secure`)) : list
  }


  /** Same-origin check for state-changing requests (defence in depth beside SameSite=Strict). */
  const isSameOrigin = (req) => {
    const site = headerValue(req, 'sec-fetch-site')
    if (site !== undefined && site !== 'same-origin' && site !== 'none') return false
    const origin = headerValue(req, 'origin')
    if (origin === undefined) return true
    try {
      return new URL(origin).host === headerValue(req, 'host')
    } catch {
      return false
    }
  }

  // --- uploads --------------------------------------------------------------

  const findUpload = async (slot) => {
    try {
      const entries = await readdir(uploadDir)
      const file = entries.find((entry) => entry.startsWith(`${slot}.`) && MIME_BY_EXT.has(entry.slice(slot.length + 1)))
      if (file === undefined) return undefined
      const path = join(uploadDir, file)
      const info = await stat(path)
      const ext = file.slice(slot.length + 1)
      const etag = createHash('sha1').update(`${file}:${info.size}:${info.mtimeMs}`).digest('base64url').slice(0, 16)
      return { path, ext, size: info.size, etag, url: `${MEDIA_PATHS[slot]}?v=${etag}` }
    } catch {
      return undefined
    }
  }

  /**
   * Stream one upload to disk, verify its leading bytes, then swap it into
   * the slot atomically. Memory use stays flat whatever the file size.
   */
  const storeUpload = async (req, slot) => {
    const policy = UPLOAD_SLOTS[slot]
    const declared = Number(headerValue(req, 'content-length'))
    const limitText = `${Math.round(policy.max / 1024 / 1024)}MB`
    if (Number.isFinite(declared) && declared > policy.max) {
      // Read and discard the body before answering: replying mid-upload makes
      // the browser report a network error instead of this message.
      await drain(req)
      return { ok: false, status: 413, error: `文件超过 ${limitText}` }
    }
    await mkdir(uploadDir, { recursive: true })
    const temp = join(uploadDir, `.upload-${slot}-${randomBytes(6).toString('hex')}.tmp`)
    const out = createWriteStream(temp, { mode: 0o644 })
    let size = 0
    let head = Buffer.alloc(0)
    let failure
    try {
      await new Promise((resolve, reject) => {
        req.on('data', (chunk) => {
          if (failure !== undefined) return // over the cap: keep draining, write nothing
          size += chunk.length
          if (head.length < 1024) head = Buffer.concat([head, chunk.subarray(0, 1024 - head.length)])
          if (size > policy.max) {
            failure = { status: 413, error: `文件超过 ${limitText}` }
            out.end()
            return
          }
          if (!out.write(chunk)) {
            req.pause()
            out.once('drain', () => req.resume())
          }
        })
        req.on('end', () => (failure === undefined ? out.end(resolve) : resolve()))
        req.on('error', reject)
        out.on('error', reject)
      })
      if (failure === undefined && size === 0) failure = { status: 400, error: '文件内容为空' }
      const kind = failure === undefined ? sniffMedia(head) : undefined
      if (failure === undefined && (kind === undefined || !policy.kinds.includes(kind))) {
        failure = { status: 400, error: `文件内容不是支持的格式（可用：${policy.kinds.join(' / ')}）` }
      }
      if (failure === undefined && kind === 'svg') {
        const text = await readFile(temp, 'utf8')
        if (!svgIsInert(text)) failure = { status: 400, error: 'SVG 含脚本或事件属性，已拒绝' }
      }
      if (failure !== undefined) {
        await rm(temp, { force: true })
        return { ok: false, ...failure }
      }
      const existing = await findUpload(slot)
      const target = join(uploadDir, `${slot}.${kind}`)
      await rename(temp, target)
      if (existing !== undefined && existing.path !== target) await rm(existing.path, { force: true })
      return { ok: true, ext: kind, bytes: size }
    } catch (error) {
      await rm(temp, { force: true })
      throw error
    }
  }

  /**
   * Serve one uploaded file with validators and byte ranges (Safari will not
   * play a video whose server ignores Range).
   */
  const serveUpload = async (req, res, url, slot) => {
    const upload = await findUpload(slot)
    if (upload === undefined) {
      res.writeHead(404, { ...BASE_HEADERS, 'content-type': 'text/plain; charset=utf-8' })
      res.end(`no ${slot} uploaded`)
      return
    }
    const etag = `"${upload.etag}"`
    const headers = {
      'content-type': MIME_BY_EXT.get(upload.ext) ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-origin',
      etag,
      'accept-ranges': 'bytes',
      // Versioned URLs never change bytes; unversioned ones revalidate.
      'cache-control': url.searchParams.get('v') === upload.etag ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(upload.ext === 'svg' ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox" } : {}),
    }
    if (headerValue(req, 'if-none-match') === etag) {
      res.writeHead(304, headers)
      res.end()
      return
    }
    const range = /^bytes=(\d*)-(\d*)$/u.exec(headerValue(req, 'range') ?? '')
    const ifRange = headerValue(req, 'if-range')
    if (range !== null && (ifRange === undefined || ifRange === etag) && (range[1] !== '' || range[2] !== '')) {
      let start = range[1] === '' ? upload.size - Number(range[2]) : Number(range[1])
      let end = range[1] === '' || range[2] === '' ? upload.size - 1 : Number(range[2])
      start = Math.max(0, start)
      end = Math.min(end, upload.size - 1)
      if (start > end || start >= upload.size) {
        res.writeHead(416, { ...headers, 'content-range': `bytes */${upload.size}` })
        res.end()
        return
      }
      res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${upload.size}`, 'content-length': end - start + 1 })
      if (req.method === 'HEAD') { res.end(); return }
      createReadStream(upload.path, { start, end }).on('error', () => res.destroy()).pipe(res)
      return
    }
    res.writeHead(200, { ...headers, 'content-length': upload.size })
    if (req.method === 'HEAD') { res.end(); return }
    createReadStream(upload.path).on('error', () => res.destroy()).pipe(res)
  }

  /** Everything the login page needs, read fresh per render. */
  const pageInputs = async (overrides = {}) => {
    await ready
    const [background, logo, video] = await Promise.all([findUpload('background'), findUpload('logo'), findUpload('video')])
    return {
      background: overrides.background ?? store.background,
      appearance: store.appearance,
      logo: logoMarkup(store.logo, logo?.url),
      media: {
        background: background?.url,
        video: video?.url,
        videoType: video === undefined ? undefined : MIME_BY_EXT.get(video.ext),
        // The whale scene re-forms an uploaded logo out of particles.
        logo: store.logo.mode === 'image' ? logo?.url : undefined,
      },
    }
  }

  const nonce = () => randomBytes(16).toString('base64')

  const banMessage = (ban) => ban.permanent
    ? '该地址已被永久封禁。'
    : `该地址已被封禁，剩余时间：${formatRemaining(ban.remainingMs)}。`

  const renderBanned = async (req, res, ban, ip) => {
    const n = nonce()
    sendHtml(res, 403, bannedPage({ nonce: n, appearance: store.appearance, ban, ip: ipKey(ip) }), n, req.method)
  }

  // --- POST / -----------------------------------------------------------------

  const handleLogin = async (req, res, ip, wantsJson) => {
    const reject = async (status, message, extra = {}, fatal = false) => {
      if (wantsJson) {
        sendJson(res, status, { ok: false, message, ...(fatal ? { fatal: true } : {}) }, extra)
        return
      }
      const n = nonce()
      sendHtml(res, status, loginPage({ nonce: n, ...(await pageInputs()), errorMessage: message }), n, 'GET', extra)
    }

    const ban = store.activeBan(ip)
    if (ban !== undefined) {
      req.resume()
      if (wantsJson) {
        sendJson(res, 403, { ok: false, message: banMessage(ban), fatal: true })
        return
      }
      await renderBanned(req, res, ban, ip)
      return
    }

    if (!isSameOrigin(req)) {
      req.resume()
      await reject(403, '请求来源不合法')
      return
    }

    const key = ipKey(ip)
    if (perIp.hit(key) > PER_IP_MAX) {
      req.resume()
      const wait = Math.ceil(perIp.retryAfter(key) / 1000)
      await reject(429, `尝试过于频繁，请 ${wait} 秒后再试`, { 'retry-after': String(wait) })
      return
    }
    if (!store.isKnown(ip) && globalUnknown.hit('all') > GLOBAL_UNKNOWN_MAX) {
      req.resume()
      const wait = Math.ceil(globalUnknown.retryAfter('all') / 1000)
      await reject(429, `登录请求过多，系统处于防护状态，请 ${wait} 秒后再试`, { 'retry-after': String(wait) })
      return
    }

    let submitted = ''
    try {
      submitted = new URLSearchParams((await readBody(req, MAX_BODY_BYTES)).toString('utf8')).get('password') ?? ''
    } catch {
      submitted = ''
    }

    const outcome = submitted.length === 0 || submitted.length > MAX_PASSWORD_LENGTH
      ? { value: false }
      : await verifyGate.run(() => store.verifyPassword(submitted))
    if (outcome.rejected === true) {
      await reject(503, '服务繁忙，请稍后再试', { 'retry-after': '5' })
      return
    }

    if (outcome.value === true) {
      const cookie = await mintSessionCookie(req)
      if (cookie === undefined) {
        audit('error', `password accepted for ${key} but the session cookie could not be minted`)
        await reject(500, '登录服务异常：无法签发会话')
        return
      }
      store.recordLogin(ip, headerValue(req, 'user-agent'))
      audit('info', `login ok from ${key}`)
      const headers = { 'set-cookie': cookie, 'referrer-policy': 'no-referrer' }
      if (wantsJson) {
        sendJson(res, 200, { ok: true, redirect: './' }, headers)
        return
      }
      res.writeHead(303, { ...BASE_HEADERS, ...headers, location: './' })
      res.end()
      return
    }

    const failures = store.failureCount(ip)
    const result = store.recordFailure(ip)
    if (result.banned !== undefined) audit('warn', `banned ${key} (${result.banned.label}) after ${result.count} failed attempts`)
    // Slow every next guess from this address down; the delay holds no scrypt slot.
    await sleep(Math.min(FAILURE_DELAY_MAX_MS, FAILURE_DELAY_BASE_MS * 2 ** Math.min(failures, 8)))
    const freshBan = store.activeBan(ip)
    const failure = '密码不正确，请重试'
    if (freshBan === undefined) {
      const left = store.banPolicy.enabled ? store.banPolicy.threshold - result.count : undefined
      await reject(401, left !== undefined && left <= 2 && left > 0 ? `${failure}（再错 ${left} 次将被封禁）` : failure)
      return
    }
    await reject(401, `${failure} ${banMessage(freshBan)}`, {}, true)
  }

  // --- '/' ------------------------------------------------------------------

  const handler = async (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://x')
    await ready
    const ip = clientIpOf(req)
    const wantsJson = String(req.headers.accept ?? '').includes('application/json')

    if (req.method === 'POST') {
      await handleLogin(req, res, ip, wantsJson)
      return
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { ...BASE_HEADERS, allow: 'GET, HEAD, POST' })
      res.end()
      return
    }

    const ban = store.activeBan(ip)
    if (ban !== undefined) {
      await renderBanned(req, res, ban, ip)
      return
    }

    if (url.searchParams.has('token')) {
      if (!isProxied(req) || allowProxiedToken) {
        await next()
        return
      }
      // A launch token arriving from the internet is never honoured. Strip it
      // from the address bar either way so it does not linger in history.
      if (isAuthenticated(req)) {
        res.writeHead(303, { ...BASE_HEADERS, location: './', 'referrer-policy': 'no-referrer' })
        res.end()
        return
      }
      audit('warn', `refused a launch-token login from ${ipKey(ip)} through the proxy`)
      res.writeHead(303, { ...BASE_HEADERS, location: './', 'referrer-policy': 'no-referrer' })
      res.end()
      return
    }

    if (isAuthenticated(req)) {
      await next()
      return
    }

    const n = nonce()
    sendHtml(res, 200, loginPage({ nonce: n, ...(await pageInputs()) }), n, req.method)
  }

  // --- /_web-login ------------------------------------------------------------

  const prefixHandler = async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x')
    const path = url.pathname
    if (!path.startsWith(API_PREFIX)) return false
    await ready

    // 鱼Sho 的品牌图（登录页「鱼群」用：完整 logo、App 图标）：随包带着、谁都能拿（登录前就要显示），只认这两个文件名
    const brandFile = path.startsWith(`${API_PREFIX}/brand/`) ? BRAND_FILES.get(path.slice(API_PREFIX.length + 7)) : undefined
    if (brandFile !== undefined) {
      req.resume()
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { ...BASE_HEADERS, allow: 'GET, HEAD' }); res.end(); return true }
      const body = await readFile(join(HERE, 'brand', brandFile.name))
      res.writeHead(200, { 'content-type': brandFile.type, 'content-length': body.length, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' })
      res.end(req.method === 'HEAD' ? undefined : body)
      return true
    }
    const mediaSlot = MEDIA_SLOT_BY_PATH.get(path)
    if (mediaSlot !== undefined) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { ...BASE_HEADERS, allow: 'GET, HEAD' })
        res.end()
        return true
      }
      await serveUpload(req, res, url, mediaSlot)
      return true
    }

    if (path !== PREVIEW_PATH && !path.startsWith(`${API_PREFIX}/api/`)) {
      sendJson(res, 404, { ok: false, error: 'not found' })
      return true
    }

    if (!isAuthenticated(req)) {
      req.resume()
      sendJson(res, 401, { ok: false, error: '需要先登录' })
      return true
    }

    if (path === PREVIEW_PATH) {
      const animation = url.searchParams.get('animation')
      const override = ANIMATIONS.some((entry) => entry.id === animation) ? { background: { mode: 'animation', value: animation } } : {}
      const n = nonce()
      sendHtml(res, 200, loginPage({ nonce: n, ...(await pageInputs(override)), preview: true }), n, req.method)
      return true
    }

    if (req.method === 'POST' && !isSameOrigin(req)) {
      req.resume()
      sendJson(res, 403, { ok: false, error: '请求来源不合法' })
      return true
    }

    const route = `${req.method} ${path.slice(`${API_PREFIX}/api/`.length)}`
    const ip = clientIpOf(req)
    const key = ipKey(ip)

    const withJson = async (task) => {
      let parsed
      try {
        parsed = await readJson(req)
      } catch (error) {
        sendJson(res, error?.tooLarge ? 413 : 400, { ok: false, error: error?.tooLarge ? '请求体过大' : '请求体不是合法 JSON' })
        return
      }
      await task(parsed ?? {})
    }

    if (route === 'GET settings') {
      const [background, logo, video] = await Promise.all([findUpload('background'), findUpload('logo'), findUpload('video')])
      const upload = (entry) => (entry === undefined ? { present: false, url: null, bytes: 0, ext: null } : { present: true, url: entry.url, bytes: entry.size, ext: entry.ext })
      sendJson(res, 200, {
        ok: true,
        value: {
          background: store.background,
          appearance: store.appearance,
          logo: store.logo,
          ban: store.banPolicy,
          bans: store.listBans(),
          attempts: store.listAttempts(),
          logins: store.listLogins(),
          events: store.listEvents(),
          known: store.listKnown(),
          you: key,
          password: {
            stored: store.hasStoredPassword,
            fallbackConfigured: password !== undefined,
            minLength: MIN_PASSWORD_LENGTH,
          },
          uploads: { background: upload(background), logo: upload(logo), video: upload(video) },
          limits: Object.fromEntries(Object.entries(UPLOAD_SLOTS).map(([slot, policy]) => [slot, { maxBytes: policy.max, kinds: policy.kinds }])),
          protection: {
            perIpPerMinute: PER_IP_MAX,
            unknownPerMinute: GLOBAL_UNKNOWN_MAX,
            proxiedTokenAllowed: allowProxiedToken,
          },
          options: {
            presets: BACKGROUND_PRESETS,
            animations: ANIMATIONS,
            cards: CARD_STYLES,
            layouts: LAYOUTS,
            intros: INTROS,
            thresholds: BAN_THRESHOLDS,
            durations: BAN_DURATIONS,
            logoModes: LOGO_MODES,
          },
        },
      })
      return true
    }

    if (route === 'POST settings') {
      await withJson(async (parsed) => {
        for (const [field, setter] of [
          ['background', (value) => store.setBackground(value)],
          ['appearance', (value) => store.setAppearance(value)],
          ['ban', (value) => store.setBanPolicy(value)],
          ['logo', (value) => store.setLogo(value)],
        ]) {
          if (typeof parsed[field] !== 'object' || parsed[field] === null) continue
          if (field === 'background' && parsed.background.mode === 'image' && (await findUpload('background')) === undefined) {
            sendJson(res, 400, { ok: false, error: '还没有上传背景图片' })
            return
          }
          if (field === 'background' && parsed.background.mode === 'video' && parsed.background.value === MEDIA_PATHS.video && (await findUpload('video')) === undefined) {
            sendJson(res, 400, { ok: false, error: '还没有上传视频' })
            return
          }
          const result = setter(parsed[field])
          if (!result.ok) {
            sendJson(res, 400, result)
            return
          }
        }
        store.recordEvent('settings', ip, Object.keys(parsed).filter((k) => ['background', 'appearance', 'ban', 'logo'].includes(k)).join(','))
        await store.flush()
        audit('info', `settings updated from ${key}`)
        sendJson(res, 200, { ok: true, value: { background: store.background, appearance: store.appearance, ban: store.banPolicy, logo: store.logo } })
      })
      return true
    }

    if (route === 'POST password/reset') {
      req.resume()
      const result = await store.resetPassword()
      store.recordEvent('password-reset', ip, '已重置为随机密码')
      await store.flush()
      audit('warn', `password RESET to a random value from ${key}`)
      sendJson(res, 200, { ok: true, value: { password: result.password } })
      return true
    }

    if (route === 'POST password') {
      await withJson(async (parsed) => {
        const current = typeof parsed.currentPassword === 'string' ? parsed.currentPassword : ''
        const next = typeof parsed.newPassword === 'string' ? parsed.newPassword : ''
        const outcome = await verifyGate.run(() => store.changePassword(current, next))
        if (outcome.rejected === true) {
          sendJson(res, 503, { ok: false, error: '服务繁忙，请稍后再试' })
          return
        }
        if (!outcome.value.ok) {
          audit('warn', `password change from ${key} rejected: ${outcome.value.error}`)
          sendJson(res, 400, outcome.value)
          return
        }
        store.recordEvent('password-changed', ip, '')
        await store.flush()
        audit('info', `password changed from ${key}`)
        sendJson(res, 200, { ok: true })
      })
      return true
    }

    if (route === 'POST bans/unban') {
      await withJson(async (parsed) => {
        const target = String(parsed.ip ?? '').slice(0, 64)
        if (target.length === 0) {
          sendJson(res, 400, { ok: false, error: '缺少 ip' })
          return
        }
        const removed = store.unban(target)
        if (removed) store.recordEvent('unban', ip, target)
        await store.flush()
        audit('info', `ban removed for ${target} from ${key} (present=${removed})`)
        sendJson(res, 200, { ok: true, value: { removed, bans: store.listBans() } })
      })
      return true
    }

    const upload = /^POST (background|logo|video)\/upload$/u.exec(route)
    if (upload !== null) {
      const slot = upload[1]
      const stored = await storeUpload(req, slot)
      if (!stored.ok) {
        sendJson(res, stored.status, { ok: false, error: stored.error })
        return true
      }
      const result = slot === 'logo'
        ? store.setLogo({ mode: 'image', value: MEDIA_PATHS.logo })
        : store.setBackground({ mode: slot === 'video' ? 'video' : 'image', value: MEDIA_PATHS[slot] })
      if (!result.ok) {
        sendJson(res, 400, result)
        return true
      }
      store.recordEvent('upload', ip, `${slot}.${stored.ext} ${(stored.bytes / 1024 / 1024).toFixed(1)}MB`)
      await store.flush()
      audit('info', `${slot} uploaded from ${key} (${stored.bytes} bytes, ${stored.ext})`)
      const fresh = await findUpload(slot)
      sendJson(res, 200, { ok: true, value: { url: fresh?.url ?? null } })
      return true
    }

    if (route === 'POST video/remove') {
      req.resume()
      const existing = await findUpload('video')
      if (existing !== undefined) await rm(existing.path, { force: true })
      if (store.background.mode === 'video' && store.background.value === MEDIA_PATHS.video) {
        store.setBackground({ mode: 'preset', value: 'aurora' })
      }
      store.recordEvent('upload', ip, '删除上传的视频')
      await store.flush()
      sendJson(res, 200, { ok: true, value: { removed: existing !== undefined } })
      return true
    }

    if (route === 'POST sessions/revoke-all') {
      await withJson(async (parsed) => {
        if (parsed.confirm !== 'REVOKE') {
          sendJson(res, 400, { ok: false, error: '缺少确认' })
          return
        }
        const credentials = ctx.get?.('credentials')
        if (credentials === undefined || typeof credentials.modifyRecord !== 'function') {
          sendJson(res, 500, { ok: false, error: '凭据服务不可用，无法轮换会话密钥' })
          return
        }
        const { credentialKey } = await import('@deepseek-ai/dsh-credentials')
        const secret = randomBytes(32).toString('base64url')
        await credentials.modifyRecord(credentialKey('client-connection', 'browser-session'), () => Promise.resolve({
          kind: 'grant',
          payload: { version: 1, secret },
        }))
        store.recordEvent('revoke-all', ip, '轮换会话密钥并重启')
        await store.flush()
        audit('warn', `ALL sessions revoked from ${key}: session key rotated, restarting dsh web`)
        sendJson(res, 200, { ok: true, value: { restarting: true } })
        // The running BrowserAuth holds the old key in memory; only a restart
        // drops it. systemd (Restart=always) brings the service back.
        setTimeout(() => process.kill(process.pid, 'SIGTERM'), 800).unref?.()
      })
      return true
    }

    req.resume()
    sendJson(res, 404, { ok: false, error: `未知接口：${route}` })
    return true
  }

  // 没登录的浏览器：除了登录页和它要用的图片，什么都拿不到；页面请求带回登录页。
  // 不经代理的本机请求（鱼Sho 内核、yusho url 打开的地址）照旧交给 DSH 自己的验证
  const loopback = (req) => { const a = req.socket?.remoteAddress ?? ''; return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1' }
  ctx.on('webserver/request', async (req, res, next) => {
    if (req[INTERNAL]) return next()
    const path = new URL(req.url ?? '/', 'http://x').pathname
    if (path === API_PREFIX || path.startsWith(`${API_PREFIX}/`)) { await prefixHandler(req, res); return }
    if (path === '/') {
      try { await handler(req, res, next) } catch (error) {
        audit('error', `gate failed: ${error?.stack ?? error}`)
        if (!res.headersSent) { res.writeHead(500, { ...BASE_HEADERS, 'content-type': 'text/plain; charset=utf-8' }); res.end('登录服务出错了') }
      }
      return
    }
    if (isAuthenticated(req) || (!isProxied(req) && loopback(req))) return next()
    req.resume?.()
    const accept = String(req.headers.accept ?? '')
    if ((req.method === 'GET' || req.method === 'HEAD') && accept.includes('text/html')) {
      res.writeHead(303, { ...BASE_HEADERS, location: '/', 'referrer-policy': 'no-referrer' })
      res.end()
      return
    }
    res.writeHead(401, { ...BASE_HEADERS, 'content-type': 'text/plain; charset=utf-8' })
    res.end('unauthorized')
  }, true)
  ctx.effect(() => () => { void store.flush() }, 'web-login: flush state on dispose')
}
