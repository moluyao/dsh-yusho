// 鱼Sho 手机版的网络：手机自己的身份、连中继、用连接码配对电脑、给电脑上的 Agent 派活、收进度和审批。
// 和 poc/src/runner.mjs 说同一套协议（docs/spec/shoal-protocol-v0.md）：NIP-17 加密私聊里放 {shoal:1, type:…} 的 JSON。
// 所有状态存在 App 私有目录里（身份、连上的电脑、任务），App 被清掉再打开也接得上。
import fs from 'node:fs'
import path from 'node:path'
import * as nodeCrypto from 'node:crypto'
import { createHash, createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { promisify } from 'node:util'
import zlib from 'node:zlib'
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
  const r = await fetch(mediaUrl(a.url), { signal: AbortSignal.timeout(60000) })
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
const BLOSSOM = process.env.SHOAL_BLOSSOM || 'https://files.yusho.chat'
const MEDIA_HOSTS = new Set(['files.yusho.chat'])
// 以前的消息里存的是旧地址（jj…/blossom/<哈希>）：取的时候换成 files.yusho.chat，同一个文件服务器
const LEGACY_MEDIA = 'https://jj.moluyao.com/blossom/'
export const mediaUrl = (u) => (String(u ?? '').startsWith(LEGACY_MEDIA) ? 'https://files.yusho.chat/' + String(u).slice(LEGACY_MEDIA.length) : String(u ?? ''))
// kind = 'image'（只认四种图片，要直接显示）或 'file'（文件、分享的小应用：任何正常的类型，和发送端一样最大 20 MB）
export function okMediaRef(a, kind = 'image') {
  const typeOk = kind === 'file' ? /^[\w.+-]{1,40}\/[\w.+-]{1,80}$/.test(String(a?.type ?? '')) && Number(a?.size) <= 20_000_000 : /^image\/(jpeg|png|webp|gif)$/.test(a?.type) && Number(a?.size) < 12_000_000
  try { return a && a.alg === 'aes-256-gcm' && MEDIA_HOSTS.has(new URL(mediaUrl(a.url)).hostname) && /^[0-9a-f]{64}$/.test(a.sha256) && /^[0-9a-f]{64}$/.test(a.cipher_sha256) && /^[0-9a-f]{64}$/.test(a.key) && /^[0-9a-f]{24}$/.test(a.nonce) && typeOk && Number(a.size) > 0 } catch { return false }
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

// 消息协议版本：改了消息格式就加一；收到比自己新的版本、看不懂的类型时，提示对方用了新功能
export const PROTO = 2
const APP_VER = String(process.env.SHOAL_APP_VERSION ?? '').replace(/[^0-9.]/g, '').slice(0, 12) || null
export async function openNet({ dir, filesDir = path.join(dir, 'files'), relayUrl = 'wss://relay.yusho.chat', idService = 'https://yusho.chat', log = () => {}, deviceId = null, deviceName = '' }) {
  // deviceId：电脑扫码登录后，这台电脑自己的设备号（登录前它自己那个身份的公钥）。手机让它退出时按这个认；手机上是 null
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
  const markSeen = (rid) => { seen.add(rid); clearTimeout(saveSeenT); saveSeenT = setTimeout(() => writeJ('seen.json', [...seen].slice(-5000)), 500) }
  const waiters = new Set()
  const changed = () => { for (const w of waiters) w() }

  // ── 中继：自己管断线重连；中继要认证（NIP-42）就用本机身份签
  let relay = null, online = false, closed = false
  const pairing = new Map() // runner pk -> {code, resolve}
  function subscribe(r, tries = 0) {
    // 从上次同步到的地方接着拉（往回多看 2 天：加密包装的外层时间会被往前随机最多 2 天）。
    // 以前每次都从建号前 3 天拉起，消息一多，重连时要拉几十 MB，拉不完就断线重连，消息就“同步不了”
    const cursor = readJ('relay-cursor.json', null)?.at
    const since = Math.max(Math.floor(id.created / 1000) - 3 * 86400, (cursor ?? 0) - 2 * 86400 - 600)
    r.subscribe([{ kinds: [1059], '#p': [id.pk], since }], {
      onevent(ev) {
        let rumor; try { rumor = nip17.unwrapEvent(ev, sk) } catch { return }
        if (rumor.kind !== 14 || seen.has(rumor.id) || rumor.created_at * 1000 < id.created - 60000) return
        markSeen(rumor.id)
        // 我们的结构化消息是带 shoal 字段的 JSON；其余都当普通文字（人和人聊天就是普通的 NIP-17 文本）
        let m; try { const o = JSON.parse(rumor.content); m = o && typeof o === 'object' && o.shoal ? o : { type: 'text', text: rumor.content } } catch { m = { type: 'text', text: rumor.content } }
        onMessage(rumor.pubkey, m, rumor)
      },
      oneose() { online = true; writeJ('relay-cursor.json', { at: Math.floor(Date.now() / 1000) }); changed(); if (deviceId) sendSelf({ type: 'device.hello', device: deviceId, name: deviceName }).catch(() => {}); claimNumber().finally(() => { backup(); social.publishIfNeeded() }) },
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
  // 发一条：先看大小（中继单条上限 64 KB）；中继明确拒收（太大、不合规则）就不再重试，报真实原因，别说成“连不上”
  const RELAY_MAX = 64_000
  const refused = (msg) => Object.assign(new Error(msg), { refused: true })
  async function publishRetry(ev) {
    if (JSON.stringify(ev).length > RELAY_MAX) throw refused('这条消息太大了，中继不收')
    for (let i = 0; i < 5; i++) {
      try { if (relay) return await relay.publish(ev) } catch (e) {
        const m = String(e?.message ?? e); log('发送失败', m)
        if (/too large|invalid|blocked|restricted|pow:|rate-limited/i.test(m)) throw refused(/too large/i.test(m) ? '这条消息太大了，中继不收' : '中继拒收了这条消息（' + m.slice(0, 80) + '）')
      }
      await sleep(1000 * (i + 1))
    }
    throw new Error('发不出去：手机连不上中继')
  }
  async function send(toPk, payload) {
    const ev = nip17.wrapEvent(sk, { publicKey: toPk, relayUrl }, JSON.stringify({ shoal: 1, v: PROTO, app: APP_VER, from: 'phone', ...payload }))
    const r = await publishRetry(ev)
    if (COPY_TYPES.has(payload?.type)) selfCopy(toPk, payload, ev.id)
    return r
  }

  // 人和人聊天：普通的 NIP-17 文本
  async function sendText(toPk, text) {
    const ev = nip17.wrapEvent(sk, { publicKey: toPk, relayUrl }, text)
    await publishRetry(ev); selfCopy(toPk, { type: 'text', text }, ev.id); return ev
  }

  // ── 同一个身份登录在几台设备上（手机 + 扫码登录的电脑）。别人发来的，几台设备都收得到（发给的是同一个公钥）；
  //    自己发出去的，别的设备本来不知道：所以有别的设备时，发出去的聊天给自己也发一份（self.copy），别的设备照着记进对话。
  //    只抄聊天这几种：文字、图片、文件、群消息、通过好友。加群、改群资料、动态这些暂时不抄
  let devices = readJ('devices.json', [])          // 这个身份登录着的别的设备：[{id, name, at, lastSeen}]
  const saveDevices = () => { writeJ('devices.json', devices); changed() }
  const COPY_TYPES = new Set(['image', 'file', 'friend.accept']) // 群消息由 social.sendGroup 自己抄一次（群里只有自己时也要抄）
  function selfCopy(toPk, payload, evId, always = false) {
    if ((!devices.length && !always) || (toPk && toPk === id.pk)) return // 电脑版没有“别的设备”名单（名单只在手机上）：改资料这种总要抄给手机的，always 发
    const { shoal, v, app, from, ...c } = payload
    const ev = nip17.wrapEvent(sk, { publicKey: id.pk, relayUrl }, JSON.stringify({ shoal: 1, v: PROTO, type: 'self.copy', to: toPk, id: evId, c, at: Date.now() }))
    publishRetry(ev).catch((e) => log('给自己的另一台设备抄送没发出去：', e?.message))
  }
  async function sendSelf(payload) {
    const ev = nip17.wrapEvent(sk, { publicKey: id.pk, relayUrl }, JSON.stringify({ shoal: 1, v: PROTO, ...payload, at: Date.now() }))
    return publishRetry(ev)
  }
  let kickedHook = null, loginHook = null, pcResultHook = null
  // 电脑版自己的接单身份（这台电脑上的连接器）：不进“连上的电脑”列表（列表里只有别的电脑），只用来直接和本机的 Agent 说话：派活、收它的回复
  let selfMem = null
  // 登录着的电脑退出 / 被踢：它也不再是“我的电脑”
  const dropLoginMember = (pk) => { if (!members.some((x) => x.pk === pk && x.viaLogin)) return; members = members.filter((x) => !(x.pk === pk && x.viaLogin)); writeJ('members.json', members); changed() }
  function onSelf(m, rumor) {
    const at = (rumor?.created_at ?? Math.floor(Date.now() / 1000)) * 1000
    if (m.type === 'self.copy' && (m.c?.type === 'media.ask' || m.c?.type === 'media.refs')) return social.onSelfMedia(m.c) // 另一台设备来要图 / 发回图的下载信息
    if (m.type === 'self.copy' && m.c?.type === 'profile.self') return social.applySelfProfile(m.c) // 另一台设备（手机 / 电脑）改了昵称、个签、头像
    if (m.type === 'self.copy' && m.c && typeof m.c === 'object' && (m.c.type === 'group.msg' || /^[0-9a-f]{64}$/.test(String(m.to ?? '')))) return social.mirror(m.to, m.c, String(m.id ?? ''), at)
    if (m.type === 'device.hello' && /^[0-9a-f]{64}$/.test(String(m.device ?? '')) && m.device !== deviceId) {
      const d = devices.find((x) => x.id === m.device)
      if (d) { d.lastSeen = Date.now(); if (typeof m.name === 'string' && m.name.trim()) d.name = m.name.trim().slice(0, 40); saveDevices() }
      // 登录着的电脑版也接单（它的设备身份就是连接器）：自动放进“我的电脑”，手机能直接派活，不用再扫连接码
      if (d && m.connector && Array.isArray(m.agents)) {
        const ag = m.agents.filter((a) => /^[a-z][\w-]{0,30}$/.test(String(a))), old = members.find((x) => x.pk === m.device)
        if (!old) { members = [...members, { pk: m.device, name: d.name || '电脑', agents: ag, added: Date.now(), viaLogin: true }]; log('登录着的电脑也能接活了：', d.name) }
        else { old.agents = ag; old.viaLogin = true; if (d.name) old.name = d.name; old.lastSeen = Date.now() }
        writeJ('members.json', members); changed()
      }
      return
    }
    if (m.type === 'device.left') { devices = devices.filter((x) => x.id !== m.device); dropLoginMember(m.device); return saveDevices() }
    if (m.type === 'pc.result' && !deviceId && typeof m.text === 'string') return pcResultHook?.({ title: String(m.title ?? '').slice(0, 80), text: m.text.slice(0, 8000), from: String(m.name ?? '电脑').slice(0, 40), at }) // 电脑上的任务做完了，结果交到手机
    if (m.type === 'device.logout' && deviceId && m.device === deviceId) { log('手机让这台电脑退出登录'); return kickedHook?.() }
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
  async function publishSigned(tmpl) { if (!relay) throw new Error('手机连不上中继'); const ev = tmpl.sig ? tmpl : finalizeEvent(tmpl, sk); await relay.publish(ev); return ev }
  // 审核服务（yusho.chat/mod/）：交上自己签了名的事件，回 { verdict: public | friends | self, note }。服务没开就回 null（照旧）
  async function moderate(tmpl, scope) {
    const ev = finalizeEvent(tmpl, sk)
    try {
      const r = await fetch(idService + '/mod/check', { method: 'POST', signal: AbortSignal.timeout(40000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event: ev, scope }) })
      if (r.status === 404 || r.status === 502 || r.status === 503) return null
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status)
      return { ...j, ev }
    } catch (e) { if (e?.name === 'TimeoutError' || /fetch failed|ECONN|ENOTFOUND/.test(String(e?.message ?? e))) return null; throw e }
  }
  /** 举报交给审核服务：target 是那条动态的事件 id；content、author 一起带上（好友圈的动态服务器自己看不到）；local 是手机上 AI 先看的结论 */
  async function modReport({ target, author, reason, content, local }) {
    const tags = [['e', String(target), 'other']]; if (author && /^[0-9a-f]{64}$/.test(author)) tags.push(['p', author, 'other'])
    const ev = finalizeEvent({ kind: 1984, created_at: Math.floor(Date.now() / 1000), tags, content: String(reason ?? '').slice(0, 200) }, sk)
    const r = await fetch(idService + '/mod/report', { method: 'POST', signal: AbortSignal.timeout(40000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event: ev, target, author, reason, content: content ? String(content).slice(0, 2000) : undefined, local }) })
    if (!r.ok) throw new Error('审核服务没收到（HTTP ' + r.status + '）')
    return r.json().catch(() => ({ ok: true }))
  }
  async function modList(kind, q = {}) { try { const r = await fetch(idService + '/mod/' + kind + '?' + new URLSearchParams(q), { signal: AbortSignal.timeout(8000) }); if (!r.ok) return null; return (await r.json()).events ?? null } catch { return null } }
  let notifier = () => {}
  // 加密上传（Blossom，kind 24242 授权）：服务器只认领了鱼Sho号的手机和连着的电脑
  async function uploadEncrypted(plain, { name = 'image', type = 'application/octet-stream', w, h } = {}) {
    const key = randomBytes(32), nonce = randomBytes(12), c = createCipheriv('aes-256-gcm', key, nonce)
    const cipher = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]), cipherHash = sha256(cipher), now = Math.floor(Date.now() / 1000)
    const auth = finalizeEvent({ kind: 24242, created_at: now, content: 'upload ' + cipherHash, tags: [['t', 'upload'], ['expiration', String(now + 300)], ['x', cipherHash]] }, sk)
    const r = await fetch(BLOSSOM + '/upload', { method: 'PUT', headers: { authorization: 'Nostr ' + Buffer.from(JSON.stringify(auth)).toString('base64'), 'content-type': 'application/octet-stream', 'x-sha-256': cipherHash }, body: cipher, signal: AbortSignal.timeout(120000) })
    if (!r.ok) throw new Error((String(type || '').startsWith('image/') ? '图片传不上去（HTTP ' : '文件传不上去（HTTP ') + r.status + (r.headers.get('x-reason') ? '：' + decodeURIComponent(r.headers.get('x-reason')) : '') + '）' + (r.status === 401 || r.status === 403 ? '。要先领到鱼Sho号' : ''))
    const d = await r.json(); if (d.sha256 !== cipherHash) throw new Error('服务器返回的哈希对不上')
    return { name, size: plain.length, type, sha256: sha256(plain), url: d.url, cipher_sha256: cipherHash, key: key.toString('hex'), nonce: nonce.toString('hex'), alg: 'aes-256-gcm', ...(w ? { w, h } : {}) }
  }
  const social = createSocial({ media: { upload: uploadEncrypted, fetch: fetchArtifact, ok: okMediaRef }, dir, me: { pk: id.pk, number: () => id.number ?? null, auth: (url, method) => nip98(url, method) }, idService, sendText, sendJson: send, copySelf: (p) => selfCopy(null, p, null, ['profile.self', 'media.ask', 'media.refs'].includes(p?.type)), query, publishSigned, moderate, modReport, modList, notify: (e) => notifier(e), changed: () => changed(), log })

  // ── 收到电脑的消息
  const task = (tid) => tasks.find((t) => t.id === tid)
  let fileHook = null, turnCache = null
  function onMessage(from, m, rumor) {
    if (from === id.pk) return onSelf(m, rumor) // 同一个身份的另一台设备发给自己的
    if (m.type === 'login.part' && loginWaits.size) return onLoginPart(from, m)
    // 手机扫过码、手机上点了“不是我的电脑”：只认这台电脑还在等的码
    if ((m.type === 'login.scanned' || m.type === 'login.rejected') && loginWaits.has(String(m.code))) { loginStage = { code: String(m.code), stage: m.type.slice(6), at: Date.now() }; changed(); return }
    const p = pairing.get(from)
    if (p && /^(pair|restore|login)\.(ok|failed)$/.test(m.type) && m.type.startsWith(p.kind + '.')) { pairing.delete(from); return p.resolve(m) }
    const mem = members.find((x) => x.pk === from) ?? (selfMem && from === selfMem.pk ? selfMem : null)
    if (!mem) return social.onMessage(from, m, rumor) // 不是连着的电脑：是人（好友、想加你的人）
    mem.lastSeen = Date.now() // 电脑说了任何话（包括上线打招呼 hello、回 ping）都算在线
    // 电脑那边断开了这部手机：从“连上的电脑”里去掉；刚派的那件活标成没做成
    if (m.type === 'pair.revoked') {
      members = members.filter((x) => x.pk !== from); writeJ('members.json', members); syncState()
      const t0 = m.task_id && task(m.task_id); if (t0 && t0.status === 'sent') Object.assign(t0, { status: 'failed', reason: '电脑那边已经断开了这部手机，要重新连接', endAt: Date.now(), settled: true })
      saveTasks(); changed(); log('电脑断开了这部手机', from.slice(0, 8)); return
    }
    // 电脑上每个 Agent 能选的模型、思考等级、快速模式（连接器从 ACP 的 configOptions 读来）
    if ((m.type === 'hello' || m.type === 'pong' || m.type === 'agents.opts') && m.opts && typeof m.opts === 'object') {
      const clean = {}
      for (const [k, xs] of Object.entries(m.opts).slice(0, 12)) {
        if (!/^[a-z0-9_-]{1,32}$/i.test(k) || !Array.isArray(xs)) continue
        clean[k] = xs.slice(0, 6).filter((x) => x && ['model', 'thought_level', 'speed'].includes(x.category) && Array.isArray(x.options)).map((x) => ({ category: x.category, name: String(x.name ?? '').slice(0, 40), current: String(x.current ?? '').slice(0, 80), options: x.options.slice(0, 40).map((o) => ({ value: String(o.value ?? '').slice(0, 80), name: String(o.name ?? o.value ?? '').slice(0, 60), description: String(o.description ?? '').slice(0, 120) })).filter((o) => o.value) }))
      }
      if (JSON.stringify(clean) !== JSON.stringify(mem.agentOpts ?? {})) { mem.agentOpts = clean; writeJ('members.json', members); changed() }
      if (m.type === 'agents.opts') return
    }
    if ((m.type === 'hello' || m.type === 'pong' || m.type === 'presence.state') && Array.isArray(m.agents)) {
      const ag = m.agents.filter((x) => typeof x === 'string' && /^[a-z0-9_-]{1,32}$/i.test(x)).slice(0, 12)
      if (ag.join() !== mem.agents.join() || (m.name && m.name !== mem.name)) { mem.agents = ag; if (typeof m.name === 'string' && m.name.trim()) mem.name = m.name.trim().slice(0, 40); writeJ('members.json', members); changed(); log('电脑的 Agent 更新了', from.slice(0, 8), ag.join('、')) }
      // 电脑刚上线：之前派给它、还没接单的活自动重发一遍（同一个编号，电脑那边不会做两遍）
      if (m.type === 'hello') { for (const t of tasks.filter((x) => x.status === 'sent' && x.to === from)) { send(from, { type: 'task.create', task_id: t.id, agent: t.agent, instruction: t.instruction, title: t.title, thread: t.thread, ...(t.opts ? { opts: t.opts } : {}), ...(t.perm ? { perm: t.perm } : {}) }).then(() => { t.lines = [...(t.lines ?? []), '↻ 电脑上线了，自动重发'].slice(-40); saveTasks(); changed() }).catch(() => {}) } }
      if (m.type === 'hello') return
    }
    mem.lastSeen = Date.now() // 电脑最近一次说话的时间（设置 › 这部手机和电脑 里显示）
    if (m.type === 'backup.ok') { mem.backupAt = m.at ?? Date.now(); writeJ('members.json', members); changed(); log('电脑存好了身份备份', from.slice(0, 8)); return }
    if (/^file\./.test(String(m.type))) { fileHook?.(from, m); return } // 直连传文件（lanxfer.mjs）
    const t = m.task_id && task(m.task_id)
    if (!t) return
    switch (m.type) {
      case 'task.ack': if (t.status !== 'sent' && m.resent) break; t.status = 'running'; t.ackAt = Date.now(); delete t.noAck; t.lines = (t.lines ?? []).filter((l) => !String(l).startsWith('⚠ 电脑 90 秒没接单')); if (m.session) t.session = m.session === 'continued' ? 'continued' : 'new'; break
      case 'task.progress': t.lines = [...(t.lines ?? []), ...(m.lines ?? [])].slice(-40); break
      case 'task.approved': if (t.approval && (!m.request_id || t.approval.request_id === m.request_id)) { t.approval = null; t.status = 'running'; t.lines = [...(t.lines ?? []), m.outcome === 'reject' ? '✗ 电脑上拒绝了' : '✓ 电脑上批了'].slice(-40) } break
      case 'task.need_approval': t.status = 'need_approval'; t.approval = { request_id: m.request_id, action: m.action, options: m.options, at: Date.now() }; break
      case 'task.result': Object.assign(t, { status: 'done', text: m.text, seconds: m.seconds, artifacts: m.artifacts ?? [], endAt: Date.now(), approval: null }); saveArtifacts(t); break
      case 'task.failed': Object.assign(t, { status: 'failed', reason: m.reason, text: m.text, seconds: m.seconds, endAt: Date.now(), approval: null, settled: true }); break
      case 'error': if (t.status === 'sent') Object.assign(t, { status: 'failed', reason: m.message, endAt: Date.now() }); break
      default: return
    }
    t.updated = Date.now(); saveTasks(); changed()
    // 设置里开了“电脑上的 Agent 要权限时自动批准”：不等人，选“这件活里都允许”（没有就选允许一次）
    if (m.type === 'task.need_approval' && globalThis.__shoalAutoApprove?.('computer')) {
      const os = m.options ?? [], o = os.find((x) => x.kind === 'allow_always') ?? os.find((x) => String(x.kind ?? '').startsWith('allow'))
      if (o) setTimeout(() => globalThis.__shoalNet?.approve(m.task_id, o.id, true).then(() => log('自动批准了：', m.action)).catch((e) => log('自动批准没成功：', e?.message)), 300)
    } else if (m.type === 'task.need_approval' && globalThis.__shoalJudgeApprove?.('computer')) {
      // 选了“由工作秘书判断”：她看一眼这件活和要的权限，批 / 拒；拿不准就照常留给你
      const os = m.options ?? [], facts = JSON.stringify({ 活: t.title ?? null, 交代: String(t.instruction ?? '').slice(0, 1500), Agent: t.agent ?? null, 要的权限: m.action ?? null, 选项: os.map((x) => x.kind ?? x.label) })
      globalThis.__shoalJudgeAsk('perm', 'perm:' + m.task_id + ':' + (m.request_id ?? ''), (t.title ?? '') + ' · ' + String(m.action ?? '').slice(0, 60), facts).then((ok) => {
        if (ok === null || t.approval?.request_id !== m.request_id) return
        const o = ok ? (os.find((x) => x.kind === 'allow_once') ?? os.find((x) => String(x.kind ?? '').startsWith('allow'))) : os.find((x) => String(x.kind ?? '').startsWith('reject'))
        if (o) globalThis.__shoalNet?.approve(m.task_id, o.id, ok).then(() => log('工作秘书判断后' + (ok ? '批了：' : '拒了：'), m.action)).catch((e) => log('工作秘书批的时候出错：', e?.message))
      }).catch(() => {})
    }
  }

  // 电脑没接单：派出 90 秒还没回接单，就标出来（电脑可能关了、连接器没开、或者配的不是这台），手机上给“重发 / 取消”
  setInterval(() => {
    let ch = false
    // 派给的那台电脑已经不在“连上的电脑”里了（断开了、换了连接器）：永远不会接单，直接收掉，说清楚
    for (const t of tasks) if (t.status === 'sent' && !members.some((x) => x.pk === t.to) && t.to !== selfMem?.pk) { Object.assign(t, { status: 'failed', reason: '派给的电脑（' + (t.computer ?? String(t.to).slice(0, 8)) + '）已经不在连上的电脑里了，没法接单。要做的话在现在连着的电脑上重新派', endAt: Date.now(), settled: true, reported: true }); delete t.noAck; ch = true }
    for (const t of tasks) if (t.status === 'sent' && !t.noAck && Date.now() - t.at > 90_000) { const m = members.find((x) => x.pk === t.to); t.noAck = { at: Date.now(), lastSeen: m?.lastSeen ?? null }; t.lines = [...(t.lines ?? []), '⚠ 电脑 90 秒没接单：' + (m?.lastSeen ? '它最近一次在线是 ' + new Date(m.lastSeen).toLocaleString('zh-CN', { hour12: false }) : '还没联系上过') + '。看看电脑开着没、连接器开着没'].slice(-40); ch = true; log('电脑没接单', t.id) }
    if (ch) { saveTasks(); changed() }
  }, 20_000).unref?.()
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
  // 领号时告诉号码服务这是哪种设备（统计“注册用户”只算手机）：服务器版 computer、电脑版 desktop、其余是手机
  const CLAIM_KIND = process.env.YUSHO_SERVER ? 'computer' : process.env.SHOAL_PLATFORM === 'pc' ? 'desktop' : 'phone'
  function claimNumber() {
    if (id.number || claiming) return claiming ?? Promise.resolve()
    const url = idService + '/api/id/claim'
    claiming = (async () => {
      const ev = finalizeEvent({ kind: 27235, created_at: Math.floor(Date.now() / 1000), tags: [['u', url], ['method', 'POST']], content: '' }, sk)
      const r = await fetch(url, { method: 'POST', headers: { 'x-yusho-kind': CLAIM_KIND, authorization: 'Nostr ' + Buffer.from(JSON.stringify(ev)).toString('base64') }, signal: AbortSignal.timeout(15000) })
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

  // ── 电脑扫码登录（同一个身份放到电脑上）
  // 电脑：用它自己那个设备身份（领过号，中继才放行）发一张 3 分钟有效的“登录邀请”（kind 30078，d = 配对标签('login:' + 6 位码)），
  //   二维码 yusho:login?c=<码>&k=<电脑设备公钥>；
  // 手机：按码和公钥找到邀请 → 给你看是哪台电脑、它的指纹 → 你点允许 → 把身份和聊天记录压缩、切块，经加密私聊发给那台电脑；
  // 电脑：只收“邀请还有效、码对得上、发件人就是身份本人”的，拼齐、核对私钥和公钥对得上，才换成这个身份（换完要重启）。
  const LOGIN_CHUNK = 24000, LOGIN_MAX_PARTS = 120
  // 电脑上：每个还有效的码各自等（code -> { exp, parts: Map(sid -> { n, got }) }）。换新码不让手机正在确认的旧码作废
  const loginWaits = new Map()
  // 电脑上：手机扫过 / 点了“不是我的电脑” / 身份到了等你在电脑上确认（12-01）。界面按这个显示每一步
  let loginStage = null // { code, stage: 'scanned' | 'rejected' | 'confirm', at, number?, phone? }
  let loginPending = null // { b, from, code, timer }：手机交来的身份，等电脑上的人点“登录”才换
  const findLoginOffer = (code, pk) => new Promise((ok) => {
    if (!relay) return ok(null)
    let best = null
    const sub = relay.subscribe([{ kinds: [30078], '#d': [pairTag('login:' + code)], ...(pk ? { authors: [pk] } : {}) }], {
      onevent(ev) { if (verifyEvent(ev) && (!best || ev.created_at > best.created_at)) best = ev },
      oneose() { sub.close(); ok(best) },
    })
    setTimeout(() => { try { sub.close() } catch {} ok(best) }, 8000)
  })
  async function onLoginPart(from, m) {
    const w = loginWaits.get(String(m.code))
    if (!w || Date.now() > w.exp + 5 * 60_000) return
    const n = Number(m.n), i = Number(m.i), sid = String(m.sid ?? '').slice(0, 40)
    if (!sid || !Number.isInteger(n) || !Number.isInteger(i) || n < 1 || n > LOGIN_MAX_PARTS || i < 0 || i >= n || typeof m.data !== 'string' || m.data.length > LOGIN_CHUNK + 100) return
    const s = w.parts.get(sid) ?? { n, from, got: new Map() }; w.parts.set(sid, s)
    if (s.from !== from || s.n !== n) return
    s.got.set(i, m.data)
    if (s.got.size < n) return
    let b = null
    try {
      const buf = Buffer.from([...Array(n).keys()].map((k) => s.got.get(k)).join(''), 'base64')
      b = JSON.parse((await promisify(zlib.gunzip)(buf)).toString('utf8'))
      const ok = b && /^[0-9a-f]{64}$/.test(String(b.sk)) && getPublicKey(hexToBytes(b.sk)) === b.pk && b.pk === from // 发件人必须就是身份本人
      if (!ok) throw new Error('交来的身份对不上')
    } catch (e) { log('登录没成：', e?.message); send(from, { type: 'login.failed', reason: '电脑收到的东西对不上，请重新扫码' }).catch(() => {}); return }
    // 身份到了，先不换：电脑上的人看一眼是哪个鱼Sho号再点“登录”（12-01 审计：别人看到你的码，能抢先把他的号登到你电脑上，再从他手机往你电脑派活）。
    // 手机最多等 90 秒，这里 80 秒没人点就当“不是我”，让手机马上知道真实原因
    loginWaits.clear()
    if (loginPending) clearTimeout(loginPending.timer)
    loginPending = { b, from, code: String(m.code), timer: setTimeout(() => loginDecide(false, '电脑上 80 秒没人确认'), 80_000) }
    loginStage = { code: String(m.code), stage: 'confirm', at: Date.now(), number: b.number ?? null, phone: String(b.phoneLabel || '手机').slice(0, 40) }
    log('手机交来了身份，等电脑上确认', String(b.number ?? b.pk.slice(0, 8))); changed()
  }
  async function loginDecide(yes, why) {
    const p = loginPending; if (!p) throw new Error('没有等确认的登录')
    clearTimeout(p.timer); loginPending = null
    if (!yes) { loginStage = { code: p.code, stage: 'declined', at: Date.now() }; changed(); await send(p.from, { type: 'login.failed', reason: why || '电脑上点了“不是我”，没有登录' }).catch(() => {}); log('电脑上没让登录：', why || '点了不是我'); return { ok: true } }
    await send(p.from, { type: 'login.ok', name: deviceName || '电脑' }).catch(() => {})
    log('电脑上确认了，用这个身份登录', String(p.b.number ?? p.b.pk.slice(0, 8)))
    loginHook?.(p.b)
    return { ok: true, restart: true }
  }
  async function loginOffer() {
    if (!relay) throw new Error('连不上中继，看看网络')
    if (!id.number) { await claimNumber(); if (!id.number) throw new Error('还没领到设备号，看看网络') }
    const code = String(nodeCrypto.randomInt(0, 1_000_000)).padStart(6, '0'), exp = Math.floor(Date.now() / 1000) + 180
    await publishSigned({ kind: 30078, created_at: Math.floor(Date.now() / 1000), tags: [['d', pairTag('login:' + code)], ['expiration', String(exp)]], content: JSON.stringify({ login: 1, name: deviceName || '电脑' }) })
    for (const [c, w] of loginWaits) if (Date.now() > w.exp + 60_000) loginWaits.delete(c) // 过期一分钟以上的不再等
    loginWaits.set(code, { exp: exp * 1000, parts: new Map() }); if (loginStage?.stage !== 'confirm') loginStage = null
    return { code, pk: id.pk, qr: `yusho:login?c=${code}&k=${id.pk}`, expires: exp * 1000, fingerprint: fingerprint(id.pk) }
  }
  async function loginCheck(code, pk) {
    code = String(code ?? '').replace(/\D/g, '')
    if (code.length !== 6) throw new Error('登录码是 6 位数字')
    if (pk && !/^[0-9a-f]{64}$/.test(String(pk))) throw new Error('这不是鱼Sho 电脑版的登录二维码') // 只输 6 位码时没有公钥：按码找，找到的邀请是谁发的就是哪台电脑
    if (!relay) throw new Error('手机连不上中继，看看网络')
    const offer = await findLoginOffer(code, pk)
    const exp = Number(offer?.tags.find((t) => t[0] === 'expiration')?.[1] ?? 0)
    if (!offer || exp * 1000 < Date.now()) throw new Error('二维码过期了，在电脑上点“换一个”再扫')
    let info = {}; try { info = JSON.parse(offer.content) } catch {}
    if (!info.login) throw new Error('这不是登录用的二维码')
    send(offer.pubkey, { type: 'login.scanned', code }).catch(() => {})
    return { name: String(info.name ?? '电脑').slice(0, 40), pk: offer.pubkey, fingerprint: fingerprint(offer.pubkey), expires: exp * 1000 }
  }
  async function loginReject(code, pk) {
    code = String(code ?? '').replace(/\D/g, ''); if (!/^[0-9a-f]{64}$/.test(String(pk))) return { ok: true }
    await send(pk, { type: 'login.rejected', code }).catch(() => {}); return { ok: true }
  }
  async function loginGrant(code, pk, label) {
    const info = await loginCheck(code, pk); pk = info.pk
    const bundle = { v: 1, sk: id.sk, pk: id.pk, number: id.number ?? null, recoveryAt: id.recoveryAt ?? null, phoneLabel: label || '手机',
      members: members.map(({ pk: p, name, agents }) => ({ pk: p, name, agents })), seen: [...seen].slice(-5000), social: social.exportState() }
    const b64 = (await promisify(zlib.gzip)(Buffer.from(JSON.stringify(bundle)))).toString('base64')
    const n = Math.ceil(b64.length / LOGIN_CHUNK); if (n > LOGIN_MAX_PARTS) throw new Error('聊天记录太多，一次传不完（' + Math.round(b64.length / 1024) + ' KB）')
    const sid = randomBytes(8).toString('hex')
    const res = new Promise((resolve) => { pairing.set(pk, { kind: 'login', resolve }) })
    for (let i = 0; i < n; i++) await send(pk, { type: 'login.part', code, sid, i, n, data: b64.slice(i * LOGIN_CHUNK, (i + 1) * LOGIN_CHUNK) })
    const r = await Promise.race([res, sleep(90_000).then(() => ({ type: 'login.failed', reason: '电脑那边 90 秒没回音，看看电脑联网了没有' }))])
    pairing.delete(pk)
    if (r.type !== 'login.ok') throw new Error(r.reason || '没登录上')
    devices = [...devices.filter((x) => x.id !== pk), { id: pk, name: info.name, at: Date.now(), lastSeen: Date.now() }]; saveDevices()
    log('电脑登录了这个身份', info.name)
    return { name: info.name, parts: n }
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
    /** 给 yusho.chat 上的服务签 NIP-98 授权（朗读中转等用） */
    authHeader: (url, method = 'POST') => nip98(url, method),
    pk: id.pk,
    filesDir,
    report: taskReport,
    social,
    setNotifier(f) { notifier = f },
    /** 远程直连的通行证（STUN / TURN，一小时有效）：向号码服务要，快过期才重新要；没开或连不上返回 null，只用公共 STUN */
    async turnCreds() {
      if (turnCache && turnCache.exp - Date.now() > 10 * 60_000) return turnCache.c
      const url = idService.replace(/\/$/, '') + '/api/id/turn'
      const r = await fetch(url, { method: 'POST', headers: { authorization: nip98(url, 'POST') }, signal: AbortSignal.timeout(8000) }).catch(() => null)
      if (!r?.ok) return null
      const c = await r.json().catch(() => null); if (!c?.iceServers) return null
      turnCache = { c, exp: Date.now() + (c.ttl ?? 3600) * 1000 }; return c
    },
    /** 直连传文件：电脑发来的 file.* 消息交给它；sendTo 给连着的电脑发消息 */
    onFile(f) { fileHook = f },
    sendTo: (pk, obj) => send(pk, obj),
    markReported(tid) { const t = task(tid); if (t) { t.reported = true; saveTasks() } },
    fingerprint: fingerprint(id.pk),
    number: () => id.number ?? null,
    online: () => online,
    members: () => members,
    tasks: () => tasks,
    modReport, // 举报交给审核服务
    // 清空和某台电脑上某个 Agent 的对话：删掉已经结束的活（正在做的留着）
    clearTasks(to, agent) { const n = tasks.length; tasks = tasks.filter((t) => !(t.to === to && t.agent === agent && t.settled)); saveTasks(); return { ok: true, removed: n - tasks.length } },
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
    // ── 扫码登录电脑、登录着的设备
    loginOffer,
    loginCheck,
    loginGrant,
    loginReject,
    loginDecide,
    loginStage: () => loginStage,
    onLogin(f) { loginHook = f },
    onKicked(f) { kickedHook = f },
    onPcResult(f) { pcResultHook = f },
    /** 电脑上：把一件任务的结果交到同一个号登录着的手机（经加密私聊发给自己） */
    /** 发给自己的其它设备（同一个身份）：电脑版告诉手机“我也接单”这类 */
    sendSelf: (o) => sendSelf(o),
    sendResultToPhone: (title, text) => sendSelf({ type: 'pc.result', title, text: String(text).slice(0, 8000), name: deviceName || '电脑' }),
    devices: () => devices,
    /** 手机上：让一台电脑退出登录（它收到后删掉身份和聊天记录）。电脑要是不配合（被别人拿去改了程序），删不掉它已经拿到的身份——这时要换身份 */
    async kickDevice(dev) { await sendSelf({ type: 'device.logout', device: dev }); devices = devices.filter((x) => x.id !== dev); dropLoginMember(dev); saveDevices() },
    /** 电脑上：自己退出登录前告诉手机一声 */
    /** 电脑版：登记自己的接单身份（连接器起来后调；null = 没开） */
    setSelf(i) { selfMem = i?.pk ? { pk: i.pk, name: i.name ?? '', agents: i.agents ?? [], self: true } : null },
    async announceLeft() { if (deviceId) await sendSelf({ type: 'device.left', device: deviceId }).catch(() => {}) },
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
    /** 导出身份：用你设的密码（scrypt 派生钥匙，AES-256-GCM）加密私钥和连着的电脑，得到一个文件。没有密码打不开 */
    exportKey(pw) {
      const bad = passwordProblem(String(pw ?? ''), id.number); if (bad) throw new Error(bad)
      const salt = randomBytes(16), N = 1 << 15, key = scryptSync(String(pw), salt, 32, { N, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }), nonce = randomBytes(12)
      const c = createCipheriv('aes-256-gcm', key, nonce), body = Buffer.from(JSON.stringify({ sk: id.sk, members }))
      const ct = Buffer.concat([c.update(body), c.final(), c.getAuthTag()])
      return { format: 'yusho-identity-v1', number: id.number ?? null, pk: id.pk, fingerprint: fingerprint(id.pk), at: Date.now(), kdf: { alg: 'scrypt', N, r: 8, p: 1, salt: salt.toString('hex') }, nonce: nonce.toString('hex'), ct: ct.toString('hex') }
    },
    /** 用导出的文件找回身份（要重启 App） */
    importKey(file, pw) {
      if (file?.format !== 'yusho-identity-v1' || file.kdf?.alg !== 'scrypt') throw new Error('不是鱼Sho 导出的身份文件')
      const key = scryptSync(String(pw ?? ''), Buffer.from(file.kdf.salt, 'hex'), 32, { N: file.kdf.N, r: file.kdf.r, p: file.kdf.p, maxmem: 64 * 1024 * 1024 })
      const buf = Buffer.from(file.ct, 'hex'), d = createDecipheriv('aes-256-gcm', key, Buffer.from(file.nonce, 'hex')); d.setAuthTag(buf.subarray(buf.length - 16))
      let plain; try { plain = JSON.parse(Buffer.concat([d.update(buf.subarray(0, buf.length - 16)), d.final()]).toString('utf8')) } catch { throw new Error('密码不对') }
      const pk = getPublicKey(hexToBytes(plain.sk)); if (pk !== file.pk) throw new Error('文件里的身份对不上，没换')
      writeJ('identity.json', { sk: plain.sk, pk, created: Date.now(), number: file.number ?? undefined, restoredAt: Date.now() }, 0o600)
      writeJ('members.json', (plain.members ?? []).map((m) => ({ ...m, added: m.added ?? Date.now() })))
      writeJ('seen.json', [])
      log('用导出的文件找回了身份', file.number ?? pk.slice(0, 8))
      return { pk, fingerprint: fingerprint(pk), number: file.number ?? null, computers: (plain.members ?? []).length }
    },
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
    async dispatch({ agent, instruction, title, to, q, direct, meta, thread, context, opts, perm }) {
      // to：指定哪台电脑（直接和某台电脑上的 Agent 对话时）；不指定就找第一台有这个 Agent 的
      // to 是电脑版自己的接单身份（selfMem）：和这台电脑上的 Agent 直接说话，经中继发给自己，和别的电脑走同一条路（审批、接着聊、记录都一样）
      const m = (selfMem && to && to === selfMem.pk && selfMem.agents.includes(agent) ? selfMem : null) ?? (to ? members.find((x) => x.pk === to && x.agents.includes(agent)) : members.find((x) => x.agents.includes(agent))) ?? null
      if (!m) throw new Error(`连上的电脑里没有叫“${agent}”的 Agent；可以派给：${[...new Set(members.flatMap((x) => x.agents))].join('、') || '（还没连上电脑）'}`)
      const t = { id: 't_m' + Date.now().toString(36) + randomBytes(2).toString('hex'), to: m.pk, computer: m.name, agent, instruction, ...(q ? { q } : {}), ...(direct ? { direct: true } : {}), title: title || (q ?? instruction).slice(0, 24), status: 'sent', lines: [], at: Date.now(), updated: Date.now(), ...(meta ?? {}) }
      tasks.push(t); saveTasks(); changed()
      t.thread = thread || t.id // 同一串活：电脑那边接着同一个会话做；新的活就是它自己
      // opts：这一件用的模型、思考等级、快速模式（手机上选的；不带就用 Agent 自己的默认）
      const op = opts && typeof opts === 'object' ? Object.fromEntries(['model', 'thought', 'speed'].filter((k) => typeof opts[k] === 'string' && opts[k]).map((k) => [k, opts[k].slice(0, 80)])) : null
      if (op && Object.keys(op).length) t.opts = op
      if (perm === 'ask' || perm === 'auto') t.perm = perm // 手机上的审批设置：电脑那边按它决定 Agent 要不要每次问
      try { await send(m.pk, { type: 'task.create', task_id: t.id, agent, instruction, title: t.title, thread: t.thread, ...(context ? { context: String(context).slice(0, 6000) } : {}), ...(t.opts ? { opts: t.opts } : {}), ...(perm ? { perm } : {}) }) }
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
    async approve(tid, optionId, auto = false) {
      const t = task(tid)
      if (!t?.approval) throw new Error('这件事已经不用批了')
      const opt = t.approval.options.find((o) => o.id === optionId)
      if (!opt) throw new Error('没有这个选项')
      await send(t.to, { type: 'task.approve', task_id: tid, request_id: t.approval.request_id, option_id: opt.id })
      t.decisions = [...(t.decisions ?? []), { action: t.approval.action, choice: opt.name, allowed: !opt.kind?.startsWith('reject'), at: Date.now() }]
      t.approval = null; t.status = 'running'; t.lines = [...t.lines, (opt.kind?.startsWith('reject') ? '✗ 你拒绝了：' : auto ? '✓ 自动批准（设置里开着）：' : '✓ 你允许了：') + opt.name]; t.updated = Date.now(); saveTasks(); changed()
    },
    /** 任务：置顶、归档（收起来）、删除（只删手机上的记录；在做的不能删） */
    setTaskFlags(tid, b) { const t = task(tid); if (!t) throw new Error('没有这件活'); if (b.pinned !== undefined) t.pinned = !!b.pinned; if (b.archived !== undefined) t.archived = !!b.archived; saveTasks(); changed(); return { pinned: !!t.pinned, archived: !!t.archived } },
    deleteTask(tid) { const t = task(tid); if (!t) return { ok: true }; if (!t.settled && t.status !== 'failed' && t.status !== 'done') throw new Error('还在做，先叫停再删'); tasks = tasks.filter((x) => x !== t); saveTasks(); changed(); return { ok: true } },
    async cancel(tid) {
      const t = task(tid); if (!t || !(t.status === 'running' || t.status === 'sent' || t.status === 'need_approval')) return
      // 电脑还没接单：不用等它回话，手机这边直接算取消（它之后再上线收到也会被告知不用做）
      if (t.status === 'sent') { Object.assign(t, { status: 'failed', reason: '你取消了（电脑没接单）', endAt: Date.now(), settled: true }); t.updated = Date.now(); saveTasks(); changed() }
      await send(t.to, { type: 'task.cancel', task_id: tid }).catch(() => {})
    },
    /** 电脑没接单：同一件活原样重发一遍（同一个编号，电脑那边不会做两遍） */
    async resend(tid) {
      const t = task(tid); if (!t || t.status !== 'sent') throw new Error('这件活不用重发')
      await send(t.to, { type: 'task.create', task_id: t.id, agent: t.agent, instruction: t.instruction, title: t.title, thread: t.thread, ...(t.opts ? { opts: t.opts } : {}), ...(t.perm ? { perm: t.perm } : {}) })
      t.at = Date.now(); delete t.noAck; t.lines = [...(t.lines ?? []), '↻ 重发了一次'].slice(-40); t.updated = Date.now(); saveTasks(); changed(); return { ok: true }
    },
    close() { closed = true; relay?.close() },
  }
}
