// 云端声音：MiniMax、豆包（火山引擎 2.0 大模型音色）、阿里云百炼 Qwen-TTS、BreezeBlue（大肥鱼音色）。都走 HTTPS，不用 SDK。
// 返回 mp3/wav 的 Buffer。密钥由调用方传进来（存在 App 私有目录的凭证文件里）
import crypto from 'node:crypto'
import { LOCAL_VOICES } from './ttslocal.mjs'

/** 16 位单声道 PCM 包成 WAV（网页播放器能直接放） */
function wavOf(pcm, rate) {
  const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22)
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm])
}
// 每家声音服务的默认地址（只到域名）。用户可以在“设置 › 声音”里改成别的（比如 MiniMax Token Plan 的专属链接），也能恢复默认
export const VOICE_BASE = { deepseek: 'https://api.deepseek.com', minimax: 'https://api.minimaxi.com', doubao: 'https://openspeech.bytedance.com', qwen: 'https://dashscope.aliyuncs.com', breeze: 'https://api.breeze.blue' }
const bOf = (p, base) => String(base || VOICE_BASE[p] || '').replace(/\/+$/, '')
export const VOICE_PROVIDERS = [
  { id: 'edge', label: '免费在线（微软）', needKey: false, voices: [['zh-CN-XiaoyiNeural', '晓伊（女）'], ['zh-CN-YunxiNeural', '云希（男）'], ['zh-CN-YunjianNeural', '云健（男）'], ['zh-CN-XiaoxiaoNeural', '晓晓（女）']] },
  // DeepSeek 语音（dsh-Go 打电话用的同一个）：默认用“模型”里填的 DeepSeek 密钥。接口没写进公开文档，出错时自动退回免费在线声音
  { id: 'deepseek', label: 'DeepSeek 语音', needKey: true, keyFromModel: true, keyHint: '会直接用你在“模型”里填的 DeepSeek 密钥；没有的话在 platform.deepseek.com 创建一个填这里', voices: [['stella', 'Stella（女）'], ['tide', 'Tide（男）']] },
  { id: 'local', label: '离线（手机上）', needKey: false, offline: true, voices: LOCAL_VOICES },
  { id: 'minimax', label: 'MiniMax', needKey: true, keyHint: '在 platform.minimaxi.com 创建 API Key（按字数计费）', voices: [['Chinese (Mandarin)_Warm_Bestie', '温暖闺蜜（女）'], ['Chinese (Mandarin)_Radio_Host', '电台主播'], ['Chinese (Mandarin)_News_Anchor', '新闻女声'], ['Chinese (Mandarin)_Gentleman', '温润男声'], ['Chinese (Mandarin)_Reliable_Executive', '沉稳高管（男）'], ['female-tianmei', '甜美女声']] },
  { id: 'doubao', label: '豆包语音（火山引擎）', needKey: true, keyHint: '在火山引擎控制台 → 豆包语音 → API Key 创建，并开通 2.0 大模型音色', voices: [['zh_female_vv_uranus_bigtts', 'vivi（女）'], ['zh_female_xiaohe_uranus_bigtts', '小何（女）'], ['zh_female_qingxinnvsheng_uranus_bigtts', '清新女声'], ['zh_female_cancan_uranus_bigtts', '灿灿（女）'], ['zh_male_m191_uranus_bigtts', '云舟（男）'], ['zh_male_taocheng_uranus_bigtts', '小天（男）']] },
  // BreezeBlue：大肥鱼的两个音色（机灵版、迷糊版）在它的公共音色库里。我们不提供密钥，用户自己去申请
  { id: 'breeze', label: 'BreezeBlue（大肥鱼音色）', needKey: true, keyHint: '在 breezeblue.ai 注册后，到“开发者 › API 密钥”创建。免费账号每天可领 400 额度（约 40 句短回复）；免费额度生成的声音只能个人非商用，商用要开它的付费订阅。', keyUrl: 'https://breezeblue.ai/zh/app/developer/api-keys', voices: [['voc_u3nxkd5578wc', '大肥鱼（机灵版）'], ['voc_8yud7hz7c9q2', '大肥鱼（迷糊版）']] },
  { id: 'qwen', label: '阿里云百炼（Qwen-TTS）', needKey: true, keyHint: '在阿里云百炼控制台创建 API Key（和千问模型同一个）', voices: [['Cherry', '芊悦（女）'], ['Serena', '苏瑶（女）'], ['Chelsie', '千雪（女）'], ['Ethan', '晨煦（男）']] },
]

const timeout = (ms) => AbortSignal.timeout(ms)
// 微软中文音色的中文名
const ZH_NAME = { 'zh-CN-XiaoyiNeural': '晓伊（女，活泼）', 'zh-CN-XiaoxiaoNeural': '晓晓（女，温暖）', 'zh-CN-YunxiNeural': '云希（男，阳光）', 'zh-CN-YunjianNeural': '云健（男，激情）', 'zh-CN-YunxiaNeural': '云夏（男孩）', 'zh-CN-YunyangNeural': '云扬（男，新闻）', 'zh-CN-liaoning-XiaobeiNeural': '晓北（女，东北话）', 'zh-CN-shaanxi-XiaoniNeural': '晓妮（女，陕西话）', 'zh-HK-HiuGaaiNeural': '曉佳（女，粤语）', 'zh-HK-HiuMaanNeural': '曉曼（女，粤语）', 'zh-HK-WanLungNeural': '雲龍（男，粤语）', 'zh-TW-HsiaoChenNeural': '曉臻（女，台湾）', 'zh-TW-HsiaoYuNeural': '曉雨（女，台湾）', 'zh-TW-YunJheNeural': '雲哲（男，台湾）' }
const listCache = {}
/** 这个服务能用的全部音色：[{ id, name, group }]（中文的在前） */
export async function voiceList(provider, key, base) {
  const ck = provider + (key ? ':k' : ''), c = listCache[ck]; if (c && Date.now() - c.at < 86400_000) return c.list
  let list = null
  try {
    if (provider === 'edge') {
      const r = await fetch('https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/voices/list?trustedclienttoken=6A5AA1D4EAFF4E9FB37E23D68491D6F4', { signal: timeout(12000) })
      const j = await r.json()
      list = j.map((v) => ({ id: v.ShortName, name: ZH_NAME[v.ShortName] ?? (v.FriendlyName ?? v.ShortName).replace(/^Microsoft /, '').replace(/ Online \(Natural\).*$/, '') + '（' + (v.Gender === 'Female' ? '女' : '男') + '）', group: v.Locale.startsWith('zh') ? '中文' : v.Locale }))
    } else if (provider === 'minimax' && key) {
      const r = await fetch(bOf('minimax', base) + '/v1/get_voice', { method: 'POST', signal: timeout(12000), headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ voice_type: 'system' }) })
      const j = await r.json()
      list = (j.system_voice ?? []).map((v) => ({ id: v.voice_id, name: v.voice_name || v.voice_id, group: /[\u4e00-\u9fff]/.test(v.voice_name ?? '') || /Chinese/.test(v.voice_id) ? '中文' : '其他语言' }))
    } else if (provider === 'breeze' && key) {
      const r = await fetch(bOf('breeze', base) + '/v1/voices?voice_type=personal&page_size=100', { signal: timeout(12000), headers: { 'xi-api-key': key } })
      const j = await r.json()
      const own = (j.voices ?? []).map((v) => ({ id: v.voice_id, name: v.name || v.voice_id, group: '我的音色' })).filter((v) => /^[w-]{2,80}$/.test(v.id))
      const p = VOICE_PROVIDERS.find((x) => x.id === 'breeze')
      list = [...p.voices.map(([id, name]) => ({ id, name, group: '中文' })), ...own.filter((v) => !p.voices.some(([id]) => id === v.id))]
    }
  } catch {}
  const p = VOICE_PROVIDERS.find((x) => x.id === provider)
  if (!list?.length) list = (p?.voices ?? []).map(([id, name]) => ({ id, name, group: '中文' }))
  list.sort((a, b) => (a.group === '中文' ? 0 : 1) - (b.group === '中文' ? 0 : 1) || (provider === 'edge' && a.id === 'zh-CN-XiaoyiNeural' ? -1 : 0))
  listCache[ck] = { at: Date.now(), list }; return list
}
export async function speakCloud(provider, { text, voice, key, base }) {
  const t = String(text).slice(0, 1000)
  if (provider === 'deepseek') {
    const r = await fetch(bOf('deepseek', base) + '/v1/tools/tts', { method: 'POST', signal: timeout(20000), headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ text: t, voice_id: voice === 'tide' ? 'tide' : 'stella', format: 'pcm', filter_markdown: true }) })
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error('DeepSeek 语音：' + (r.status === 401 ? '密钥不对' : r.status === 402 ? '余额不足' : r.status === 429 ? '现在太忙，过一会儿再试' : j.error?.message || 'HTTP ' + r.status)) }
    const pcm = Buffer.from(await r.arrayBuffer()); if (pcm.length < 200) throw new Error('DeepSeek 语音：没拿到声音')
    return { audio: wavOf(pcm, 24000), type: 'audio/wav' }
  }
  if (provider === 'minimax') {
    const r = await fetch(bOf('minimax', base) + '/v1/t2a_v2', { method: 'POST', signal: timeout(20000), headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'speech-2.8-turbo', text: t, stream: false, output_format: 'hex', language_boost: 'auto', voice_setting: { voice_id: voice || 'Chinese (Mandarin)_Warm_Bestie', speed: 1, vol: 1, pitch: 0 }, audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 } }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.base_resp?.status_code || !j.data?.audio) throw new Error('MiniMax：' + (j.base_resp?.status_msg || 'HTTP ' + r.status))
    return { audio: Buffer.from(j.data.audio, 'hex'), type: 'audio/mpeg' }
  }
  if (provider === 'doubao') {
    const r = await fetch(bOf('doubao', base) + '/api/v3/tts/unidirectional', { method: 'POST', signal: timeout(25000), headers: { 'x-api-key': key, 'x-api-resource-id': 'seed-tts-2.0', 'x-api-request-id': crypto.randomUUID(), 'content-type': 'application/json' },
      body: JSON.stringify({ user: { uid: 'yusho' }, req_params: { text: t, speaker: voice || 'zh_female_vv_uranus_bigtts', audio_params: { format: 'mp3', sample_rate: 24000 } } }) })
    const raw = await r.text()
    if (!r.ok) throw new Error('豆包语音：HTTP ' + r.status + ' ' + raw.slice(0, 120))
    // 返回的是一串连着的 JSON：{"code":0,"data":"<base64>"}…{"code":20000000}
    const parts = []; let err = null
    for (const m of raw.matchAll(/\{[^{}]*\}/g)) { let o; try { o = JSON.parse(m[0]) } catch { continue } if (o.data) parts.push(Buffer.from(o.data, 'base64')); else if (o.code && o.code !== 20000000 && o.code !== 0) err = o.message || String(o.code) }
    if (!parts.length) throw new Error('豆包语音：' + (err || '没有声音'))
    return { audio: Buffer.concat(parts), type: 'audio/mpeg' }
  }
  if (provider === 'qwen') {
    const r = await fetch(bOf('qwen', base) + '/api/v1/services/aigc/multimodal-generation/generation', { method: 'POST', signal: timeout(25000), headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'qwen3-tts-flash', input: { text: t, voice: voice || 'Cherry', language_type: 'Chinese' } }) })
    const j = await r.json().catch(() => ({}))
    const url = j.output?.audio?.url; if (!r.ok || !url) throw new Error('百炼：' + (j.message || 'HTTP ' + r.status))
    const a = await fetch(url, { signal: timeout(20000) }); if (!a.ok) throw new Error('百炼：取声音文件失败 HTTP ' + a.status)
    return { audio: Buffer.from(await a.arrayBuffer()), type: 'audio/wav' }
  }
  if (provider === 'breeze') {
    const v = /^[w-]{2,80}$/.test(String(voice ?? '')) ? voice : 'voc_u3nxkd5578wc'
    const r = await fetch(bOf('breeze', base) + '/v1/text-to-speech/' + v + '?output_format=mp3_24000_128', { method: 'POST', signal: timeout(25000), headers: { 'xi-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ text: t }) })
    if (!r.ok) {
      const j = await r.json().catch(() => ({}))
      const why = r.status === 401 ? '密钥不对或已失效' : r.status === 402 ? '额度用完了（免费账号每天可在官网领 400 额度）' : r.status === 404 ? '找不到这个音色' : r.status === 429 || r.status === 503 ? '现在太忙，过一会儿再试' : (j.detail || j.error || 'HTTP ' + r.status)
      throw new Error('BreezeBlue：' + why)
    }
    const buf = Buffer.from(await r.arrayBuffer()); if (buf.length < 100) throw new Error('BreezeBlue：没拿到声音')
    return { audio: buf, type: 'audio/mpeg' }
  }
  throw new Error('不认识的声音服务')
}
