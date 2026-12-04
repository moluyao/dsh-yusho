// 技能管理（任务页的“技能”块）：列出、查看、启用 / 停用、删除、从链接安装。
// 技能就是 DSH 的格式：<名字>/SKILL.md（开头写 name、description），放进技能目录 DSH 就自动认（不用重启）。
//   随 App 带的：内核目录里的 skills/（只读，升级跟着换）
//   用户装的：DSH 家目录 skills/（升级不丢）；停用的挪到 skills-off/（DSH 不看那里）
// 手机上只装纯文字技能（说明、参考资料、图片、清单）。带脚本的技能手机上跑不了，拒装并说明。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const TEXT_OK = /\.(md|txt|json|ya?ml|csv|tsv|png|jpe?g|webp|gif|svg)$/i
const SCRIPT = /\.(sh|bash|py|js|mjs|cjs|ts|ps1|bat|cmd|exe|rb|pl|go|rs|java|lua|php)$/i
const MAX_FILES = 60, MAX_FILE = 2 * 1024 * 1024, MAX_TOTAL = 6 * 1024 * 1024

function frontmatter(md) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md); if (!m) return {}
  const o = {}; for (const l of m[1].split(/\r?\n/)) { const k = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(l); if (k) o[k[1]] = k[2].replace(/^["']|["']$/g, '').trim() }
  return o
}
const walk = (d, base = d) => { const out = []; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) out.push(...walk(p, base)); else out.push(path.relative(base, p).split(path.sep).join('/')) } return out }

export function createSkills({ bundled, home, log = () => {} }) {
  bundled = path.resolve(bundled); home = path.resolve(home)
  const USER = path.join(home, 'skills'), OFF = path.join(home, 'skills-off')
  const okName = (n) => /^[a-z0-9][a-z0-9-]{0,63}$/.test(String(n ?? ''))

  function read(dir, kind, enabled) {
    const f = path.join(dir, 'SKILL.md'); if (!fs.existsSync(f)) return null
    const md = fs.readFileSync(f, 'utf8'), fm = frontmatter(md)
    let source = null; try { source = JSON.parse(fs.readFileSync(path.join(dir, '.yusho-source.json'), 'utf8')) } catch {}
    let stickers = null; try { const s = JSON.parse(fs.readFileSync(path.join(dir, 'stickers.json'), 'utf8')); stickers = { pack: s.pack, title: s.title, count: (s.items ?? []).length } } catch {}
    return { id: path.basename(dir), name: fm.name || path.basename(dir), description: fm.description || '', kind, enabled, source: source && { url: source.url, installedAt: source.installedAt }, stickers }
  }
  function list() {
    const out = []
    const scan = (root, kind, enabled) => { if (!fs.existsSync(root)) return; for (const e of fs.readdirSync(root, { withFileTypes: true })) if (e.isDirectory()) { const s = read(path.join(root, e.name), kind, enabled); if (s) out.push(s) } }
    scan(bundled, 'bundled', true); scan(USER, 'user', true); scan(OFF, 'user', false)
    return out.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'bundled' ? -1 : 1))
  }
  const dirOf = (id) => { if (!okName(id)) return null; for (const [root, kind, on] of [[bundled, 'bundled', true], [USER, 'user', true], [OFF, 'user', false]]) { const d = path.join(root, id); if (fs.existsSync(path.join(d, 'SKILL.md'))) return { d, kind, on } } return null }
  function get(id) {
    const x = dirOf(id); if (!x) throw new Error('没有这个技能')
    return { ...read(x.d, x.kind, x.on), skillMd: fs.readFileSync(path.join(x.d, 'SKILL.md'), 'utf8').slice(0, 100_000), files: walk(x.d).filter((f) => !f.startsWith('.')).slice(0, 200) }
  }
  function toggle(id, on) {
    const x = dirOf(id); if (!x) throw new Error('没有这个技能')
    if (x.kind === 'bundled') throw new Error('随 App 带的技能不能停用')
    if (x.on === !!on) return list()
    const to = path.join(on ? USER : OFF, id); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.rmSync(to, { recursive: true, force: true }); fs.renameSync(x.d, to)
    return list()
  }
  function remove(id) {
    const x = dirOf(id); if (!x) throw new Error('没有这个技能')
    if (x.kind === 'bundled') throw new Error('随 App 带的技能不能删')
    fs.rmSync(x.d, { recursive: true, force: true }); return list()
  }

  // 从链接装：GitHub 上技能所在的文件夹（https://github.com/作者/仓库/tree/分支/路径），或者一个 SKILL.md 的直接链接
  async function get_(url, asJson) {
    let r; try { r = await fetch(url, { headers: { 'user-agent': 'yusho-app', accept: asJson ? 'application/vnd.github+json' : '*/*' }, signal: AbortSignal.timeout(20_000) }) } catch (e) { const host = new URL(url).hostname; throw new Error('连不上 ' + host + '（' + (e.cause?.code || e.message) + '）' + (/github/.test(host) ? '。国内连 GitHub 常常不稳，可以先从上面的“技能清单”里装' : '')) }
    if (!r.ok) throw new Error((r.status === 404 ? '找不到：' : '下载失败（HTTP ' + r.status + '）：') + url)
    return asJson ? r.json() : Buffer.from(await r.arrayBuffer())
  }
  async function fetchFiles(url) {
    const u = new URL(url)
    if (u.hostname === 'github.com') {
      const [owner, repo, kind, ref, ...rest] = u.pathname.split('/').filter(Boolean)
      if (!owner || !repo) throw new Error('GitHub 链接要指到仓库或里面的文件夹')
      const sub = kind === 'tree' || kind === 'blob' ? rest.join('/').replace(/\/?SKILL\.md$/i, '') : ''
      const q = (p) => `https://api.github.com/repos/${owner}/${repo}/contents/${p}${kind === 'tree' || kind === 'blob' ? '?ref=' + encodeURIComponent(ref) : ''}`
      const files = []
      const rec = async (p, rel) => {
        const items = await get_(q(p), true); if (!Array.isArray(items)) throw new Error('这个链接不是文件夹')
        for (const it of items) {
          if (files.length > MAX_FILES) throw new Error('文件太多（超过 ' + MAX_FILES + ' 个），不像是一个技能')
          const r2 = rel ? rel + '/' + it.name : it.name
          if (it.type === 'dir') await rec(it.path, r2)
          else if (it.type === 'file') files.push({ rel: r2, url: it.download_url, size: it.size })
        }
      }
      await rec(sub, '')
      if (!files.some((f) => f.rel === 'SKILL.md')) {
        const cands = [...new Set(files.filter((f) => /(^|\/)SKILL\.md$/.test(f.rel)).map((f) => f.rel.replace(/\/?SKILL\.md$/, '')))].slice(0, 8)
        throw new Error(cands.length ? '这个链接里有好几个技能，请打开其中一个文件夹再复制链接：' + cands.join('、') : '这个文件夹里没有 SKILL.md，不是技能')
      }
      return files
    }
    if (/\.md($|\?)/i.test(u.pathname)) return [{ rel: 'SKILL.md', url, size: 0 }]
    throw new Error('只认 GitHub 上的技能文件夹链接，或者 SKILL.md 的直接链接')
  }
  async function install(url) {
    const files = await fetchFiles(String(url ?? '').trim())
    const scripts = files.filter((f) => SCRIPT.test(f.rel) || /(^|\/)scripts\//.test(f.rel))
    if (scripts.length) throw new Error('这个技能带脚本（' + scripts.slice(0, 3).map((f) => f.rel).join('、') + '），手机上跑不了。请在电脑上的 DSH 里装')
    const skip = files.filter((f) => !TEXT_OK.test(f.rel) && !/(^|\/)(LICENSE|README)/i.test(f.rel))
    const keep = files.filter((f) => !skip.includes(f))
    let total = 0; const got = []
    for (const f of keep) {
      const b = await get_(f.url); if (b.length > MAX_FILE) throw new Error(f.rel + ' 太大（超过 2 MB）')
      total += b.length; if (total > MAX_TOTAL) throw new Error('技能太大（超过 6 MB）')
      got.push({ rel: f.rel, b })
    }
    const md = got.find((f) => f.rel === 'SKILL.md')?.b.toString('utf8') ?? ''
    const fm = frontmatter(md)
    if (!fm.name || !fm.description) throw new Error('SKILL.md 开头要写 name 和 description，这个不是规范的技能')
    const id = String(fm.name).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64)
    if (!okName(id)) throw new Error('技能名不合规：' + fm.name)
    if (fs.existsSync(path.join(bundled, id))) throw new Error('和随 App 带的技能重名：' + id)
    const to = path.join(USER, id), tmp = to + '.installing'
    fs.rmSync(tmp, { recursive: true, force: true })
    for (const f of got) { const p = path.join(tmp, ...f.rel.split('/')); if (!p.startsWith(tmp + path.sep)) throw new Error('文件路径不对：' + f.rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, f.b) }
    // 记下来源和每个文件的哈希：以后更新、核对有没有被换过包
    fs.writeFileSync(path.join(tmp, '.yusho-source.json'), JSON.stringify({ url, installedAt: Date.now(), files: got.map((f) => ({ path: f.rel, sha256: crypto.createHash('sha256').update(f.b).digest('hex') })) }, null, 1))
    fs.rmSync(path.join(OFF, id), { recursive: true, force: true }); fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(USER, { recursive: true }); fs.renameSync(tmp, to)
    log('装好了技能 ' + id + '（' + got.length + ' 个文件）')
    return { id, name: fm.name, skipped: skip.map((f) => f.rel) }
  }

  // ── 鱼Sho 技能清单（https://yusho.chat/skills/）：国内直接能连，不用翻墙。文件按哈希存，下载后逐个核对
  const CATALOG = process.env.SHOAL_SKILLS_CATALOG || 'https://yusho.chat/skills/'
  // 两份清单：精选（我们写的、官方的）和社区（我们从别处挑来、审过、镜像到自己服务器的）。格式一样，地址不同
  const base = (src) => (src === 'community' ? CATALOG + 'community/' : CATALOG)
  const cats = {}
  async function catalog(force, src = 'featured') {
    const c0 = cats[src]; if (!force && c0 && Date.now() - c0.at < 10 * 60_000) return c0.data
    const j = await get_(base(src) + 'index.json', true)
    const mine = new Map(list().map((x) => [x.id, x]))
    const catCache = { updatedAt: j.updatedAt, skills: (j.skills ?? []).map((x) => ({ id: x.id, name: x.name, title: x.title, description: x.description, category: x.category, license: x.license, source: x.source, size: (x.files ?? []).reduce((a, b) => a + (b.size || 0), 0), installed: mine.has(x.id) ? (mine.get(x.id).enabled ? 'on' : 'off') : null, files: x.files })) }
    cats[src] = { at: Date.now(), data: catCache }; return catCache
  }
  async function installFromCatalog(id, src = 'featured') {
    const c = await catalog(false, src); const x = c.skills.find((k) => k.id === id); if (!x) throw new Error('清单里没有这个技能')
    if (!okName(id)) throw new Error('技能名不合规')
    if (fs.existsSync(path.join(bundled, id))) throw new Error('和随 App 带的技能重名')
    const to = path.join(USER, id), tmp = to + '.installing'; fs.rmSync(tmp, { recursive: true, force: true })
    for (const file of x.files) {
      if (SCRIPT.test(file.path) || !TEXT_OK.test(file.path)) continue
      const b = await get_(base(src) + 'blobs/' + file.sha256)
      if (crypto.createHash('sha256').update(b).digest('hex') !== file.sha256) throw new Error('下载的文件对不上（' + file.path + '），已停止安装')
      const p = path.join(tmp, ...file.path.split('/')); if (!p.startsWith(tmp + path.sep)) throw new Error('文件路径不对：' + file.path)
      fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b)
    }
    if (!fs.existsSync(path.join(tmp, 'SKILL.md'))) throw new Error('这个技能缺 SKILL.md')
    fs.writeFileSync(path.join(tmp, '.yusho-source.json'), JSON.stringify({ url: x.source, catalog: base(src), tier: src, installedAt: Date.now(), files: x.files }, null, 1))
    fs.rmSync(path.join(OFF, id), { recursive: true, force: true }); fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(USER, { recursive: true }); fs.renameSync(tmp, to)
    for (const k2 of Object.keys(cats)) delete cats[k2]; log('从鱼Sho 清单装好了技能 ' + id + '（' + src + '）')
    return { id, name: x.title || x.name }
  }

  // 贴纸：所有启用的、带 stickers.json 的技能。[贴纸:名字] 或 [贴纸:包/名字]
  function stickerFile(pack, name) {
    for (const s of list().filter((x) => x.enabled && x.stickers)) {
      if (pack && s.stickers.pack !== pack) continue
      const d = dirOf(s.id).d, man = JSON.parse(fs.readFileSync(path.join(d, 'stickers.json'), 'utf8'))
      const it = (man.items ?? []).find((i) => i.name === name); if (!it) continue
      const p = path.resolve(d, it.file); if (p.startsWith(d + path.sep) && fs.existsSync(p)) return p
    }
    return null
  }

  /** 所有启用的贴纸包（给聊天里的贴纸面板用） */
  function stickerPacks() { return list().filter((x) => x.enabled && x.stickers).map((x) => { const man = JSON.parse(fs.readFileSync(path.join(dirOf(x.id).d, 'stickers.json'), 'utf8')); return { pack: man.pack, title: man.title, items: (man.items ?? []).map((i) => ({ name: i.name })) } }) }
  /** 用一段说明建一个自己的技能：id 用英文小写和横线；同名的加个数字 */
  function create({ title, description, body }) {
    const base = 'mine-' + (Date.now().toString(36)), id = okName(base) ? base : 'mine-skill'
    const name = String(title ?? '').replace(/[\r\n]/g, ' ').trim().slice(0, 60) || '拿来的做法'
    const desc = String(description ?? '').replace(/[\r\n]/g, ' ').trim().slice(0, 300) || name
    const to = path.join(USER, id); fs.mkdirSync(to, { recursive: true })
    fs.writeFileSync(path.join(to, 'SKILL.md'), '---\nname: ' + id + '\ndescription: ' + JSON.stringify(name + '：' + desc) + '\n---\n\n# ' + name + '\n\n' + String(body ?? '').slice(0, 20000) + '\n')
    fs.writeFileSync(path.join(to, '.yusho-source.json'), JSON.stringify({ url: 'moment', installedAt: Date.now() }))
    return { id, list: list() }
  }
  return { create, list, get, toggle, remove, install, stickerFile, catalog, installFromCatalog, stickerPacks }
}
