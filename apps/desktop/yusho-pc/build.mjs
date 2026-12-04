// 拼出电脑版界面插件 @local/yusho-pc 的 lib/client.js：
//   = 手机版界面（yusho-ui/lib/client.js，先跑 yusho-ui/build.mjs）的全部代码
//   - 手机版的 apply（注册 root 整页）改名留着不用
//   + 电脑版自己的样式（src/pc.css）和入口（src/pc.js：往 DSH 网页版的外壳里放入口和页面）
// 用法：node spike/dsh-pc/yusho-pc/build.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const here = path.dirname(fileURLToPath(import.meta.url))
const uiDir = path.resolve(here, '../../dsh-mobile/app/yusho-ui')
execFileSync(process.execPath, [path.join(uiDir, 'build.mjs')], { cwd: path.dirname(uiDir), stdio: 'inherit' })
let src = fs.readFileSync(path.join(uiDir, 'lib/client.js'), 'utf8')
const swap = (a, b) => { if (src.split(a).length !== 2) throw new Error('手机版界面的结构变了，找不到：' + a); src = src.replace(a, () => b) } // 用函数替换：b 里有 $& 这类写法也原样放进去
swap("id: '@local/yusho-ui',", "id: '@local/yusho-pc',")
swap('\nfunction apply(ctx) {', '\nfunction applyMobile(ctx) {')
swap("exports.name = 'yusho-ui'", "exports.name = 'yusho-pc'")
const face = 'data:image/webp;base64,' + fs.readFileSync(path.resolve(here, '../../../design/ip/sho-小脸-96.webp')).toString('base64')
// 电脑版的代码按顺序拼：骨架（kit）→ 各页 → 入口（pc.js，最后，apply 在这里）；样式：骨架（desk.css）→ 其它（pc.css）
const JS = ['kit.js', 'inbox.js', 'chats.js', 'circle.js', 'palette.js', 'task.js', 'work.js', 'plugins.js', 'sho.js', 'settings.js', 'pc.js', 'pin.js', 'phone.js'], CSS = ['desk.css', 'pc.css', 'chat.css', 'shell.css', 'pages.css']
const rd = (f) => (fs.existsSync(path.join(here, 'src', f)) ? fs.readFileSync(path.join(here, 'src', f), 'utf8') : '')
const pcJs = JS.map(rd).join(String.fromCharCode(10)).replace('__SHO_FACE__', face)
const pcCss = CSS.map(rd).join(String.fromCharCode(10))
const inject = `\n;(() => { if (!document.getElementById('yu-pc-style')) { const s = document.createElement('style'); s.id = 'yu-pc-style'; s.textContent = ${JSON.stringify(pcCss)}; document.head.appendChild(s) } })()\n` + pcJs + '\n'
swap("    exports.name = 'yusho-pc'", inject + "    exports.name = 'yusho-pc'")
// 同一作用域里的顶层重名会互相覆盖：电脑版新加的名字不许和手机版撞
const names = (s) => [...s.matchAll(/^(?:async )?function ([A-Za-z_$][\w$]*)|^(?:const|let) ([A-Za-z_$][\w$]*) =/gm)].map((m) => m[1] ?? m[2])
const mobile = new Set(names(fs.readFileSync(path.join(uiDir, 'src/app.js'), 'utf8') + fs.readdirSync(path.join(uiDir, 'src')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(uiDir, 'src', f), 'utf8')).join('\n')))
const clash = names(pcJs).filter((n) => n !== 'apply' && mobile.has(n))
if (clash.length) throw new Error('电脑版入口里的名字和手机版重了：' + clash.join('、'))
// 出错隔离（12-03，见 guard.js）：放进 DSH 插槽的组件都经 __yuReg 套错误边界；界面主体整个包进 try，apply 包一层
{
  const reg = (src.match(/\b(\w+)\.slots\.register\(/g) ?? []).length
  src = src.replace(/\b(\w+)\.slots\.register\(/g, '__yuReg($1.slots, ')
  if (!reg) throw new Error('没找到 slots.register：插槽登记的写法变了，出错隔离套不上')
  const head = "    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })\n"
  const tail = "    exports.name = 'yusho-pc'\n    exports.inject = ['slots']\n    exports.apply = apply\n    return module.exports"
  if (src.split(head).length !== 2 || src.split(tail).length !== 2) throw new Error('界面插件的开头 / 结尾变了，出错隔离套不上')
  const guard = fs.readFileSync(path.join(here, 'guard.js'), 'utf8')
  src = src.replace(head, () => head + guard + '    try { (function () {\n')
  src = src.replace(tail, () => "    exports.name = 'yusho-pc'\n    exports.inject = ['slots']\n    exports.apply = __yuSafeApply(apply)\n    })() } catch (e) { __yuNote('加载', e); exports.name = 'yusho-pc'; exports.inject = ['slots']; exports.apply = __yuFallbackApply }\n    return module.exports")
  console.log('出错隔离：' + reg + ' 处插槽登记套了保护')
}
try { new Function(src) } catch (e) { throw new Error('拼出来的代码有语法错误：' + e.message) }
fs.mkdirSync(path.join(here, 'lib'), { recursive: true })
fs.writeFileSync(path.join(here, 'lib/client.js'), src)
fs.writeFileSync(path.join(here, 'lib/index.js'), '// 电脑版界面只有前端部分\nexport const name = "yusho-pc"\nexport function apply() {}\n')
console.log('yusho-pc/lib/client.js', (src.length / 1024).toFixed(0), 'KB')
