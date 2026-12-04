// 打包鱼Sho 电脑版（Windows）：拼出一个能直接运行的目录，再做成安装包。
//   node spike/dsh-pc/pack/pack.mjs          → D:/A-Claude-1/yusho-pc-build/YuSho/（直接双击 YuSho.exe 就能用）
//   node spike/dsh-pc/pack/pack.mjs --setup  → 再做安装包 D:/A-Claude-1/yusho-pc-build/鱼Sho-电脑版-<版本>-安装.exe
// 目录长这样：
//   YuSho.exe（外壳：窗口、托盘、开机启动、通知）+ WebView2 的三个 dll + icon / splash
//   runtime/node.exe（自带的 Node，不用用户装）
//   app/（DSH 网页版 + 鱼Sho 内核 + 电脑版界面插件，从测试目录 D:/A-Claude-1/dsh-pc 拿，先 build + deploy）
// 不放进去的：Codex / Claude Code 子 Agent 自带的程序（586 MB，用户自己装了 Codex / Claude Code 才用得上）、LibreOffice 的本机版（DSH 会退回 WASM 版）。
// 用户的数据不在安装目录：%APPDATA%\YuSho（身份、聊天记录、DSH 的任务记录、日志）。
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.resolve(here, '../../..')
const SRC = process.env.YUSHO_PC_ROOT || 'D:/A-Claude-1/dsh-pc'                       // 测试目录：DSH + 鱼Sho 插件 + 内核（deploy.mjs 放进去的）
const BUILD = process.env.YUSHO_PC_BUILD || 'D:/A-Claude-1/yusho-pc-build' // 打包输出目录
const OUT = path.join(BUILD, 'YuSho')
const SDK = path.join(BUILD, 'sdk/x')                     // WebView2 SDK（NuGet 包 Microsoft.Web.WebView2 解开的）
const CSC = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe'
const VERSION = /Shown = "([\d.]+)"/.exec(fs.readFileSync(path.join(here, 'YuSho.cs'), 'utf8'))[1]
const SKIP = new Set(['@openai/codex', '@openai/codex-win32-x64', '@anthropic-ai/claude-agent-sdk', '@anthropic-ai/claude-agent-sdk-win32-x64',
  '@deepseek-ai/dsh-subagent-codex', '@deepseek-ai/dsh-subagent-claude-code', '@deepseek-ai/libreoffice-kit-win32-x64'])
const t0 = Date.now(), step = (s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}`)

// 1) 界面插件拼好、部署进测试目录（和开发时一样的那一份）
step('拼界面、部署')
execFileSync(process.execPath, [path.join(REPO, 'spike/dsh-pc/yusho-pc/build.mjs')], { cwd: REPO, stdio: 'inherit' })
execFileSync(process.execPath, [path.join(REPO, 'spike/dsh-pc/deploy.mjs')], { cwd: REPO, stdio: 'inherit' })

// 2) 清空输出目录（只删我们自己的输出目录）
step('清空 ' + OUT)
fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(path.join(OUT, 'runtime'), { recursive: true })

// 3) Node、DSH + 内核
step('复制 Node ' + process.version)
fs.copyFileSync(process.execPath, path.join(OUT, 'runtime/node.exe'))
step('复制 DSH 和鱼Sho（去掉子 Agent 自带的程序、LibreOffice 本机版）')
const app = path.join(OUT, 'app')
fs.mkdirSync(app, { recursive: true })
for (const f of ['package.json']) fs.copyFileSync(path.join(SRC, f), path.join(app, f))
const skipNm = (p) => { const m = /node_modules[\\/]((@[^\\/]+[\\/])?[^\\/]+)$/.exec(p); return m && SKIP.has(m[1].replace(/\\/g, '/')) }
// 运行时用不到的：source map（.map）、第三方包的说明文档（DSH 自己的 README 插件页会显示，留着；.d.ts 也留着，DSH 的 Forge 会读）
const pruned = (p) => /\.map$/i.test(p) || (/\.(md|markdown)$/i.test(p) && !/node_modules[\\/]@(deepseek-ai|local)[\\/]/.test(p))
// 12-02 瘦身：DSH 的 79 个包各自带一份 zod 4.6.6（每份 8 MB、300 多个文件，合计 ~650 MB、2.7 万个文件），顶层有 4.6.7。
// 同一个大、小版本号，补丁版兼容：包里那一份不拷，都用顶层的（开发目录里拿掉试过：DSH 起得来、对话和工具调用都正常）。
// 版本对不上（DSH 以后升级了 zod）就照旧拷，不冒险
const zodVer = (p) => { try { return JSON.parse(fs.readFileSync(path.join(p, 'package.json'), 'utf8')).version.split('.').slice(0, 2).join('.') } catch { return null } }
const topZod = zodVer(path.join(SRC, 'node_modules/zod'))
let zodSkipped = 0
const dupZod = (p) => { if (!/node_modules[\\/]@deepseek-ai[\\/][^\\/]+[\\/]node_modules[\\/]zod$/.test(p)) return false; const v = zodVer(p); if (v && v === topZod) { zodSkipped++; return true } return false }
let files = 0
fs.cpSync(path.join(SRC, 'node_modules'), path.join(app, 'node_modules'), { recursive: true, dereference: true, filter: (p) => { if (skipNm(p) || pruned(p) || dupZod(p)) return false; files++; return true } })
step('没拷包里重复的 zod：' + zodSkipped + ' 份（都用顶层的 ' + topZod + '）')
fs.cpSync(path.join(SRC, 'app'), path.join(app, 'app'), { recursive: true, filter: (p) => !/[\\/](stage\.mjs|trace-run\.mjs|run-pc\.mjs)$/.test(p) })
fs.cpSync(path.join(SRC, 'connector'), path.join(app, 'connector'), { recursive: true })
for (const f of ['run.mjs', 'pc.patch.yml', 'backup.mjs']) fs.copyFileSync(path.join(REPO, 'spike/dsh-pc', f), path.join(app, f))
step(`复制了 ${files} 个文件`)

// 4) 图标（圆角方形，16–256）和启动页的图
step('图标')
const py = `
from PIL import Image, ImageDraw
src = Image.open(r'${path.join(REPO, 'design/ip/鱼Sho-图标-1024.png')}').convert('RGBA')
def rounded(img, r):
    m = Image.new('L', img.size, 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, img.size[0]-1, img.size[1]-1], radius=r, fill=255)
    out = img.copy(); out.putalpha(m); return out
big = rounded(src, int(1024*0.22))
big.save(r'${path.join(OUT, 'icon.ico')}', sizes=[(16,16),(20,20),(24,24),(32,32),(40,40),(48,48),(64,64),(96,96),(128,128),(256,256)])
big.resize((240,240), Image.LANCZOS).save(r'${path.join(OUT, 'splash.webp')}', 'WEBP', quality=90)
`
execFileSync('python', ['-c', py], { stdio: 'inherit' })

// 5) 外壳：.NET Framework 4.8 自带的编译器，WebView2 的 dll 放在旁边
step('编译外壳 YuSho.exe ' + VERSION)
const win = (p) => p.replace(/\//g, '\\')
execFileSync(CSC, ['-nologo', '-target:winexe', '-platform:x64', '-optimize+', '-codepage:65001', `-out:${win(path.join(OUT, 'YuSho.exe'))}`,
  `-win32icon:${win(path.join(OUT, 'icon.ico'))}`, `-win32manifest:${win(path.join(here, 'app.manifest'))}`,
  `-r:${win(path.join(SDK, 'lib/net462/Microsoft.Web.WebView2.Core.dll'))}`, `-r:${win(path.join(SDK, 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'))}`,
  '-r:System.Web.Extensions.dll', '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', win(path.join(here, 'YuSho.cs'))], { stdio: 'inherit' })
for (const f of ['lib/net462/Microsoft.Web.WebView2.Core.dll', 'lib/net462/Microsoft.Web.WebView2.WinForms.dll', 'runtimes/win-x64/native/WebView2Loader.dll']) fs.copyFileSync(path.join(SDK, f), path.join(OUT, path.basename(f)))
fs.writeFileSync(path.join(OUT, 'version.txt'), VERSION)

// 大小
let bytes = 0, n = 0
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { n++; bytes += fs.statSync(p).size } } }
walk(OUT)
step(`好了：${OUT}（${n} 个文件，${(bytes / 1048576).toFixed(0)} MB）`)

if (process.argv.includes('--setup')) {
  step('做安装包')
  execFileSync(process.execPath, [path.join(here, 'setup.mjs'), OUT, VERSION], { stdio: 'inherit' })
}
