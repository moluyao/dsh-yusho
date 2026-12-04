// 把鱼Sho 电脑版部署到测试目录（默认 D:/A-Claude-1/dsh-pc），然后可以 node spike/dsh-pc/run.mjs 启动。
//   - 内核：spike/dsh-mobile/app 下的 *.mjs、技能、素材 → <ROOT>/app（和手机同一份代码，原样复制）
//   - 后端插件 @local/shoal-mobile、电脑版界面插件 @local/yusho-pc → <ROOT>/node_modules/@local/
// 绝不往 D:/ruanjian/dsh 写东西。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(process.env.YUSHO_PC_ROOT || 'D:/A-Claude-1/dsh-pc')
if (/ruanjian[\\/]dsh/i.test(ROOT)) throw new Error('不能部署到 D:/ruanjian/dsh')
if (!fs.existsSync(path.join(ROOT, 'node_modules/@deepseek-ai/dsh'))) throw new Error(ROOT + ' 里还没装 DSH')
const mob = path.resolve(here, '../dsh-mobile/app')
execFileSync(process.execPath, [path.join(here, 'yusho-pc/build.mjs')], { stdio: 'inherit' })
const cp = (a, b) => fs.cpSync(a, b, { recursive: true, force: true })
const appDir = path.join(ROOT, 'app')
fs.mkdirSync(appDir, { recursive: true })
for (const f of fs.readdirSync(mob)) if (f.endsWith('.mjs') && !/\.tmp\./.test(f)) cp(path.join(mob, f), path.join(appDir, f))
for (const d of ['skills', 'assets']) if (fs.existsSync(path.join(mob, d))) cp(path.join(mob, d), path.join(appDir, d))
cp(path.join(mob, 'index.html'), path.join(appDir, 'index.html'))
const local = path.join(ROOT, 'node_modules/@local')
fs.mkdirSync(local, { recursive: true })
cp(path.join(mob, 'shoal-mobile'), path.join(local, 'shoal-mobile'))
const pcDst = path.join(local, 'yusho-pc')
fs.rmSync(pcDst, { recursive: true, force: true })
fs.mkdirSync(pcDst, { recursive: true })
cp(path.join(here, 'yusho-pc/package.json'), path.join(pcDst, 'package.json'))
cp(path.join(here, 'yusho-pc/lib'), path.join(pcDst, 'lib'))
// 官方插件「登录与安全」（服务器版放公网时用）
const wlDst = path.join(local, 'yusho-web-login')
fs.rmSync(wlDst, { recursive: true, force: true })
cp(path.join(here, 'web-login'), wlDst)
// 接单用的连接器代码（connector/lib）：电脑版内核直接用它，依赖（nostr-tools、ACP SDK）在测试目录的 node_modules 里
const conn = path.resolve(here, '../../connector')
if (fs.existsSync(path.join(conn, 'lib/connector.mjs'))) { cp(path.join(conn, 'lib'), path.join(ROOT, 'connector/lib')); cp(path.join(conn, 'package.json'), path.join(ROOT, 'connector/package.json')) }
console.log('部署好了：' + ROOT)

// 远程直连（12-03）：node-datachannel（MPL-2.0）+ 这台机器的预编译包，从 spike/dsh-pc/vendor/ndc 解进测试目录（不跑 npm install，不动别的依赖）
{
  const V = path.join(here, 'vendor/ndc'), NM = path.join(ROOT, 'node_modules')
  const want = [['node-datachannel', 'node-datachannel-0.33.7.tgz'], ['detect-libc', 'detect-libc-2.0.4.tgz'], ['@node-datachannel/win32-x64-msvc', 'node-datachannel-win32-x64-msvc-0.33.7.tgz']]
  for (const [name, tgz] of want) {
    const dst = path.join(NM, name), pj = path.join(dst, 'package.json')
    let ok = false; try { ok = JSON.parse(fs.readFileSync(pj, 'utf8')).version === tgz.match(/-(\d+\.\d+\.\d+)\.tgz$/)[1] } catch {}
    if (ok) continue
    if (name === 'detect-libc' && fs.existsSync(pj)) continue // 别的包已经带了一份
    fs.rmSync(dst, { recursive: true, force: true }); fs.mkdirSync(dst, { recursive: true })
    execFileSync(process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:/Windows', 'System32/tar.exe') : 'tar', ['-xzf', path.join(V, tgz), '-C', dst, '--strip-components=1'], { stdio: 'inherit' })
    console.log('装上了 ' + name)
  }
}
