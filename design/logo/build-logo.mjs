// 生成「鱼Sho」logo：矢量立体标题（原神式版式：大标题 + 上方角色位 + 下方英文副标题与徽记）
// 用法：node build-logo.mjs   （在 .tmp-font 目录运行，opentype.js 装在这里）
// 字体：站酷快乐体 ZCOOL KuaiLe（OFL，可商用，可嵌入 logo）
import fs from 'node:fs'
import opentype from 'opentype.js'

const OUT = '../design/logo'
fs.mkdirSync(OUT, { recursive: true })
const zcool = opentype.loadSync('fonts/ZCOOLKuaiLe-Regular.ttf')
const fred = opentype.loadSync('fonts/Fredoka.ttf')

const C = { blue: '#4B6BFB', deep: '#1E2A78', pale: '#D6E3FF', coral: '#FF8A4C', blush: '#FF9DB0' }

// ── 标题：「鱼」+「Sho」，同一字体，「鱼」略大、「Sho」略小并紧贴 ──
function titlePath(x, base) {
  const s1 = 300, s2 = 250
  const p1 = zcool.getPath('鱼', x, base, s1)
  const w1 = zcool.getAdvanceWidth('鱼', s1)
  const p2 = zcool.getPath('Sho', x + w1 - 6, base, s2)
  const w2 = zcool.getAdvanceWidth('Sho', s2)
  return { d: p1.toPathData(2) + ' ' + p2.toPathData(2), w: w1 - 6 + w2 }
}
const probe = titlePath(0, 0)
const W = 1200, H = 860, DY = 100  // DY：标题和副标题整体下移，给上方的角色留位置
const tx = (W - probe.w) / 2, base = 520
const T = titlePath(tx, base)

// ── 副标题 DSH-SHOSHO（字距加宽）──
function spaced(text, cx, y, size, track) {
  let total = 0; const glyphs = []
  for (const ch of text) { const w = fred.getAdvanceWidth(ch, size); glyphs.push([ch, w]); total += w + track }
  total -= track
  let x = cx - total / 2, d = ''
  for (const [ch, w] of glyphs) { d += fred.getPath(ch, x, y, size).toPathData(2) + ' '; x += w + track }
  return { d, total }
}
const sub = spaced('DSH-SHOSHO', W / 2, 640, 40, 14)

// ── 本体：大肥鱼 Sho（矢量占位；3D 出图后替换）──
const FISH = `
  <g id="sho">
    <path d="M58 98C40 84 26 66 16 52C12 47 5 49 6 56C9 72 16 86 24 98C16 110 9 124 6 140C5 147 12 149 16 144C26 130 40 112 58 98Z" fill="url(#f-tail)" stroke="${C.deep}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M118 40C112 24 98 14 80 13L46 12C40 12 38 18 43 21L58 30L44 39C39 42 41 48 47 47L96 44Z" fill="${C.coral}" stroke="${C.deep}" stroke-width="5" stroke-linejoin="round"/>
    <ellipse cx="116" cy="102" rx="74" ry="66" fill="url(#f-body)" stroke="${C.deep}" stroke-width="5"/>
    <clipPath id="f-clip"><ellipse cx="116" cy="102" rx="71.5" ry="63.5"/></clipPath>
    <g clip-path="url(#f-clip)"><path d="M40 124C70 150 160 156 196 118L200 180L36 180Z" fill="${C.pale}"/><ellipse cx="96" cy="58" rx="46" ry="22" fill="#fff" opacity=".35"/></g>
    <path d="M112 128C108 140 98 147 88 147C90 137 98 130 112 128Z" fill="url(#f-tail)" stroke="${C.deep}" stroke-width="4.5" stroke-linejoin="round"/>
    <ellipse cx="160" cy="114" rx="11" ry="7" fill="${C.blush}" opacity=".85"/>
    <circle cx="152" cy="86" r="17" fill="${C.deep}"/><circle cx="157" cy="79" r="6.5" fill="#fff"/><circle cx="146" cy="93" r="3" fill="#fff" opacity=".85"/>
    <path d="M174 108Q180 113 186 108" fill="none" stroke="${C.deep}" stroke-width="4.5" stroke-linecap="round"/>
  </g>`

// 鲸尾徽记（副标题两侧）：横向的两片尾叶，鲸鱼的尾巴是横着长的
const WHALE_TAIL = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-2.6 16C-2.4 11.4-1.8 8-0.4 5.2C-4.6 1.6-10.6-0.2-17.4 0.6C-20.4 1-22.2-1.4-20.4-3.4C-14.2-2.6-7.6-1.4-1.6 1.6L0 -0.6L1.6 1.6C7.6-1.4 14.2-2.6 20.4-3.4C22.2-1.4 20.4 1 17.4 0.6C10.6-0.2 4.6 1.6 0.4 5.2C1.8 8 2.4 11.4 2.6 16Z" fill="${C.blue}" stroke="${C.deep}" stroke-width="1.6" stroke-linejoin="round"/></g>`

const sparkle = (x, y, r, c = '#fff') => `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" fill="${c}"/>`
const bubble = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${C.pale}" fill-opacity=".55" stroke="${C.blue}" stroke-opacity=".55" stroke-width="2.5"/><circle cx="${x - r * .35}" cy="${y - r * .35}" r="${r * .22}" fill="#fff"/>`

const defs = `<defs>
  <linearGradient id="t-fill" x1="0" y1="${base - 230}" x2="0" y2="${base + 20}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#9DB8FF"/><stop offset=".45" stop-color="${C.blue}"/><stop offset="1" stop-color="#3048D8"/></linearGradient>
  <linearGradient id="f-body" x1="0" y1="36" x2="0" y2="168" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#6F8CFF"/><stop offset=".6" stop-color="${C.blue}"/><stop offset="1" stop-color="#3A55E6"/></linearGradient>
  <linearGradient id="f-tail" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3A55E6"/><stop offset="1" stop-color="${C.blue}"/></linearGradient>
  <clipPath id="t-clip"><path d="${T.d}"/></clipPath>
</defs>`

// 立体标题的层次：厚度（往下错位的深色层）→ 深色外描边 → 白色内描边 → 渐变字身 → 顶部玻璃高光
const depth = Array.from({ length: 7 }, (_, i) => `<path d="${T.d}" transform="translate(0 ${4 + i * 2.4})" fill="${C.deep}" stroke="${C.deep}" stroke-width="30" stroke-linejoin="round"/>`).join('')
const title = `<g id="title">
  ${depth}
  <path d="${T.d}" fill="${C.deep}" stroke="${C.deep}" stroke-width="30" stroke-linejoin="round"/>
  <path d="${T.d}" fill="#fff" stroke="#fff" stroke-width="15" stroke-linejoin="round"/>
  <path d="${T.d}" fill="url(#t-fill)"/>
  <g clip-path="url(#t-clip)"><ellipse cx="${W / 2}" cy="${base - 210}" rx="${probe.w * .62}" ry="95" fill="#fff" opacity=".42"/></g>
</g>`

const subtitle = (ink) => `<g id="subtitle">
  <path d="${sub.d}" fill="${ink}"/>
  <path d="M${W / 2 - sub.total / 2 - 190} 626H${W / 2 - sub.total / 2 - 70}M${W / 2 + sub.total / 2 + 70} 626H${W / 2 + sub.total / 2 + 190}" stroke="${ink}" stroke-width="3" stroke-linecap="round" opacity=".7"/>
  ${WHALE_TAIL(W / 2 - sub.total / 2 - 44, 622, 1.1)}
  ${WHALE_TAIL(W / 2 + sub.total / 2 + 44, 622, 1.1)}
</g>`

// 角色：Sho 酱从标题后面探出上半身，两只手搭在标题上沿（原神 logo 的结构）
// 探头图 1536×1024，透明底；外套在图里 y=735 处平切，手在 y≈705–805，左手 x≈615–715，右手 x≈820–925
const SHO = 'data:image/webp;base64,' + fs.readFileSync('../design/ip/sho-探头-v1.webp').toString('base64')
const CS = 0.55, CUT = 450            // CS：缩放；CUT：外套切口在画布上的 y，藏在「S」的上沿后面
const CT = CUT - 735 * CS, CL = W / 2 - 768 * CS
const img = (extra = '') => `<image href="${SHO}" x="${CL}" y="${CT}" width="${1536 * CS}" height="${1024 * CS}"${extra}/>`
const handBox = (x1, x2) => `<rect x="${CL + x1 * CS}" y="${CT + 700 * CS}" width="${(x2 - x1) * CS}" height="${130 * CS}"/>`
const charBack = `<g id="sho">${img()}</g>`
const charHands = `<clipPath id="hands">${handBox(605, 725)}${handBox(810, 935)}</clipPath><g id="sho-hands" clip-path="url(#hands)">${img()}</g>`
const deco = [sparkle(250, 230, 18), sparkle(960, 210, 22), sparkle(1010, 300, 12, C.coral), sparkle(205, 330, 11, C.coral), bubble(905, 140, 16), bubble(300, 160, 11), bubble(940, 92, 9)].join('')

const svg = (bg, dark) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="鱼Sho DSH-SHOSHO">
${defs}
${bg}
<g transform="translate(0 ${DY})">${deco}</g>
${charBack}
<g transform="translate(0 ${DY})">${title}
${subtitle(dark ? '#FFFFFF' : C.deep)}</g>
${charHands}
</svg>`

fs.writeFileSync(`${OUT}/鱼Sho-logo.svg`, svg(''))
fs.writeFileSync(`${OUT}/鱼Sho-logo-dark.svg`, svg('', true))
fs.writeFileSync(`${OUT}/鱼Sho-logo-preview.html`, `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#EEF3FF;display:grid;gap:0">
<div style="background:radial-gradient(circle at 50% 30%,#FFFFFF,#E2EAFF)">${svg('')}</div>
<div style="background:linear-gradient(#0E1640,#1E2A78)">${svg('', true)}</div></body>`)
console.log('ok', Math.round(probe.w))
