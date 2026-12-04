// 朗读：用微软 Edge 的在线朗读（和 Edge 浏览器“大声朗读”同一个服务）。免费、不要密钥，日语、英语、中文等都不用装语音包。
// 协议照开源的 edge-tts / node-edge-tts（MIT，参考了 github.com/1624318455/dsh-plugin-tts 的实现）：
// wss 连接带 Sec-MS-GEC（按 5 分钟取整的时间 + 公开的客户端令牌做 SHA-256），发 speech.config 和 SSML，收 mp3 分片直到 turn.end。
// 这不是微软公开承诺的接口，随时可能变：失败时由界面退回手机的系统语音引擎。
import crypto from 'node:crypto'

const TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4', CHROMIUM = '143.0.3650.75'
const WSS = 'wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1'
const CRLF = '\r\n'
const VOICES = { ja: 'ja-JP-NanamiNeural', zh: 'zh-CN-XiaoyiNeural', en: 'en-US-AriaNeural', ko: 'ko-KR-SunHiNeural', fr: 'fr-FR-DeniseNeural', de: 'de-DE-KatjaNeural', es: 'es-ES-ElviraNeural', ru: 'ru-RU-SvetlanaNeural' }
const LOCALE = { ja: 'ja-JP', zh: 'zh-CN', en: 'en-US', ko: 'ko-KR', fr: 'fr-FR', de: 'de-DE', es: 'es-ES', ru: 'ru-RU' }

// 手机时间不准（差 5 分钟以上）时服务会拒绝：失败后用网上的时间（HTTP 的 Date 头）校一次再试
let skew = 0
async function fixClock() {
  for (const u of ['https://www.bing.com/', 'https://yusho.chat/']) {
    try { const r = await fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(4000) }); const d = Date.parse(r.headers.get('date') ?? ''); if (d) { skew = d - Date.now(); return } } catch {}
  }
}
const gec = () => {
  const ticks = (BigInt(Math.floor((Date.now() + skew) / 1000)) + 11644473600n) * 10000000n
  return crypto.createHash('sha256').update(String(ticks - (ticks % 3000000000n)) + TOKEN, 'ascii').digest('hex').toUpperCase()
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

/** 没给语言时按字猜：有假名是日语，有谚文是韩语，有汉字是中文，否则英语 */
export function guessLang(text, lang) {
  const l = String(lang || '').toLowerCase().split(/[-_]/)[0]
  if (VOICES[l]) return l
  if (/[぀-ヿ]/.test(text)) return 'ja'
  if (/[가-힯]/.test(text)) return 'ko'
  if (/[一-鿿]/.test(text)) return 'zh'
  return 'en'
}

/** 返回 mp3（Buffer）。text 最多 1000 字 */
/** 返回 mp3。失败了：校一下时间再试一次（网络抖一下、手机时间不准都能救回来） */
// 连不上（国内网络时好时坏）：90 秒内不再试，直接让界面用手机自带的声音，免得每句话都干等
let downUntil = 0
export async function speakOnline(text, lang, opt) {
  if (Date.now() < downUntil && !process.env.YUSHO_TTS_SERVER) throw new Error('朗读服务刚才连不上') // 服务器上的中转不熔断（一次失败不该让所有人等 90 秒）
  try { return await speakOnce(text, lang, opt) } catch (e) { if (/没回应|连不上/.test(e.message)) { downUntil = Date.now() + 90_000; throw e } await fixClock(); return await speakOnce(text, lang, opt).catch((e2) => { throw new Error(e2.message + (Math.abs(skew) > 120_000 ? '（手机时间差了 ' + Math.round(skew / 60000) + ' 分钟）' : '')) }) }
}
function speakOnce(text, lang, { timeoutMs = 5000 + String(text).length * 8, voice: want } = {}) { // 短句 5 秒多没回应就算连不上；长段按字数多给时间
  const l = guessLang(text, lang), voice = want && /^[a-z]{2,3}-[A-Za-z]{2,4}(-[A-Za-z]+)?-[A-Za-z]+Neural$/.test(want) && (l === 'zh' ? want.startsWith('zh-') : !want.startsWith('zh-')) ? want : VOICES[l]
  return new Promise((ok, no) => {
    const ws = new WebSocket(`${WSS}?Ocp-Apim-Subscription-Key=${TOKEN}&Sec-MS-GEC=${gec()}&Sec-MS-GEC-Version=1-${CHROMIUM}&ConnectionId=${crypto.randomBytes(16).toString('hex')}`, {
      headers: { Pragma: 'no-cache', 'Cache-Control': 'no-cache', Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold', 'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0` },
    })
    ws.binaryType = 'arraybuffer'
    const chunks = []; let done = false
    const end = (err) => { if (done) return; done = true; clearTimeout(timer); try { ws.close() } catch {} ; const b = Buffer.concat(chunks); err ? no(new Error(err)) : b.length < 100 ? no(new Error('没拿到声音')) : ok(b) }
    const timer = setTimeout(() => end('朗读服务 ' + Math.round(timeoutMs / 1000) + ' 秒没回应'), timeoutMs)
    ws.onerror = (e) => end('连不上朗读服务' + (e?.message ? '：' + e.message : ''))
    ws.onclose = (e) => end('朗读服务断开了（' + e.code + '）')
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') { if (e.data.includes('Path:turn.end')) end(); return }
      const raw = Buffer.from(e.data), m = Buffer.from('Path:audio' + CRLF), i = raw.indexOf(m)
      if (i >= 0) chunks.push(raw.subarray(i + m.length))
    }
    ws.onopen = () => {
      const cfg = { context: { synthesis: { audio: { metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' }, outputFormat: 'audio-24khz-48kbitrate-mono-mp3' } } } }
      ws.send('Content-Type:application/json; charset=utf-8' + CRLF + 'Path:speech.config' + CRLF + CRLF + JSON.stringify(cfg))
      ws.send('X-RequestId:' + crypto.randomBytes(16).toString('hex') + CRLF + 'Content-Type:application/ssml+xml' + CRLF + 'Path:ssml' + CRLF + CRLF +
        `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${LOCALE[l]}"><voice name="${voice}">${esc(String(text).slice(0, 1000))}</voice></speak>`)
    }
  })
}
