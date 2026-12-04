// 从加载清单里算出要打进 App 的包，拷到 stage/node_modules（只拷这些包，不拷整个 DSH）
// 用法：node stage.mjs  → 生成 stage/（launcher.mjs、index.html、mobile.patch.yml、node_modules/…）
import fs from 'node:fs'
import path from 'node:path'
// DSH 从哪拿：DSH_MODULES 环境变量 > 维护者本机的 DSH 安装 > 仓库里 tools/fetch-dsh.sh 装好的 .deps/dsh
const ROOT = path.resolve('../../..') // 仓库根（本文件在 <根>/<两层>/app/ 下）
const DSH = (process.env.DSH_MODULES || [ 'D:/ruanjian/dsh/node_modules', path.join(ROOT, '.deps/dsh/node_modules') ].find((p) => fs.existsSync(p + '/@deepseek-ai/dsh')) || path.join(ROOT, '.deps/dsh/node_modules')).replace(/\\/g, '/').replace(/\/?$/, '/')
if (!fs.existsSync(DSH + '@deepseek-ai/dsh')) throw new Error('找不到 DSH：先运行 bash tools/fetch-dsh.sh，或者设 DSH_MODULES 指向装好的 DSH 的 node_modules')
// 加载记录：traces/ 下每次追踪跑的结果取并集（界面一次、任务一次……），哪次没跑到的功能也不会漏包
// 没有 traces/（比如从 GitHub 拿的源码）时，用上次算好、随源码提交的包名清单 stage-packages.json
const PKLIST = 'stage-packages.json'
const loaded = fs.existsSync('traces') ? fs.readdirSync('traces').filter((f) => f.endsWith('.txt')).flatMap((f) => fs.readFileSync(path.join('traces', f), 'utf8').split('\n')).filter((l) => l.startsWith('file:///')) : []
const pk = new Set(loaded.length ? [] : JSON.parse(fs.readFileSync(PKLIST, 'utf8')).map((n) => DSH + n))
for (const l of loaded) {
  let p = decodeURIComponent(l.replace('file:///', '')).replace(/\\/g, '/')
  // 电脑上试跑时：我们自己的文件（stage、测试目录里的 @local 插件）不算；测试目录里指向 DSH 安装的联接（junction）换回 DSH 的路径
  if (p.includes('/@local/') || p.includes('/app/stage/')) continue
  const j = p.indexOf('/node_modules/@deepseek-ai/'); if (j >= 0 && p.includes('/spike/dsh-mobile/app/')) p = DSH + p.slice(j + 14)
  const i = p.lastIndexOf('/node_modules/'); if (i < 0) continue
  const rest = p.slice(i + 14).split('/'); const name = rest[0].startsWith('@') ? rest[0] + '/' + rest[1] : rest[0]
  pk.add(p.slice(0, i + 14) + name)
}
// 只被读文件、不被当成模块加载的包（profile 的配置包，以及配置里点名的插件包），追踪记不到，按名字补上
const extra = new Set(['@deepseek-ai/dsh-sdk-minimal', '@deepseek-ai/dsh-base', '@deepseek-ai/dsh-sdk-app', '@deepseek-ai/dsh-web-frontend']) // 前端外壳只被当文件读
for (const y of [DSH + '@deepseek-ai/dsh-sdk-minimal/cordis.patch.yml', DSH + '@deepseek-ai/dsh-base/cordis.patch.yml', DSH + '@deepseek-ai/dsh-sdk-app/cordis.patch.yml', 'mobile.patch.yml', 'mobile-full.patch.yml']) for (const m of fs.readFileSync(y, 'utf8').matchAll(/@deepseek-ai\/dsh-[a-z0-9-]+/g)) extra.add(m[0])
for (const name of extra) if (fs.existsSync(DSH + name + '/package.json')) pk.add(DSH + name)
if (loaded.length) fs.writeFileSync(PKLIST, JSON.stringify([...pk].filter((p) => p.startsWith(DSH)).map((p) => p.slice(DSH.length)).sort(), null, 1) + '\n') // 给没有 traces/ 的人用
const skip = new Set()
const out = path.resolve('stage'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out + '/node_modules', { recursive: true })
let n = 0, bytes = 0, slim = 0
const du = (p) => fs.statSync(p).isDirectory() ? fs.readdirSync(p).reduce((s, f) => s + du(path.join(p, f)), 0) : fs.statSync(p).size
// 只在包的最外层跳过 test、docs 这类目录（有的包在 dist/doc 里放的是代码）
const copy = (src, dst, top = true) => { for (const e of fs.readdirSync(src, { withFileTypes: true })) { if (e.name === 'node_modules' || e.name.endsWith('.map') || e.name.endsWith('.d.ts') || e.name.endsWith('.d.mts') || (top && e.isDirectory() && /^(test|tests|docs?|examples?)$/i.test(e.name))) continue; const s = path.join(src, e.name), d = path.join(dst, e.name); if (e.isDirectory()) { fs.mkdirSync(d, { recursive: true }); copy(s, d, false) } else { fs.copyFileSync(s, d); bytes += fs.statSync(s).size } } }
for (const dir of [...pk].sort()) {
  const name = dir.split('/node_modules/').pop(); if (skip.has(name)) continue
  // 嵌套的 node_modules（比如 a/node_modules/b）放回对应位置
  const rel = dir.slice(dir.indexOf('/node_modules/') + 14)
  const dst = path.join(out, 'node_modules', dir.replace(/^.*?\/dsh\/node_modules\//, ''))
  fs.mkdirSync(dst, { recursive: true }); copy(dir, dst); n++
  // 瘦身：包里的 src（TypeScript 源码，比如每份 zod 都带 2.8 MB）运行时用不到——只要 package.json 的入口没指向 src，就删掉
  try {
    const pj = fs.readFileSync(path.join(dir, 'package.json'), 'utf8'), entry = JSON.stringify([JSON.parse(pj).main, JSON.parse(pj).module, JSON.parse(pj).exports, JSON.parse(pj).bin])
    const exportsNoSource = entry.replace(/"@[a-z]+\/source":"[^"]*"/g, '') // zod 这类给 TS 工具用的 "@zod/source" 条件，Node 不走
    if (/(^|\/)zod$/.test(name) && fs.existsSync(path.join(dst, 'src')) && !/[./]src\//.test(exportsNoSource)) { const b = du(path.join(dst, 'src')); fs.rmSync(path.join(dst, 'src'), { recursive: true }); bytes -= b; slim += b } // 只对 zod：有的包（koffi）代码里直接加载 src，不能一刀切
  } catch {}
}
for (const f of ['launcher.mjs', 'realtime.mjs', 'appguide.mjs', 'linux.mjs', 'asr.mjs', 'lanxfer.mjs', 'p2plink.mjs' /* 12-03 远程直连：launcher 直接 import，漏了内核起不来 */, 'plugins.mjs', 'ttslocal.mjs', 'diag.mjs', 'storage.mjs', 'skins.mjs', 'net.mjs', 'social.mjs', 'tts.mjs', 'companion.mjs', 'skills.mjs', 'plans.mjs', 'memory.mjs', 'office.mjs', 'voices.mjs', 'judge.mjs', 'index.html', 'mobile.patch.yml', 'mobile-full.patch.yml']) fs.copyFileSync(f, path.join(out, f))
// 派活：手机上的工具插件（@local/shoal-mobile），加上 net.mjs 用的 nostr-tools 和它的依赖（纯 JS，从网络插件那里拿同一版本）
fs.mkdirSync(path.join(out, 'node_modules/@local/shoal-mobile'), { recursive: true }); copy('shoal-mobile', path.join(out, 'node_modules/@local/shoal-mobile'))
// 远程直连：node-datachannel 的 JS 部分和 detect-libc 解进 node_modules；原生库在 jniLibs（build.sh 放），这里放一个转接包去那里加载
{
  const NDC = [path.resolve('../../dsh-pc/vendor/ndc'), path.join(ROOT, 'vendor/ndc')].find((p) => fs.existsSync(p)) ?? path.join(ROOT, 'vendor/ndc') // 维护者本机 / 仓库
  if (fs.existsSync(path.join(NDC, 'node-datachannel-0.33.7.tgz'))) {
    const { execFileSync } = await import('node:child_process')
    const untar = (tgz, dst) => { fs.mkdirSync(dst, { recursive: true }); execFileSync('tar', ['-xzf', tgz, '-C', path.relative(NDC, dst).split(path.sep).join('/'), '--strip-components=1'], { cwd: NDC }) /* 用相对路径：GNU tar 会把 D: 当成远程主机 */ }
    const nd = path.join(out, 'node_modules/node-datachannel'); untar('node-datachannel-0.33.7.tgz', nd)
    for (const x of ['src', 'CMakeLists.txt', 'BULDING.md', 'API.md', 'jest.config.ts', 'rollup.config.mjs', 'tsconfig.json']) fs.rmSync(path.join(nd, x), { recursive: true, force: true })
    untar('detect-libc-2.0.4.tgz', path.join(out, 'node_modules/detect-libc'))
    const ad = path.join(out, 'node_modules/@node-datachannel/android-arm64'); fs.mkdirSync(ad, { recursive: true })
    fs.writeFileSync(path.join(ad, 'package.json'), JSON.stringify({ name: '@node-datachannel/android-arm64', version: '0.33.7', main: 'index.js' }))
    fs.writeFileSync(path.join(ad, 'index.js'), "// 原生库在 App 的原生库目录（jniLibs 打进去的 libnode_datachannel.so）\nconst p = require('path').join(process.env.SHOAL_NATIVE_DIR || '', 'libnode_datachannel.so')\nconst m = { exports: {} }; process.dlopen(m, p); module.exports = m.exports\n")
    console.log('远程直连：node-datachannel 放好了')
  }
}
// 手机版界面（DSH 前端插件）：先拼出 lib/client.js 再拷
await import('./yusho-ui/build.mjs')
fs.mkdirSync(path.join(out, 'node_modules/@local/yusho-ui'), { recursive: true }); for (const f of ['package.json', 'lib']) fs.cpSync(path.join('yusho-ui', f), path.join(out, 'node_modules/@local/yusho-ui', f), { recursive: true })
fs.cpSync('skills', path.join(out, 'skills'), { recursive: true }) // 随 App 带的技能
fs.cpSync('assets', path.join(out, 'assets'), { recursive: true }) // Sho 酱的状态图
// 随 App 带的 DSH 插件清单（设置 › 插件与技能 › 插件 里列出来）：配置里点名的插件包
fs.writeFileSync(path.join(out, 'assets', 'plugins.json'), JSON.stringify([...extra].filter((n) => n.startsWith('@deepseek-ai/dsh-') && !/sdk-minimal|dsh-base$|sdk-app|web-frontend/.test(n)).sort()))
// 二维码（我的二维码、扫码加好友）：qrcode 和它画 SVG 要用的 dijkstrajs，从连接器那里拿同一版本（不带它的命令行部分）
for (const name of ['qrcode', 'dijkstrajs', 'pngjs']) { const src = path.join(ROOT, 'connector/node_modules', name), dst = path.join(out, 'node_modules', name); fs.mkdirSync(dst, { recursive: true }); copy(src, dst) }
{ const NM = path.join(ROOT, 'connector/node_modules') + '/', todo = ['nostr-tools'], done = new Set() // nostr-tools 和连接器用同一版本
  while (todo.length) { const name = todo.pop(); if (done.has(name)) continue; done.add(name)
    const pj = JSON.parse(fs.readFileSync(NM + name + '/package.json', 'utf8')); todo.push(...Object.keys(pj.dependencies ?? {}))
    const dst = path.join(out, 'node_modules', name); fs.mkdirSync(dst, { recursive: true }); copy(NM + name, dst); n++ }
  console.log('派活用的包：', [...done].join(' ')) }
// 换模型不重启：把 DSH 的 SDK 服务对象挂到 globalThis.__dshSdkServer（启动器在每轮前设会话的模型和思考深度）
{ const f = path.join(out, 'node_modules/@deepseek-ai/dsh-sdk-jsonrpc-server/lib/index.js'); let s = fs.readFileSync(f, 'utf8')
  const a = 'this.userQuestions = new SdkUserQuestionBridge('; if (!s.includes(a)) throw new Error('dsh-sdk-jsonrpc-server 变了')
  fs.writeFileSync(f, s.replace(a, 'globalThis.__dshSdkServer = this;\n\t\t' + a)) }
// 安卓上没有 flock 的原生插件。App 是单进程，和 DSH 在浏览器里的做法一样：文件锁直接算拿到（进程内的写入声明已经排他）
{ const f = path.join(out, 'node_modules/@deepseek-ai/node-addon-system/lib/flock.js'); let s = fs.readFileSync(f, 'utf8')
  const a = 'export async function tryLockExclusive(fd) {'; if (!s.includes(a)) throw new Error('flock.js 变了')
  fs.writeFileSync(f, s.replace(a, a + "\n    if (process.platform === 'android') return; // 鱼Sho 手机版：单进程，同 DSH 浏览器版的做法")) }
// 安卓上没有 node-addon-require-builtin 的原生插件：套一层，原生版用不了就退回 Node 自带的内部 require（要带 --expose-internals 启动）
fs.writeFileSync(path.join(out, 'node_modules/node-addon-require-builtin/lib/index.js'), `"use strict";
// 鱼Sho 手机版：当前平台有原生插件就用；没有（安卓）就退回 Node 自带的 --expose-internals
Object.defineProperty(exports, "__esModule", { value: true });
let api = null, why = null;
try { const { createEntryApi } = require('node-addon-native-custom-loader'); api = createEntryApi(require('node:path').resolve(__dirname, '..')); api.getBindingInfo(); } catch (e) { api = null; why = e; }
function requireBuiltin(id) { return api ? api.requireBuiltin(id) : require(id); }
function isAllowedInternalId() { return true; }
function getBindingInfo() { return api ? api.getBindingInfo() : { source: 'expose-internals', reason: String(why && why.message) }; }
exports.requireBuiltin = requireBuiltin; exports.isAllowedInternalId = isAllowedInternalId; exports.getBindingInfo = getBindingInfo;
exports.default = { requireBuiltin, isAllowedInternalId, getBindingInfo };
`)
// 老手机（安卓 10 自带的 Chrome 74 一类网页视图）也能打开：把浏览器里跑的脚本降到 Chrome 74 能懂的写法（?.、??、类字段……）。
// 范围：DSH 前端外壳的打包文件、带“./client”入口的插件包 lib/ 里的脚本、我们自己的界面。缺的函数由 shoal-mobile/lib/polyfill.js 在页面最前面补
{
  const { transformSync } = await import('./yusho-ui/node_modules/esbuild/lib/main.js').then((m) => m.default ?? m)
  const NM = path.join(out, 'node_modules'), files = []
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(m?js)$/.test(e.name)) files.push(p) } }
  const fe = path.join(NM, '@deepseek-ai/dsh-web-frontend/dist'); if (fs.existsSync(fe)) walk(fe)
  for (const scope of ['@deepseek-ai', '@local']) for (const name of fs.existsSync(path.join(NM, scope)) ? fs.readdirSync(path.join(NM, scope)) : []) {
    const dir = path.join(NM, scope, name); let pj; try { pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) } catch { continue }
    if (pj.exports?.['./client'] && fs.existsSync(path.join(dir, 'lib'))) walk(path.join(dir, 'lib'))
  }
  let done = 0, kept = []
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8')
    try { const r = transformSync(src, { target: 'chrome74', loader: 'js', format: /\.mjs$|\/dist\//.test(f.replace(/\\/g, '/')) || /^\s*(import|export)\s/m.test(src) ? 'esm' : undefined, legalComments: 'inline' }); if (r.code !== src) { fs.writeFileSync(f, r.code); done++ } }
    catch (e) { kept.push(path.relative(NM, f) + '：' + String(e.message).split('\n')[0].slice(0, 120)) } // 只在电脑 / 内核里跑的文件（比如顶层 await）降不了，原样留着
  }
  console.log('浏览器脚本降到 Chrome 74：改了', done, '个' + (kept.length ? '，原样留着 ' + kept.length + ' 个' : ''))
  if (kept.length) fs.writeFileSync(path.join(out, 'chrome74-kept.txt'), kept.join('\n'))
  // 网页服务器往页面里直接塞的一小段脚本用了 ??=（Chrome 85 才有），换成老写法，意思一样
  const ws = path.join(NM, '@deepseek-ai/dsh-host-webserver/lib/index.js'), w0 = fs.readFileSync(ws, 'utf8')
  const w1 = w0.replace('(globalThis.__DSH_BOOT_READY__ ??= Promise.withResolvers()).resolve()', '(globalThis.__DSH_BOOT_READY__ || (globalThis.__DSH_BOOT_READY__ = Promise.withResolvers())).resolve()')
  if (w1 === w0) throw new Error('dsh-host-webserver 里那段启动脚本变了，检查一下老手机兼容')
  fs.writeFileSync(ws, w1)
}
console.log('包', n, '个，', (bytes / 1048576).toFixed(1), 'MB（去掉用不到的源码 ' + (slim / 1048576).toFixed(1) + ' MB）')
