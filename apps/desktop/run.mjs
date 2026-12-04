// 鱼Sho 电脑版（开发用启动入口）：在完整 DSH 网页版上跑鱼Sho 内核（和手机同一份 launcher.mjs）。
//   node spike/dsh-pc/run.mjs        → 内核接口 127.0.0.1:8777，网页界面 127.0.0.1:8791（地址带一次性口令，见 /api/ui-url）
// 所有数据都在测试目录里（默认 D:/A-Claude-1/dsh-pc），不碰 ~/.dsh 和 D:/ruanjian/dsh。
// 模型密钥：从本机 DSH 的凭证文件读 MiMo 的密钥进内存（不打印、不写文件），和 run-pc.mjs 一样。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

// 外面一层只管看着内核：内核退出码 75 = 要换身份重启（扫码登录、退出登录），马上再起一个；别的退出码就跟着退出
if (!process.env.YUSHO_PC_CHILD) {
  const run = () => {
    const c = spawn(process.execPath, [fileURLToPath(import.meta.url)], { stdio: 'inherit', env: { ...process.env, YUSHO_PC_CHILD: '1' } })
    c.on('exit', (code) => { if (code === 75) { console.error('[鱼Sho 电脑版] 换身份，重启内核'); run() } else process.exit(code ?? 0) })
    for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => c.kill(sig))
  }
  run()
} else {
const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(process.env.YUSHO_PC_ROOT || 'D:/A-Claude-1/dsh-pc')   // 装着 DSH 0.2.3 和鱼Sho 插件的目录
const APP = path.resolve(process.env.SHOAL_APP_DIR || path.join(ROOT, 'data'))
// 正式版（外壳设了 YUSHO_RELEASE）：密钥只从鱼Sho 自己的模型设置里来，不读测试目录的 secrets.env，也不读 ~/.dsh 的凭证
const REL = !!process.env.YUSHO_RELEASE
// 测试目录里的 secrets.env（用户给的密钥，只在这台电脑上，不进代码库）优先：一行一个 名字=值
if (!REL) try {
  for (const line of fs.readFileSync(path.join(ROOT, 'secrets.env'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(\S+)\s*$/.exec(line); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]
  }
} catch {}
if (!REL) try {
  const cred = fs.readFileSync(path.join(os.homedir(), '.dsh/.credentials.yaml'), 'utf8')
  // 本机已有的模型密钥读进内存（不打印、不写文件）：MiMo、DeepSeek。鱼Sho 的模型列表里用 keyFrom 指向它们
  for (const name of ['MIMO_API_KEY', 'DEEPSEEK_API_KEY']) {
    const k = (cred.match(new RegExp('^\\s+' + name + ':\\s*[\'"]?([^\'"\\s]+)', 'm')) || [])[1]
    if (k && !process.env[name]) process.env[name] = k
  }
} catch {}
// 内核的本机接口（127.0.0.1:8777）要口令：不然这台电脑上随便哪个网页都能往它发请求（发消息、批审批）。
// 网页界面走 DSH 的 /api/yusho（进程内调用，不经这个端口），不受影响；开发脚本从 data/local-secret 读口令
if (!process.env.SHOAL_LOCAL_SECRET) {
  const f = path.join(APP, 'local-secret')
  let k = ''; try { k = fs.readFileSync(f, 'utf8').trim() } catch {}
  if (!/^[\w-]{24,}$/.test(k)) { k = (await import('node:crypto')).randomBytes(24).toString('base64url'); fs.mkdirSync(APP, { recursive: true }); fs.writeFileSync(f, k, { mode: 0o600 }) }
  process.env.SHOAL_LOCAL_SECRET = k
}
Object.assign(process.env, {
  DSH_ROOT: ROOT,
  SHOAL_APP_DIR: APP,
  SHOAL_DSH_HOME: process.env.SHOAL_DSH_HOME || path.join(ROOT, 'home'),
  SHOAL_PROFILE: 'web',
  SHOAL_BASE_PATCH: path.join(here, 'pc.patch.yml'),
  SHOAL_PORT: process.env.SHOAL_PORT || '8777',
  SHOAL_WEB_PORT: process.env.SHOAL_WEB_PORT || '8791',
  SHOAL_PLATFORM: 'pc',
  YUSHO_PC_DOCS: process.env.YUSHO_PC_DOCS ?? path.join(ROOT, 'documents'),
  // 接单（替代单独的连接器）：deploy.mjs 复制过来的连接器代码
  ...(fs.existsSync(path.join(ROOT, 'connector/lib/connector.mjs')) && !process.env.YUSHO_NO_CONNECTOR ? { YUSHO_CONNECTOR: path.join(ROOT, 'connector/lib/connector.mjs') } : {}), // 测试用：DSH 的默认工作区放在测试目录里
})
// DSH 自带的 Codex / Claude Code 子 Agent：两个官方可选包，装了就叠上它们自己的补丁（YUSHO_NO_SUBAGENTS=1 关掉）
const extra = []
// 界面语言（鱼Sho 设置 › 语言 存在 data/settings.json；换语言会重开 App，所以启动时读一次就够）
let APP_SET = {}; try { APP_SET = JSON.parse(fs.readFileSync(path.join(APP, 'settings.json'), 'utf8')) } catch {}
const APP_LANG = APP_SET.lang === 'en' ? 'en' : 'zh'
// 鱼Sho 换了语言，DSH 自己的那部分界面（工作区、模式、输入框提示、任务列表……）也跟着换（12-04）：
// 写进 DSH 家目录 cordis.patch.yml 的 locale.preference（和在 DSH 设置里选语言写的是同一个地方）。
// 只在鱼Sho 的语言变了时写一次（记在 data/dsh-locale.json），之后用户在 DSH 里单独改成别的语言也不会被每次启动盖掉
if (APP_SET.lang) {
  const mark = path.join(APP, 'dsh-locale.json')
  let done = null; try { done = JSON.parse(fs.readFileSync(mark, 'utf8')) } catch {}
  if (!done || done.lang !== APP_SET.lang || (Number(APP_SET.langAt) || 0) > (Number(done.at) || 0)) {
    try {
      const f = path.join(process.env.SHOAL_DSH_HOME, 'cordis.patch.yml'), NL = String.fromCharCode(10)
      let y = ''; try { y = fs.readFileSync(f, 'utf8').replace(/\r\n/g, NL) } catch {}
      // 去掉已有的 “- id: locale” 那一段（到下一个顶格的 “- ” 或文件尾），再在末尾加上新的
      const NOTE = '# 鱼Sho 设置 › 语言 同步过来的（在 DSH 设置里另选语言会覆盖这里）'
      const lines = y.split(NL).filter((l) => l !== NOTE), out = []
      for (let i = 0; i < lines.length; i++) {
        if (/^- id: locale\s*$/.test(lines[i])) { i++; while (i < lines.length && !/^-\s/.test(lines[i]) && !/^\S/.test(lines[i])) i++; i--; continue }
        out.push(lines[i])
      }
      while (out.length && out[out.length - 1].trim() === '') out.pop()
      out.push('', NOTE, '- id: locale', '  config:', '    preference: ' + APP_LANG, '')
      fs.mkdirSync(process.env.SHOAL_DSH_HOME, { recursive: true }); fs.writeFileSync(f, out.join(NL))
      fs.writeFileSync(mark, JSON.stringify({ lang: APP_SET.lang, at: Date.now() }))
    } catch (e) { console.error('[鱼Sho 电脑版] DSH 的界面语言没同步上：', e.message) }
  }
}
// DSH 的实验包“自动审查”（Auto review）：每次调用工具前，当前 Agent 的模型先看一遍，普通的直接做、有风险的才停下问你。
// 鱼Sho 里叫“让工作秘书判断”（权限选择器里的第四档），v6 / 用户 11-29：“AI 判断完应该直接执行，拿不准的才走人工”
// DSH 的实验包“自定义插件索引”：加一个插件市场的地址（直接给 JSON 的网址，或者 GitHub 等 Git 仓库），就能在 DSH 插件页的“发现”里浏览、安装里面的插件。
// 鱼Sho 工作台右上角的“源”管这些地址（11-29 用户：像群晖套件中心加套件源）。
// 要放进 web 配置的组合包列表（和在 DSH 插件页里打开实验插件一样），不能当命令行补丁叠上去：那样源的地址存不进配置
// 单独装的连接器（旧名 dsh-yusho-skill，12-03 起叫 @yusho/dsh-yusho-connect）：电脑版自己就带接单，两个一起跑 = 同一台电脑两个身份、手机里看到两台、活接两遍；
// 它的依赖写的是一个网址，DSH 每次启动还要去对一遍，启动从十几秒拖到两分多钟（12-01 在用户电脑上实测 145 秒 → 15 秒）。
// 所以启动时从 DSH 的插件列表里拿掉它（留一份备份；文件不删，想装回去随时能装）
{
  const pj = path.join(process.env.SHOAL_DSH_HOME || path.join(ROOT, 'home'), 'profiles/web/package.json')
  try {
    const j = JSON.parse(fs.readFileSync(pj, 'utf8')), b = j.dsh?.profile?.bundles
    const OLD = ['dsh-yusho-skill', '@yusho/dsh-yusho-connect']
    if (Array.isArray(b) && b.some((x) => OLD.includes(x))) {
      fs.copyFileSync(pj, pj + '.before-yusho-' + Date.now())
      j.dsh.profile.bundles = b.filter((x) => !OLD.includes(x)); if (j.dependencies) for (const n of OLD) delete j.dependencies[n]
      fs.writeFileSync(pj, JSON.stringify(j, null, 2) + String.fromCharCode(10))
      fs.mkdirSync(APP, { recursive: true }); fs.writeFileSync(path.join(APP, 'old-connector-removed.json'), JSON.stringify({ at: Date.now() }))
      console.error('[鱼Sho 电脑版] 从 DSH 的插件里拿掉了单独装的连接器（电脑版自己就带接单）')
    }
  } catch {} // 第一次启动时 DSH 还没建 web 配置
}
if (!process.env.YUSHO_NO_PLUGIN_MARKET && fs.existsSync(path.join(ROOT, 'node_modules/@deepseek-ai/dsh-experimental-plugin-market-bundle/package.json'))) {
  const pj = path.join(process.env.SHOAL_DSH_HOME || path.join(ROOT, 'home'), 'profiles/web/package.json')
  try {
    const j = JSON.parse(fs.readFileSync(pj, 'utf8')), b = j.dsh?.profile?.bundles
    const MB = '@deepseek-ai/dsh-experimental-plugin-market-bundle'
    if (Array.isArray(b) && !b.includes(MB)) { b.push(MB); fs.writeFileSync(pj, JSON.stringify(j, null, 2) + String.fromCharCode(10)) }
  } catch {} // 第一次启动时 DSH 还没建 web 配置：下次启动再加
}
{ const p = path.join(ROOT, 'node_modules/@deepseek-ai/dsh-experimental-auto-review/cordis.patch.yml'); if (fs.existsSync(p) && !process.env.YUSHO_NO_AUTO_REVIEW) extra.push(p) }
if (!process.env.YUSHO_NO_SUBAGENTS) extra.push(...['dsh-subagent-codex', 'dsh-subagent-claude-code'].map((n) => path.join(ROOT, 'node_modules/@deepseek-ai', n, 'cordis.patch.yml')).filter((p) => fs.existsSync(p)))
// “工作秘书”预设（v6：任务就是 DSH 的会话，干活的是 DSH 自己 + 工作秘书的说法）：
// 从 DSH 自己的 standard 预设生成，工具一样（DSH 升级时跟着变），只换编号、名字、人设，并设成新任务的默认预设。
// DSH 改了那个文件的写法、对不上时不生成，退回 DSH 默认的预设
{
  const std = path.join(ROOT, 'node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml')
  // 人设跟界面语言走（12-04：英文界面里秘书原来也一直说中文）；用户用别的语言说话就跟着用户
  const PERSONA = APP_LANG === 'en'
    ? 'You are the user\'s work secretary, working inside YuSho on the user\'s computer, powered by the {{model}} model. Reply in the language the user writes in (English by default) and lead with the conclusion.\nDo work on this computer yourself: read and write files, run commands, search the web. One-off jobs that need no approval can go to the Codex or Claude Code sub-agents; work that belongs on another computer goes to a connected computer through the dispatch tool.\nAsk the user first before anything that changes their things, spends money, or sends messages to others. When you finish, say in a sentence or two what you did and where the result is.'
    : '你是用户的工作秘书，在用户电脑上的「鱼Sho」里干活，用的是 {{model}} 模型。用用户说话的语言回答（默认中文），先给结论。\n这台电脑上的事你自己做：读写文件、跑命令、上网查资料。一次性、不用用户批的活可以交给 Codex 或 Claude Code 子 Agent；要在别的电脑上做的，用派活工具交给连着的电脑。\n会改用户的东西、花钱、对外发消息的事，先跟用户确认。做完一件事，用一两句话说清做了什么、结果在哪。'
  try {
    let y = fs.readFileSync(std, 'utf8')
    const swap = (a, b) => { if (y.split(a).length !== 2) throw new Error('对不上：' + a); y = y.replace(a, b) }
    swap('    - id: preset-standard\n', '    - id: preset-secretary\n')
    const pName = APP_LANG === 'en' ? 'Work Secretary' : '工作秘书'
    const pDesc = APP_LANG === 'en' ? 'Used when a workflow runs on schedule. In everyday tasks, call her with the "Work Secretary" switch above the input box instead of picking this mode' : '工作流到点自动跑时用。平时的任务里，用输入框上面的“工作秘书”开关叫她，不用选这个模式'
    swap('        id: standard\n        order: 1\n', `        id: secretary\n        name: ${pName}\n        description: ${JSON.stringify(pDesc)}\n        order: 5\n`)
    swap('              prefix: You are a coding agent powered by the {{model}} model.\n', `              prefix: ${JSON.stringify(PERSONA)}\n`)
    const out = path.join(APP, 'secretary.patch.yml'); fs.mkdirSync(APP, { recursive: true }); fs.writeFileSync(out, y); extra.push(out)
  } catch (e) { console.error('[鱼Sho 电脑版] 没生成“工作秘书”预设：', e.message) }
}
// 正式版：DSH 的“家”（profiles 等）在用户数据目录里（%APPDATA%\YuSho\dsh-home），DSH 从那里按 Node 的规矩往上找插件包（@local/…）。
// 往上找不到安装目录，所以在它下面放一个 node_modules 链接（目录联接，不用管理员权限）指向安装目录的 node_modules；装到别处、更新后指错了就重建
if (REL) {
  const link = path.join(process.env.SHOAL_DSH_HOME, 'node_modules'), want = path.join(ROOT, 'node_modules')
  fs.mkdirSync(process.env.SHOAL_DSH_HOME, { recursive: true })
  let cur = null; try { cur = fs.readlinkSync(link) } catch {}
  if (!cur || path.resolve(cur) !== path.resolve(want)) {
    // 只删链接本身（readlink 成功 = 它是链接）：Windows 的目录联接用 rmdir 删，Linux / macOS 的符号链接要 unlink（rmdir 会报 ENOTDIR，
    // 12-03 demo 服务器从 yusho-server 换到 @yusho/server 时就卡在这：链接还指着删掉的旧目录，三个插件都找不到）。两样都不碰指向的目录
    if (cur) { try { fs.unlinkSync(link) } catch { try { fs.rmdirSync(link) } catch {} } }
    try { fs.symlinkSync(want, link, 'junction') } catch (e) { console.error('[鱼Sho 电脑版] 插件目录链接没建成：', e.message) }
  }
}
process.env.SHOAL_EXTRA_PATCH = [...extra, ...(process.env.SHOAL_EXTRA_PATCH ? process.env.SHOAL_EXTRA_PATCH.split(';') : [])].join(';')
// 换版本前先备份（12-03）：鱼Sho 或自带的 DSH 版本和上次启动时不一样，就把鱼Sho 的数据和 DSH 的数据（会话记录等）复制一份再启动。
// 备份在数据目录旁边的 backups/（正式版 %APPDATA%\YuSho\backups），只留最近 3 份。安装包、日志不备份
try {
  const { backupOnVersionChange, findPkgVersion } = await import(pathToFileURL(path.join(here, 'backup.mjs')).href)
  backupOnVersionChange({
    stateFile: path.join(APP, 'versions.json'),
    dest: path.join(path.dirname(APP), 'backups'),
    sources: [{ name: 'data', dir: APP, skip: ['update', 'logs', 'versions.json'] }, { name: 'dsh-home', dir: process.env.SHOAL_DSH_HOME, skip: ['node_modules'] }],
    versions: { app: process.env.SHOAL_APP_VERSION ?? 'dev', dsh: findPkgVersion('@deepseek-ai/dsh', [ROOT]) },
    log: (s) => console.error('[鱼Sho 电脑版] ' + s),
  })
} catch (e) { console.error('[鱼Sho 电脑版] 换版本备份出错（照常启动）：', e.message) }
// launcher 在部署目录里（run.mjs 同目录下的 app/，由 deploy.mjs 从 spike/dsh-mobile/app 复制）
const launcher = fs.existsSync(path.join(ROOT, 'app/launcher.mjs')) ? path.join(ROOT, 'app/launcher.mjs') : path.resolve(here, '../dsh-mobile/app/launcher.mjs')
await import(pathToFileURL(launcher).href)
}
