// 鱼Sho号服务（第一版）：给每个身份（Nostr 公钥）发一个纯数字的“鱼Sho号”，并按 NIP-05 对外提供“号码 → 公钥”查询。
// 依据：docs/决策-身份号备份与群.md 第 1 节。服务器只管“号码 → 公钥”这张表，看不到消息、拿不到私钥。
//
//   POST /api/id/claim            领号。要 NIP-98 授权头（用自己的身份签 kind 27235：u = 本接口地址、method = POST、60 秒内）
//                                 同一个公钥永远拿到同一个号（重装、换手机找回身份后再领，还是原来的号）
//   GET  /.well-known/nostr.json?name=<号码>   NIP-05 查询（必须带号码，不提供整表，防止被一次拉走所有用户）
//
// 号码：6 位起，随机发（顺序发会被挨个试出全部用户、还能看出注册先后）；6 位用到七成再开 7 位，最长 15 位。
// 预留：同一个数字重复（111111）、顺子（123456、654321）、带 888/666/520 之类的“靓号”，先不发。
// 防滥用：每个 IP 每小时最多领 10 个新号（同一公钥再领不算）。
// 中继联动：所有领过号的公钥写进 pubkeys.txt（一行一个），中继的写入策略据此放行“发给他们的加密私聊”，
//          这样手机领了号就能收消息，不再需要电脑用 ssh 把它加进白名单。
import { createServer } from 'node:http'
import { randomInt, createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { verifyEvent } from 'nostr-tools/pure'

const PORT = Number(process.env.PORT || 8790)
const DATA = process.env.DATA_DIR || '/var/lib/yusho-id'
const PUBLIC_URL = (process.env.PUBLIC_URL || 'https://yusho.chat').replace(/\/$/, '')
const RELAYS = (process.env.RELAYS || 'wss://relay.yusho.chat').split(',').map((s) => s.trim()).filter(Boolean)
const PER_IP_HOUR = Number(process.env.PER_IP_HOUR || 10)
const IDS = join(DATA, 'ids.json'), PUBKEYS = join(DATA, 'pubkeys.txt'), GROUPS = join(DATA, 'groups.json')
mkdirSync(DATA, { recursive: true })

const log = (...a) => console.log(new Date().toISOString(), ...a)
// 表：号码 -> { pk, at }；反查：公钥 -> 号码
let ids = existsSync(IDS) ? JSON.parse(readFileSync(IDS, 'utf8')) : {}
const byPk = new Map(Object.entries(ids).map(([n, v]) => [v.pk, n]))
function save() {
  const tmp = IDS + '.tmp'; writeFileSync(tmp, JSON.stringify(ids), { mode: 0o600 }); renameSync(tmp, IDS) // 整表只给服务自己读（对外只能一个号一个号查）
  const t2 = PUBKEYS + '.tmp'; writeFileSync(t2, [...byPk.keys()].join('\n') + '\n', { mode: 0o644 }); renameSync(t2, PUBKEYS) // 中继的写入策略要读
}
if (!existsSync(PUBKEYS)) save()
// 群号：群主领，8 位、以 8 开头（和个人的鱼Sho号一眼分开）；用到七成再开 9 位。表：群号 -> { gid, owner, vis, at }
// vis：private 不公开（按群号也查不到）、number 搜群号能找到（“发现”里不出现）、public 发现里也公开（发现靠中继上的公开名片，这里只管查号）
let groups = existsSync(GROUPS) ? JSON.parse(readFileSync(GROUPS, 'utf8')) : {}
const byGid = new Map(Object.entries(groups).map(([n, v]) => [v.gid, n]))
function saveGroups() { const tmp = GROUPS + '.tmp'; writeFileSync(tmp, JSON.stringify(groups), { mode: 0o600 }); renameSync(tmp, GROUPS) }
const VIS = ['private', 'number', 'public']
function newGroupNumber() {
  const len = Object.keys(groups).length < 0.7 * 1e7 ? 8 : 9
  for (let i = 0; i < 200; i++) { const n = '8' + Array.from({ length: len - 1 }, () => randomInt(0, 10)).join(''); if (!groups[n] && !reserved(n)) return n }
  throw new Error('群号发不出来，稍后再试')
}

// ── 号码
export function reserved(n) {
  const s = String(n)
  if (/^(\d)\1+$/.test(s)) return true // 111111
  const asc = '0123456789012345', desc = '9876543210987654'
  if (asc.includes(s) || desc.includes(s)) return true // 123456、654321
  if (/(888|666|520|1314|000)/.test(s)) return true // 常见“靓号”片段，留给以后
  if (/^(\d\d)\1+$/.test(s) || /^(\d\d\d)\1+$/.test(s)) return true // 121212、123123
  return false
}
function lengthNow() {
  const count = Object.keys(ids).length
  for (let len = 6; len < 15; len++) if (count < 0.7 * 9 * 10 ** (len - 1)) return len
  return 15
}
function newNumber() {
  const len = lengthNow()
  for (let i = 0; i < 200; i++) {
    const n = String(randomInt(1, 10)) + Array.from({ length: len - 1 }, () => randomInt(0, 10)).join('') // 一位一位随机，首位不为 0
    if (!ids[n] && !reserved(n)) return n
  }
  throw new Error('号码发不出来，稍后再试')
}

// ── NIP-98 授权：Authorization: Nostr <base64(kind 27235 事件)>
function auth(req, url, method) {
  const h = req.headers.authorization || ''
  if (!h.startsWith('Nostr ')) return { error: '缺少授权' }
  let ev; try { ev = JSON.parse(Buffer.from(h.slice(6), 'base64').toString('utf8')) } catch { return { error: '授权格式不对' } }
  if (ev?.kind !== 27235 || !verifyEvent(ev)) return { error: '授权签名不对' }
  const tag = (k) => ev.tags?.find((t) => t[0] === k)?.[1]
  if (![url, url.replace(PUBLIC_URL, 'https://jj.moluyao.com')].includes(tag('u')) /* 旧地址：只为还没更新的 0.0.8 及更早的 App 保留 */ || String(tag('method')).toUpperCase() !== method) return { error: '授权不是给这个接口的' } // 两个地址都认：yusho.chat（可能走 CDN）和直连的 jj.moluyao.com
  if (Math.abs(Date.now() / 1000 - ev.created_at) > 60) return { error: '授权过期了，看看手机时间准不准' }
  return { pk: ev.pubkey }
}

// ── 每个 IP 每小时领新号的次数
const hits = new Map()
function allowIp(ip) {
  const now = Date.now(), arr = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000)
  if (arr.length >= PER_IP_HOUR) { hits.set(ip, arr); return false }
  arr.push(now); hits.set(ip, arr); return true
}
setInterval(() => { const now = Date.now(); for (const [ip, arr] of hits) if (!arr.some((t) => now - t < 3600_000)) hits.delete(ip) }, 600_000).unref()

const send = (res, status, obj, extra = {}) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }); res.end(JSON.stringify(obj)) }

// ── 恢复密码（docs/决策-身份号备份与群.md 第 2 节）
// 手机用恢复密码经 argon2id 派生出 64 字节：前 32 字节加密身份钥匙（AES-256-GCM），后 32 字节是“核对值”。
// 这里存：加密后的身份、派生参数和盐、核对值的哈希。没有密码谁都解不开，我们自己也解不开。
// 取回时先拿盐和参数，手机算出核对值发来；对上了才给加密的身份。同一个号连错 5 次锁 15 分钟，防止拿到号码的人反复试。
const sha256hex = (s) => createHash('sha256').update(s).digest('hex')
const fails = new Map() // 号码 -> { n, until }
const KDF_OK = (k) => k && k.alg === 'argon2id' && k.m >= 19456 && k.m <= 262144 && k.t >= 2 && k.t <= 10 && k.p >= 1 && k.p <= 4
const hex = (s, min, max) => typeof s === 'string' && /^[0-9a-f]+$/.test(s) && s.length >= min && s.length <= max
function limiter(perHour) { const m = new Map(); return (key) => { const now = Date.now(), arr = (m.get(key) ?? []).filter((t) => now - t < 3600_000); if (arr.length >= perHour) { m.set(key, arr); return false } arr.push(now); m.set(key, arr); return true } }
const paramsLimit = limiter(60), openLimit = limiter(30), groupNewLimit = limiter(30), groupFindLimit = limiter(120)
const readBody = (req, max) => new Promise((ok, no) => { const bufs = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > max) { no(new Error('内容太大')); req.destroy() } else bufs.push(d) }); req.on('end', () => { try { ok(JSON.parse(Buffer.concat(bufs).toString('utf8') || '{}')) } catch { no(new Error('不是 JSON')) } }) })
const ipOf = (req) => String(req.headers['x-real-ip'] || req.socket.remoteAddress)
// ── 打洞传文件（12-03）：两台设备不在一个局域网时，用 WebRTC 直连传大文件。这里只发“临时通行证”（TURN REST API 的做法）：
//    用户名 = 过期时间:公钥前 16 位，密码 = HMAC-SHA1(共享密钥, 用户名)。共享密钥只在服务器上（coturn 和这里各读一份），一小时就失效。
//    只给领过号的身份发；每个身份每小时最多 30 张。打洞成功时文件不经过服务器；打不通才走中转（coturn 那边限了速和总量）
const TURN_SECRET_FILE = process.env.TURN_SECRET_FILE || '/etc/yusho/turn.secret'
const TURN_HOST = process.env.TURN_HOST || '47.76.157.19'
const turnHits = new Map()
function turnCreds(pk) {
  let secret = ''; try { secret = readFileSync(TURN_SECRET_FILE, 'utf8').trim() } catch {}
  if (!secret) return null
  const exp = Math.floor(Date.now() / 1000) + 3600, username = exp + ':' + pk.slice(0, 16)
  const credential = createHmac('sha1', secret).update(username).digest('base64')
  return { iceServers: ['stun:' + TURN_HOST + ':3478', 'turn:' + TURN_HOST + ':3478?transport=udp', 'turn:' + TURN_HOST + ':3478?transport=tcp'], username, credential, ttl: 3600 }
}

createServer(async (req, res) => {
  const u = new URL(req.url, PUBLIC_URL)
  try {
    if (u.pathname === '/.well-known/nostr.json' && req.method === 'GET') {
      const cors = { 'access-control-allow-origin': '*' } // NIP-05 要求允许跨域
      const name = u.searchParams.get('name') ?? ''
      if (!/^\d{6,15}$/.test(name)) return send(res, 400, { error: '要带上号码：?name=<鱼Sho号>' }, cors)
      const v = ids[name]
      return send(res, 200, v ? { names: { [name]: v.pk }, relays: { [v.pk]: RELAYS } } : { names: {} }, cors)
    }
    if (u.pathname === '/api/id/turn' && req.method === 'POST') {
      const a = auth(req, PUBLIC_URL + '/api/id/turn', 'POST')
      if (a.error) return send(res, 401, { error: a.error })
      if (!byPk.has(a.pk)) return send(res, 403, { error: '先领鱼Sho号' })
      const now = Date.now(), arr = (turnHits.get(a.pk) ?? []).filter((t) => now - t < 3600_000)
      if (arr.length >= 30) return send(res, 429, { error: '这一小时要的直连通行证太多了' })
      arr.push(now); turnHits.set(a.pk, arr)
      const c = turnCreds(a.pk); if (!c) return send(res, 503, { error: '服务器还没开直连' })
      return send(res, 200, c)
    }
    if (u.pathname === '/api/id/claim' && req.method === 'POST') {
      const a = auth(req, PUBLIC_URL + '/api/id/claim', 'POST')
      if (a.error) return send(res, 401, { error: a.error })
      let n = byPk.get(a.pk)
      if (!n) {
        if (!allowIp(ipOf(req))) return send(res, 429, { error: '这个网络领号太频繁了，一小时后再试' })
        n = newNumber(); ids[n] = { pk: a.pk, at: Date.now() }; byPk.set(a.pk, n); save()
        log('发号', n, a.pk.slice(0, 8))
      }
      return send(res, 200, { number: n, pk: a.pk, nip05: `${n}@${new URL(PUBLIC_URL).hostname}`, relays: RELAYS, recovery: !!ids[n].rb })
    }
    // 群号：群主领号、改公开范围、转让群主（本人签名授权）。同一个群永远是同一个号
    if (u.pathname === '/api/id/group' && req.method === 'POST') {
      const a = auth(req, PUBLIC_URL + '/api/id/group', 'POST')
      if (a.error) return send(res, 401, { error: a.error })
      const b = await readBody(req, 2048), gid = String(b.gid ?? '')
      if (!/^[0-9a-f]{16,32}$/.test(gid)) return send(res, 400, { error: '群不对' })
      let n = byGid.get(gid)
      if (n && groups[n].owner !== a.pk) return send(res, 403, { error: '只有群主能改这个群号' })
      if (!n) {
        if (!groupNewLimit(ipOf(req))) return send(res, 429, { error: '这个网络建群太频繁了，一小时后再试' })
        n = newGroupNumber(); groups[n] = { gid, owner: a.pk, vis: 'private', at: Date.now() }; byGid.set(gid, n); log('发群号', n)
      }
      if (VIS.includes(b.vis)) groups[n].vis = b.vis
      if (/^[0-9a-f]{64}$/.test(String(b.transfer ?? ''))) { groups[n].owner = b.transfer; log('群号转让', n) }
      saveGroups()
      return send(res, 200, { number: n, vis: groups[n].vis })
    }
    // 按群号找群：只回群和群主（名字、简介在群主发的公开名片里）；不公开的群当作没有
    if (u.pathname === '/api/id/group' && req.method === 'GET') {
      if (!groupFindLimit(ipOf(req))) return send(res, 429, { error: '搜得太频繁了，一小时后再试' })
      const n = u.searchParams.get('n') ?? '', v = /^8\d{7,8}$/.test(n) && groups[n]
      if (!v || v.vis === 'private') return send(res, 404, { error: '没有这个群号，或者这个群没公开' })
      return send(res, 200, { number: n, gid: v.gid, owner: v.owner, vis: v.vis })
    }
    // 设 / 改恢复密码：存加密后的身份（本人签名授权）
    if (u.pathname === '/api/id/recovery' && req.method === 'PUT') {
      const a = auth(req, PUBLIC_URL + '/api/id/recovery', 'PUT')
      if (a.error) return send(res, 401, { error: a.error })
      const n = byPk.get(a.pk); if (!n) return send(res, 400, { error: '先领鱼Sho号' })
      const b = await readBody(req, 8192)
      if (!KDF_OK(b.kdf) || !hex(b.salt, 32, 64) || !hex(b.nonce, 24, 24) || !hex(b.ct, 64, 4096) || !hex(b.verifier, 64, 64)) return send(res, 400, { error: '备份格式不对' })
      ids[n].rb = { kdf: { alg: 'argon2id', m: b.kdf.m, t: b.kdf.t, p: b.kdf.p }, salt: b.salt, nonce: b.nonce, ct: b.ct, vh: sha256hex(b.verifier), at: Date.now() }
      fails.delete(n); save(); log('设了恢复密码', n)
      return send(res, 200, { ok: true, at: ids[n].rb.at })
    }
    // 连着的电脑这些状态：手机用自己的身份钥匙加密（NIP-44 发给自己），这里只存密文
    if (u.pathname === '/api/id/state' && req.method === 'PUT') {
      const a = auth(req, PUBLIC_URL + '/api/id/state', 'PUT')
      if (a.error) return send(res, 401, { error: a.error })
      const n = byPk.get(a.pk); if (!n) return send(res, 400, { error: '先领鱼Sho号' })
      const b = await readBody(req, 32768)
      if (typeof b.ct !== 'string' || b.ct.length > 30000) return send(res, 400, { error: '格式不对' })
      ids[n].st = { ct: b.ct, at: Date.now() }; save()
      return send(res, 200, { ok: true })
    }
    // 找回第 1 步：拿派生参数和盐（不给任何能解密的东西）
    if (u.pathname === '/api/id/recovery/params' && req.method === 'GET') {
      if (!paramsLimit(ipOf(req))) return send(res, 429, { error: '试得太频繁了，一小时后再试' })
      const n = u.searchParams.get('number') ?? ''
      const rb = /^\d{6,15}$/.test(n) && ids[n]?.rb
      if (!rb) return send(res, 404, { error: '这个鱼Sho号没有设恢复密码（或者号码不对）' })
      return send(res, 200, { kdf: rb.kdf, salt: rb.salt })
    }
    // 找回第 2 步：交核对值，对上了才给加密的身份；连错 5 次锁 15 分钟
    if (u.pathname === '/api/id/recovery/open' && req.method === 'POST') {
      if (!openLimit(ipOf(req))) return send(res, 429, { error: '试得太频繁了，一小时后再试' })
      const b = await readBody(req, 1024), n = String(b.number ?? '')
      const v = /^\d{6,15}$/.test(n) && ids[n], rb = v?.rb
      if (!rb || !hex(b.verifier, 64, 64)) return send(res, 404, { error: '这个鱼Sho号没有设恢复密码（或者号码不对）' })
      const f = fails.get(n) ?? { n: 0, until: 0 }
      if (f.until > Date.now()) return send(res, 429, { error: `错太多次了，${Math.ceil((f.until - Date.now()) / 60000)} 分钟后再试`, locked: true })
      const ok = timingSafeEqual(Buffer.from(sha256hex(b.verifier), 'hex'), Buffer.from(rb.vh, 'hex'))
      if (!ok) {
        f.n++; if (f.n >= 5) { f.until = Date.now() + 15 * 60_000; f.n = 0 }
        fails.set(n, f); log('恢复密码错了', n, f.until ? '已锁' : `第 ${f.n} 次`)
        return send(res, 403, f.until > Date.now() ? { error: '错了 5 次，锁 15 分钟', locked: true } : { error: '恢复密码不对', left: 5 - f.n })
      }
      fails.delete(n); log('用恢复密码找回了身份', n)
      return send(res, 200, { pk: v.pk, nonce: rb.nonce, ct: rb.ct, state: v.st?.ct ?? null })
    }
    send(res, 404, { error: 'not found' })
  } catch (e) { log('出错', e?.message); send(res, e?.message === '内容太大' ? 413 : 400, { error: String(e?.message || e) }) }
}).listen(PORT, '127.0.0.1', () => log(`鱼Sho号服务 http://127.0.0.1:${PORT}，已发 ${Object.keys(ids).length} 个号`))
