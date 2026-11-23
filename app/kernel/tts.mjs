// 朗读：用微软 Edge 的在线朗读（和 Edge 浏览器“大声朗读”同一个服务）。免费、不要密钥，日语、英语、中文等都不用装语音包。
// 协议照开源的 edge-tts / node-edge-tts（MIT，参考了 github.com/1624318455/dsh-plugin-tts 的实现）：
// wss 连接带 Sec-MS-GEC（按 5 分钟取整的时间 + 公开的客户端令牌做 SHA-256），发 speech.config 和 SSML，收 mp3 分片直到 turn.end。
// 这不是微软公开承诺的接口，随时可能变：失败时由界面退回手机的系统语音引擎。
import crypto from 'node:crypto'

const TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4', CHROMIUM = '143.0.3650.75'
const WSS = 'wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1'
const CRLF = '\r\n'
const VOICES = { ja: 'ja-JP-NanamiNeural', zh: 'zh-CN-XiaoxiaoNeural', en: 'en-US-AriaNeural', ko: 'ko-KR-SunHiNeural', fr: 'fr-FR-DeniseNeural', de: 'de-DE-KatjaNeural', es: 'es-ES-ElviraNeural', ru: 'ru-RU-SvetlanaNeural' }
const LOCALE = { ja: 'ja-JP', zh: 'zh-CN', en: 'en-US', ko: 'ko-KR', fr: 'fr-FR', de: 'de-DE', es: 'es-ES', ru: 'ru-RU' }

const gec = () => {
  const ticks = (BigInt(Math.floor(Date.now() / 1000)) + 11644473600n) * 10000000n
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
export function speakOnline(text, lang, { timeoutMs = 15000 } = {}) {
  const l = guessLang(text, lang), voice = VOICES[l]
  return new Promise((ok, no) => {
    const ws = new WebSocket(`${WSS}?Ocp-Apim-Subscription-Key=${TOKEN}&Sec-MS-GEC=${gec()}&Sec-MS-GEC-Version=1-${CHROMIUM}&ConnectionId=${crypto.randomBytes(16).toString('hex')}`, {
      headers: { Pragma: 'no-cache', 'Cache-Control': 'no-cache', Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold', 'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0` },
    })
    ws.binaryType = 'arraybuffer'
    const chunks = []; let done = false
    const end = (err) => { if (done) return; done = true; clearTimeout(timer); try { ws.close() } catch {} ; const b = Buffer.concat(chunks); err ? no(new Error(err)) : b.length < 100 ? no(new Error('没拿到声音')) : ok(b) }
    const timer = setTimeout(() => end('朗读服务 ' + timeoutMs / 1000 + ' 秒没回应'), timeoutMs)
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
