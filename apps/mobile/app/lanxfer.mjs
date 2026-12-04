// 手机这边的直连传文件（和电脑上 connector/lib/lanfile.mjs 配对）：
//   发给电脑：file.offer → 电脑回 file.lan（局域网地址 + 一次性钥匙）→ 挑一个连得上的地址，1 MB 一块加密 PUT（3 块并行）→ 电脑收齐核对后回 file.saved
//   从电脑拿：file.request → 电脑回 file.lan → 一块块 GET 解密写进“来自电脑”文件夹，断了接着下，最后核对 SHA-256
// 不在同一个网络（地址都连不上）时，直接告诉用户“回到同一个 Wi-Fi 再传”。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const nonceOf = (i) => { const n = Buffer.alloc(12); n.writeUInt32BE(Math.floor(i / 2 ** 32), 4); n.writeUInt32BE(i % 2 ** 32, 8); return n }
const seal = (key, i, plain) => { const c = crypto.createCipheriv('aes-256-gcm', key, nonceOf(i)); return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]) }
const open = (key, i, s) => { const d = crypto.createDecipheriv('aes-256-gcm', key, nonceOf(i)); d.setAuthTag(s.subarray(s.length - 16)); return Buffer.concat([d.update(s.subarray(0, s.length - 16)), d.final()]) }
const fileSha = (p) => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(p).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', no) })

const RELAY_MAX = 100 * 1024 * 1024 // 远程直连没连上、只能经服务器中转时，最多传 100 MB（服务器带宽小）
// 电脑主动发来（file.push，12-03）：acceptPush 只在手机上开；pcOf(pk) 认得是自己的电脑才收；
//   askPush({ name, size, pc, id }) → true 直接收 / false 先挂着等用户点“收下”（比如用流量又超过 100 MB）；收完调 onReceived(view)
export function createLanXfer({ workspace, send, log = () => {}, changed = () => {}, p2p = null, acceptPush = false, pcOf = () => null, askPush = async () => true, onReceived = () => {} }) {
  const IN = path.join(workspace, '来自电脑')
  const list = [] // 最近的传输：{ id, dir:'up'|'down', name, size, done, state, error, pc, at, path }
  const waits = new Map() // id 或 req → resolve(file.lan / file.failed)
  const finals = new Map() // id → resolve(file.saved / file.failed)
  const view = (x) => ({ id: x.id, dir: x.dir, name: x.name, size: x.size, done: x.done, state: x.state, error: x.error ?? null, pc: x.pc, at: x.at, path: x.path ?? null, speed: x.speed ?? 0, route: x.route ?? null, push: !!x.push, waiting: !!x.pending })
  const upd = (x, p) => { Object.assign(x, p); changed() }
  const waitFor = (map, k, ms) => new Promise((ok, no) => { const t = setTimeout(() => { map.delete(k); no(new Error('电脑没回话（它开着吗？）')) }, ms); map.set(k, (m) => { clearTimeout(t); map.delete(k); ok(m) }) })
  /** 挑一个连得上的局域网地址：同时试，谁先回谁 */
  async function pickUrl(lan) {
    const tries = (lan.urls ?? []).map((u) => fetch(u + '/status?t=' + lan.token, { signal: AbortSignal.timeout(2500) }).then((r) => (r.ok ? u : Promise.reject(new Error('HTTP ' + r.status)))))
    if (!tries.length) throw new Error('电脑没找到自己的局域网地址')
    try { return await Promise.any(tries) } catch { throw new Error('连不上电脑：手机和电脑要在同一个 Wi-Fi（或同一个局域网）里才能直连传') }
  }
  /** 电脑发来的 file.* 消息 */
  function onMessage(from, m) {
    if (m.type === 'file.rtc') { p2p?.onSignal(from, m); return }
    if (m.type === 'file.push') { onPush(from, m); return }
    if (m.type === 'file.lan') { (waits.get(m.req ?? m.id) ?? waits.get(m.id))?.(m); return }
    if (m.type === 'file.saved' || m.type === 'file.failed') { if (m.req && waits.has(m.req)) return waits.get(m.req)(m); if (waits.has(m.id)) return waits.get(m.id)(m); finals.get(m.id)?.(m) }
  }
  /** 传输通道：同一个局域网走 HTTP（最快）；连不上就远程直连（文件不经过服务器）；远程直连也只能走中转时，大文件不传 */
  async function transport(lan, pc, x) {
    try {
      const base = await pickUrl(lan)
      return { route: 'lan', status: async () => (await fetch(base + '/status?t=' + lan.token)).json(),
        get: async (i) => { const r = await fetch(base + '/' + i + '?t=' + lan.token, { signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return Buffer.from(await r.arrayBuffer()) },
        put: async (i, body) => { const r = await fetch(base + '/' + i + '?t=' + lan.token, { method: 'PUT', body, signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error('HTTP ' + r.status) }, close: () => {} }
    } catch (lanErr) {
      if (!p2p || !lan.id) throw lanErr
      upd(x, { state: '不在同一个网络，远程直连…' })
      let link
      try { link = await p2p.open(pc.pk) } catch (e) { throw new Error('不在同一个网络，远程直连也没连上（' + e.message + '）。回到同一个 Wi-Fi 再传') }
      if (link.route === 'relay' && (x.size || lan.size || 0) > RELAY_MAX) { link.close(); throw new Error('两边网络都不让直连，只能经服务器中转，文件超过 100 MB 不走中转。回到同一个 Wi-Fi 再传') }
      const call = async (head, body) => { const r = await link.request({ id: lan.id, t: lan.token, ...head }, body ?? null, 90_000); if (r.head.code !== 200) throw new Error(r.head.error || 'HTTP ' + r.head.code); return r }
      return { route: link.route === 'relay' ? 'relay' : 'p2p', status: async () => (await call({ op: 'status' })).head,
        get: async (i) => (await call({ op: 'get', i })).body, put: async (i, body) => { await call({ op: 'put', i }, body) }, close: () => link.close() }
    }
  }
  const ROUTE_ZH = { lan: '局域网直连', p2p: '远程直连', relay: '经服务器中转' }
  async function pool(n, items, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = items[i++]; await fn(k) } })) }

  /** 把 App 工作目录里的一个文件发给电脑 */
  async function upload(rel, pc) {
    const p = path.resolve(workspace, rel); if (!p.startsWith(path.resolve(workspace) + path.sep)) throw new Error('只能发 App 工作目录里的文件')
    const st = fs.statSync(p); if (!st.isFile()) throw new Error('不是文件')
    const x = { id: crypto.randomBytes(8).toString('hex'), dir: 'up', name: path.basename(p), size: st.size, done: 0, state: '准备中', pc: pc.name, at: Date.now() }
    list.unshift(x); list.splice(20); changed()
    try {
      const sha = await fileSha(p)
      const w = waitFor(waits, x.id, 30_000)
      await send(pc.pk, { type: 'file.offer', id: x.id, name: x.name, size: x.size, sha256: sha })
      const lan = await w; if (lan.type === 'file.failed') throw new Error(lan.reason)
      upd(x, { state: '找电脑…' }); const tp = await transport(lan, pc, x), key = Buffer.from(lan.key, 'hex'), C = lan.chunk
      upd(x, { route: tp.route })
      const st0 = await tp.status(), have = new Set(st0.got ?? [])
      const todo = []; for (let i = 0; i < lan.chunks; i++) if (!have.has(i)) todo.push(i)
      x.done = have.size * C; const t0 = Date.now(), d0 = x.done; upd(x, { state: '在传 · ' + ROUTE_ZH[tp.route] })
      const fin = waitFor(finals, x.id, 30 * 60_000)
      const fd = fs.openSync(p, 'r')
      try {
        await pool(3, todo, async (i) => {
          const len = Math.min(C, x.size - i * C), buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, i * C)
          for (let a = 0; ; a++) { try { await tp.put(i, seal(key, i, buf)); break } catch (e) { if (a >= 4) throw e; await new Promise((r) => setTimeout(r, 800 * (a + 1))) } }
          x.done = Math.min(x.size, x.done + len); x.speed = Math.round((x.done - d0) / Math.max(0.5, (Date.now() - t0) / 1000)); changed()
        })
      } finally { fs.closeSync(fd); tp.close() }
      upd(x, { state: '电脑在核对' })
      const end = await fin; if (end.type === 'file.failed') throw new Error(end.reason)
      upd(x, { state: '已发到电脑', path: end.path, done: x.size }); log('直连发给电脑：' + x.name)
    } catch (e) { upd(x, { state: '没传成', error: e.message }); throw e }
    return view(x)
  }
  /** 从电脑拿一个文件（工作目录里的相对路径，或“下载/鱼Sho”里的） */
  async function download(remotePath, pc) {
    const req = crypto.randomBytes(6).toString('hex')
    const x = { id: req, dir: 'down', name: path.basename(String(remotePath)), size: 0, done: 0, state: '问电脑', pc: pc.name, at: Date.now() }
    list.unshift(x); list.splice(20); changed()
    try {
      const w = waitFor(waits, req, 60_000)
      await send(pc.pk, { type: 'file.request', path: String(remotePath), req })
      const lan = await w; if (lan.type === 'file.failed') throw new Error(lan.reason)
      await pull(lan, pc, x)
    } catch (e) { upd(x, { state: '没传成', error: e.message }); throw e }
    return view(x)
  }
  /** 拿到 file.lan / file.push 之后：一块块拿下来、解密、核对，放进“来自电脑” */
  async function pull(lan, pc, x) {
      if (!/^[0-9a-f]{64}$/.test(String(lan.sha256)) || !(lan.size >= 0) || !(lan.chunk > 0) || lan.chunks !== Math.max(1, Math.ceil(lan.size / lan.chunk))) throw new Error('电脑发来的文件信息不对')
      const name = String(lan.name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 180) || 'file'
      upd(x, { name, size: lan.size, state: '找电脑…' }); const tp = await transport(lan, pc, x), key = Buffer.from(lan.key, 'hex'), C = lan.chunk
      upd(x, { route: tp.route })
      fs.mkdirSync(IN, { recursive: true })
      const part = path.join(IN, '.' + lan.sha256.slice(0, 16) + '.part'), mark = part + '.json'
      let got = new Set(); try { const j = JSON.parse(fs.readFileSync(mark, 'utf8')); if (j.sha256 === lan.sha256) got = new Set(j.got) } catch {}
      if (!fs.existsSync(part)) { fs.writeFileSync(part, ''); got = new Set() }
      fs.truncateSync(part, lan.size)
      const todo = []; for (let i = 0; i < lan.chunks; i++) if (!got.has(i)) todo.push(i)
      x.done = got.size * C; const t0 = Date.now(), d0 = x.done; upd(x, { state: '在下 · ' + ROUTE_ZH[tp.route] })
      const fd = fs.openSync(part, 'r+'); let saved = Date.now()
      try {
        await pool(3, todo, async (i) => {
          let plain
          for (let a = 0; ; a++) { try { plain = open(key, i, await tp.get(i)); break } catch (e) { if (a >= 4) throw e; await new Promise((r) => setTimeout(r, 800 * (a + 1))) } }
          fs.writeSync(fd, plain, 0, plain.length, i * C); got.add(i)
          x.done = Math.min(lan.size, x.done + plain.length); x.speed = Math.round((x.done - d0) / Math.max(0.5, (Date.now() - t0) / 1000)); changed()
          if (Date.now() - saved > 2000) { saved = Date.now(); fs.writeFileSync(mark, JSON.stringify({ sha256: lan.sha256, got: [...got] })) }
        })
      } finally { fs.closeSync(fd); tp.close(); fs.writeFileSync(mark, JSON.stringify({ sha256: lan.sha256, got: [...got] })) }
      upd(x, { state: '核对中' })
      if ((await fileSha(part)) !== lan.sha256) { fs.rmSync(part, { force: true }); fs.rmSync(mark, { force: true }); throw new Error('下载的文件校验不对，再拿一次') }
      let dst = path.join(IN, name), k = 1; const ext = path.extname(name), base0 = name.slice(0, name.length - ext.length)
      while (fs.existsSync(dst)) dst = path.join(IN, base0 + ' (' + k++ + ')' + ext)
      fs.renameSync(part, dst); fs.rmSync(mark, { force: true })
      upd(x, { state: '已存到手机', path: path.relative(workspace, dst).split(path.sep).join('/'), done: lan.size }); log('直连从电脑拿到：' + name)
  }
  /** 电脑主动发来的文件：认得的电脑才收；要不要马上拿由 askPush 决定（用流量时大文件先问） */
  const pushes = new Map() // id → { m, pc, x }
  async function onPush(from, m) {
    if (!acceptPush) return
    const pc = pcOf(from); if (!pc) { log('不认得的设备发来文件，没收', String(from).slice(0, 8)); return }
    const id = String(m.id ?? ''); if (!/^[0-9a-f]{8,32}$/.test(id) || pushes.has(id)) return
    const name = String(m.name ?? 'file').slice(0, 180)
    const x = { id: 'p' + id, dir: 'down', push: true, name, size: Number(m.size) || 0, done: 0, state: '电脑发来的', pc: pc.name, at: Date.now() }
    pushes.set(id, { m, pc, x }); list.unshift(x); list.splice(20); changed()
    let ok = true; try { ok = await askPush({ name, size: x.size, pc: pc.name, id: x.id }) } catch {}
    if (ok) return runPush(id)
    upd(x, { pending: true, state: '等你点“收下”' })
  }
  async function runPush(id) {
    const p = pushes.get(id); if (!p || p.running) return; p.running = true; p.x.pending = false
    try { await pull(p.m, p.pc, p.x); onReceived(view(p.x)) } catch (e) { upd(p.x, { state: '没传成', error: e.message }); log('电脑发来的文件没收成：', e.message) } finally { p.running = false }
  }
  /** 用户点了“收下”/“不要了”（viewId 是 list 里的 id，'p' 开头） */
  function answerPush(viewId, yes) {
    const id = String(viewId).replace(/^p/, ''), p = pushes.get(id); if (!p) throw new Error('找不到这个文件')
    if (yes) { runPush(id); return view(p.x) }
    pushes.delete(id); const i = list.indexOf(p.x); if (i >= 0) list.splice(i, 1); changed(); return null
  }
  return { onMessage, upload, download, answerPush, list: () => list.map(view) }
}
