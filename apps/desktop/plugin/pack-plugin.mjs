// 打鱼Sho 插件版：node spike/dsh-pc/plugin/pack-plugin.mjs → D:/A-Claude-1/yusho-pc-build/dsh-yusho-<版本>.tgz
// 装法（和别的 DSH 插件一样）：dsh plugin --profile web add ./dsh-yusho-<版本>.tgz，重启 DSH，左栏出现鱼Sho 的入口。
// 一个包就是一个 DSH 插件（DSH 按包名找插件和它的前端代码，所以不再拆成 @local/… 几个包）：
//   lib/host.mjs          后端入口：在 DSH 进程里起鱼Sho 内核（寄住模式）
//   lib/client.js         前端：电脑版界面（和独立版同一份，只改了模块名）
//   backend/              派活工具、/api/yusho 转发、每件任务的上下文（和独立版的 @local/shoal-mobile 同一份）
//   app/                  鱼Sho 内核（和手机、独立版同一份 launcher.mjs）
//   connector/lib         接单（替代单独的连接器 @yusho/dsh-yusho-connect，旧名 dsh-yusho-skill）
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const VERSION = '0.3.10'
const here = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.resolve(here, '../../..')
const SRC = process.env.YUSHO_PC_ROOT || 'D:/A-Claude-1/dsh-pc'                  // 部署好的测试目录（内核在 app/）
const BUILD = process.env.YUSHO_PC_BUILD || 'D:/A-Claude-1/yusho-pc-build' // 打包输出目录
const OUT = path.join(BUILD, 'plugin-pkg')
const step = (s) => console.log('[plugin] ' + s)

// --no-deploy：测试目录已经是最新的（比如正在同时打 EXE，别同时改它的文件）
if (!process.argv.includes('--no-deploy')) { step('拼界面、部署内核'); execFileSync(process.execPath, [path.join(REPO, 'spike/dsh-pc/deploy.mjs')], { cwd: REPO, stdio: 'inherit' }) }

fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
const cp = (a, b, filter) => fs.cpSync(a, b, { recursive: true, filter })
cp(path.join(here, 'lib'), path.join(OUT, 'lib'))
fs.copyFileSync(path.join(here, '../backup.mjs'), path.join(OUT, 'lib/backup.mjs')) // 换版本前备份（和电脑版同一份）
fs.copyFileSync(path.join(here, 'dsh.patch.yml'), path.join(OUT, 'dsh.patch.yml'))
fs.copyFileSync(path.join(here, 'README.md'), path.join(OUT, 'README.md'))
// 前端：独立版的界面插件，模块名换成这个包的名字（DSH 按包名加载前端代码）
const client = fs.readFileSync(path.join(REPO, 'spike/dsh-pc/yusho-pc/lib/client.js'), 'utf8')
if (client.split("id: '@local/yusho-pc',").length !== 2) throw new Error('界面插件的模块名对不上')
// 插件版标记放在最前面：界面按它只加一个“鱼Sho”入口、不改 DSH 原来的界面（见 yusho-pc/src/kit.js 的 PC_HOSTED）
fs.writeFileSync(path.join(OUT, 'lib/client.js'), 'globalThis.__YUSHO_HOSTED = true;' + String.fromCharCode(10) + client.replace("id: '@local/yusho-pc',", "id: 'dsh-yusho',"))
cp(path.join(REPO, 'spike/dsh-mobile/app/shoal-mobile/lib'), path.join(OUT, 'backend'))
fs.rmSync(path.join(OUT, 'backend/shell.js'), { force: true }) // 手机内置 Linux 用的，插件版用 DSH 自己的 shell
cp(path.join(SRC, 'app'), path.join(OUT, 'app'), (p) => !/[\\/](stage\.mjs|trace-run\.mjs|run-pc\.mjs|ed\d*\.tmp\.mjs|data|node_modules)([\\/]|$)/.test(p))
cp(path.join(SRC, 'connector/lib'), path.join(OUT, 'connector/lib'))

const pcPkg = JSON.parse(fs.readFileSync(path.join(REPO, 'spike/dsh-pc/yusho-pc/package.json'), 'utf8'))
const base = JSON.parse(fs.readFileSync(path.join(SRC, 'package.json'), 'utf8')).dependencies
const conn = JSON.parse(fs.readFileSync(path.join(REPO, 'connector/package.json'), 'utf8')).dependencies
const pkg = {
  name: 'dsh-yusho',
  version: VERSION,
  description: '鱼Sho 插件版：装进你的 DeepSeek Harness，左栏多一个“鱼Sho”入口（会话、圈子、助理、需要你…，每个功能都能开关），不改 DSH 原来的界面；和手机鱼Sho 同一个号。模型用 DSH 里配好的。',
  type: 'module',
  license: 'MIT',
  main: 'lib/host.mjs',
  exports: {
    '.': './lib/host.mjs',
    './client': './lib/client.js',
    // 后端子插件经一层出错保护（lib/safe-*.mjs）再交给 DSH
    './shoal-mobile': './lib/safe-shoal-mobile.mjs',
    './session-context': './lib/safe-session-context.mjs',
    './package.json': './package.json',
  },
  files: ['lib', 'backend', 'app', 'connector', 'dsh.patch.yml', 'README.md'],
  engines: { node: '>=22' },
  dependencies: {
    'nostr-tools': base['nostr-tools'], qrcode: base.qrcode, undici: base.undici, 'node-datachannel': '0.33.7',
    '@agentclientprotocol/sdk': conn['@agentclientprotocol/sdk'], zod: conn.zod,
  },
  keywords: ['deepseek-harness', 'dsh-plugin', 'yusho'],
  dsh: {
    engines: { dsh: '>=0.2.3-0' },
    // 这一版在哪个 DSH 上测过：用户的 DSH 比它新时，鱼Sho 页面顶上提示一句（照常加载），出错时交给 AI 的修复说明里也写上
    //   YUSHO_TESTED_DSH：另外在更新的 DSH 上也测过时写它（12-03：0.3.9 在 0.2.3-alpha.3 上测过）
    tested: process.env.YUSHO_TESTED_DSH || JSON.parse(fs.readFileSync(path.join(SRC, 'node_modules/@deepseek-ai/dsh/package.json'), 'utf8')).version,
    bundle: { patch: './dsh.patch.yml' },
    client: pcPkg.dsh.client,
  },
}
fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')

step('npm pack')
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const out = execFileSync(npm, ['pack', '--pack-destination', BUILD], { cwd: OUT, encoding: 'utf8', shell: process.platform === 'win32' }).trim().split(/\r?\n/).pop()
const tgz = path.join(BUILD, out)
step(`好了：${tgz}（${(fs.statSync(tgz).size / 1048576).toFixed(1)} MB）`)
