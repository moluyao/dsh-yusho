// 远程直连（12-03）：两台设备不在一个局域网时，用 WebRTC 数据通道直接传文件，文件不经过服务器。
//   · 信令（连接信息）走现成的端到端加密消息（type: 'file.rtc'），中继只转这几条小消息
//   · 远程直连用服务器上的 STUN；打不通（两边都是对称 NAT，比如很多手机流量网络）才走服务器的 TURN 中转——服务器那边限速、限量
//   · 通行证（TURN 用户名 / 密码）一次一小时，向号码服务要（只给领过号的身份）
//   · 一次传输开一条，传完就关；不常驻在线
// 通道上跑一个很小的“请求 / 回答”：
//   文字消息 = JSON { r: 请求号, ... }；二进制消息 = [请求号 4 字节][第几片 4 字节][共几片 4 字节] + 内容（大块切成 64 KB 一片，SCTP 一条消息不能太大）
// 注意：node-datachannel 的通道对象要一直有人引用着，不然会被回收、通道悄悄断掉（12-03 实测）
const PART = 64 * 1024
const HIGH = 4 << 20, LOW = 1 << 20

let NDC = null, ndcErr = null
async function lib() {
  if (NDC || ndcErr) return NDC
  try { NDC = (await import('node-datachannel')).default } catch (e) { ndcErr = e }
  return NDC
}
/** 这台机器能不能远程直连（装没装上 node-datachannel） */
export async function p2pAvailable() { return !!(await lib()) }
/** 没装上时的原因（手机日志里要看得到真实报错，不然只能猜） */
export function p2pError() { if (!ndcErr) return null; const m = String(ndcErr?.message ?? ndcErr); const i = m.lastIndexOf('(Error: '); return (i >= 0 ? m.slice(i + 8).replace(/\)\s*$/, '') : m).slice(0, 400) } // node-datachannel 外面那句套话很长，真正的原因在 (Error: …) 里

function frame(r, idx, total, body) { const h = Buffer.alloc(12); h.writeUInt32BE(r >>> 0, 0); h.writeUInt32BE(idx, 4); h.writeUInt32BE(total, 8); return Buffer.concat([h, body]) }

/** 包一条打开的数据通道：request(头, 内容?) → { head, body }；onRequest((头, 内容) → { head, body }) */
function wrapChannel(dc, pc, log) {
  let nextR = 1, closed = false
  const pending = new Map(), parts = new Map(), waitingBody = new Map()
  let handler = null, onClose = []
  const drained = []
  dc.setBufferedAmountLowThreshold(LOW)
  dc.onBufferedAmountLow(() => { while (drained.length && dc.bufferedAmount() < HIGH) drained.shift()() })
  const room = () => (dc.bufferedAmount() < HIGH ? Promise.resolve() : new Promise((ok) => drained.push(ok)))
  async function sendBody(r, body) {
    const total = Math.max(1, Math.ceil(body.length / PART))
    for (let i = 0; i < total; i++) { await room(); if (closed) throw new Error('直连断了'); dc.sendMessageBinary(frame(r, i, total, body.subarray(i * PART, (i + 1) * PART))) }
  }
  function gotBody(r, buf) {
    const idx = buf.readUInt32BE(4), total = buf.readUInt32BE(8), p = parts.get(r) ?? { n: 0, a: new Array(total) }
    p.a[idx] = buf.subarray(12); p.n++; parts.set(r, p)
    if (p.n < total) return
    parts.delete(r); const body = Buffer.concat(p.a)
    const w = waitingBody.get(r); if (w) { waitingBody.delete(r); w(body) }
  }
  const bodyOf = (r) => new Promise((ok) => waitingBody.set(r, ok))
  dc.onMessage(async (m) => {
    if (typeof m === 'string') {
      let j; try { j = JSON.parse(m) } catch { return }
      if (j.resp) { const p = pending.get(j.r); if (!p) return; pending.delete(j.r); p(j.hasBody ? { head: j, body: await bodyOf(j.r) } : { head: j, body: null }); return }
      // 对方来的请求：有内容的先等内容到齐
      const body = j.hasBody ? await bodyOf(j.r) : null
      let out
      try { out = handler ? await handler(j, body) : { head: { code: 404 } } } catch (e) { out = { head: { code: 500, error: String(e?.message ?? e) } } }
      if (closed) return
      dc.sendMessage(JSON.stringify({ ...out.head, r: j.r, resp: 1, hasBody: !!out.body }))
      if (out.body) sendBody(j.r, out.body).catch(() => {})
      return
    }
    const buf = Buffer.isBuffer(m) ? m : Buffer.from(m)
    gotBody(buf.readUInt32BE(0), buf) // 通道是有序的：内容总在它的请求 / 回答后面到，那时已经登记了“等内容”
  })
  const shutdown = () => { if (closed) return; closed = true; for (const p of pending.values()) p({ head: { code: 499, error: '直连断了' }, body: null }); pending.clear(); drained.splice(0).forEach((f) => f()); onClose.splice(0).forEach((f) => f()) }
  dc.onClosed(shutdown)
  return {
    get route() { const p = pc.getSelectedCandidatePair?.(); const t = p?.local?.type; return t === 'relay' || p?.remote?.type === 'relay' ? 'relay' : t === 'host' && p?.remote?.type === 'host' ? 'host' : 'direct' },
    async request(head, body = null, ms = 60_000) {
      if (closed) throw new Error('直连断了')
      const r = nextR++
      const res = new Promise((ok, no) => { const t = setTimeout(() => { pending.delete(r); no(new Error('直连没回话')) }, ms); pending.set(r, (x) => { clearTimeout(t); ok(x) }) })
      dc.sendMessage(JSON.stringify({ ...head, r, hasBody: !!body }))
      if (body) await sendBody(r, body)
      return res
    },
    onRequest(fn) { handler = fn },
    onClose(fn) { onClose.push(fn) },
    close() { try { dc.close() } catch {} try { pc.close() } catch {} shutdown() },
  }
}

/**
 * 远程直连。send(对方公钥, 消息) 发信令；iceServers() 返回 { iceServers: [...], username, credential }（可以为空：那就只用公共 STUN）
 * 发起：await open(对方公钥) → 通道；接听：onSignal(对方公钥, 消息, (通道) => {...})
 */
export function createP2PLink({ send, iceServers = async () => null, log = () => {} }) {
  const sessions = new Map() // sid → { pc, dc, peer, resolve, reject, link }
  const keep = new Set()
  const PUBLIC_STUN = ['stun:stun.miwifi.com:3478', 'stun:stun.qq.com:3478']
  async function config() {
    let c = null; try { c = await iceServers() } catch (e) { log('[直连] 没拿到远程直连通行证：', e?.message) }
    const enc = encodeURIComponent
    const list = (c?.iceServers ?? []).map((u) => (u.startsWith('turn:') && c.username ? u.replace('turn:', 'turn:' + enc(c.username) + ':' + enc(c.credential) + '@') : u))
    return { iceServers: [...list, ...PUBLIC_STUN] }
  }
  function wire(sid, peer, pc) {
    pc.onLocalDescription((sdp, type) => send(peer, { type: 'file.rtc', sid, k: 'sdp', sdp, t: type }).catch?.(() => {}))
    pc.onLocalCandidate((c, mid) => send(peer, { type: 'file.rtc', sid, k: 'cand', c, mid }).catch?.(() => {}))
    pc.onStateChange((st) => { if (st === 'failed' || st === 'closed') { const s = sessions.get(sid); s?.reject?.(new Error('远程直连没连上')); cleanup(sid) } })
  }
  function cleanup(sid) { const s = sessions.get(sid); if (!s) return; sessions.delete(sid); if (s.pc) keep.delete(s.pc); if (s.dc) keep.delete(s.dc) }
  /** 发起一条直连；ms 内没打通就放弃 */
  async function open(peer, ms = 20_000) {
    const N = await lib(); if (!N) throw new Error('这台设备不能远程直连（缺少组件）')
    const sid = Math.random().toString(36).slice(2, 12)
    const pc = new N.PeerConnection('yu-' + sid, await config()); keep.add(pc)
    const s = { pc, peer }; sessions.set(sid, s)
    wire(sid, peer, pc)
    return await new Promise((ok, no) => {
      const t = setTimeout(() => { no(new Error('远程直连没连上（20 秒）')); try { pc.close() } catch {} cleanup(sid) }, ms)
      s.reject = (e) => { clearTimeout(t); no(e) }
      const dc = pc.createDataChannel('yusho-file', { ordered: true }); s.dc = dc; keep.add(dc)
      dc.onOpen(() => { clearTimeout(t); const link = wrapChannel(dc, pc, log); link.onClose(() => cleanup(sid)); s.link = link; log('[直连] 打通了：' + link.route); ok(link) })
    })
  }
  /** 收到对方的信令（file.rtc）。onLink：对方发起的通道打开时交给它 */
  async function onSignal(peer, m, onLink) {
    const sid = String(m.sid ?? ''); if (!/^[a-z0-9]{6,16}$/.test(sid)) return
    let s = sessions.get(sid)
    if (!s) {
      if (m.k !== 'sdp' || m.t !== 'offer') return
      // 先登记会话再去等组件和通行证：对方的候选地址紧跟着 offer 就到，以前这时会话还没登记，候选全被丢掉，
      // 电脑不知道手机的中转地址，手机用流量时就连不上（12-03 实机：20 秒超时）。等的这段时间里到的信令先排队
      s = { peer, queue: [] }; sessions.set(sid, s)
      const N = await lib(); if (!N) { cleanup(sid); send(peer, { type: 'file.rtc', sid, k: 'nope', reason: '对方不能远程直连' }).catch?.(() => {}); return }
      const pc = new N.PeerConnection('yu-' + sid, await config()); keep.add(pc)
      if (sessions.get(sid) !== s) { try { pc.close() } catch {} return }
      s.pc = pc; wire(sid, peer, pc)
      pc.onDataChannel((dc) => { s.dc = dc; keep.add(dc); const link = wrapChannel(dc, pc, log); link.onClose(() => cleanup(sid)); s.link = link; onLink?.(link) })
      setTimeout(() => { if (!s.link) { try { pc.close() } catch {} cleanup(sid) } }, 30_000)
      apply(s, m); for (const q of s.queue.splice(0)) apply(s, q)
      return
    }
    if (s.peer !== peer) return
    if (!s.pc) { if (s.queue.length < 100) s.queue.push(m); return }
    apply(s, m)
  }
  function apply(s, m) {
    if (m.k === 'nope') { s.reject?.(new Error(String(m.reason ?? '对方不能远程直连'))); return }
    try {
      if (m.k === 'sdp') s.pc.setRemoteDescription(String(m.sdp), String(m.t))
      else if (m.k === 'cand') s.pc.addRemoteCandidate(String(m.c), String(m.mid ?? '0'))
    } catch (e) { log('[直连] 信令出错：', e?.message) }
  }
  return { open, onSignal, available: p2pAvailable }
}
