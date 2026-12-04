// 鱼Sho 朗读中转（/opt/yusho-tts，只听本机 8793；nginx 把 yusho.chat/tts/ 转过来）
// 国内手机直连微软在线朗读时好时坏；香港这台服务器连得很稳。手机把要读的字交过来，这里向微软要声音，原样回 mp3。
// 只给领过鱼Sho号的人用：请求带 NIP-98 签名（kind 27235，u = 本接口地址，2 分钟内），公钥要在号码服务的登记表里。
// 每个号每小时最多 600 次、每次最多 1000 字；不存文字，不记日志里的内容。
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { verifyEvent } from 'nostr-tools/pure'
import { speakOnline } from './tts.mjs'

const PORT = Number(process.env.PORT || 8793), URL_SELF = 'https://yusho.chat/tts/speak'
const REGISTERED = process.env.REGISTERED_FILE || '/var/lib/yusho-id/pubkeys.txt'
let reg = { at: 0, set: new Set() }
const registered = () => { if (Date.now() - reg.at > 60_000) { try { reg = { at: Date.now(), set: new Set(readFileSync(REGISTERED, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean)) } } catch {} } return reg.set }
const hits = new Map() // pk -> [时间…]
const limited = (pk) => { const now = Date.now(), a = (hits.get(pk) ?? []).filter((t) => now - t < 3600_000); a.push(now); hits.set(pk, a); return a.length > 600 }
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (!a.some((t) => now - t < 3600_000)) hits.delete(k) }, 600_000)

function auth(req) {
  const h = String(req.headers.authorization ?? ''); if (!h.startsWith('Nostr ')) return null
  let ev; try { ev = JSON.parse(Buffer.from(h.slice(6), 'base64').toString('utf8')) } catch { return null }
  if (!ev || ev.kind !== 27235 || !verifyEvent(ev)) return null
  if (Math.abs(Date.now() / 1000 - ev.created_at) > 120) return null
  const u = ev.tags.find((t) => t[0] === 'u')?.[1], m = ev.tags.find((t) => t[0] === 'method')?.[1]
  if ((u !== URL_SELF && u !== 'https://jj.moluyao.com/tts/speak') || m !== 'POST') return null // 旧地址只为还没更新的 0.0.8 及更早的 App 保留
  return registered().has(ev.pubkey) ? ev.pubkey : null
}
const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)) }

http.createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/tts/speak') return send(res, 404, { error: '没有这个接口' })
  const pk = auth(req); if (!pk) return send(res, 401, { error: '要用鱼Sho号签名' })
  if (limited(pk)) return send(res, 429, { error: '这一小时读得太多了，等一会儿' })
  let raw = ''; for await (const c of req) { raw += c; if (raw.length > 8000) return send(res, 413, { error: '太长了' }) }
  let b; try { b = JSON.parse(raw) } catch { return send(res, 400, { error: '格式不对' }) }
  const text = String(b.text ?? '').trim().slice(0, 1000); if (!text) return send(res, 400, { error: '没有要读的字' })
  try {
    const audio = await speakOnline(text, String(b.lang ?? ''), { voice: typeof b.voice === 'string' ? b.voice : null })
    res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': audio.length, 'cache-control': 'no-store' }); res.end(audio)
  } catch (e) { send(res, 502, { error: '朗读服务没回应：' + (e?.message ?? e) }) }
}).listen(PORT, '127.0.0.1', () => console.log(new Date().toISOString(), '朗读中转在 127.0.0.1:' + PORT))
