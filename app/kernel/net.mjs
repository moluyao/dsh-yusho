// 鱼Sho 手机版的网络：手机自己的身份、连中继、用连接码配对电脑、给电脑上的 Agent 派活、收进度和审批。
// 和 poc/src/runner.mjs 说同一套协议（docs/spec/shoal-protocol-v0.md）：NIP-17 加密私聊里放 {shoal:1, type:…} 的 JSON。
// 所有状态存在 App 私有目录里（身份、连上的电脑、任务），App 被清掉再打开也接得上。
import fs from 'node:fs'
import path from 'node:path'
import * as nodeCrypto from 'node:crypto'
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { promisify } from 'node:util'
import * as nip44 from 'nostr-tools/nip44'
import { createSocial } from './social.mjs'
import { Relay } from 'nostr-tools/relay'
import * as nip17 from 'nostr-tools/nip17'
import { finalizeEvent, generateSecretKey, getPublicKey, verifyEvent } from 'nostr-tools/pure'
import { bytesToHex, hexToBytes } from 'nostr-tools/utils'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const pairTag = (code) => 'shoal-pair:' + createHash('sha256').update('shoal-pair-v0:' + code).digest('hex')
export const fingerprint = (pk) => pk.slice(0, 8).toUpperCase().replace(/(....)(....)/, '$1 $2')

// 电脑交回的产物：服务器上只有密文；解密钥匙在加密私聊里（见 poc/src/blossom.mjs）。下载 → 校验密文哈希 → 解密 → 校验明文哈希
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const MAX_ARTIFACT = 20 * 1024 * 1024
async function fetchArtifact(a) {
  if (a.alg !== 'aes-256-gcm') throw new Error('不认识的加密方式 ' + a.alg)
  if (!/^https:\/\//.test(a.url)) throw new Error('产物地址不是 https')
  const r = await fetch(a.url, { signal: AbortSignal.timeout(60000) })
  if (!r.ok) throw new Error('下载失败 HTTP ' + r.status)
  const cipher = Buffer.from(await r.arrayBuffer())
  if (sha256(cipher) !== a.cipher_sha256) throw new Error('文件对不上（可能被改过或没下完整）')
  const d = createDecipheriv('aes-256-gcm', Buffer.from(a.key, 'hex'), Buffer.from(a.nonce, 'hex'))
  d.setAuthTag(cipher.subarray(cipher.length - 16))
  const plain = Buffer.concat([d.update(cipher.subarray(0, cipher.length - 16)), d.final()])
  if (sha256(plain) !== a.sha256) throw new Error('解出来的内容对不上')
  return plain
}
// 图片（聊天、动态、群聊）：手机先加密，再传到我们的加密文件服务器；密钥只在加密私信里。只从我们自己的文件服务器下载
const BLOSSOM = process.env.SHOAL_BLOSSOM || 'https://jj.moluyao.com/blossom'
const MEDIA_HOSTS = new Set(['jj.moluyao.com', 'files.yusho.chat'])
export function okMediaRef(a) {
  try { return a && a.alg === 'aes-256-gcm' && MEDIA_HOSTS.has(new URL(a.url).hostname) && /^[0-9a-f]{64}$/.test(a.sha256) && /^[0-9a-f]{64}$/.test(a.cipher_sha256) && /^[0-9a-f]{64}$/.test(a.key) && /^[0-9a-f]{24}$/.test(a.nonce) && /^image\/(jpeg|png|webp|gif)$/.test(a.type) && Number(a.size) > 0 && Number(a.size) < 12_000_000 } catch { return false }
}
export { fetchArtifact as fetchEncrypted }

// 产物文件名来自电脑：只留最后一段、去掉奇怪字符，防止写到别的目录
const safeName = (n) => (String(n).split(/[\\/]/).pop() || 'file').replace(/[^\p{L}\p{N}._ -]/gu, '_').replace(/^\.+/, '_').slice(0, 120)

// ── 恢复密码：argon2id 慢哈希（64 MB 内存、3 轮），手机上约 1 秒；派生 64 字节，前一半当加密钥匙，后一半当给服务器核对的值
const KDF = { alg: 'argon2id', m: 65536, t: 3, p: 1 }
const argon2p = typeof nodeCrypto.argon2 === 'function' ? promisify(nodeCrypto.argon2) : null // Node 24.7 起才有；没有时不让设恢复密码，别的照常
async function derive(password, saltHex, kdf) {
  if (!argon2p) throw new Error('这个内核版本没有 argon2，不能用恢复密码')
  const out = await argon2p('argon2id', { message: Buffer.from(String(password).normalize('NFC'), 'utf8'), nonce: Buffer.from(saltHex, 'hex'), parallelism: kdf.p, tagLength: 64, memory: kdf.m, passes: kdf.t })
  return { key: out.subarray(0, 32), verifier: out.subarray(32).toString('hex') }
}
// 设恢复密码时拦掉太弱的：太短、常见密码、和鱼Sho号有关、一个字符重复
const COMMON = new Set(['12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '88888888', '66666666', '12341234', '11223344', 'password', 'password1', 'passw0rd', 'qwerty123', 'qwertyuiop', 'asdfghjkl', '1qaz2wsx', 'abc12345', 'abcd1234', 'a1234567', 'aa123456', 'woaini1314', 'woaini520', '5201314520', 'iloveyou', 'admin123', 'zxcvbnm123', '147258369', '123qweasd', 'qq123456', 'q1w2e3r4'])
export function passwordProblem(pw, number) {
  const s = String(pw ?? '')
  if ([...s].length < 8) return '至少 8 位'
  if ([...s].length > 128) return '太长了（最多 128 位）'
  if (COMMON.has(s.toLowerCase())) return '这是很常见的密码，别人很容易猜到，换一个'
  if (/^(.)\1+$/.test(s)) return '不要全是同一个字符'
  if (number && s.includes(String(number))) return '不要包含你的鱼Sho号，号码是公开的'
  return null
}
export function passwordStrength(pw) {
  const s = String(pw ?? ''), kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(s)).length
  const n = [...s].length
  return n >= 14 && kinds >= 2 ? '强' : n >= 10 && kinds >= 2 ? '中' : '弱'
}

/** 一件活的情况，写成给助理看的话：在哪一步、结果、用户批过什么、交回的文件存在哪 */
export function taskReport(t) {
  const head = `「${t.title}」（${t.agent}，任务号 ${t.id}）`
  const dec = (t.decisions ?? []).map((d) => `用户本人在手机上${d.allowed ? '允许' : '拒绝'}了：${String(d.action).slice(0, 200)}`).join('\n')
  const files = (t.artifacts ?? []).map((a) => a.saved ? `- ${a.name}：已存进 App，路径 ${a.saved}（可以用读文件工具打开）` : `- ${a.name}：${a.error || '还在下载'}`).join('\n')
  const body = t.status === 'done' ? `做完了，用了 ${t.seconds ?? '?'} 秒。它交回的话：\n${String(t.text ?? '').slice(0, 4000)}`
    : t.status === 'failed' ? `没做成：${t.reason ?? ''}${t.text ? '\n它最后说：' + String(t.text).slice(0, 2000) : ''}`
    : t.status === 'need_approval' ? `在等用户批一步：${t.approval?.action ?? ''}`
    : t.status === 'running' ? `在做，最近一步：${t.lines?.at(-1) ?? '刚接单'}`
    : '已发出，电脑还没回应'
  return [head + body, dec, files ? '交回的文件：\n' + files : ''].filter(Boolean).join('\n\n')
}

export async function openNet({ dir, filesDir = path.join(dir, 'files'), relayUrl = 'wss://relay.yusho.chat', idService = 'https://yusho.chat', log = () => {} }) {
  const F = (n) => path.join(dir, n)
  const readJ = (n, d) => { try { return JSON.parse(fs.readFileSync(F(n), 'utf8')) } catch { return d } }
  const writeJ = (n, v, mode) => fs.writeFileSync(F(n), JSON.stringify(v), mode ? { mode } : undefined)

  // ── 身份：第一次打开时在手机上生成，只存在 App 私有目录里，不上传
  let id = readJ('identity.json', null)
  if (!id) { const sk = generateSecretKey(); id = { sk: bytesToHex(sk), pk: getPublicKey(sk), created: Date.now() }; writeJ('identity.json', id, 0o600); log('生成了这部手机的身份') }
  const sk = hexToBytes(id.sk)
  let members = readJ('members.json', [])          // [{pk, name, agents, added}]
  let tasks = readJ('tasks.json', [])              // 最近 100 件派出去的活
  let seen = new Set(readJ('seen.json', []))       // 处理过的消息号：App 重启后中继会把旧消息再送一遍
  const saveTasks = () => writeJ('tasks.json', tasks.slice(-100))
  let saveSeenT = null
  const markSeen = (rid) => { seen.add(rid); clearTimeout(saveSeenT); saveSeenT = setTimeout(() => writeJ('seen.json', [...seen].slice(-1000)), 500) }
  const waiters = new Set()
  const changed = () => { for (const w of waiters) w() }

  // ── 中继：自己管断线重连；中继要认证（NIP-42）就用本机身份签
  let relay = null, online = false, closed = false
  const pairing = new Map() // runner pk -> {code, resolve}
  function subscribe(r, tries = 0) {
    r.subscribe([{ kinds: [1059], '#p': [id.pk], since: Math.floor(id.created / 1000) - 3 * 86400 }], {
      onevent(ev) {
        let rumor; try { rumor = nip17.unwrapEvent(ev, sk) } catch { return }
        if (rumor.kind !== 14 || seen.has(rumor.id) || rumor.created_at * 1000 < id.created - 60000) return
        markSeen(rumor.id)
        // 我们的结构化消息是带 shoal 字段的 JSON；其余都当普通文字（人和人聊天就是普通的 NIP-17 文本）
        let m; try { const o = JSON.parse(rumor.content); m = o && typeof o === 'object' && o.shoal ? o : { type: 'text', text: rumor.content } } catch { m = { type: 'text', text: rumor.content } }
        onMessage(rumor.pubkey, m, rumor)
      },
      oneose() { online = true; changed(); claimNumber().finally(() => { backup(); social.publishIfNeeded() }) },
      async onclose(reason) { if (String(reason).includes('auth-required') && tries < 3 && r === relay) { try { await r.auth((t) => finalizeEvent(t, sk)) } catch {} subscribe(r, tries + 1) } },
    })
  }
  async function connect() {
    for (let delay = 1000; !closed; delay = Math.min(delay * 2, 30000)) {
      try {
        const r = await Relay.connect(relayUrl, { enablePing: true })
        r.publishTimeout = 15000
        r.onauth = (t) => finalizeEvent(t, sk)
        r.onclose = () => { if (closed || r !== relay) return; online = false; relay = null; changed(); log('和中继断开，重连'); connect() }
        relay = r; subscribe(r); log('已连上中继'); return
      } catch (e) { log(`连不上中继（${e?.message ?? e}），${delay / 1000} 秒后重试`); await sleep(delay) }
    }
  }
  connect()
  async function send(toPk, payload) {
    const ev = nip17.wrapEvent(sk, { publicKey: toPk, relayUrl }, JSON.stringify({ shoal: 1, from: 'phone', ...payload }))
    for (let i = 0; i < 5; i++) { try { if (relay) return await relay.publish(ev) } catch (e) { log('发送失败，重试', e?.message ?? e) } await sleep(1000 * (i + 1)) }
    throw new Error('发不出去：手机连不上中继')
  }

  // 人和人聊天：普通的 NIP-17 文本
  async function sendText(toPk, text) {
    const ev = nip17.wrapEvent(sk, { publicKey: toPk, relayUrl }, text)
    for (let i = 0; i < 5; i++) { try { if (relay) { await relay.publish(ev); return ev } } catch (e) { log('发送失败，重试', e?.message ?? e) } await sleep(1000 * (i + 1)) }
    throw new Error('发不出去：手机连不上中继')
  }
  // 在中继上查一次（拿到存量就返回）
  function query(filters, ms = 5000) {
    return new Promise((ok) => {
      if (!relay) return ok([])
      const out = []; let done = false
      const fin = () => { if (done) return; done = true; try { sub.close() } catch {} ok(out) }
      const sub = relay.subscribe(filters, { onevent(ev) { if (verifyEvent(ev)) out.push(ev) }, oneose: fin })
      setTimeout(fin, ms)
    })
  }
  async function publishSigned(tmpl) { if (!relay) throw new Error('手机连不上中继'); const ev = finalizeEvent(tmpl, sk); await relay.publish(ev); return ev }
  let notifier = () => {}
  // 加密上传（Blossom，kind 24242 授权）：服务器只认领了鱼Sho号的手机和连着的电脑
  async function uploadEncrypted(plain, { name = 'image', type = 'application/octet-stream', w, h } = {}) {
    const key = randomBytes(32), nonce = randomBytes(12), c = createCipheriv('aes-256-gcm', key, nonce)
    const cipher = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]), cipherHash = sha256(cipher), now = Math.floor(Date.now() / 1000)
    const auth = finalizeEvent({ kind: 24242, created_at: now, content: 'upload ' + cipherHash, tags: [['t', 'upload'], ['expiration', String(now + 300)], ['x', cipherHash]] }, sk)
    const r = await fetch(BLOSSOM + '/upload', { method: 'PUT', headers: { authorization: 'Nostr ' + Buffer.from(JSON.stringify(auth)).toString('base64'), 'content-type': 'application/octet-stream', 'x-sha-256': cipherHash }, body: cipher, signal: AbortSignal.timeout(120000) })
    if (!r.ok) throw new Error('图片传不上去（HTTP ' + r.status + (r.headers.get('x-reason') ? '：' + decodeURIComponent(r.headers.get('x-reason')) : '') + '）' + (r.status === 401 || r.status === 403 ? '。要先领到鱼Sho号' : ''))
    const d = await r.json(); if (d.sha256 !== cipherHash) throw new Error('服务器返回的哈希对不上')
    return { name, size: plain.length, type, sha256: sha256(plain), url: d.url, cipher_sha256: cipherHash, key: key.toString('hex'), nonce: nonce.toString('hex'), alg: 'aes-256-gcm', ...(w ? { w, h } : {}) }
  }
  const social = createSocial({ media: { upload: uploadEncrypted, fetch: fetchArtifact, ok: okMediaRef }, dir, me: { pk: id.pk, number: () => id.number ?? null }, idService, sendText, sendJson: send, query, publishSigned, notify: (e) => notifier(e), changed: () => changed(), log })

  // ── 收到电脑的消息
  const task = (tid) => tasks.find((t) => t.id === tid)
  function onMessage(from, m, rumor) {
    const p = pairing.get(from)
    if (p && /^(pair|restore)\.(ok|failed)$/.test(m.type) && m.type.startsWith(p.kind + '.')) { pairing.delete(from); return p.resolve(m) }
    const mem = members.find((x) => x.pk === from)
    if (!mem) return social.onMessage(from, m, rumor) // 不是连着的电脑：是人（好友、想加你的人）
    // 电脑那边断开了这部手机：从“连上的电脑”里去掉；刚派的那件活标成没做成
    if (m.type === 'pair.revoked') {
      members = members.filter((x) => x.pk !== from); writeJ('members.json', members); syncState()
      const t0 = m.task_id && task(m.task_id); if (t0 && t0.status === 'sent') Object.assign(t0, { status: 'failed', reason: '电脑那边已经断开了这部手机，要重新连接', endAt: Date.now(), settled: true })
      saveTasks(); changed(); log('电脑断开了这部手机', from.slice(0, 8)); return
    }
    if (m.type === 'backup.ok') { mem.backupAt = m.at ?? Date.now(); writeJ('members.json', members); changed(); log('电脑存好了身份备份', from.slice(0, 8)); return }
    const t = m.task_id && task(m.task_id)
    if (!t) return
    switch (m.type) {
      case 'task.ack': t.status = 'running'; t.ackAt = Date.now(); break
      case 'task.progress': t.lines = [...(t.lines ?? []), ...(m.lines ?? [])].slice(-40); break
      case 'task.need_approval': t.status = 'need_approval'; t.approval = { request_id: m.request_id, action: m.action, options: m.options, at: Date.now() }; break
      case 'task.result': Object.assign(t, { status: 'done', text: m.text, seconds: m.seconds, artifacts: m.artifacts ?? [], endAt: Date.now(), approval: null }); saveArtifacts(t); break
      case 'task.failed': Object.assign(t, { status: 'failed', reason: m.reason, text: m.text, seconds: m.seconds, endAt: Date.now(), approval: null, settled: true }); break
      case 'error': if (t.status === 'sent') Object.assign(t, { status: 'failed', reason: m.message, endAt: Date.now() }); break
      default: return
    }
    t.updated = Date.now(); saveTasks(); changed()
  }

  // 做完的活：把产物下载解密，存进 App 的文件目录（助理也能读），都处理完才算“settled”，启动器这时才去告诉用户
  async function saveArtifacts(t) {
    const dirRel = path.join('电脑交回的', t.id)
    for (const a of t.artifacts ?? []) {
      a.saved = null; a.error = null
      if (a.size > MAX_ARTIFACT) { a.error = '文件太大（超过 20 MB），没下载'; continue }
      try {
        const plain = await fetchArtifact(a)
        const rel = path.join(dirRel, safeName(a.name))
        fs.mkdirSync(path.join(filesDir, dirRel), { recursive: true })
        fs.writeFileSync(path.join(filesDir, rel), plain)
        a.saved = rel.split(path.sep).join('/')
      } catch (e) { a.error = String(e?.message ?? e); log('产物下载失败', a.name, a.error) }
    }
    t.settled = true; t.updated = Date.now(); saveTasks(); changed()
  }
  // App 重启时：有做完但产物还没处理的，接着处理
  // 旧版本留下的活：当时助理在同一轮里已经说过结果了，只补下载产物，不再转告
  for (const t of tasks) if ((t.status === 'done' || t.status === 'failed') && !('settled' in t)) t.reported = true
  for (const t of tasks) if (t.status === 'done' && !t.settled) saveArtifacts(t)

  // 连接码握手：连电脑（pair）和从电脑恢复（restore）共用。电脑上人工核对指纹按 y 之后才有回音
  // expectPk：扫二维码时二维码里带着电脑的公钥，只认这台电脑发的邀请（比只输 6 位码更稳）
  async function handshake(code, kind, label, expectPk) {
    code = String(code ?? '').replace(/\D/g, '')
    if (code.length !== 6) throw new Error('连接码是 6 位数字')
    if (!relay) throw new Error('手机连不上中继，看看网络')
    const offer = await new Promise((ok) => {
      let best = null
      if (expectPk && !/^[0-9a-f]{64}$/.test(expectPk)) throw new Error('二维码不对')
      const sub = relay.subscribe([{ kinds: [30078], '#d': [pairTag(code)], ...(expectPk ? { authors: [expectPk] } : {}) }], {
        onevent(ev) { if (verifyEvent(ev) && (!best || ev.created_at > best.created_at)) best = ev },
        oneose() { sub.close(); ok(best) },
      })
      setTimeout(() => { try { sub.close() } catch {} ok(best) }, 8000)
    })
    const exp = Number(offer?.tags.find((t) => t[0] === 'expiration')?.[1] ?? 0)
    if (!offer || exp * 1000 < Date.now()) throw new Error('连接码不对或已过期，看一眼电脑上的新码')
    let info = {}; try { info = JSON.parse(offer.content) } catch {}
    if (kind === 'restore' && !info.restore) throw new Error('这是“连电脑”的码。要恢复身份，在电脑的鱼Sho 连接器里选“换手机恢复”')
    if (kind === 'pair' && info.restore) throw new Error('这是“从电脑恢复”的码，请点“从电脑恢复”再输入')
    const res = new Promise((resolve) => { pairing.set(offer.pubkey, { kind, resolve }) })
    await send(offer.pubkey, { type: kind + '.request', code, label: label || '手机', number: id.number ?? null })
    const r = await Promise.race([res, sleep(180000).then(() => ({ type: kind + '.failed', reason: '电脑上 3 分钟没确认，请重新拿一个连接码' }))])
    pairing.delete(offer.pubkey)
    if (r.type !== kind + '.ok') throw new Error(r.reason || '没连上')
    return { offer, info, r }
  }
  // 鱼Sho号：第一次联网时领（docs/决策-身份号备份与群.md 第 1 节）。用本机身份签 NIP-98 授权；同一身份永远是同一个号，
  // 所以从电脑找回身份后再领，拿回的还是原来的号。领了号，中继就放行发给这部手机的加密私聊（不用再靠电脑把它加进白名单）
  let claiming = null
  function claimNumber() {
    if (id.number || claiming) return claiming ?? Promise.resolve()
    const url = idService + '/api/id/claim'
    claiming = (async () => {
      const ev = finalizeEvent({ kind: 27235, created_at: Math.floor(Date.now() / 1000), tags: [['u', url], ['method', 'POST']], content: '' }, sk)
      const r = await fetch(url, { method: 'POST', headers: { authorization: 'Nostr ' + Buffer.from(JSON.stringify(ev)).toString('base64') }, signal: AbortSignal.timeout(15000) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !/^\d{6,15}$/.test(String(j.number)) || j.pk !== id.pk) throw new Error(j.error || 'HTTP ' + r.status)
      id.number = String(j.number); if (j.recovery && !id.recoveryAt) id.recoveryAt = Date.now(); writeJ('identity.json', id, 0o600); changed(); log('领到了鱼Sho号', id.number)
    })().catch((e) => log('鱼Sho号没领到，下次联网再试：', e?.message)).finally(() => { claiming = null })
    return claiming
  }
  // 给号码服务的请求签 NIP-98 授权（用本机身份）
  const nip98 = (url, method) => 'Nostr ' + Buffer.from(JSON.stringify(finalizeEvent({ kind: 27235, created_at: Math.floor(Date.now() / 1000), tags: [['u', url], ['method', method]], content: '' }, sk))).toString('base64')
  // 连着的电脑这些状态，用本机身份加密给自己（NIP-44），存到号码服务；用恢复密码找回身份后再取回，不用重新连电脑
  async function syncState() {
    if (!id.number || !id.recoveryAt) return
    try {
      const ct = nip44.encrypt(JSON.stringify({ v: 1, members: members.map(({ pk, name, agents }) => ({ pk, name, agents })) }), nip44.getConversationKey(sk, id.pk))
      const url = idService + '/api/id/state'
      const r = await fetch(url, { method: 'PUT', headers: { authorization: nip98(url, 'PUT'), 'content-type': 'application/json' }, body: JSON.stringify({ ct }), signal: AbortSignal.timeout(15000) })
      if (!r.ok) throw new Error('HTTP ' + r.status)
    } catch (e) { log('状态没存到服务器：', e?.message) }
  }

  // 身份备份：每台连上的电脑存一份（只有它能解开的加密私聊），手机重装、换手机时从电脑恢复
  let backingUp = false
  async function backup() {
    if (backingUp || !relay) return
    backingUp = true
    try { for (const m of members.filter((x) => !x.backupAt)) await send(m.pk, { type: 'backup.store', sk: id.sk, created: id.created, members: members.map(({ pk, name, agents }) => ({ pk, name, agents })) }) }
    catch (e) { log('身份备份没发出去', e?.message) } finally { backingUp = false }
  }

  return {
    pk: id.pk,
    filesDir,
    report: taskReport,
    social,
    setNotifier(f) { notifier = f },
    markReported(tid) { const t = task(tid); if (t) { t.reported = true; saveTasks() } },
    fingerprint: fingerprint(id.pk),
    number: () => id.number ?? null,
    online: () => online,
    members: () => members,
    tasks: () => tasks,
    onChange(f) { waiters.add(f); return () => waiters.delete(f) },

    /** 输入电脑上的 6 位连接码：按哈希找到电脑发的配对邀请 → 发配对请求 → 等电脑上确认 */
    async pair(code, label, expectPk) {
      const { offer, info, r } = await handshake(code, 'pair', label, expectPk)
      members = [...members.filter((x) => x.pk !== offer.pubkey), { pk: offer.pubkey, name: r.name || info.name || '电脑', agents: r.agents ?? info.agents ?? [], added: Date.now() }]
      writeJ('members.json', members); changed(); log('连上了电脑', offer.pubkey.slice(0, 8))
      backup(); syncState()
      return members.at(-1)
    },
    /** 从电脑恢复：电脑上 node src/pair.mjs --restore 出码 → 这里输入 → 电脑上确认后，把原来的身份交过来。换成原来的身份后要重启 */
    async restore(code, label, expectPk) {
      const { offer, info, r } = await handshake(code, 'restore', label, expectPk)
      let ok = false; try { ok = getPublicKey(hexToBytes(String(r.sk))) === r.pk } catch {}
      if (!ok) throw new Error('电脑交来的身份对不上，没换')
      const keep = (r.members ?? []).filter((x) => x.pk && x.pk !== offer.pubkey)
      // created 用现在：不把原来那部手机收过的旧消息再处理一遍
      writeJ('identity.json', { sk: r.sk, pk: r.pk, created: Date.now(), restoredAt: Date.now() }, 0o600)
      writeJ('members.json', [...keep, { pk: offer.pubkey, name: r.name || info.name || '电脑', agents: r.agents ?? info.agents ?? [], added: Date.now(), backupAt: Date.now() }])
      writeJ('seen.json', [])
      log('从电脑恢复了身份', r.pk.slice(0, 8))
      return { pk: r.pk, fingerprint: fingerprint(r.pk), label: r.label }
    },
    forget(pk) { members = members.filter((x) => x.pk !== pk); writeJ('members.json', members); changed(); syncState() },
    recoveryAt: () => id.recoveryAt ?? null,
    /** 设 / 改恢复密码：argon2id 派生 → 加密身份 → 存到号码服务（服务器拿不到密码，也解不开） */
    async setRecoveryPassword(pw) {
      const bad = passwordProblem(pw, id.number); if (bad) throw new Error(bad)
      if (!id.number) { await claimNumber(); if (!id.number) throw new Error('还没领到鱼Sho号，看看网络') }
      const salt = randomBytes(16).toString('hex'), { key, verifier } = await derive(pw, salt, KDF)
      const nonce = randomBytes(12), c = createCipheriv('aes-256-gcm', key, nonce)
      const ct = Buffer.concat([c.update(JSON.stringify({ v: 1, sk: id.sk, created: id.created })), c.final(), c.getAuthTag()]).toString('hex')
      const url = idService + '/api/id/recovery'
      const r = await fetch(url, { method: 'PUT', headers: { authorization: nip98(url, 'PUT'), 'content-type': 'application/json' }, body: JSON.stringify({ kdf: KDF, salt, nonce: nonce.toString('hex'), ct, verifier }), signal: AbortSignal.timeout(20000) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || '没存上，HTTP ' + r.status)
      id.recoveryAt = j.at ?? Date.now(); writeJ('identity.json', id, 0o600); changed(); log('设好了恢复密码')
      await syncState()
      return { at: id.recoveryAt }
    },
    /** 用鱼Sho号和恢复密码找回身份（换手机、重装）。成功后要重启 */
    async recoverWithPassword(number, pw) {
      number = String(number ?? '').replace(/\D/g, '')
      if (!/^\d{6,15}$/.test(number)) throw new Error('鱼Sho号是 6 到 15 位数字')
      const g = await fetch(`${idService}/api/id/recovery/params?number=${number}`, { signal: AbortSignal.timeout(15000) }), gp = await g.json().catch(() => ({}))
      if (!g.ok) throw new Error(gp.error || '查不到，HTTP ' + g.status)
      if (gp.kdf?.alg !== 'argon2id') throw new Error('不认识的加密方式')
      const { key, verifier } = await derive(String(pw ?? ''), gp.salt, gp.kdf)
      const o = await fetch(`${idService}/api/id/recovery/open`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number, verifier }), signal: AbortSignal.timeout(15000) })
      const j = await o.json().catch(() => ({}))
      if (!o.ok) throw new Error(j.error + (j.left ? `（还能试 ${j.left} 次）` : ''))
      const buf = Buffer.from(j.ct, 'hex'), d = createDecipheriv('aes-256-gcm', key, Buffer.from(j.nonce, 'hex'))
      d.setAuthTag(buf.subarray(buf.length - 16))
      const plain = JSON.parse(Buffer.concat([d.update(buf.subarray(0, buf.length - 16)), d.final()]).toString('utf8'))
      // 核对：解出的钥匙算出的公钥，要和号码服务登记的一样
      const pk = getPublicKey(hexToBytes(plain.sk))
      if (pk !== j.pk) throw new Error('找回的身份和号码对不上，没换')
      let ms = []
      if (j.state) { try { ms = JSON.parse(nip44.decrypt(j.state, nip44.getConversationKey(hexToBytes(plain.sk), pk))).members ?? [] } catch {} }
      writeJ('identity.json', { sk: plain.sk, pk, created: Date.now(), number, recoveryAt: Date.now(), restoredAt: Date.now() }, 0o600)
      writeJ('members.json', ms.map((m) => ({ ...m, added: Date.now(), backupAt: Date.now() })))
      writeJ('seen.json', [])
      log('用恢复密码找回了身份', number)
      return { pk, fingerprint: fingerprint(pk), number, computers: ms.length }
    },

    /** 派活：发 task.create，马上返回任务（接单、进度、审批、结果之后陆续更新到这个任务上） */
    async dispatch({ agent, instruction, title, to, q, direct }) {
      // to：指定哪台电脑（直接和某台电脑上的 Agent 对话时）；不指定就找第一台有这个 Agent 的
      const m = (to ? members.find((x) => x.pk === to && x.agents.includes(agent)) : members.find((x) => x.agents.includes(agent))) ?? null
      if (!m) throw new Error(`连上的电脑里没有叫“${agent}”的 Agent；可以派给：${[...new Set(members.flatMap((x) => x.agents))].join('、') || '（还没连上电脑）'}`)
      const t = { id: 't_m' + Date.now().toString(36) + randomBytes(2).toString('hex'), to: m.pk, computer: m.name, agent, instruction, ...(q ? { q } : {}), ...(direct ? { direct: true } : {}), title: title || (q ?? instruction).slice(0, 24), status: 'sent', lines: [], at: Date.now(), updated: Date.now() }
      tasks.push(t); saveTasks(); changed()
      try { await send(m.pk, { type: 'task.create', task_id: t.id, agent, instruction, title: t.title }) }
      catch (e) { Object.assign(t, { status: 'failed', reason: e.message, endAt: Date.now() }); saveTasks(); changed(); throw e }
      return t
    },
    /** 等电脑接单（ack）：确认电脑在线、收到了 */
    waitAck(tid, ms = 30000) {
      return new Promise((ok) => {
        const check = () => { const t = task(tid); if (!t || t.status !== 'sent') { off(); clearTimeout(timer); ok(t) } }
        const off = this.onChange(check)
        const timer = setTimeout(() => { off(); ok(task(tid)) }, ms)
        check()
      })
    },
    /** 等任务做完（或失败、超时、被中止） */
    waitTask(tid, { signal, ms = 25 * 60 * 1000 } = {}) {
      return new Promise((ok) => {
        const check = () => { const t = task(tid); if (!t || t.status === 'done' || t.status === 'failed' || signal?.aborted) { off(); clearTimeout(timer); ok(t ?? { id: tid, status: 'failed', reason: '任务不见了' }) } }
        const off = this.onChange(check)
        const timer = setTimeout(() => { off(); ok(task(tid)) }, ms)
        signal?.addEventListener('abort', check, { once: true })
        check()
      })
    },
    /** 用户在手机上点了允许 / 拒绝：用手机身份签名回给电脑（电脑只认主人设备的签名） */
    async approve(tid, optionId) {
      const t = task(tid)
      if (!t?.approval) throw new Error('这件事已经不用批了')
      const opt = t.approval.options.find((o) => o.id === optionId)
      if (!opt) throw new Error('没有这个选项')
      await send(t.to, { type: 'task.approve', task_id: tid, request_id: t.approval.request_id, option_id: opt.id })
      t.decisions = [...(t.decisions ?? []), { action: t.approval.action, choice: opt.name, allowed: !opt.kind?.startsWith('reject'), at: Date.now() }]
      t.approval = null; t.status = 'running'; t.lines = [...t.lines, (opt.kind?.startsWith('reject') ? '✗ 你拒绝了：' : '✓ 你允许了：') + opt.name]; t.updated = Date.now(); saveTasks(); changed()
    },
    async cancel(tid) { const t = task(tid); if (t && (t.status === 'running' || t.status === 'sent' || t.status === 'need_approval')) await send(t.to, { type: 'task.cancel', task_id: tid }) },
    close() { closed = true; relay?.close() },
  }
}
