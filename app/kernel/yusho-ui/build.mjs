// 拼出 lib/client.js：DSH 前端插件的格式（window.__ModuleLoader__.load），不用打包工具。
// 内容 = 设计规范 tokens.css（去掉字体 @import，用手机系统字体）+ 界面样式 src/style.css + 图标 design/icons.js 里的 SVG + 界面代码 src/app.js
// 用法：node yusho-ui/build.mjs（stage.mjs 打包前会自动跑）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const design = path.resolve(here, '../../../../design')
const tokens = fs.readFileSync(path.join(design, 'tokens.css'), 'utf8').replace(/@import[^;]+;/g, '')
const css = tokens + '\n' + fs.readFileSync(path.join(here, 'src/style.css'), 'utf8')
const iconsJs = fs.readFileSync(path.join(design, 'icons.js'), 'utf8')
const m = /insertAdjacentHTML\('afterbegin', (".*")\)/s.exec(iconsJs)
if (!m) throw new Error('design/icons.js 的格式变了：找不到 SVG 精灵')
const icons = JSON.parse(m[1])
const app = fs.readFileSync(path.join(here, 'src/app.js'), 'utf8') + String.fromCharCode(10) + fs.readFileSync(path.join(here, 'src/agents.js'), 'utf8') // 电脑上 Agent 的头像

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
fs.writeFileSync(path.join(here, 'lib/client.js'), out)
console.log('yusho-ui/lib/client.js', (out.length / 1024).toFixed(0), 'KB')
