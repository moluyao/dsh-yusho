// 打鱼Sho 服务器版（网页版）的 npm 包：node spike/dsh-pc/server/pack-server.mjs → D:/A-Claude-1/yusho-pc-build/yusho-server-<版本>.tgz（包名 @yusho/server）
// 装法和 DSH 官方网页版一样：npm i -g @yusho/server（发布前先用 tgz），然后 yusho。
// 包里：bin/yusho.mjs（命令）、run.mjs + pc.patch.yml（和电脑版同一套启动）、app/（鱼Sho 内核）、connector/（接单）、
//       node_modules/@local/{shoal-mobile,yusho-pc}（鱼Sho 的 DSH 插件，随包带着，不在 npm 上）。
// DSH 本身和其它依赖装的时候从 npm 拉，按服务器的系统装对应的本机模块（Linux / macOS / Windows 都行）。
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const VERSION = '0.1.20' // 和电脑版同一套代码，版本号跟电脑版走
const here = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.resolve(here, '../../..')
const SRC = process.env.YUSHO_PC_ROOT || 'D:/A-Claude-1/dsh-pc'                  // 部署好的测试目录（内核、插件都在这）
const BUILD = process.env.YUSHO_PC_BUILD || 'D:/A-Claude-1/yusho-pc-build' // 打包输出目录
const OUT = path.join(BUILD, 'server-pkg')
const step = (s) => console.log('[server] ' + s)

step('拼界面、部署')
execFileSync(process.execPath, [path.join(REPO, 'spike/dsh-pc/deploy.mjs')], { cwd: REPO, stdio: 'inherit' })

step('清空 ' + OUT)
fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
const cp = (a, b, filter) => fs.cpSync(a, b, { recursive: true, filter })
cp(path.join(here, 'bin'), path.join(OUT, 'bin'))
fs.copyFileSync(path.join(here, 'README.md'), path.join(OUT, 'README.md'))
for (const f of ['run.mjs', 'pc.patch.yml', 'backup.mjs']) fs.copyFileSync(path.join(REPO, 'spike/dsh-pc', f), path.join(OUT, f))
cp(path.join(SRC, 'app'), path.join(OUT, 'app'), (p) => !/[\\/](stage\.mjs|trace-run\.mjs|run-pc\.mjs|ed\d*\.tmp\.mjs)$/.test(p))
cp(path.join(SRC, 'connector/lib'), path.join(OUT, 'connector/lib'))
for (const n of ['shoal-mobile', 'yusho-pc', 'yusho-web-login']) cp(path.join(SRC, 'node_modules/@local', n), path.join(OUT, 'node_modules/@local', n))
// 随包带的插件：去掉它们自己声明的依赖 / 对等依赖。npm 会把“随包依赖”的依赖也当成随包的，包里没有就装成空目录（DSH 起不来）；
// 这些（cordis、dsh-shell…）运行时从 DSH 自己的依赖树里找到
for (const n of ['shoal-mobile', 'yusho-pc', 'yusho-web-login']) { const f = path.join(OUT, 'node_modules/@local', n, 'package.json'), j = JSON.parse(fs.readFileSync(f, 'utf8')); for (const k of ['dependencies', 'peerDependencies', 'optionalDependencies', 'devDependencies']) delete j[k]; fs.writeFileSync(f, JSON.stringify(j, null, 2) + String.fromCharCode(10)) }
const ver = (n) => JSON.parse(fs.readFileSync(path.join(OUT, 'node_modules/@local', n, 'package.json'), 'utf8')).version
const base = JSON.parse(fs.readFileSync(path.join(SRC, 'package.json'), 'utf8')).dependencies
const conn = JSON.parse(fs.readFileSync(path.join(REPO, 'connector/package.json'), 'utf8')).dependencies

const pkg = {
  name: '@yusho/server',
  version: VERSION,
  description: '鱼Sho 服务器版：完整的 DeepSeek Harness 网页版 + 鱼Sho（会话、圈子、Sho 酱、工作台、接单），装在服务器上用浏览器打开',
  type: 'module',
  bin: { yusho: 'bin/yusho.mjs' },
  engines: { node: '>=24.11' },
  files: ['bin', 'app', 'connector', 'run.mjs', 'pc.patch.yml', 'backup.mjs', 'README.md'],
  homepage: 'https://yusho.chat',
  // DSH 版本固定：鱼Sho 的补丁按这一版写；Codex / Claude Code 子 Agent 不默认带（用户自己装了 Codex / Claude Code 再加）
  dependencies: {
    '@deepseek-ai/dsh': base['@deepseek-ai/dsh'],
    'nostr-tools': base['nostr-tools'], qrcode: base.qrcode, undici: base.undici, 'node-datachannel': '0.33.7',
    '@agentclientprotocol/sdk': conn['@agentclientprotocol/sdk'], zod: conn.zod,
    '@local/shoal-mobile': ver('shoal-mobile'), '@local/yusho-pc': ver('yusho-pc'), '@local/yusho-web-login': ver('yusho-web-login'),
  },
  bundleDependencies: ['@local/shoal-mobile', '@local/yusho-pc', '@local/yusho-web-login'],
  license: 'MIT',
}
fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')

step('npm pack')
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const out = execFileSync(npm, ['pack', '--pack-destination', BUILD], { cwd: OUT, encoding: 'utf8', shell: process.platform === 'win32' }).trim().split(/\r?\n/).pop()
const tgz = path.join(BUILD, out)
step(`好了：${tgz}（${(fs.statSync(tgz).size / 1048576).toFixed(1)} MB）`)
