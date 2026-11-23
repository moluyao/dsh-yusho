// 生成鱼Sho 技能清单（放在 https://yusho.chat/skills/）：手机上不用翻墙也能装技能。
// 用法（在能上 GitHub 的电脑上）：node deploy/skills-catalog/build.mjs → 输出到 deploy/skills-catalog/out/，再上传到服务器 /www/wwwroot/yusho.chat/skills/
// 清单格式（index.json）：{ version, updatedAt, skills: [{ id, name, description, title, category, source, license, files: [{ path, sha256, size }] }] }
// 文件按内容哈希存成 blobs/<sha256>（宝塔会拦 LICENSE、README.md 这类文件名；按哈希存还能让手机下载后逐个核对）
// 只收纯文字技能（说明、参考资料、图片），许可证允许再分发的才收
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(here, 'out')
const TEXT_OK = /\.(md|txt|json|ya?ml|csv|tsv|png|jpe?g|webp|gif|svg)$/i

// 收录的技能：GitHub 上的（带许可证）+ 我们自己写的（own/，随鱼Sho 项目的许可证）
const GITHUB = [
  { repo: 'anthropics/skills', ref: 'main', dir: 'skills/brand-guidelines', title: '品牌规范', category: '设计', license: 'Apache-2.0' },
  { repo: 'anthropics/skills', ref: 'main', dir: 'skills/frontend-design', title: '网页设计', category: '设计', license: 'Apache-2.0' },
  { repo: 'anthropics/skills', ref: 'main', dir: 'skills/internal-comms', title: '内部沟通文案', category: '工作', license: 'Apache-2.0' },
  { repo: 'anthropics/skills', ref: 'main', dir: 'skills/theme-factory', title: '配色主题', category: '设计', license: 'Apache-2.0' },
]
const OWN = [
  { dir: 'weekly-report', title: '写日报周报', category: '工作' },
  { dir: 'trip-planner', title: '旅行计划', category: '生活' },
  { dir: 'meeting-notes', title: '会议纪要', category: '工作' },
  { dir: 'connect-yusho', title: '连上鱼Sho（电脑）', category: '鱼Sho' },
]

const fm = (md) => { const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md); const o = {}; if (m) for (const l of m[1].split(/\r?\n/)) { const k = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(l); if (k) o[k[1]] = k[2].replace(/^["']|["']$/g, '').trim() } return o }
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex')
async function get(url, json) { const r = await fetch(url, { headers: { 'user-agent': 'yusho-skills-catalog', accept: json ? 'application/vnd.github+json' : '*/*' } }); if (!r.ok) throw new Error(r.status + ' ' + url); return json ? r.json() : Buffer.from(await r.arrayBuffer()) }

fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(path.join(OUT, 'blobs'), { recursive: true })
const skills = []
async function add(files, meta) {
  const md = files.find((f) => f.path === 'SKILL.md'); if (!md) throw new Error('没有 SKILL.md：' + meta.title)
  const f = fm(md.b.toString('utf8'))
  for (const x of files) fs.writeFileSync(path.join(OUT, 'blobs', x.sha256), x.b)
  skills.push({ id: f.name, name: f.name, description: f.description, title: meta.title, category: meta.category, source: meta.source, license: meta.license, files: files.map(({ path, sha256, size }) => ({ path, sha256, size })) })
  console.log('收录', f.name, files.length, '个文件')
}
for (const g of GITHUB) {
  const tree = await get(`https://api.github.com/repos/${g.repo}/git/trees/${g.ref}?recursive=1`, true)
  const items = tree.tree.filter((t) => t.type === 'blob' && t.path.startsWith(g.dir + '/') && TEXT_OK.test(t.path))
  const files = []
  for (const it of items) { const b = await get(`https://raw.githubusercontent.com/${g.repo}/${g.ref}/${it.path}`); files.push({ path: it.path.slice(g.dir.length + 1), b, sha256: sha(b), size: b.length }) }
  await add(files, { ...g, source: `https://github.com/${g.repo}/tree/${g.ref}/${g.dir}` })
}
for (const o of OWN) {
  const d = path.join(here, 'own', o.dir), files = []
  for (const p of fs.readdirSync(d, { recursive: true })) { const full = path.join(d, p); if (fs.statSync(full).isFile() && TEXT_OK.test(p)) { const b = fs.readFileSync(full); files.push({ path: String(p).split(path.sep).join('/'), b, sha256: sha(b), size: b.length }) } }
  await add(files, { ...o, source: 'https://yusho.chat', license: '鱼Sho 项目自写' })
}
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ version: 1, updatedAt: Date.now(), skills }, null, 1))
console.log('清单写好了：', skills.length, '个技能 →', OUT)
