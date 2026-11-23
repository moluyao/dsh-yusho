// 从 design/mascot.js 生成独立的 App 图标 SVG（网页图标、以后导出各尺寸 PNG 用）
import fs from 'node:fs'
import vm from 'node:vm'
let defsHTML = ''
const document = { body: { insertAdjacentHTML: (_, h) => { defsHTML = h } }, getElementById: () => null, addEventListener() {} }
const ctx = { window: {}, document }
vm.runInNewContext(fs.readFileSync('design/mascot.js', 'utf8'), ctx)
const S = ctx.window.SHOAL
S.defs()
const defs = defsHTML.match(/<defs>[\s\S]*<\/defs>/)[0]
const svg = S.icon({ size: 1024 }).replace(/<svg ([^>]*)>/, `<svg xmlns="http://www.w3.org/2000/svg" $1>${defs}`).replace(/ class="shoal-icon [^"]*"/, '')
fs.writeFileSync('design/app-icon.svg', svg)
console.log('design/app-icon.svg', svg.length, 'bytes')
