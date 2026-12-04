// 自定义皮肤：助理按用户的描述（或参考图）生成一组外观变量，存成 skins/<id>.json；界面只能用、删
// 只收白名单里的 CSS 变量，值只能是颜色、渐变、长度、阴影（不能 url()、不能跑脚本、不能写别的规则）
import fs from 'node:fs'
import path from 'node:path'

export const SKIN_VARS = {
  '--room-bg': '助理页背景（颜色或渐变；不给就按主色自动配）', '--room-top': '助理页最上面的颜色（和状态栏接上）',
  '--page': '页面背景（颜色或渐变）', '--page-top': '顶部颜色', '--bar': '底栏、输入框的底（可半透明）',
  '--bg-2': '卡片底色', '--bg-elev': '弹出层、面板底色', '--fill': '按钮、输入框的浅底', '--fill-press': '按下时的浅底', '--line': '分隔线',
  '--text': '正文字色', '--text-1': '标题字色', '--text-2': '次要文字', '--text-3': '最弱的文字（说明、时间）',
  '--brand': '主色（链接、选中）', '--brand-press': '主色按下', '--brand-fill': '主按钮底色', '--on-brand': '主按钮上的字', '--brand-soft': '主色的浅底（标签、选中的格子）', '--brand-soft-ink': '浅底上的字',
  '--card-edge': '卡片描边（box-shadow 写法）', '--card-sh': '卡片阴影', '--r-card': '卡片圆角（px）', '--r-ctl': '输入框圆角', '--r-btn': '按钮圆角', '--r-bubble': '气泡圆角',
  '--bub-bg': '别人消息气泡的底', '--bub-ink': '别人消息的字', '--bub-me-bg': '自己消息气泡的底（可渐变）', '--bub-me-ink': '自己消息的字', '--btn-pri-bg': '主按钮的底（可渐变，覆盖 --brand-fill）',
}
const FN = /^(rgba?|hsla?|color-mix|linear-gradient|radial-gradient|conic-gradient|repeating-linear-gradient|repeating-radial-gradient|calc|var)\($/i
/** 一个值是否安全：只许颜色、数字、长度、百分比、关键字、上面这些函数；不许 url、引号、分号、花括号、注释 */
export function safeValue(v) {
  const s = String(v ?? '').trim(); if (!s || s.length > 600) return null
  if (/url\s*\(|expression|javascript:|@|;|\{|\}|<|>|\/\*|\\|["'`]/i.test(s)) return null
  const tokens = s.match(/[a-z-]+\(|#[0-9a-f]{3,8}\b|-?[\d.]+(px|%|deg|em|rem|vh|vw)?|[a-z-]+|[(),/]|\s+/gi) ?? []
  if (tokens.join('') !== s) return null
  for (const t of tokens) { if (/^[a-z-]+\($/i.test(t) && !FN.test(t)) return null; if (/^--/.test(t) && !SKIN_VARS[t]) return null }
  return s
}
export function createSkins({ APP, log = () => {} }) {
  const DIR = path.join(APP, 'skins'); fs.mkdirSync(DIR, { recursive: true })
  const list = () => fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')) } catch { return null } }).filter(Boolean).sort((a, b) => a.createdAt - b.createdAt)
  function save({ name, dark, vars, note }) {
    const nm = String(name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16); if (!nm) throw new Error('要给皮肤起个名字')
    const ok = {}, bad = []
    for (const [k, v] of Object.entries(vars ?? {})) { if (!SKIN_VARS[k]) { bad.push(k + '（不认识的变量）'); continue } const sv = safeValue(v); if (!sv) { bad.push(k + '（值不合格）'); continue } ok[k] = sv }
    for (const k of ['--page', '--text', '--brand', '--bg-2']) if (!ok[k]) bad.push(k + '（必须给）')
    if (bad.length) throw new Error('这些没通过：' + bad.join('、'))
    if (list().length >= 20) throw new Error('最多存 20 套自定义皮肤，先删几套')
    const id = 'c' + Date.now().toString(36), sk = { id, name: nm, dark: !!dark, vars: ok, note: String(note ?? '').slice(0, 120), createdAt: Date.now() }
    fs.writeFileSync(path.join(DIR, id + '.json'), JSON.stringify(sk)); log('做好了皮肤', nm); return sk
  }
  const remove = (id) => { if (!/^c[0-9a-z]{4,16}$/.test(String(id))) throw new Error('没有这套皮肤'); fs.rmSync(path.join(DIR, id + '.json'), { force: true }); return { ok: true } }
  return { list, save, remove }
}
