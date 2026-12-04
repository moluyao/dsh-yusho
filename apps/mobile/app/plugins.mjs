// 插件（DSH 插件）：列出随 App 带的（按类别），装 / 删第三方插件。
// 第三方插件用内置 Linux 里的 npm 装到 App 的 plugins 目录（国内源 npmmirror），写进 plugins.patch.yml，重启内核后生效。
// 插件 import 的 @deepseek-ai/*（cordis、DSH 的接口）指回内核自己的那份，不另装一套：同一套类，插件才挂得上。
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const CATS = [
  ['model', '模型', /llm|model|provider|credential|token-meter|pi-ai|openai|anthropic|reasoning/],
  ['tool', '工具', /tool-|web-|^web$|fs|shell|bash|pwsh|todo|ptc|browser|image|office|search|fetch/],
  ['memory', '记忆与上下文', /compaction|memory|context|session|history|title|prompt/],
  ['task', '定时、计划和子 Agent', /schedule|jobs|goal|plan|subagent|workflow|cron/],
  ['safety', '权限与安全', /permission|sandbox|approval|policy|redact|guard/],
  ['ui', '界面与连接', /client|webserver|web-app|ui-|host|remote|connection|upload/],
]
const catOf = (name) => (CATS.find(([, , re]) => re.test(name)) ?? ['other', '其他'])[0]
export const PLUGIN_CATS = Object.fromEntries([...CATS.map(([k, l]) => [k, l]), ['other', '其他']])

export function createPlugins({ appDir, kernelDir, linux, log = () => {} }) {
  const DIR = path.join(appDir, 'plugins'), PATCH = path.join(DIR, 'plugins.patch.yml'), LIST = path.join(DIR, 'installed.json')
  const NM = path.join(kernelDir, 'node_modules')
  const readList = () => { try { return JSON.parse(fs.readFileSync(LIST, 'utf8')) } catch { return [] } }
  function writePatch(list) {
    fs.mkdirSync(DIR, { recursive: true })
    const on = list.filter((p) => p.enabled !== false)
    fs.writeFileSync(PATCH, '# 你装的第三方 DSH 插件（App 自动生成，别手改）\n' + (on.length ? '- insert:\n' + on.map((p) => `    - id: ${p.id}\n      name: '${entryUrl(p.pkg)}'\n`).join('') : ''))
    fs.writeFileSync(LIST, JSON.stringify(list, null, 1))
  }
  /** 插件包的入口文件（package.json 的 exports / main）→ file:// 地址。DSH 按内核目录找插件名，找不到 App 里装的，所以直接写绝对地址 */
  function entryUrl(pkg) {
    const dir = path.join(DIR, 'node_modules', ...pkg.split('/')), pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
    const ex = typeof pj.exports === 'string' ? pj.exports : pj.exports?.['.']
    const rel = typeof ex === 'string' ? ex : ex?.import ?? ex?.default ?? pj.module ?? pj.main ?? 'index.js'
    return pathToFileURL(path.join(dir, typeof rel === 'string' ? rel : 'index.js')).href
  }
  /** 随 App 带的插件：从打包时记下的清单读（stage.mjs 生成 assets/plugins.json），读不到就扫 node_modules */
  function builtin() {
    let names = []
    try { names = JSON.parse(fs.readFileSync(path.join(kernelDir, 'assets', 'plugins.json'), 'utf8')) } catch { try { names = fs.readdirSync(path.join(NM, '@deepseek-ai')).filter((n) => n.startsWith('dsh-')).map((n) => '@deepseek-ai/' + n) } catch {} }
    return names.map((pkg) => { let desc = ''; try { desc = JSON.parse(fs.readFileSync(path.join(NM, pkg, 'package.json'), 'utf8')).description ?? '' } catch {} const short = pkg.replace(/^@deepseek-ai\/dsh-/, ''); return { pkg, name: short, category: catOf(short), desc: String(desc).slice(0, 160) } })
  }
  /** 让 plugins/node_modules/@deepseek-ai 指回内核的那份（插件和内核用同一套 cordis） */
  function linkCore() {
    const dst = path.join(DIR, 'node_modules', '@deepseek-ai'), src = path.join(NM, '@deepseek-ai')
    fs.mkdirSync(path.dirname(dst), { recursive: true })
    try { const st = fs.lstatSync(dst); if (st.isSymbolicLink()) return; fs.rmSync(dst, { recursive: true, force: true }) } catch {}
    fs.symlinkSync(src, dst, 'dir')
  }
  async function install(spec) {
    spec = String(spec ?? '').trim()
    if (!/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(@[\w.^~<>=*-]+)?$/i.test(spec) && !/^https:\/\/(github\.com|codeload\.github\.com|registry\.npmmirror\.com|registry\.npmjs\.org)\/\S+$/.test(spec)) throw new Error('填 npm 包名（比如 dsh-plugin-xxx 或 @作者/xxx），或者 GitHub 链接')
    if (!linux.supported()) throw new Error('这台设备上用不了内置 Linux，装不了插件')
    await linux.ensure()
    fs.mkdirSync(DIR, { recursive: true })
    if (!fs.existsSync(path.join(DIR, 'package.json'))) fs.writeFileSync(path.join(DIR, 'package.json'), JSON.stringify({ name: 'yusho-user-plugins', private: true, type: 'module' }))
    // 先把指向内核的链接拿掉，免得 npm 往内核目录里写；装完再接回来
    try { fs.rmSync(path.join(DIR, 'node_modules', '@deepseek-ai'), { force: true, recursive: false }) } catch {}
    const before = new Set(Object.keys(JSON.parse(fs.readFileSync(path.join(DIR, 'package.json'), 'utf8')).dependencies ?? {}))
    const r = await linux.exec(`cd '${DIR}' && npm install --no-audit --no-fund --legacy-peer-deps --omit=peer --ignore-scripts --registry=https://registry.npmmirror.com '${spec.replace(/'/g, '')}' 2>&1 | tail -20`, { binds: [DIR], timeoutMs: 600_000 })
    linkCore()
    const deps = JSON.parse(fs.readFileSync(path.join(DIR, 'package.json'), 'utf8')).dependencies ?? {}
    const pkg = Object.keys(deps).find((k) => !before.has(k)) ?? Object.keys(deps).find((k) => spec.startsWith(k))
    if (r.code !== 0 || !pkg) throw new Error('没装上：' + r.out.trim().split('\n').slice(-3).join(' ').slice(0, 300))
    const pj = JSON.parse(fs.readFileSync(path.join(DIR, 'node_modules', pkg, 'package.json'), 'utf8'))
    const list = readList().filter((p) => p.pkg !== pkg)
    list.push({ id: 'user-' + pkg.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase(), pkg, version: pj.version ?? '', desc: String(pj.description ?? '').slice(0, 160), category: catOf(pkg), at: Date.now(), enabled: true })
    writePatch(list); log('装了插件 ' + pkg + '@' + (pj.version ?? ''))
    return { pkg, version: pj.version ?? '', restart: true }
  }
  function remove(pkg) {
    const list = readList(); if (!list.some((p) => p.pkg === pkg)) throw new Error('没装这个插件')
    writePatch(list.filter((p) => p.pkg !== pkg))
    fs.rmSync(path.join(DIR, 'node_modules', ...pkg.split('/')), { recursive: true, force: true })
    try { const pj = JSON.parse(fs.readFileSync(path.join(DIR, 'package.json'), 'utf8')); delete pj.dependencies?.[pkg]; fs.writeFileSync(path.join(DIR, 'package.json'), JSON.stringify(pj)) } catch {}
    return { restart: true }
  }
  function setEnabled(pkg, on) { const list = readList(); const p = list.find((x) => x.pkg === pkg); if (!p) throw new Error('没装这个插件'); p.enabled = !!on; writePatch(list); return { restart: true } }
  return { view: () => ({ builtin: builtin(), user: readList(), cats: PLUGIN_CATS, linux: linux.supported() }), install, remove, setEnabled, patchFile: () => (fs.existsSync(PATCH) ? PATCH : null) }
}
