// 拼出 lib/client.js：DSH 前端插件的格式（window.__ModuleLoader__.load），不用打包工具。
// 内容 = 设计规范 tokens.css（去掉字体 @import，用手机系统字体）+ 界面样式 src/style.css + 图标 design/icons.js 里的 SVG + 界面代码 src/app.js
// 用法：node yusho-ui/build.mjs（stage.mjs 打包前会自动跑）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const design = path.resolve(here, '../../../../design')
const tokens = fs.readFileSync(path.join(design, 'tokens.css'), 'utf8').replace(/@import[^;]+;/g, '')
const css0 = tokens + '\n' + fs.readFileSync(path.join(here, 'src/style.css'), 'utf8')
  // 外观页里“海盐蓝”的预览框：用了自定义皮肤时根节点的颜色变量会漏进来，所以把默认（浅色）那一套变量再给预览框一份；
  // 每个预览框把自定义皮肤专用的几个变量清掉（自定义皮肤自己的预览会用 [data-skin="c…"] 重新给）
  + '\n.mock:not([data-skin]) {' + ((/:root\s*\{([\s\S]*?)\n\}/.exec(tokens) ?? [])[1] ?? '') + '}\n.mock { --bub-bg: initial; --bub-ink: initial; --bub-me-bg: initial; --bub-me-ink: initial; --btn-pri-bg: initial; }\n'
// 老手机（安卓 10 自带 Chrome 74 一类网页视图）：
//   · width / height: min(A, B) 老浏览器不认，会整条作废（比如形象图变得巨大）→ 前面先放一条老写法 A + max-B（意思一样），新浏览器照样用后面那条
//   · 再用 esbuild 把 inset 等新写法降成老写法
const legacyMin = (s) => s.replace(/(^|[;{\s])(width|height):\s*(min|max)\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)\s*(!important)?\s*;/g, (m0, pre, prop, fn, a, b, imp) => pre + prop + ': ' + a + (imp ? ' !important' : '') + '; ' + (fn === 'min' ? 'max-' : 'min-') + prop + ': ' + b + (imp ? ' !important' : '') + '; ' + prop + ': ' + fn + '(' + a + ', ' + b + ')' + (imp ? ' !important' : '') + ';')
const { transformSync: esbuildCss } = await import('./node_modules/esbuild/lib/main.js').then((x) => x.default ?? x)
const css = esbuildCss(legacyMin(css0), { loader: 'css', target: 'chrome74', legalComments: 'none' }).code
const iconsJs = fs.readFileSync(path.join(design, 'icons.js'), 'utf8')
const m = /insertAdjacentHTML\('afterbegin', (".*")\)/s.exec(iconsJs)
if (!m) throw new Error('design/icons.js 的格式变了：找不到 SVG 精灵')
let icons = JSON.parse(m[1])
// 小应用图标用的线条图标（Lucide，ISC）：src/app-glyphs.json 里的，加进同一个精灵，id 是 g-名字。线宽、圆头跟着 .i 的样式走
{
  const gp = path.join(here, 'src/app-glyphs.json'), g = fs.existsSync(gp) ? JSON.parse(fs.readFileSync(gp, 'utf8')) : {}
  const sym = Object.entries(g).map(([n, inner]) => '<symbol id="g-' + n + '" viewBox="0 0 24 24">' + inner + '</symbol>').join('')
  const k = icons.lastIndexOf('</svg>'); if (k < 0) throw new Error('图标精灵的格式变了：找不到 </svg>')
  icons = icons.slice(0, k) + sym + icons.slice(k)
}
// 英文界面的词典（中文原句 → 英文），由 v17-pc/i18n-extract.mjs 用模型批量翻；界面渲染时按语言替换
const I18N_EN = fs.existsSync(path.join(here, 'src/i18n-en.json')) ? fs.readFileSync(path.join(here, 'src/i18n-en.json'), 'utf8') : '{}'
const app = 'const I18N_EN = ' + I18N_EN + ';' + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/app.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/rich.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/agents.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/plan.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/task.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/chat.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/circle.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/ui5.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/voice.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/more.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/live.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/room.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/tour.js'), 'utf8') // voice.js：语音；more.js：引导、搜索、二维码、设置； ui5.js：头像、会话长按、表情、改名； circle.js：圈子； chat.js：聊天和群； agents.js：电脑上 Agent 的头像；plan.js：计划卡；task.js：任务页、任务详情、审批、记忆

// 几个文件拼在同一个作用域里：同名的函数会悄悄互相覆盖（以前踩过），同名的 const 会让整个界面报错。打包时就拦住
const names = [...app.matchAll(/^(?:async )?function ([A-Za-z_$][w$]*)|^(?:const|let) ([A-Za-z_$][w$]*) =/gm)].map((m) => m[1] ?? m[2])
const dup = names.filter((x, i) => x.length > 1 && names.indexOf(x) !== i) // 一个字母的是小应用模板字符串里压缩过的代码，不算
if (dup.length) throw new Error('界面代码里有重名的顶层定义：' + [...new Set(dup)].join('、'))

const out = `/* 鱼Sho 手机版界面（DSH 前端插件）。由 yusho-ui/build.mjs 生成，别直接改；改 src/ 里的文件 */
window.__ModuleLoader__.load({
  id: '@local/yusho-ui',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })
    // 样式和图标只放一次；深浅色跟随系统
    if (!document.getElementById('yu-style')) {
      const s = document.createElement('style'); s.id = 'yu-style'; s.textContent = ${JSON.stringify(css)}; document.head.appendChild(s)
      document.body.insertAdjacentHTML('afterbegin', ${JSON.stringify(icons)})
      const mq = matchMedia('(prefers-color-scheme: dark)'), setTheme = () => { document.documentElement.dataset.theme = mq.matches ? 'dark' : 'light' }
      setTheme(); mq.addEventListener('change', setTheme)
    }
${app}
    exports.name = 'yusho-ui'
    exports.inject = ['slots']
    exports.apply = apply
    return module.exports
  },
})
`
// 拼好后先编译一遍：有语法错误（比如字符串里混进了换行）就别交出去，免得手机上整个界面白屏
try { new Function(out) } catch (e) { throw new Error('拼出来的界面代码有语法错误：' + e.message) }
fs.mkdirSync(path.join(here, 'lib'), { recursive: true }); fs.writeFileSync(path.join(here, 'lib/client.js'), out)
console.log('yusho-ui/lib/client.js', (out.length / 1024).toFixed(0), 'KB')
