// 存储：算各部分占多少空间、清缓存、回收站、扫垃圾文件；聊天记录和身份的加密备份（导出 / 导入恢复）
// 回收站：工作目录里的 .trash/，删掉的东西先放这里 7 天，能找回；助理整理工作目录也只能把扫出来的垃圾挪进回收站，不能直接删
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const exists = (p) => { try { fs.accessSync(p); return true } catch { return false } }
/** 一个目录（或文件）总共多大、多少个文件 */
export function sizeOf(p, skip = () => false) {
  let bytes = 0, files = 0
  const walk = (q) => { let st; try { st = fs.lstatSync(q) } catch { return } if (st.isSymbolicLink()) return
    if (st.isDirectory()) { let es = []; try { es = fs.readdirSync(q) } catch {} for (const e of es) { const c = path.join(q, e); if (!skip(c)) walk(c) } } else { bytes += st.size; files++ } }
  walk(p); return { bytes, files }
}

export function createStorage({ APP, WS, HOME, log = () => {} }) {
  const TRASH = path.join(WS, '.trash'), CACHE = path.join(WS, '.cache'), BK = path.join(WS, '备份')
  const inWS = (p) => { const a = path.resolve(WS, String(p ?? '')); return a !== WS && a.startsWith(WS + path.sep) ? a : null }
  const rel = (a) => path.relative(WS, a).split(path.sep).join('/')
  // 回收站里放 7 天
  function purgeTrash() { if (!exists(TRASH)) return; for (const e of fs.readdirSync(TRASH)) { const p = path.join(TRASH, e); try { if (Date.now() - fs.statSync(p).mtimeMs > 7 * 864e5) fs.rmSync(p, { recursive: true, force: true }) } catch {} } }
  purgeTrash()

  /** 设置 › 存储：分几块算大小 */
  function overview() {
    const J = (n) => path.join(APP, n)
    const chatFiles = fs.readdirSync(APP).filter((f) => /^(history.*|social|groups|chats)\b/.test(f)).map(J)
    const sum = (ps) => ps.reduce((s, p) => { const x = sizeOf(p); return { bytes: s.bytes + x.bytes, files: s.files + x.files } }, { bytes: 0, files: 0 })
    const wsSkip = (c) => c === TRASH || c === CACHE || c === BK
    const groups = [
      { key: 'chats', label: '聊天记录', icon: 'message-circle', ...sum(chatFiles) },
      { key: 'media', label: '聊天里的图片和文件', icon: 'image', ...sum([J('media'), J('artifacts')].filter(exists)) },
      { key: 'workspace', label: '工作目录（成果、笔记、收到的文件）', icon: 'folder', ...sizeOf(WS, wsSkip) },
      { key: 'apps', label: '小应用和它们的数据', icon: 'layout-grid', ...sum([J('apps'), J('appdata')].filter(exists)) },
      { key: 'assistant', label: '助理的记忆和会话', icon: 'brain', ...sum([...['memory.json', 'episodes.json', 'commits.json', 'diary.json', 'chars'].map(J).filter(exists), ...(HOME && exists(HOME) ? [HOME] : [])]) },
      { key: 'backup', label: '备份文件', icon: 'archive', ...sizeOf(BK) },
      { key: 'cache', label: '缓存（朗读的声音等，可以随时清）', icon: 'refresh-cw', ...sizeOf(CACHE) },
      { key: 'trash', label: '回收站（放 7 天后自动清掉）', icon: 'circle-x', ...sizeOf(TRASH) },
    ]
    const apps = exists(J('apps')) ? fs.readdirSync(J('apps')).filter((id) => { try { return fs.statSync(path.join(J('apps'), id)).isDirectory() } catch { return false } }).map((id) => { let title = id; try { title = JSON.parse(fs.readFileSync(path.join(J('apps'), id, 'app.json'), 'utf8')).title || id } catch {} const d = sizeOf(path.join(J('appdata'), id + '.json')).bytes + sizeOf(path.join(J('appdata'), id + '.card.json')).bytes; return { id, title, bytes: sizeOf(path.join(J('apps'), id)).bytes + d, dataBytes: d } }) : []
    return { groups, apps: apps.sort((a, b) => b.bytes - a.bytes), total: groups.reduce((s, g) => s + g.bytes, 0) }
  }
  function clearCache() { const n = sizeOf(CACHE).bytes; fs.rmSync(CACHE, { recursive: true, force: true }); return { freed: n } }
  function clearAppData(id) { if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(String(id))) throw new Error('没有这个小应用'); let n = 0; for (const f of [id + '.json', id + '.card.json']) { const p = path.join(APP, 'appdata', f); n += sizeOf(p).bytes; fs.rmSync(p, { force: true }) } return { freed: n } }

  // ── 回收站
  /** 把工作目录里的东西挪进回收站（保留原来的相对路径，方便放回去） */
  function toTrash(paths) {
    const moved = []
    for (const p of paths) { const a = inWS(p); if (!a || a.startsWith(TRASH + path.sep) || !exists(a)) continue
      const stamp = Date.now().toString(36), dst = path.join(TRASH, stamp + '__' + rel(a).replace(/\//g, '__'))
      fs.mkdirSync(TRASH, { recursive: true }); fs.renameSync(a, dst); moved.push(rel(a)) }
    return { moved }
  }
  function trashList() { if (!exists(TRASH)) return []; return fs.readdirSync(TRASH).map((n) => { const p = path.join(TRASH, n), st = fs.statSync(p), m = /^([0-9a-z]+)__(.*)$/.exec(n); return { id: n, path: m ? m[2].replace(/__/g, '/') : n, at: st.mtimeMs, bytes: sizeOf(p).bytes, dir: st.isDirectory() } }).sort((a, b) => b.at - a.at) }
  function restore(id) { const src = path.join(TRASH, path.basename(String(id))); if (!exists(src)) throw new Error('回收站里没有这个'); const m = /^[0-9a-z]+__(.*)$/.exec(path.basename(src)); let dst = inWS(m ? m[1].replace(/__/g, '/') : path.basename(src)); if (!dst) throw new Error('放不回去'); if (exists(dst)) dst = dst.replace(/(\.[^./]+)?$/, ' (找回)$1'); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.renameSync(src, dst); return { path: rel(dst) } }
  function emptyTrash() { const n = sizeOf(TRASH).bytes; fs.rmSync(TRASH, { recursive: true, force: true }); return { freed: n } }

  // ── 扫垃圾：只看工作目录；只认明显没用的（临时文件、空文件、空文件夹、编译缓存、一模一样的重复文件）
  //    扫出来的清单记在内存里，挪进回收站时只认清单里的（助理不能借这个删别的东西）
  let lastScan = new Set()
  function scanJunk() {
    const out = [], bySig = new Map()
    const JUNK = /(\.(tmp|temp|bak|swp|pyc|log)$|^~\$|^\.~|^\.DS_Store$|^Thumbs\.db$|^desktop\.ini$)/i, JUNKDIR = /^(__pycache__|\.pytest_cache|\.ipynb_checkpoints)$/
    const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }) } catch { return 0 } let kept = 0
      for (const e of es) { const p = path.join(d, e.name); if (p === TRASH || p === BK || p === CACHE) { kept++; continue }
        if (e.isDirectory()) { if (JUNKDIR.test(e.name)) { out.push({ path: rel(p), why: '编译 / 运行时留下的缓存文件夹', bytes: sizeOf(p).bytes }); continue } const k = walk(p); if (!k) out.push({ path: rel(p), why: '空文件夹', bytes: 0 }); else kept++; continue }
        let st; try { st = fs.statSync(p) } catch { continue }
        if (JUNK.test(e.name)) { out.push({ path: rel(p), why: '临时文件 / 备份残留', bytes: st.size }); continue }
        if (st.size === 0) { out.push({ path: rel(p), why: '空文件', bytes: 0 }); continue }
        if (st.size > 4096) { const sig = st.size + ':' + crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex'); const prev = bySig.get(sig); if (prev) { const [old, keep] = prev.mtime < st.mtimeMs ? [prev, { p, mtime: st.mtimeMs }] : [{ p, mtime: st.mtimeMs }, prev]; out.push({ path: rel(old.p), why: '和「' + rel(keep.p) + '」一模一样', bytes: st.size }); bySig.set(sig, keep) } else bySig.set(sig, { p, mtime: st.mtimeMs }) }
        kept++ }
      return kept }
    walk(WS)
    lastScan = new Set(out.map((x) => x.path))
    return { items: out, bytes: out.reduce((s, x) => s + x.bytes, 0) }
  }
  /** 把扫出来的垃圾挪进回收站：只认上一次扫描清单里的 */
  function trashJunk(paths) { const ok = (paths ?? []).filter((p) => lastScan.has(p)); const r = toTrash(ok); for (const p of r.moved) lastScan.delete(p); return { ...r, refused: (paths ?? []).filter((p) => !ok.includes(p)) } }

  // ── 加密备份：聊天记录、好友和群、助理的记忆和角色、小应用、设置、身份（可选：工作目录的文件、模型密钥）
  //    文件格式：YUSHOBK1 一行 + 头（JSON 一行：kdf 参数、盐、iv）+ AES-256-GCM 密文 + 16 字节校验。密文里是一条条 [名字长度][名字][大小][内容]
  const MAGIC = 'YUSHOBK1\n'
  const key = (password, salt) => crypto.scryptSync(String(password), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
  function exportBackup({ password, files = false, keys = false }) {
    if (String(password ?? '').length < 8) throw new Error('备份密码至少 8 位')
    fs.mkdirSync(BK, { recursive: true })
    const d = new Date(), stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0')
    const out = path.join(BK, '鱼Sho-备份-' + stamp + '.yusho'), salt = crypto.randomBytes(16), iv = crypto.randomBytes(12)
    const c = crypto.createCipheriv('aes-256-gcm', key(password, salt), iv), fd = fs.openSync(out + '.part', 'w')
    fs.writeSync(fd, MAGIC + JSON.stringify({ v: 1, kdf: 'scrypt', N: 1 << 15, salt: salt.toString('hex'), iv: iv.toString('hex'), at: Date.now(), files, keys }) + '\n')
    const put = (buf) => { const x = c.update(buf); if (x.length) fs.writeSync(fd, x) }
    let n = 0, bytes = 0
    const add = (abs, name) => { const nb = Buffer.from(name, 'utf8'), st = fs.statSync(abs), hd = Buffer.alloc(4 + nb.length + 8); hd.writeUInt32BE(nb.length, 0); nb.copy(hd, 4); hd.writeBigUInt64BE(BigInt(st.size), 4 + nb.length); put(hd)
      const f = fs.openSync(abs, 'r'), b = Buffer.alloc(1 << 20); let r; while ((r = fs.readSync(f, b, 0, b.length)) > 0) put(r === b.length ? b : b.subarray(0, r)); fs.closeSync(f); n++; bytes += st.size }
    const walk = (dir, prefix, skip) => { let es = []; try { es = fs.readdirSync(dir, { withFileTypes: true }) } catch { return } for (const e of es) { const p = path.join(dir, e.name), nm = prefix + e.name; if (skip(p, e.name)) continue; if (e.isDirectory()) walk(p, nm + '/', skip); else if (e.isFile()) add(p, nm) } }
    walk(APP, 'data/', (p, nm) => nm.startsWith('.restore') || (p === WS && !files) || p === TRASH || p === CACHE || p === BK || (!keys && /credentials\.ya?ml$/.test(nm)))
    if (HOME && exists(HOME)) walk(HOME, 'dsh-home/', (p, nm) => /^(logs?|cache|tmp)$/i.test(nm))
    const end = Buffer.alloc(4); put(end)
    const fin = c.final(); if (fin.length) fs.writeSync(fd, fin); fs.writeSync(fd, c.getAuthTag()); fs.closeSync(fd); fs.renameSync(out + '.part', out)
    log('导出了备份', n, '个文件'); return { path: rel(out), files: n, bytes: fs.statSync(out).size }
  }
  /** 导入：先解到 .restore-pending/ 并核对校验，全部对了才算数；下次内核启动时换进去（运行中的文件不能直接覆盖） */
  function importBackup({ path: p, password }) {
    const a = inWS(p); if (!a || !exists(a)) throw new Error('找不到备份文件')
    const fd = fs.openSync(a, 'r'), size = fs.fstatSync(fd).size, head = Buffer.alloc(Math.min(4096, size)); fs.readSync(fd, head, 0, head.length, 0)
    if (head.subarray(0, MAGIC.length).toString() !== MAGIC) { fs.closeSync(fd); throw new Error('这不是鱼Sho 的备份文件') }
    const nl = head.indexOf(10, MAGIC.length), h = JSON.parse(head.subarray(MAGIC.length, nl).toString()), start = nl + 1
    const tag = Buffer.alloc(16); fs.readSync(fd, tag, 0, 16, size - 16)
    const dc = crypto.createDecipheriv('aes-256-gcm', key(password, Buffer.from(h.salt, 'hex')), Buffer.from(h.iv, 'hex')); dc.setAuthTag(tag)
    const PEND = path.join(APP, '.restore-pending'); fs.rmSync(PEND, { recursive: true, force: true }); fs.mkdirSync(PEND, { recursive: true })
    let pend = Buffer.alloc(0), cur = null, n = 0
    const feed = (x) => { pend = pend.length ? Buffer.concat([pend, x]) : x
      for (;;) {
        if (cur) { const take = Math.min(cur.left, pend.length); if (take) { fs.writeSync(cur.fd, pend.subarray(0, take)); cur.left -= take; pend = pend.subarray(take) } if (cur.left > 0) return; fs.closeSync(cur.fd); cur = null; n++ }
        if (pend.length < 4) return; const ln = pend.readUInt32BE(0); if (ln === 0) { pend = Buffer.alloc(0); return } if (pend.length < 4 + ln + 8) return
        const name = pend.subarray(4, 4 + ln).toString('utf8'), sz = Number(pend.readBigUInt64BE(4 + ln)); pend = pend.subarray(4 + ln + 8)
        if (!/^(data|dsh-home)\/[^\0]+$/.test(name) || name.split('/').includes('..')) throw new Error('备份文件内容不对')
        const dst = path.join(PEND, name); fs.mkdirSync(path.dirname(dst), { recursive: true }); cur = { fd: fs.openSync(dst, 'w'), left: sz }
      } }
    try {
      const b = Buffer.alloc(1 << 20); let pos = start
      while (pos < size - 16) { const r = fs.readSync(fd, b, 0, Math.min(b.length, size - 16 - pos), pos); pos += r; feed(dc.update(b.subarray(0, r))) }
      feed(dc.final())
    } catch (e) { fs.rmSync(PEND, { recursive: true, force: true }); throw new Error(/auth|unsupported state/i.test(e?.message) ? '密码不对，或者备份文件坏了' : e.message) }
    finally { fs.closeSync(fd); if (cur) try { fs.closeSync(cur.fd) } catch {} }
    log('备份解好了，重启后换进去：', n, '个文件'); return { files: n, at: h.at, restart: true }
  }
  return { overview, clearCache, clearAppData, toTrash, trashList, restore, emptyTrash, scanJunk, trashJunk, exportBackup, importBackup, TRASH }
}

/** 内核启动最先做：上次导入的备份解好了，换进去（App 目录、DSH 会话目录） */
export function applyPendingRestore(APP, HOME, log = () => {}) {
  const PEND = path.join(APP, '.restore-pending'); if (!exists(PEND)) return
  try {
    const old = path.join(APP, '.restore-old-' + Date.now()); fs.mkdirSync(old, { recursive: true })
    const swap = (src, dst) => { if (!exists(src)) return; for (const e of fs.readdirSync(src)) { const s = path.join(src, e), d = path.join(dst, e); if (exists(d)) fs.renameSync(d, path.join(old, path.basename(dst) + '__' + e)); fs.renameSync(s, d) } }
    swap(path.join(PEND, 'data'), APP)
    if (HOME) { fs.mkdirSync(HOME, { recursive: true }); swap(path.join(PEND, 'dsh-home'), HOME) }
    fs.rmSync(PEND, { recursive: true, force: true }); fs.rmSync(old, { recursive: true, force: true })
    log('从备份恢复好了')
  } catch (e) { log('从备份恢复失败：', e?.message) }
}
