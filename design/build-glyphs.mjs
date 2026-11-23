// 用 design/mascot.js 里的造型，重新生成图标精灵里的 #fish（实心剪影）和 #fish-line（底栏线性）
import fs from 'node:fs'
const m = fs.readFileSync('design/mascot.js', 'utf8')
const get = (n) => m.match(new RegExp(`const ${n} = '([^']+)'`))[1]
const SIL = get('SIL'), FIN = get('FIN_TOP'), FINL = get('FIN_TOP_LINE')
let ic = fs.readFileSync('design/icons.js', 'utf8')
const start = ic.indexOf('<mask id=\\"fish-eye\\"')
const lineStart = ic.indexOf('<symbol id=\\"fish-line\\"')
const end = ic.indexOf('</symbol>', lineStart) + '</symbol>'.length
if (start < 0 || lineStart < 0 || end < lineStart) throw new Error('fish symbols not found')
const q = (s) => s.replace(/"/g, '\\"')
const neu = q(`<mask id="fish-eye" maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="96"><rect width="128" height="96" fill="#fff"/><circle cx="94" cy="40" r="11" fill="#000"/></mask><symbol id="fish" viewBox="6 4 110 80"><g mask="url(#fish-eye)"><path d="${SIL}"/><path d="${FIN}"/></g></symbol><symbol id="fish-line" viewBox="2 0 118 88"><g fill="none" stroke="currentColor" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"><path d="${SIL}"/><path d="${FINL}"/></g><circle cx="94" cy="40" r="7" fill="currentColor"/></symbol>`)
ic = ic.slice(0, start) + neu + ic.slice(end)
fs.writeFileSync('design/icons.js', ic)
// 原型里剪影的宽高比跟着新 viewBox
let a = fs.readFileSync('prototype/app.html', 'utf8')
a = a.split('aspect-ratio: 110 / 78').join('aspect-ratio: 110 / 80').split('aspect-ratio: 118 / 86').join('aspect-ratio: 118 / 88')
fs.writeFileSync('prototype/app.html', a)
let c = fs.readFileSync('design/components.css', 'utf8')
c = c.split('114 / 82').join('110 / 80').split('110 / 78').join('110 / 80')
fs.writeFileSync('design/components.css', c)
console.log('ok')
