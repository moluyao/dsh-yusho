// 读 zip（PPT、Word、Excel 都是 zip 包）：只读中央目录 + 解压单个条目，不用第三方库
import fs from 'node:fs'
import zlib from 'node:zlib'

/** 打开一个 zip：返回 { names, read(name) → Buffer|null }。条目超过 20 MB 不解（防炸弹） */
export function openZip(file) {
  const buf = fs.readFileSync(file)
  let e = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break }
  if (e < 0) throw new Error('不是 zip 文件')
  const count = buf.readUInt16LE(e + 10), cdOff = buf.readUInt32LE(e + 16), ents = new Map()
  for (let p = cdOff, k = 0; k < count && p + 46 <= buf.length; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lho = buf.readUInt32LE(p + 42)
    ents.set(buf.subarray(p + 46, p + 46 + nl).toString('utf8'), { method, csize, usize, lho })
    p += 46 + nl + xl + cl
  }
  return {
    names: [...ents.keys()],
    read(name) {
      const x = ents.get(name); if (!x || x.usize > 20_000_000) return null
      const nl = buf.readUInt16LE(x.lho + 26), xl = buf.readUInt16LE(x.lho + 28), start = x.lho + 30 + nl + xl, data = buf.subarray(start, start + x.csize)
      return x.method === 0 ? Buffer.from(data) : x.method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: 20_000_000 }) : null
    },
  }
}

const unxml = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&')
const rels = (z, file) => { const m = new Map(), dir = file.replace(/[^/]+$/, ''), x = z.read(dir + '_rels/' + file.slice(dir.length) + '.rels'); if (!x) return m; for (const r of x.toString('utf8').matchAll(/<Relationship\b[^>]*>/g)) { const id = /Id="([^"]+)"/.exec(r[0])?.[1], t = /Target="([^"]+)"/.exec(r[0])?.[1]; if (id && t) m.set(id, t.startsWith('/') ? t.slice(1) : normalize(dir + t)) } return m }
const normalize = (p) => { const out = []; for (const s of p.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s) } return out.join('/') }
const nat = (a, b) => (parseInt(/(\d+)\.xml$/.exec(a)?.[1]) || 0) - (parseInt(/(\d+)\.xml$/.exec(b)?.[1]) || 0)

/** PPT：每页的标题、文字（按段落）、图片（zip 里的路径） */
function pptx(z) {
  const slides = z.names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(nat), ctx = pptCtx(z)
  return { kind: 'pptx', slides: slides.slice(0, 200).map((n) => {
    const x = z.read(n).toString('utf8'), r = rels(z, n), paras = []
    let title = ''
    for (const sp of x.matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g)) {
      const isTitle = /<p:ph[^>]*type="(title|ctrTitle)"/.test(sp[0])
      const ps = [...sp[0].matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)].map((p) => ({ t: [...p[0].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => unxml(t[1])).join(''), lvl: +(/<a:pPr[^>]*lvl="(\d)"/.exec(p[0])?.[1] ?? 0) })).filter((p) => p.t.trim())
      if (isTitle && !title) title = ps.map((p) => p.t).join(' ')
      else paras.push(...ps)
    }
    for (const t of x.matchAll(/<a:tbl>[\s\S]*?<\/a:tbl>/g)) for (const row of t[0].matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)) paras.push({ t: [...row[0].matchAll(/<a:tc\b[\s\S]*?<\/a:tc>/g)].map((c) => [...c[0].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((q) => unxml(q[1])).join('')).join(' ｜ '), lvl: 0 })
    const images = [...x.matchAll(/r:embed="([^"]+)"/g)].map((m) => r.get(m[1])).filter((p) => p && /\.(png|jpe?g|gif|webp|bmp)$/i.test(p))
    const notesN = [...r.values()].find((p) => /notesSlide/.test(p)), notes = notesN && z.read(notesN) ? [...z.read(notesN).toString('utf8').matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g)].filter((sp) => !/type="(sldNum|sldImg|hdr|ftr|dt)"/.test(sp[0])).map((sp) => [...sp[0].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => unxml(t[1])).join('')).join('\n').trim() : ''
    if (!title && paras.length > 1 && paras[0].t.length <= 40) title = paras.shift().t // 没有标题占位的：第一行当标题
    return { title, paras: paras.slice(0, 60), images: [...new Set(images)].slice(0, 6), notes: notes.slice(0, 1000), ...slideLayout(z, n, x, r, ctx) }
  }) }
}

// ── PPT 按原版式：每个文本框、图片、表格的位置大小（EMU）、文字的字号颜色粗细对齐、填充色、背景。
//    占位符没写位置的，到版式（layout）、母版（master）里找同类型的占位符。主题色（accent1、tx1…）从主题里取
const attr = (s, k) => new RegExp('\\b' + k + '="([^"]*)"').exec(s)?.[1]
function pptCtx(z) {
  const pres = z.read('ppt/presentation.xml')?.toString('utf8') ?? '', sz = /<p:sldSz\b[^>]*>/.exec(pres)?.[0] ?? ''
  const theme = z.names.find((n) => /^ppt\/theme\/theme\d+\.xml$/.test(n)), th = theme ? z.read(theme).toString('utf8') : '', clr = {}
  for (const m of (/<a:clrScheme\b[\s\S]*?<\/a:clrScheme>/.exec(th)?.[0] ?? '').matchAll(/<a:(dk1|lt1|dk2|lt2|accent\d|hlink|folHlink)>([\s\S]*?)<\/a:\1>/g)) clr[m[1]] = /srgbClr val="([0-9A-Fa-f]{6})"/.exec(m[2])?.[1] ?? attr(m[2], 'lastClr') ?? (/val="window"/.test(m[2]) ? 'FFFFFF' : '000000')
  Object.assign(clr, { tx1: clr.dk1, bg1: clr.lt1, tx2: clr.dk2, bg2: clr.lt2 })
  return { w: +(attr(sz, 'cx') ?? 12192000), h: +(attr(sz, 'cy') ?? 6858000), clr, cache: new Map() }
}
const colorOf = (s, ctx) => { if (!s) return null; const rgb = /<a:srgbClr val="([0-9A-Fa-f]{6})"/.exec(s)?.[1]; if (rgb) return '#' + rgb; const sc = /<a:schemeClr val="(\w+)"/.exec(s)?.[1]; return sc && ctx.clr[sc] ? '#' + ctx.clr[sc] : null }
const xfrmOf = (s) => { const off = /<a:off x="(-?\d+)" y="(-?\d+)"/.exec(s), ext = /<a:ext cx="(\d+)" cy="(\d+)"/.exec(s); return off && ext ? { x: +off[1], y: +off[2], w: +ext[1], h: +ext[2] } : null }
const phOf = (s) => { const p = /<p:ph\b[^>]*>/.exec(s)?.[0]; return p ? { type: attr(p, 'type') ?? 'body', idx: attr(p, 'idx') } : null }
/** 版式、母版里的占位符：位置、默认字号 */
function phMap(z, file, ctx) {
  if (ctx.cache.has(file)) return ctx.cache.get(file)
  const x = z.read(file)?.toString('utf8') ?? '', out = []
  for (const sp of x.matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g)) { const ph = phOf(sp[0]); if (ph) out.push({ ...ph, xf: xfrmOf(/<p:spPr\b[\s\S]*?<\/p:spPr>/.exec(sp[0])?.[0] ?? ''), sz: +(/<a:lvl1pPr\b[\s\S]*?<a:defRPr\b[^>]*\bsz="(\d+)"/.exec(sp[0])?.[1] ?? 0) || null, algn: /<a:lvl1pPr\b[^>]*algn="(\w+)"/.exec(sp[0])?.[1], color: colorOf(/<a:lvl1pPr\b[\s\S]*?<\/a:lvl1pPr>/.exec(sp[0])?.[0], ctx) }) }
  const bg = /<p:bg>[\s\S]*?<\/p:bg>/.exec(x)?.[0]
  const r = { phs: out, bg, rels: rels(z, file), x }
  ctx.cache.set(file, r); return r
}
function slideLayout(z, n, x, r, ctx) {
  const layoutF = [...r.values()].find((p) => /slideLayouts\//.test(p)), lay = layoutF ? phMap(z, layoutF, ctx) : null
  const masterF = layoutF ? [...lay.rels.values()].find((p) => /slideMasters\//.test(p)) : null, mas = masterF ? phMap(z, masterF, ctx) : null
  const findPh = (ph) => { for (const L of [lay, mas]) { if (!L) continue; const hit = L.phs.find((q) => ph.idx != null && q.idx === ph.idx && q.type === ph.type) ?? L.phs.find((q) => q.type === ph.type) ?? (ph.type === 'body' || ph.type === 'obj' ? L.phs.find((q) => q.idx === ph.idx) : null); if (hit?.xf) return hit } return null }
  const titleSz = mas ? +(/<p:titleStyle>[\s\S]*?<a:defRPr\b[^>]*\bsz="(\d+)"/.exec(mas.x)?.[1] ?? 0) || 4400 : 4400, bodySz = mas ? +(/<p:bodyStyle>[\s\S]*?<a:defRPr\b[^>]*\bsz="(\d+)"/.exec(mas.x)?.[1] ?? 0) || 2800 : 2800
  // 背景：这一页 > 版式 > 母版
  const bgX = /<p:bg>[\s\S]*?<\/p:bg>/.exec(x)?.[0] ?? lay?.bg ?? mas?.bg, bgRels = /<p:bg>/.test(x) ? r : lay?.bg ? lay.rels : mas?.rels
  const bgImg = bgX && /r:embed="([^"]+)"/.exec(bgX)?.[1], bg = { color: colorOf(bgX, ctx) ?? (/<p:bgRef\b[\s\S]*?<\/p:bgRef>/.test(bgX ?? '') ? colorOf(/<p:bgRef\b[\s\S]*?<\/p:bgRef>/.exec(bgX)[0], ctx) : null), img: bgImg ? bgRels?.get(bgImg) : null }
  const items = []
  const tree = /<p:spTree>[\s\S]*<\/p:spTree>/.exec(x)?.[0] ?? ''
  // 组合形状：子元素的坐标按组的 chOff/chExt 换算
  const walk = (xml, tf) => {
    for (const m of xml.matchAll(/<p:grpSp>([\s\S]*?)<\/p:grpSp>|<p:sp>([\s\S]*?)<\/p:sp>|<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>|<p:pic>([\s\S]*?)<\/p:pic>|<p:pic\b[^>]*>([\s\S]*?)<\/p:pic>|<p:graphicFrame>([\s\S]*?)<\/p:graphicFrame>|<p:graphicFrame\b[^>]*>([\s\S]*?)<\/p:graphicFrame>/g)) {
      if (items.length > 120) return
      const at = (xf) => (xf ? { x: tf.ox + (xf.x - tf.cx) * tf.sx, y: tf.oy + (xf.y - tf.cy) * tf.sy, w: xf.w * tf.sx, h: xf.h * tf.sy } : null)
      if (m[1] != null) {
        const g = /<p:grpSpPr>[\s\S]*?<\/p:grpSpPr>/.exec(m[1])?.[0] ?? '', off = xfrmOf(g), ch = /<a:chOff x="(-?\d+)" y="(-?\d+)"\/>[\s\S]*?<a:chExt cx="(\d+)" cy="(\d+)"/.exec(g)
        const inner = m[1].replace(/^[\s\S]*?<\/p:grpSpPr>/, '')
        if (off && ch) { const o = at(off); walk(inner, { ox: o.x, oy: o.y, cx: +ch[1], cy: +ch[2], sx: o.w / (+ch[3] || 1), sy: o.h / (+ch[4] || 1) }) } else walk(inner, tf)
        continue
      }
      const sp = m[2] ?? m[3], pic = m[4] ?? m[5], gf = m[6] ?? m[7]
      if (pic != null) { const xf = at(xfrmOf(/<p:spPr\b[\s\S]*?<\/p:spPr>/.exec(pic)?.[0] ?? '')), e = /r:embed="([^"]+)"/.exec(pic)?.[1], src = e && r.get(e); if (xf && src && /\.(png|jpe?g|gif|webp|bmp)$/i.test(src)) items.push({ type: 'img', ...xf, src }); continue }
      if (gf != null) { const xf = at(xfrmOf(/<p:xfrm>[\s\S]*?<\/p:xfrm>/.exec(gf)?.[0] ?? '')); const tbl = /<a:tbl>[\s\S]*?<\/a:tbl>/.exec(gf)?.[0]; if (xf && tbl) items.push({ type: 'table', ...xf, rows: [...tbl.matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)].slice(0, 40).map((row) => [...row[0].matchAll(/<a:tc\b[\s\S]*?<\/a:tc>/g)].map((c) => [...c[0].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((q) => unxml(q[1])).join(''))) }); continue }
      if (sp == null) continue
      const ph = phOf(sp), base = ph ? findPh(ph) : null
      if (ph && /^(sldNum|dt|ftr|hdr)$/.test(ph.type)) continue
      const spPr = /<p:spPr\b[\s\S]*?<\/p:spPr>/.exec(sp)?.[0] ?? '', xf = at(xfrmOf(spPr) ?? base?.xf ?? null); if (!xf) continue
      const fill = /<a:noFill\/>/.test(spPr) ? null : colorOf(/<a:solidFill>[\s\S]*?<\/a:solidFill>/.exec(spPr.replace(/<a:ln\b[\s\S]*?<\/a:ln>/, ''))?.[0], ctx)
      const line = colorOf(/<a:ln\b[\s\S]*?<\/a:ln>/.exec(spPr)?.[0], ctx), round = /prstGeom prst="(roundRect|ellipse)"/.exec(spPr)?.[1]
      const isTitle = ph && /title|ctrTitle/i.test(ph.type), defSz = base?.sz ?? (isTitle ? titleSz : ph ? bodySz : 1800)
      const body = /<p:txBody>[\s\S]*?<\/p:txBody>/.exec(sp)?.[0] ?? '', bodyPr = /<a:bodyPr\b[^>]*\/?>/.exec(body)?.[0] ?? '', scale = +(/<a:normAutofit fontScale="(\d+)"/.exec(body)?.[1] ?? 100000) / 100000
      const paras = [...body.matchAll(/<a:p>([\s\S]*?)<\/a:p>|<a:p\/>/g)].map((p) => {
        const pp = p[1] ?? '', pPr = /<a:pPr\b[^>]*\/?>(?:[\s\S]*?<\/a:pPr>)?/.exec(pp)?.[0] ?? ''
        const runs = [...pp.matchAll(/<a:r>([\s\S]*?)<\/a:r>|<a:br\/>|<a:fld\b[\s\S]*?<\/a:fld>/g)].map((q) => {
          if (q[0] === '<a:br/>') return { t: '\n' }
          const rPr = /<a:rPr\b[^>]*\/?>(?:[\s\S]*?<\/a:rPr>)?/.exec(q[0])?.[0] ?? ''
          return { t: unxml(/<a:t>([\s\S]*?)<\/a:t>/.exec(q[0])?.[1] ?? ''), sz: Math.round((+(attr(rPr, 'sz') ?? 0) || defSz) * scale), b: attr(rPr, 'b') === '1' || undefined, i: attr(rPr, 'i') === '1' || undefined, u: attr(rPr, 'u') && attr(rPr, 'u') !== 'none' || undefined, color: colorOf(rPr, ctx) ?? undefined }
        })
        return { algn: attr(pPr, 'algn') ?? base?.algn, lvl: +(attr(pPr, 'lvl') ?? 0), bullet: /<a:buNone\/>/.test(pPr) ? false : /<a:buChar\b|<a:buAutoNum\b/.test(pPr) || (ph && !isTitle && ph.type !== 'subTitle' && ph.type !== 'ctrTitle' ? true : false), runs, sz: Math.round(defSz * scale) }
      })
      if (!fill && !line && !paras.some((p) => p.runs.some((q) => q.t.trim()))) continue
      items.push({ type: 'text', ...xf, fill, line, round, anchor: attr(bodyPr, 'anchor') ?? (isTitle ? 'ctr' : 't'), vert: /vert="(vert|eaVert)"/.test(bodyPr) || undefined, color: base?.color ?? (isTitle || ph ? colorOf('<a:schemeClr val="tx1"/>', ctx) : null), paras })
    }
  }
  walk(tree, { ox: 0, oy: 0, cx: 0, cy: 0, sx: 1, sy: 1 })
  return { w: ctx.w, h: ctx.h, bg, items }
}
/** Word：段落（标题级别、列表）、表格、图片 */
function docx(z) {
  const x = z.read('word/document.xml')?.toString('utf8'); if (!x) throw new Error('Word 文件里没有正文')
  const r = rels(z, 'word/document.xml'), blocks = []
  const body = x.slice(x.indexOf('<w:body'))
  for (const m of body.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>/g)) {
    if (blocks.length > 3000) break
    if (m[0].startsWith('<w:tbl')) { blocks.push({ table: [...m[0].matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)].slice(0, 200).map((row) => [...row[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((c) => [...c[0].matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g)].map((t) => unxml(t[1])).join(''))) }); continue }
    const t = [...m[0].matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)].map((q) => (q[1] != null ? unxml(q[1]) : q[0] === '<w:tab/>' ? '\t' : '\n')).join('')
    const style = /<w:pStyle w:val="([^"]+)"/.exec(m[0])?.[1] ?? '', h = /^(Heading|heading|标题)\s?(\d)$/.exec(style)?.[2] ?? (/^Title$/i.test(style) ? '1' : null)
    const img = [...m[0].matchAll(/r:embed="([^"]+)"/g)].map((q) => r.get(q[1])).filter(Boolean)
    if (t.trim() || img.length) blocks.push({ t, h: h ? +h : 0, list: /<w:numPr>/.test(m[0]), images: img })
  }
  return { kind: 'docx', blocks }
}
/** Excel：每张表的前 300 行、40 列 */
function xlsx(z) {
  const ss = z.read('xl/sharedStrings.xml')?.toString('utf8') ?? '', strs = [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => [...m[1].matchAll(/<t(?: [^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => unxml(t[1])).join(''))
  const wb = z.read('xl/workbook.xml')?.toString('utf8') ?? '', wr = rels(z, 'xl/workbook.xml')
  const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({ name: unxml(/name="([^"]+)"/.exec(m[0])?.[1] ?? ''), file: wr.get(/r:id="([^"]+)"/.exec(m[0])?.[1]) })).filter((s) => s.file).slice(0, 20)
  const col = (ref) => { let n = 0; for (const ch of /^[A-Z]+/.exec(ref)?.[0] ?? 'A') n = n * 26 + ch.charCodeAt(0) - 64; return n - 1 }
  return { kind: 'xlsx', sheets: sheets.map((s) => {
    const x = z.read(s.file)?.toString('utf8') ?? '', rows = []
    for (const r of x.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      if (rows.length >= 300) break
      const row = []
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /r="([A-Z]+\d+)"/.exec(c[1])?.[1], t = /t="([^"]+)"/.exec(c[1])?.[1], v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? '')?.[1], is = /<is>([\s\S]*?)<\/is>/.exec(c[2] ?? '')?.[1]
        const i = ref ? col(ref) : row.length; if (i >= 40) continue
        row[i] = t === 's' ? strs[+v] ?? '' : t === 'inlineStr' ? unxml((is ?? '').replace(/<[^>]+>/g, '')) : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : unxml(v ?? '')
      }
      rows.push(Array.from(row, (x) => x ?? ''))
    }
    return { name: s.name, rows }
  }) }
}

/** 给手机上的预览用：pptx / docx / xlsx 读成结构化的内容 */
export function previewOffice(file) {
  const ext = file.toLowerCase().split('.').pop(), z = openZip(file)
  if (ext === 'pptx') return pptx(z)
  if (ext === 'docx') return docx(z)
  if (ext === 'xlsx') return xlsx(z)
  throw new Error('不认识的格式')
}
/** 取包里的一张图（PPT、Word 里的图片） */
export function zipImage(file, entry) {
  if (!/^(ppt|word|xl)\/media\/[^/]+\.(png|jpe?g|gif|webp|bmp)$/i.test(entry)) return null
  return openZip(file).read(entry)
}
