// 最小 Blossom 服务端（BUD-01 / BUD-02 核心）：给 Shoal 存放加密后的文件。
//   GET/HEAD /<sha256>[.ext]   按哈希取文件（公开；内容都是客户端加密过的密文）
//   PUT /upload                上传（需要 kind 24242 授权事件，作者必须在白名单里）
//   DELETE /<sha256>           删除（需要授权事件，且只能删自己上传的）
//   GET /list/<pubkey>         列出某个公钥上传的文件
// 白名单复用中继的 /etc/strfry/allowed_pubkeys.txt；文件超过保留期自动清理。
import { createServer } from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { verifyEvent } from 'nostr-tools/pure'

const PORT = Number(process.env.PORT || 7778)
const DATA = process.env.DATA_DIR || '/var/lib/shoal-blossom'
const PUBLIC_URL = (process.env.PUBLIC_URL || 'https://files.yusho.chat').replace(/\/$/, '')
const ALLOW_FILE = process.env.ALLOW_FILE || '/etc/strfry/allowed_pubkeys.txt'
const MAX_BYTES = Number(process.env.MAX_BYTES || 100 * 1024 * 1024)
const RETENTION_DAYS = Number(process.env.RETENTION_DAYS || 30)
const BLOBS = join(DATA, 'blobs')
const META = join(DATA, 'meta')
mkdirSync(BLOBS, { recursive: true })
mkdirSync(META, { recursive: true })

const log = (...a) => console.log(new Date().toISOString(), ...a)
const allowed = () => {
  // ALLOW_FILE 可以是几个文件，逗号隔开（中继的白名单 + 号码服务的 pubkeys.txt）；以前整串当成一个路径读，读不到就成了空名单，谁都传不上图
  const s = new Set()
  for (const f of ALLOW_FILE.split(',').map((x) => x.trim()).filter(Boolean)) {
    try { for (const l of readFileSync(f, 'utf8').split('\n')) { const k = l.split('#')[0].trim(); if (k) s.add(k) } } catch (e) { console.error('白名单读不到：', f, e.code || e.message) }
  }
  return s
}
const isHash = (s) => /^[0-9a-f]{64}$/.test(s)
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, content-length, x-sha-256', 'access-control-allow-methods': 'GET, HEAD, PUT, DELETE, OPTIONS' }
function reply(res, status, body, headers = {}) {
  const isJson = body && typeof body === 'object'
  res.writeHead(status, { ...cors, ...(isJson ? { 'content-type': 'application/json' } : {}), ...headers })
  res.end(isJson ? JSON.stringify(body) : body ?? '')
}
const fail = (res, status, reason) => reply(res, status, { message: reason }, { 'x-reason': encodeURIComponent(reason) })
const descriptor = (m) => ({ url: `${PUBLIC_URL}/${m.sha256}`, sha256: m.sha256, size: m.size, type: m.type, uploaded: m.uploaded })
const readMeta = (h) => { try { return JSON.parse(readFileSync(join(META, `${h}.json`), 'utf8')) } catch { return null } }

/** 校验 Authorization: Nostr <base64(kind 24242 事件)>。返回事件或错误原因。 */
function checkAuth(req, verb, sha256) {
  const h = req.headers.authorization ?? ''
  if (!h.startsWith('Nostr ')) return { error: '缺少授权（Authorization: Nostr <事件>）' }
  let ev
  try { ev = JSON.parse(Buffer.from(h.slice(6), 'base64').toString('utf8')) } catch { return { error: '授权事件无法解析' } }
  if (ev.kind !== 24242 || !verifyEvent(ev)) return { error: '授权事件签名无效' }
  const now = Math.floor(Date.now() / 1000)
  if (ev.created_at > now + 60) return { error: '授权事件时间在未来' }
  const exp = Number(ev.tags.find((t) => t[0] === 'expiration')?.[1] ?? 0)
  if (!exp || exp < now) return { error: '授权事件已过期' }
  if (ev.tags.find((t) => t[0] === 't')?.[1] !== verb) return { error: `授权事件的动作不是 ${verb}` }
  if (sha256) {
    const xs = ev.tags.filter((t) => t[0] === 'x').map((t) => t[1])
    if (xs.length && !xs.includes(sha256)) return { error: '授权事件里的哈希与文件不符' }
  }
  if (!allowed().has(ev.pubkey)) return { error: '这个公钥不在白名单里' }
  return { ev }
}

async function upload(req, res) {
  const declared = req.headers['x-sha-256']
  const auth = checkAuth(req, 'upload', isHash(declared ?? '') ? declared : null)
  if (auth.error) return fail(res, 401, auth.error)
  const len = Number(req.headers['content-length'] ?? 0)
  if (len > MAX_BYTES) return fail(res, 413, `文件超过上限 ${MAX_BYTES} 字节`)
  const tmp = join(BLOBS, `.tmp-${randomBytes(8).toString('hex')}`)
  const hash = createHash('sha256')
  const out = createWriteStream(tmp)
  let size = 0
  let tooBig = false
  await new Promise((resolve, reject) => {
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BYTES) { tooBig = true; req.destroy(); return }
      hash.update(chunk)
      out.write(chunk)
    })
    req.on('end', resolve)
    req.on('close', resolve)
    req.on('error', reject)
  }).catch(() => {})
  await new Promise((r) => out.end(r))
  if (tooBig) { try { unlinkSync(tmp) } catch {}; return fail(res, 413, `文件超过上限 ${MAX_BYTES} 字节`) }
  const sha256 = hash.digest('hex')
  const xs = auth.ev.tags.filter((t) => t[0] === 'x').map((t) => t[1])
  if (xs.length && !xs.includes(sha256)) { try { unlinkSync(tmp) } catch {}; return fail(res, 401, '授权事件里的哈希与上传内容不符') }
  if (existsSync(join(BLOBS, sha256))) unlinkSync(tmp)
  else renameSync(tmp, join(BLOBS, sha256))
  const prev = readMeta(sha256)
  const meta = {
    sha256, size, type: req.headers['content-type'] || 'application/octet-stream',
    uploaded: prev?.uploaded ?? Math.floor(Date.now() / 1000),
    owners: [...new Set([...(prev?.owners ?? []), auth.ev.pubkey])],
  }
  writeFileSync(join(META, `${sha256}.json`), JSON.stringify(meta))
  log('上传', sha256.slice(0, 12), size, '字节，来自', auth.ev.pubkey.slice(0, 8))
  reply(res, 200, descriptor(meta))
}

function serve(req, res, sha256) {
  const meta = readMeta(sha256)
  const file = join(BLOBS, sha256)
  if (!meta || !existsSync(file)) return fail(res, 404, '没有这个文件')
  const headers = { 'content-type': meta.type, 'content-length': String(statSync(file).size), 'cache-control': 'public, max-age=31536000, immutable' }
  if (req.method === 'HEAD') return reply(res, 200, null, headers)
  res.writeHead(200, { ...cors, ...headers })
  createReadStream(file).pipe(res)
}

function remove(req, res, sha256) {
  const auth = checkAuth(req, 'delete', sha256)
  if (auth.error) return fail(res, 401, auth.error)
  const meta = readMeta(sha256)
  if (!meta) return fail(res, 404, '没有这个文件')
  meta.owners = meta.owners.filter((o) => o !== auth.ev.pubkey)
  if (meta.owners.length) writeFileSync(join(META, `${sha256}.json`), JSON.stringify(meta))
  else { try { unlinkSync(join(BLOBS, sha256)) } catch {}; unlinkSync(join(META, `${sha256}.json`)) }
  log('删除', sha256.slice(0, 12), '来自', auth.ev.pubkey.slice(0, 8))
  reply(res, 200, { deleted: true })
}

function list(res, pubkey) {
  const items = readdirSync(META).filter((f) => f.endsWith('.json')).map((f) => readMeta(f.slice(0, -5))).filter((m) => m?.owners?.includes(pubkey))
  reply(res, 200, items.map(descriptor))
}

// 保留期清理：每小时检查一次
function sweep() {
  const cutoff = Math.floor(Date.now() / 1000) - RETENTION_DAYS * 86400
  for (const f of readdirSync(META)) {
    const m = readMeta(f.replace(/\.json$/, ''))
    if (m && m.uploaded < cutoff) {
      try { unlinkSync(join(BLOBS, m.sha256)) } catch {}
      try { unlinkSync(join(META, f)) } catch {}
      log('过期清理', m.sha256.slice(0, 12))
    }
  }
}
setInterval(sweep, 3600_000)
sweep()

createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://x').pathname.replace(/\/+$/, '') || '/'
    if (req.method === 'OPTIONS') return reply(res, 204)
    if (path === '/upload' && req.method === 'PUT') return await upload(req, res)
    if (path === '/upload' && req.method === 'HEAD') { // BUD-06：上传前检查
      const auth = checkAuth(req, 'upload', req.headers['x-sha-256'])
      return auth.error ? fail(res, 401, auth.error) : reply(res, 200)
    }
    let m
    if ((m = path.match(/^\/list\/([0-9a-f]{64})$/)) && req.method === 'GET') return list(res, m[1])
    if ((m = path.match(/^\/([0-9a-f]{64})(\.[a-z0-9]+)?$/))) {
      if (req.method === 'GET' || req.method === 'HEAD') return serve(req, res, m[1])
      if (req.method === 'DELETE') return remove(req, res, m[1])
    }
    if (path === '/') return reply(res, 200, 'Shoal Blossom server', { 'content-type': 'text/plain; charset=utf-8' })
    fail(res, 404, '没有这个接口')
  } catch (e) {
    log('出错', e)
    fail(res, 500, '服务器内部错误')
  }
}).listen(PORT, '127.0.0.1', () => log(`Blossom 服务已启动 127.0.0.1:${PORT}，公开地址 ${PUBLIC_URL}，保留 ${RETENTION_DAYS} 天，上限 ${MAX_BYTES} 字节`))
