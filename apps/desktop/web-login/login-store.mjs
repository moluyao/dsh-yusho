/**
 * Persistent state for the `dsh web` login gate: the password, the login-page
 * appearance, the per-address failed-attempt / ban ledger, and a small audit
 * trail.
 *
 * Everything lives in one JSON file beside the plugin so that restarting
 * `dsh web` never drops a ban or resets the operator's password. Writes are
 * atomic (temp file + rename), serialized, and coalesced: a burst of failed
 * logins costs one write per second instead of one per request.
 *
 * Version-1 files (the original plugin) load unchanged: every key they carry
 * keeps its meaning, and the keys added since default in.
 */

import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { isIPv4, isIPv6 } from 'node:net'
import { chmod, readFile, rename, writeFile } from 'node:fs/promises'

/** Bumped when the on-disk shape changes in a way older code cannot read. */
const STATE_VERSION = 2

/** scrypt cost. Runs on the libuv pool (async), never on the event loop. */
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const SCRYPT_KEYLEN = 64

/** Longest password the gate will hash; anything longer is a plain failure. */
export const MAX_PASSWORD_LENGTH = 256

/** Shortest password a change accepts. */
export const MIN_PASSWORD_LENGTH = 8

/** Failure counters older than this are treated as stale and dropped. */
const ATTEMPT_WINDOW_MS = 24 * 60 * 60 * 1000

/** How long an address that logged in successfully counts as "known". */
const KNOWN_TTL_MS = 30 * 24 * 60 * 60 * 1000

/** Ledger caps: a flood of distinct addresses must not grow the file without bound. */
const MAX_ATTEMPTS = 5000
const MAX_TIMED_BANS = 5000
const MAX_PERMANENT_BANS = 2000
const MAX_KNOWN = 50
const MAX_LOGINS = 50
const MAX_EVENTS = 100

/** Delay before coalesced counter writes land. */
const PERSIST_DEBOUNCE_MS = 1000

/** Selectable failed-attempt thresholds before an address is banned. */
export const BAN_THRESHOLDS = [3, 5, 10, 15]

/** Selectable ban durations. `ms: null` means permanent. */
export const BAN_DURATIONS = [
  { id: '5m', label: '5 分钟', ms: 5 * 60 * 1000 },
  { id: '15m', label: '15 分钟', ms: 15 * 60 * 1000 },
  { id: '1h', label: '1 小时', ms: 60 * 60 * 1000 },
  { id: '2h', label: '2 小时', ms: 2 * 60 * 60 * 1000 },
  { id: '24h', label: '24 小时', ms: 24 * 60 * 60 * 1000 },
  { id: 'permanent', label: '永久封禁', ms: null },
]

const DURATION_BY_ID = new Map(BAN_DURATIONS.map((entry) => [entry.id, entry]))

/** Shipped login-page gradients. `value` is raw CSS background-image syntax. */
export const BACKGROUND_PRESETS = [
  { id: 'aurora', label: '极光', value: 'linear-gradient(135deg,#4f46e5,#0ea5e9 55%,#db2777)' },
  { id: 'midnight', label: '午夜', value: 'linear-gradient(160deg,#0f172a,#1e293b 62%,#0b1120)' },
  { id: 'ember', label: '熔岩', value: 'linear-gradient(150deg,#7c2d12,#b91c1c 55%,#f59e0b)' },
  { id: 'forest', label: '深林', value: 'linear-gradient(150deg,#052e16,#166534 55%,#0d9488)' },
  { id: 'violet', label: '紫罗兰', value: 'linear-gradient(140deg,#2e1065,#6d28d9 50%,#c026d3)' },
  { id: 'graphite', label: '石墨', value: 'linear-gradient(150deg,#09090b,#27272a 60%,#3f3f46)' },
  { id: 'sunset', label: '日落', value: 'linear-gradient(160deg,#1e1b4b,#be185d 55%,#fb923c)' },
  { id: 'ocean', label: '深蓝', value: 'linear-gradient(170deg,#020617,#0c4a6e 55%,#0891b2)' },
]

const PRESET_BY_ID = new Map(BACKGROUND_PRESETS.map((entry) => [entry.id, entry]))

/** Built-in animated backgrounds, drawn by the login page itself (no assets, no CDN). */
export const ANIMATIONS = [
  { id: 'yusho', label: '深海·Sho 酱（鱼Sho）', hint: 'Sho 酱的 logo 浮在深海里，气泡往上冒、光束摇晃、星星闪；打字冒小泡，输错泛红，登录成功她头顶喷一道水' },
  { id: 'whale', label: '鲸灵粒子', hint: 'WebGL 粒子在深海中汇聚成鲸鱼、标题与你的 Logo；打字泛起涟漪，输错红色冲击波，登录成功聚爆成光' },
  { id: 'constellation', label: '星座粒子', hint: '漂浮的光点彼此连线，跟随鼠标聚拢' },
  { id: 'aurora', label: '流动极光', hint: '缓慢流动的极光色带（纯 CSS，最省电）' },
  { id: 'deepsea', label: '深海鲸游', hint: '光束、上浮气泡，DeepSeek 鲸鱼缓缓游过' },
]

const ANIMATION_IDS = new Set(ANIMATIONS.map((entry) => entry.id))

/** Accepted background modes. */
export const BACKGROUND_MODES = ['preset', 'color', 'animation', 'image', 'video', 'url']

/** Card looks the login form can wear. */
export const CARD_STYLES = [
  { id: 'glass', label: '毛玻璃' },
  { id: 'solid', label: '实色' },
  { id: 'minimal', label: '极简' },
  { id: 'neon', label: '霓虹' },
]

/** Where the card sits on the page. */
export const LAYOUTS = [
  { id: 'center', label: '居中' },
  { id: 'left', label: '靠左' },
  { id: 'right', label: '靠右' },
]

/** How the card enters the page. */
export const INTROS = [
  { id: 'rise', label: '上浮' },
  { id: 'zoom', label: '缩放' },
  { id: 'fade', label: '淡入' },
  { id: 'none', label: '无' },
]

/**
 * Accepted login-page logo modes.
 *   lock  — the shipped padlock glyph
 *   brand — the official DeepSeek fish mark
 *   image — an uploaded image
 *   url   — a remote image
 *   none  — no mark
 */
export const LOGO_MODES = ['yusho', 'lock', 'brand', 'image', 'url', 'none']

/** Local paths the uploaded media are served from. */
export const MEDIA_PATHS = {
  background: '/_web-login/bg',
  logo: '/_web-login/logo',
  video: '/_web-login/video',
}

const DEFAULT_APPEARANCE = {
  card: 'glass',
  layout: 'center',
  intro: 'rise',
  accent: '#4D6BFE',
  overlay: 0,
  blur: 0,
  title: '鱼Sho',
  subtitle: '请输入访问密码以继续',
}

const DEFAULT_STATE = {
  version: STATE_VERSION,
  password: null,
  background: { mode: 'animation', value: 'yusho' }, // 鱼Sho：默认用「鱼群」
  appearance: DEFAULT_APPEARANCE,
  // Default to the official mark: a bare padlock says nothing about what the
  // gate protects, and this is the identity the rest of the product shows.
  logo: { mode: 'yusho', value: '' },
  ban: { enabled: true, threshold: 5, duration: '15m' },
  bans: {},
  attempts: {},
  known: {},
  logins: [],
  events: [],
}

const HEX_COLOR = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/iu
const HTTP_URL = /^https?:\/\/[^\s"'<>\\]+$/iu
const HTTPS_URL = /^https:\/\/[^\s"'<>\\]+$/iu
/** Visible text the operator may put on the card: no control characters, no markup. */
const PLAIN_TEXT = /^[^\u0000-\u001f\u007f<>]*$/u

/** Alphabet for generated reset passwords: no look-alikes (0/O, 1/l/I). */
const RESET_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
const RESET_LENGTH = 16

function scryptAsync(password, salt, keylen) {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, SCRYPT, (error, derived) => (error ? reject(error) : resolve(derived)))
  })
}

/** Constant-time comparison over SHA-256 digests, for the plaintext fallback. */
function plaintextEquals(a, b) {
  return timingSafeEqual(
    createHash('sha256').update(a, 'utf8').digest(),
    createHash('sha256').update(b, 'utf8').digest(),
  )
}

/**
 * Hash a password with a fresh salt.
 * @param {string} password - the plaintext password.
 * @returns {Promise<{algo: string, salt: string, hash: string}>} the storable record.
 */
async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN)
  return { algo: 'scrypt', salt, hash: derived.toString('hex') }
}

/**
 * Verify a password against a stored record.
 * @param {string} password - the submitted plaintext.
 * @param {{salt: string, hash: string}} record - the stored record.
 * @returns {Promise<boolean>} whether the password matches.
 */
async function verifyHashed(password, record) {
  const expected = Buffer.from(record.hash, 'hex')
  if (expected.length === 0) return false
  const derived = await scryptAsync(password, record.salt, expected.length)
  return timingSafeEqual(derived, expected)
}

/** Expand an IPv6 address into its eight 16-bit groups. */
function ipv6Groups(address) {
  let text = address
  // An embedded IPv4 tail (::ffff:1.2.3.4) becomes two hex groups.
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/u.exec(text)
  if (v4 !== null) {
    const octets = v4[1].split('.').map(Number)
    text = `${text.slice(0, v4.index)}${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`
  }
  const [head, tail] = text.split('::')
  const left = head === '' ? [] : head.split(':')
  const right = tail === undefined || tail === '' ? [] : tail.split(':')
  const fill = tail === undefined ? [] : new Array(8 - left.length - right.length).fill('0')
  return [...left, ...fill, ...right].map((group) => parseInt(group, 16) || 0)
}

/**
 * The ledger key for a client address. IPv4 keys are the address itself;
 * IPv6 keys are the /64 the address sits in, because one subscriber is handed
 * a whole /64 and could otherwise rotate through 2^64 fresh keys to dodge a ban.
 * @param {string} ip - the client address.
 * @returns {string} the key.
 */
export function ipKey(ip) {
  if (typeof ip !== 'string') return 'unknown'
  const trimmed = ip.trim()
  if (trimmed.startsWith('::ffff:') && isIPv4(trimmed.slice(7))) return trimmed.slice(7)
  if (isIPv4(trimmed)) return trimmed
  const bare = trimmed.split('%')[0]
  if (isIPv6(bare)) {
    const groups = ipv6Groups(bare)
    if (groups[0] === 0 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0 && groups[4] === 0 && groups[5] === 0xffff) {
      return `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`
    }
    if (groups.slice(0, 7).every((group) => group === 0)) return bare // loopback / unspecified
    return `${groups.slice(0, 4).map((group) => group.toString(16)).join(':')}::/64`
  }
  return trimmed.length > 0 ? trimmed.slice(0, 64) : 'unknown'
}

/** Keep the newest `cap` entries of a dict, judged by `stamp(entry)`. */
function capDict(dict, cap, stamp) {
  const keys = Object.keys(dict)
  if (keys.length <= cap) return dict
  const kept = keys.sort((a, b) => stamp(dict[b]) - stamp(dict[a])).slice(0, cap)
  return Object.fromEntries(kept.map((key) => [key, dict[key]]))
}

function clampInt(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max
}

/** Truncate a user agent to something worth showing in an audit row. */
function shortAgent(agent) {
  if (typeof agent !== 'string') return ''
  return agent.replace(/[\u0000-\u001f\u007f]/gu, '').slice(0, 160)
}

/**
 * The login gate's state, loaded once and mutated in place.
 */
export class LoginStore {
  #file
  #fallbackPassword
  #state
  #writing = Promise.resolve()
  #timer

  /**
   * @param {object} options - construction inputs.
   * @param {string} options.file - absolute path of the JSON state file.
   * @param {string|undefined} options.fallbackPassword - plaintext password used only while no hash is stored (from env or plugin config).
   */
  constructor({ file, fallbackPassword }) {
    this.#file = file
    this.#fallbackPassword = fallbackPassword
    this.#state = structuredClone(DEFAULT_STATE)
  }

  /** Read the state file into memory, tolerating a missing or corrupt file. */
  async load() {
    let raw
    try {
      raw = await readFile(this.#file, 'utf8')
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      return this
    }
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      return this
    }
    if (parsed === null || typeof parsed !== 'object') return this
    const dict = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})
    const list = (value) => (Array.isArray(value) ? value : [])
    this.#state = {
      ...structuredClone(DEFAULT_STATE),
      password: parsed.password ?? null,
      background: { ...DEFAULT_STATE.background, ...dict(parsed.background) },
      appearance: { ...DEFAULT_APPEARANCE, ...dict(parsed.appearance) },
      logo: { ...DEFAULT_STATE.logo, ...dict(parsed.logo) },
      ban: { ...DEFAULT_STATE.ban, ...dict(parsed.ban) },
      bans: dict(parsed.bans),
      attempts: dict(parsed.attempts),
      known: dict(parsed.known),
      logins: list(parsed.logins).slice(0, MAX_LOGINS),
      events: list(parsed.events).slice(0, MAX_EVENTS),
      version: STATE_VERSION,
    }
    return this
  }

  /** Drop stale counters and expired bans, then apply the ledger caps. */
  #prune() {
    const now = Date.now()
    const state = this.#state
    for (const [key, entry] of Object.entries(state.attempts)) {
      if (now - (entry?.lastAt ?? 0) > ATTEMPT_WINDOW_MS) delete state.attempts[key]
    }
    for (const [key, entry] of Object.entries(state.bans)) {
      if (entry?.permanent !== true && (entry?.until ?? 0) <= now) delete state.bans[key]
    }
    for (const [key, entry] of Object.entries(state.known)) {
      if (now - (entry?.lastAt ?? 0) > KNOWN_TTL_MS) delete state.known[key]
    }
    state.attempts = capDict(state.attempts, MAX_ATTEMPTS, (entry) => entry?.lastAt ?? 0)
    const permanent = {}
    const timed = {}
    for (const [key, entry] of Object.entries(state.bans)) (entry?.permanent === true ? permanent : timed)[key] = entry
    state.bans = {
      ...capDict(permanent, MAX_PERMANENT_BANS, (entry) => entry?.at ?? 0),
      ...capDict(timed, MAX_TIMED_BANS, (entry) => entry?.at ?? 0),
    }
    state.known = capDict(state.known, MAX_KNOWN, (entry) => entry?.lastAt ?? 0)
  }

  /** Serialize one atomic write. Later writes always land after earlier ones. */
  #persistNow() {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer)
      this.#timer = undefined
    }
    this.#prune()
    const body = `${JSON.stringify(this.#state, null, 2)}\n`
    const temp = `${this.#file}.tmp`
    this.#writing = this.#writing
      .then(() => writeFile(temp, body, { encoding: 'utf8', mode: 0o600 })
        // The temp file may predate this write with a wider mode, and `rename`
        // carries the temp's mode onto the destination, so force 0600: the
        // state file holds the password hash.
        .then(() => chmod(temp, 0o600))
        .then(() => rename(temp, this.#file)))
      .catch(() => undefined)
    return this.#writing
  }

  /** Coalesce frequent counter updates into one write per debounce window. */
  #persistSoon() {
    if (this.#timer !== undefined) return
    this.#timer = setTimeout(() => {
      this.#timer = undefined
      void this.#persistNow()
    }, PERSIST_DEBOUNCE_MS)
    this.#timer.unref?.()
  }

  /**
   * Write everything pending and wait for it to land. Handlers that report a
   * change as saved await this first.
   * @returns {Promise<void>} resolves once the write queue drains.
   */
  flush() {
    return this.#persistNow()
  }

  /** Whether a password is set by a stored hash rather than the fallback. */
  get hasStoredPassword() {
    return this.#state.password !== null
  }

  /**
   * Check a submitted password. Async: the scrypt work runs on the thread pool.
   * @param {string} submitted - the plaintext to check.
   * @returns {Promise<boolean>} whether the gate should open.
   */
  async verifyPassword(submitted) {
    if (typeof submitted !== 'string' || submitted.length === 0 || submitted.length > MAX_PASSWORD_LENGTH) return false
    if (this.#state.password !== null) {
      try {
        return await verifyHashed(submitted, this.#state.password)
      } catch {
        return false
      }
    }
    const expected = this.#fallbackPassword
    if (typeof expected !== 'string' || expected.length === 0) return false
    return plaintextEquals(submitted, expected)
  }

  /** The login-page background as stored. */
  get background() {
    return { ...this.#state.background }
  }

  /** The login-page look (card, layout, intro, colours, copy) as stored. */
  get appearance() {
    return { ...this.#state.appearance }
  }

  /** The login-page logo as stored. */
  get logo() {
    return { ...this.#state.logo }
  }

  /** The ban policy as stored. */
  get banPolicy() {
    return { ...this.#state.ban }
  }

  /** Live bans, most recent first. */
  listBans() {
    const now = Date.now()
    return Object.entries(this.#state.bans)
      .map(([ip, entry]) => ({
        ip,
        permanent: entry.permanent === true,
        until: entry.permanent === true ? null : (entry.until ?? 0),
        remainingMs: entry.permanent === true ? null : Math.max(0, (entry.until ?? 0) - now),
        at: entry.at ?? 0,
      }))
      .filter((entry) => entry.permanent || entry.remainingMs > 0)
      .sort((a, b) => b.at - a.at)
  }

  /** Failure counters that have not yet crossed the threshold, most recent first. */
  listAttempts() {
    const now = Date.now()
    return Object.entries(this.#state.attempts)
      .map(([ip, entry]) => ({
        ip,
        count: entry.count ?? 0,
        lastAt: entry.lastAt ?? 0,
        remainingMs: Math.max(0, ATTEMPT_WINDOW_MS - (now - (entry.lastAt ?? 0))),
      }))
      .filter((entry) => entry.count > 0 && entry.remainingMs > 0)
      .sort((a, b) => b.lastAt - a.lastAt)
  }

  /** Recent successful logins, newest first. */
  listLogins() {
    return this.#state.logins.map((entry) => ({ ...entry }))
  }

  /** Recent security events (bans, password and settings changes), newest first. */
  listEvents() {
    return this.#state.events.map((entry) => ({ ...entry }))
  }

  /** Addresses that logged in successfully within the known-address window. */
  listKnown() {
    return Object.entries(this.#state.known)
      .map(([ip, entry]) => ({ ip, lastAt: entry.lastAt ?? 0 }))
      .sort((a, b) => b.lastAt - a.lastAt)
  }

  /**
   * Whether an address logged in successfully recently. Known addresses skip
   * the global throttle that applies to everyone else.
   * @param {string} ip - the client address.
   * @returns {boolean} whether the address is known.
   */
  isKnown(ip) {
    const entry = this.#state.known[ipKey(ip)]
    return entry !== undefined && Date.now() - (entry.lastAt ?? 0) <= KNOWN_TTL_MS
  }

  /**
   * Append one security event to the audit trail.
   * @param {string} kind - event kind, e.g. 'banned', 'password-changed'.
   * @param {string} ip - the address that caused it.
   * @param {string} [detail] - short human-readable detail.
   */
  recordEvent(kind, ip, detail = '') {
    this.#state.events.unshift({ at: Date.now(), kind, ip: ipKey(ip), detail: String(detail).slice(0, 200) })
    this.#state.events.length = Math.min(this.#state.events.length, MAX_EVENTS)
    this.#persistSoon()
  }

  /**
   * The ban currently in force for an address, if any.
   * @param {string} ip - the client address.
   * @returns {{permanent: boolean, until: number|null, remainingMs: number|null}|undefined} the active ban.
   */
  activeBan(ip) {
    const key = ipKey(ip)
    const entry = this.#state.bans[key]
    if (entry === undefined) return undefined
    if (entry.permanent === true) return { permanent: true, until: null, remainingMs: null }
    const remaining = (entry.until ?? 0) - Date.now()
    if (remaining <= 0) {
      delete this.#state.bans[key]
      this.#persistSoon()
      return undefined
    }
    return { permanent: false, until: entry.until, remainingMs: remaining }
  }

  /**
   * Failures recorded for an address in the current window.
   * @param {string} ip - the client address.
   * @returns {number} the count.
   */
  failureCount(ip) {
    const entry = this.#state.attempts[ipKey(ip)]
    if (entry === undefined || Date.now() - (entry.lastAt ?? 0) > ATTEMPT_WINDOW_MS) return 0
    return entry.count ?? 0
  }

  /**
   * Record one failed password attempt and ban the address when it crosses the
   * configured threshold.
   * @param {string} ip - the client address.
   * @returns {{count: number, threshold: number, banned: object|undefined}} the new counter state.
   */
  recordFailure(ip) {
    const key = ipKey(ip)
    const policy = this.#state.ban
    const now = Date.now()
    const previous = this.#state.attempts[key]
    const fresh = previous === undefined || now - (previous.lastAt ?? 0) > ATTEMPT_WINDOW_MS
    const count = fresh ? 1 : (previous.count ?? 0) + 1
    this.#state.attempts[key] = { count, firstAt: fresh ? now : (previous.firstAt ?? now), lastAt: now }

    let banned
    if (policy.enabled === true && count >= policy.threshold) {
      const duration = DURATION_BY_ID.get(policy.duration) ?? DURATION_BY_ID.get('15m')
      delete this.#state.attempts[key]
      this.#state.bans[key] = duration.ms === null
        ? { permanent: true, until: null, at: now }
        : { permanent: false, until: now + duration.ms, at: now }
      banned = { permanent: duration.ms === null, duration: duration.id, label: duration.label }
      this.recordEvent('banned', ip, `连续 ${count} 次密码错误，封禁 ${duration.label}`)
    }
    this.#persistSoon()
    return { count, threshold: policy.threshold, banned }
  }

  /**
   * Record a successful login: clear the counter, remember the address, and
   * append it to the login history.
   * @param {string} ip - the client address.
   * @param {string} [agent] - the User-Agent header.
   */
  recordLogin(ip, agent) {
    const key = ipKey(ip)
    const now = Date.now()
    delete this.#state.attempts[key]
    this.#state.known[key] = { lastAt: now }
    this.#state.logins.unshift({ at: now, ip: key, agent: shortAgent(agent) })
    this.#state.logins.length = Math.min(this.#state.logins.length, MAX_LOGINS)
    this.#persistSoon()
  }

  /**
   * Drop a ban.
   * @param {string} ip - the address or ledger key.
   * @returns {boolean} whether a ban was present.
   */
  unban(ip) {
    const key = this.#state.bans[ip] !== undefined ? ip : ipKey(ip)
    if (this.#state.bans[key] === undefined) return false
    delete this.#state.bans[key]
    this.#persistSoon()
    return true
  }

  /**
   * Replace the login-page background.
   * @param {{mode: string, value: string}} background - the new setting.
   * @returns {{ok: true}|{ok: false, error: string}} the validation outcome.
   */
  setBackground(background) {
    const mode = background?.mode
    const value = background?.value
    if (!BACKGROUND_MODES.includes(mode)) return { ok: false, error: `未知的背景模式：${String(mode)}` }
    if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
      return { ok: false, error: '背景取值缺失或过长' }
    }
    if (mode === 'preset' && !PRESET_BY_ID.has(value)) return { ok: false, error: `未知预设：${value}` }
    if (mode === 'color' && !HEX_COLOR.test(value)) return { ok: false, error: '颜色需为 #rgb 或 #rrggbb' }
    if (mode === 'animation' && !ANIMATION_IDS.has(value)) return { ok: false, error: `未知动画：${value}` }
    if (mode === 'url' && !HTTP_URL.test(value)) return { ok: false, error: '图片地址需以 http:// 或 https:// 开头，且不能含空格或引号' }
    if (mode === 'image' && value !== MEDIA_PATHS.background) return { ok: false, error: '内置图片地址不合法' }
    // A remote video must be https: the page itself is served over https, and
    // browsers refuse mixed-content media.
    if (mode === 'video' && value !== MEDIA_PATHS.video && !HTTPS_URL.test(value)) {
      return { ok: false, error: '视频地址需为上传的视频，或以 https:// 开头的链接' }
    }
    this.#state.background = { mode, value }
    this.#persistSoon()
    return { ok: true }
  }

  /**
   * Merge a partial change into the login-page look.
   * @param {object} change - any subset of the appearance fields.
   * @returns {{ok: true}|{ok: false, error: string}} the validation outcome.
   */
  setAppearance(change) {
    if (change === null || typeof change !== 'object') return { ok: false, error: '外观设置格式不正确' }
    const next = { ...this.#state.appearance }
    const pick = (field, check, error) => {
      if (change[field] === undefined) return undefined
      if (!check(change[field])) return error
      next[field] = change[field]
      return undefined
    }
    const failure = pick('card', (v) => CARD_STYLES.some((entry) => entry.id === v), '未知卡片样式')
      ?? pick('layout', (v) => LAYOUTS.some((entry) => entry.id === v), '未知布局')
      ?? pick('intro', (v) => INTROS.some((entry) => entry.id === v), '未知入场动画')
      ?? pick('accent', (v) => typeof v === 'string' && HEX_COLOR.test(v), '主题色需为 #rgb 或 #rrggbb')
      ?? pick('overlay', (v) => clampInt(v, 0, 85), '遮罩浓度需为 0–85 的整数')
      ?? pick('blur', (v) => clampInt(v, 0, 24), '背景模糊需为 0–24 的整数')
      ?? pick('title', (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 40 && PLAIN_TEXT.test(v), '标题需为 1–40 个字符，且不能包含 < > 或控制字符')
      ?? pick('subtitle', (v) => typeof v === 'string' && v.length <= 80 && PLAIN_TEXT.test(v), '副标题最多 80 个字符，且不能包含 < > 或控制字符')
    if (failure !== undefined) return { ok: false, error: failure }
    this.#state.appearance = next
    this.#persistSoon()
    return { ok: true }
  }

  /**
   * Replace the login-page logo.
   * @param {{mode: string, value: string}} logo - the new setting.
   * @returns {{ok: true}|{ok: false, error: string}} the validation outcome.
   */
  setLogo(logo) {
    const mode = logo?.mode
    const value = logo?.value
    if (!LOGO_MODES.includes(mode)) return { ok: false, error: `未知的 logo 模式：${String(mode)}` }
    if (mode === 'image' && value !== MEDIA_PATHS.logo) return { ok: false, error: '内置 logo 地址不合法' }
    if (mode === 'url' && (typeof value !== 'string' || value.length > 2048 || !HTTP_URL.test(value))) {
      return { ok: false, error: 'logo 地址需以 http:// 或 https:// 开头，且不能含空格或引号' }
    }
    this.#state.logo = { mode, value: mode === 'url' ? value : '' }
    this.#persistSoon()
    return { ok: true }
  }

  /**
   * Replace the failed-attempt / ban policy.
   * @param {object} policy - the new policy.
   * @returns {{ok: true}|{ok: false, error: string}} the validation outcome.
   */
  setBanPolicy(policy) {
    const enabled = policy?.enabled
    const threshold = policy?.threshold
    const duration = policy?.duration
    if (typeof enabled !== 'boolean') return { ok: false, error: 'enabled 必须是布尔值' }
    if (!BAN_THRESHOLDS.includes(threshold)) return { ok: false, error: `失败次数只能是 ${BAN_THRESHOLDS.join(' / ')}` }
    if (!DURATION_BY_ID.has(duration)) return { ok: false, error: `未知封禁时长：${String(duration)}` }
    this.#state.ban = { enabled, threshold, duration }
    this.#persistSoon()
    return { ok: true }
  }

  /**
   * Change the password after verifying the current one.
   * @param {string} currentPassword - the password in force now.
   * @param {string} nextPassword - the replacement.
   * @returns {Promise<{ok: true}|{ok: false, error: string}>} the outcome.
   */
  async changePassword(currentPassword, nextPassword) {
    if (!(await this.verifyPassword(currentPassword))) return { ok: false, error: '原密码不正确' }
    if (typeof nextPassword !== 'string' || nextPassword.length < MIN_PASSWORD_LENGTH) {
      return { ok: false, error: `新密码至少 ${MIN_PASSWORD_LENGTH} 位` }
    }
    if (nextPassword.length > MAX_PASSWORD_LENGTH) return { ok: false, error: '新密码过长' }
    if (/[\u0000-\u001f\u007f]/u.test(nextPassword)) return { ok: false, error: '新密码不能包含换行或控制字符' }
    if (nextPassword === currentPassword) return { ok: false, error: '新密码不能与原密码相同' }
    this.#state.password = await hashPassword(nextPassword)
    this.#persistSoon()
    return { ok: true }
  }

  /**
   * Install a freshly generated random password without checking the one in
   * force — the "I forgot it" escape hatch. The value is returned exactly once
   * and never stored in plaintext; callers gate this behind an authenticated
   * session and an explicit confirmation.
   * @returns {Promise<{ok: true, password: string}>} the outcome.
   */
  async resetPassword() {
    let password = ''
    for (let i = 0; i < RESET_LENGTH; i += 1) password += RESET_ALPHABET[randomInt(RESET_ALPHABET.length)]
    this.#state.password = await hashPassword(password)
    this.#persistSoon()
    return { ok: true, password }
  }
}
