// ── 实时语音通话：不再“听完 → 转文字 → 模型写字 → 合成声音”一段段接力，而是把麦克风的声音直接交给实时语音模型，
//    它边听边想边说（能被打断）。协议按 OpenAI Realtime 那套事件（阿里百炼 Qwen-Omni 实时等都用这套）。
//    手机界面每 100 毫秒把一小段麦克风声音（16k PCM）推上来、顺便取走模型说的声音（24k PCM）和字幕；这里负责跟模型的 WebSocket 连着
import crypto from 'node:crypto'

/** 服务：url 模板里的 {ws} 换成工作空间 ID（百炼新模型要），没填工作空间就用老的公共地址 */
export const RT_PROVIDERS = [
  { id: 'qwen', label: '阿里百炼 Qwen-Omni 实时', keyHint: '百炼的 API Key（sk- 开头），在 bailian.console.aliyun.com 的“密钥管理”里建。和“声音”里百炼用的是同一个', workspaceHint: '在百炼控制台左上角能看到。填了用新模型 qwen3.8-omni；不填用老一点的 qwen3-omni-flash',
    url: (ws) => (ws ? `wss://${ws}.cn-beijing.maas.aliyuncs.com/api-ws/v1/realtime?model=qwen3.8-omni-flash-realtime` : 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime?model=qwen3-omni-flash-realtime'),
    voices: [['Cherry', '芊悦（女，温柔）'], ['Serena', '苏瑶（女，知性）'], ['Chelsie', '千雪（女，二次元）'], ['Ethan', '晨煦（男，阳光）'], ['Tina', 'Tina（女）']] },
  { id: 'custom', label: '自定义（OpenAI Realtime 协议的服务或中转）', keyHint: '那家服务的密钥', url: () => '', voices: [] },
]

/**
 * 开一通实时通话。返回 s：push(b64) 推麦克风声音；take() 取走攒下的声音和字幕；cancel() 打断她；close() 挂断
 * onTurn(q, a)：一问一答说完了（存进对话记录用）
 */
export function rtOpen({ url, key, voice, instructions, log = () => {}, onTurn = () => {} }) {
  const s = { id: 'r' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), out: [], flush: 0, user: '', userLive: '', ai: '', state: 'connecting', error: null, closed: false, at: Date.now(), last: Date.now(), responding: false, firstAudioMs: null, spokeAt: 0 }
  let ws
  try { ws = new WebSocket(url, { headers: { authorization: 'Bearer ' + key } }) } catch (e) { s.error = '连不上：' + (e?.message ?? e); s.state = 'closed'; return s }
  const send = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)) }
  const pending = []
  let turnQ = '', turnA = ''
  ws.onopen = () => {
    s.state = 'listen'
    send({ type: 'session.update', session: {
      modalities: ['text', 'audio'], voice, instructions,
      input_audio_format: 'pcm', output_audio_format: 'pcm',
      audio: { input: { format: { type: 'pcm', sample_rate: 16000 } }, output: { voice, format: { type: 'pcm', sample_rate: 24000 } } },
      input_audio_transcription: { model: 'qwen3-asr-flash-realtime' },
      turn_detection: { type: 'server_vad', threshold: 0.5, prefix_padding_ms: 300, silence_duration_ms: 700 },
    } })
    for (const p of pending.splice(0)) send(p)
  }
  ws.onmessage = (e) => {
    let m; try { m = JSON.parse(typeof e.data === 'string' ? e.data : Buffer.from(e.data).toString('utf8')) } catch { return }
    s.last = Date.now()
    switch (m.type) {
      case 'input_audio_buffer.speech_started': // 你开口了：她要是正在说，马上停（模型那边取消、手机这边清掉还没放的声音）
        s.state = 'listen'; s.userLive = ''
        if (s.responding) { send({ type: 'response.cancel' }); s.responding = false }
        s.out = []; s.flush++; s.spokeAt = Date.now(); break
      case 'input_audio_buffer.speech_stopped': s.state = 'think'; s.spokeAt = Date.now(); break
      case 'conversation.item.input_audio_transcription.delta': s.userLive = String(m.text ?? '') + String(m.stash ?? m.delta ?? ''); break
      case 'conversation.item.input_audio_transcription.completed': s.user = String(m.transcript ?? '').trim(); s.userLive = ''; turnQ = s.user; break
      case 'response.created': s.responding = true; s.ai = ''; turnA = ''; break
      case 'response.audio.delta': case 'response.output_audio.delta':
        if (m.delta) { if (s.firstAudioMs == null && s.spokeAt) s.firstAudioMs = Date.now() - s.spokeAt; s.out.push(m.delta); s.state = 'speak' } break
      case 'response.audio_transcript.delta': case 'response.output_audio_transcript.delta': case 'response.text.delta': s.ai += String(m.delta ?? ''); turnA = s.ai; break
      case 'response.done':
        s.responding = false
        if (m.response?.status === 'failed') s.error = m.response?.status_details?.error?.message || '模型这一轮没说完'
        if (turnA.trim()) { try { onTurn(turnQ, turnA.trim()) } catch {} } turnQ = ''; turnA = ''
        break
      case 'error': s.error = String(m.error?.message ?? m.error?.code ?? '出错了'); log('实时语音出错：', s.error); break
    }
  }
  ws.onerror = (e) => { s.error ??= '连不上实时语音服务' + (e?.message ? '：' + e.message : ''); }
  ws.onclose = (e) => { s.closed = true; s.state = 'closed'; if (!s.error && e.code !== 1000) s.error = '实时语音断开了（' + e.code + (e.reason ? ' ' + e.reason : '') + '）' }
  s.push = (b64) => { if (!b64) return; const o = { type: 'input_audio_buffer.append', audio: b64 }; if (ws.readyState === 1) send(o); else if (ws.readyState === 0 && pending.length < 60) pending.push(o) }
  /** 取走：她说的声音（base64 PCM 24k，可能几段）、要不要清掉还没放的（flush 变了就清）、字幕、状态 */
  s.take = () => { const audio = s.out; s.out = []; return { audio, flush: s.flush, user: s.userLive || s.user, ai: s.ai, state: s.state, error: s.error, closed: s.closed, firstAudioMs: s.firstAudioMs } }
  s.cancel = () => { if (s.responding) send({ type: 'response.cancel' }); s.responding = false; s.out = []; s.flush++ }
  s.close = () => { s.closed = true; try { ws.close(1000) } catch {} }
  return s
}
