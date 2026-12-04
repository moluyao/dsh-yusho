// ── 对话里的富内容：Markdown（段落、标题、列表、引用、表格、链接、图片）+ 代码块（能复制）+ dsh-ui 卡片（图表、指标、对比……）
//    dsh-ui 和 dsh-Go 的写法一致：模型在回复里写 ```dsh-ui 代码块，里面是一份 JSON（组件树），这里画成卡片。
//    要不要画、画什么由模型自己决定；我们只负责“写了就画得出来”。写错了的部分换成一行灰字，其余照画；整块解析不了就按代码显示
//    边写边显示时：没写完的代码块照常显示已有的部分；没写完的 dsh-ui 先占个位，写完再画

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const safeUrl = (u) => (/^https?:\/\//i.test(u) ? u : null)
/** 一行里的格式：代码、链接、图片、加粗、斜体、删除线、裸链接 */
function inl(t) {
  const codes = []
  let s = esc(t).replace(/`([^`]+)`/g, (_, c) => '\u0000' + (codes.push('<code>' + c + '</code>') - 1) + '\u0000')
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, u) => { const x = safeUrl(u.replace(/&amp;/g, '&')); return x ? '<img class="mdimg" loading="lazy" alt="' + alt + '" src="' + esc(x) + '">' : alt })
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, u) => { const x = safeUrl(u.replace(/&amp;/g, '&')); return x ? '<a href="' + esc(x) + '" data-ext="1">' + txt + '</a>' : txt })
  s = s.replace(/(^|[\s（(：:，,])(https?:\/\/[^\s<>"）)，。]+)/g, (m, pre, u) => pre + '<a href="' + u + '" data-ext="1">' + u + '</a>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/__([^_]+)__/g, '<b>$1</b>').replace(/~~([^~]+)~~/g, '<s>$1</s>')
  s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<i>$2</i>')
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[+i])
}
/** 不含代码块的一段 Markdown → HTML（都转义过，只生成自己的标签） */
function mdProse(src) {
  const out = []; let tbl = null, list = null, quote = null
  const flush = () => {
    if (tbl) { out.push('<div class="mdtbl"><table>' + tbl.map((r, j) => '<tr>' + r.map((c) => (j ? '<td>' : '<th>') + inl(c) + (j ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</table></div>'); tbl = null }
    if (list) { out.push('<' + list.tag + '>' + list.items.map((x) => '<li>' + inl(x) + '</li>').join('') + '</' + list.tag + '>'); list = null }
    if (quote) { out.push('<blockquote>' + quote.map((x) => inl(x)).join('<br>') + '</blockquote>'); quote = null }
  }
  for (const l of String(src ?? '').split('\n')) {
    if (/^\s*\|.*\|\s*$/.test(l)) { if (list || quote) flush(); if (/^\s*\|[\s:|-]+\|\s*$/.test(l)) continue; (tbl = tbl || []).push(l.trim().slice(1, -1).split('|').map((c) => c.trim())); continue }
    const li = /^\s*([-*+]|(\d+)[.)])\s+(.*)$/.exec(l)
    if (li) { const tag = li[2] ? 'ol' : 'ul'; if (tbl || quote || (list && list.tag !== tag)) flush(); (list = list || { tag, items: [] }).items.push(li[3]); continue }
    const q = /^\s*>\s?(.*)$/.exec(l)
    if (q) { if (tbl || list) flush(); (quote = quote || []).push(q[1]); continue }
    flush()
    const hd = /^(#{1,6})\s+(.*)$/.exec(l)
    if (hd) out.push('<p class="mdh mdh' + Math.min(3, hd[1].length) + '">' + inl(hd[2]) + '</p>')
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) out.push('<hr>')
    else if (l.trim()) out.push('<p>' + inl(l) + '</p>')
  }
  flush()
  return out.join('')
}
/** 切出代码块：[{ k: 'md', t } | { k: 'code', lang, t, open }]；open = 还没写完（边写边显示时） */
function mdSplit(src) {
  const segs = [], lines = String(src ?? '').split('\n'); let buf = [], fence = null
  for (const l of lines) {
    if (!fence) { const m = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/.exec(l); if (m) { if (buf.length) segs.push({ k: 'md', t: buf.join('\n') }); buf = []; fence = { mark: m[1], lang: m[2].toLowerCase() }; continue } buf.push(l); continue }
    if (l.trim().startsWith(fence.mark[0].repeat(fence.mark.length)) && !l.trim().replace(/[`~]/g, '')) { segs.push({ k: 'code', lang: fence.lang, t: buf.join('\n') }); buf = []; fence = null; continue }
    buf.push(l)
  }
  if (fence) segs.push({ k: 'code', lang: fence.lang, t: buf.join('\n'), open: true })
  else if (buf.length) segs.push({ k: 'md', t: buf.join('\n') })
  return segs
}
/** 链接：交给系统浏览器打开（App 里不跳走） */
const mdClick = (e) => { const a = e.target.closest?.('a[data-ext]'); if (!a) return; e.preventDefault(); openUrl(a.getAttribute('href')) }
/** 对话里的一段内容。onPick：dsh-ui 里的选项被点了（只在和助理的对话里给，别处只读） */
function Md({ text, onPick }) {
  const segs = mdSplit(text)
  return h('div', { className: 'md', onClick: mdClick }, segs.map((s, i) => s.k === 'md' ? (s.t.trim() ? h('div', { key: i, dangerouslySetInnerHTML: { __html: mdProse(s.t) } }) : null)
    : s.lang === 'dsh-ui' ? (s.open ? h('div', { key: i, className: 'dui dui-wait' }, h('span', { className: 'typing' }, h('span'), h('span'), h('span')), '正在画…') : h(DshUi, { key: i, src: s.t, onPick }))
    : h(CodeBlock, { key: i, lang: s.lang, code: s.t })))
}
function CodeBlock({ lang, code }) {
  const [ok, setOk] = useState(false)
  const copy = async () => { if (await copyText(code)) { setOk(true); setTimeout(() => setOk(false), 1500) } }
  return h('div', { className: 'codeblk' }, h('div', { className: 'codehd' }, h('span', null, lang || '代码'), h('button', { className: 'link', onClick: copy }, ok ? '已复制' : '复制')), h('pre', null, h('code', null, code)))
}

// ── dsh-ui
const DUI_TONE = { good: 'good', success: 'good', warn: 'warn', warning: 'warn', bad: 'bad', danger: 'bad', error: 'bad', info: 'info', note: 'info', muted: 'muted', secondary: 'muted' }
const DUI_TYPE = { stat: 'metric', hero: 'metric', keyvalue: 'keyValue', kv: 'keyValue', grid: 'row', group: 'stack' }
const DUI_COLORS = ['var(--brand)', '#0E9AA7', '#E08A2E', '#7A5FD6', '#2E9E5B', '#D0505A']
const duiTone = (t) => DUI_TONE[String(t ?? '').toLowerCase()] ?? null
const duiStr = (v) => (v == null ? '' : typeof v === 'number' ? duiNum(v) : String(v))
/** 数字：一万以上加千分位；中文界面大数用“万 / 亿” */
function duiNum(v, compact) {
  if (typeof v !== 'number' || !isFinite(v)) return String(v ?? '')
  const a = Math.abs(v), r = (x) => String(+x.toFixed(x >= 100 ? 0 : x >= 10 ? 1 : 2))
  if (compact && UI_LANG !== 'en') { if (a >= 1e8) return r(v / 1e8) + '亿'; if (a >= 1e4) return r(v / 1e4) + '万' }
  if (compact && UI_LANG === 'en') { if (a >= 1e9) return r(v / 1e9) + 'B'; if (a >= 1e6) return r(v / 1e6) + 'M'; if (a >= 1e4) return r(v / 1e3) + 'k' }
  return a >= 1e4 ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(+v.toFixed(4))
}
function DshUi({ src, onPick }) {
  let root = null
  try { root = JSON.parse(src) } catch {}
  if (!root || typeof root !== 'object') return h(CodeBlock, { lang: 'dsh-ui', code: src })
  if (Array.isArray(root)) root = { type: 'stack', children: root }
  else if (!root.type && Array.isArray(root.items)) root = { type: 'stack', title: root.title, children: root.items } // genui 的写法
  return h('div', { className: 'dui' }, root.title && root.type === 'stack' && !root.items ? h('p', { className: 'dui-title' }, String(root.title)) : null, h(DuiNode, { n: root, onPick, depth: 0 }))
}
function DuiNode({ n, onPick, depth }) {
  if (!n || typeof n !== 'object' || depth > 8) return h('p', { className: 'dui-bad' }, '这部分无法显示')
  const type = DUI_TYPE[n.type] ?? n.type, kids = (a) => (Array.isArray(a) ? a : []).slice(0, 40).map((c, i) => h(DuiNode, { key: i, n: c, onPick, depth: depth + 1 }))
  const tone = duiTone(n.tone)
  switch (type) {
    case 'stack': return h('div', { className: 'dui-stack' }, depth && n.title ? h('p', { className: 'dui-title' }, String(n.title)) : null, kids(n.children ?? n.items))
    case 'row': return h('div', { className: 'dui-row' }, kids(n.children ?? n.items))
    case 'text': return h('div', { className: 'dui-text' + (tone === 'muted' ? ' muted' : ''), dangerouslySetInnerHTML: { __html: mdProse(duiStr(n.text)) } })
    case 'callout': return h('div', { className: 'dui-callout ' + (tone ?? 'info'), dangerouslySetInnerHTML: { __html: mdProse(duiStr(n.text ?? n.title)) } })
    case 'metric': return h(DuiMetric, { n, tone })
    case 'chart': return h(DuiChart, { n })
    case 'progress': return h(DuiProgress, { n, tone })
    case 'steps': { const it = (Array.isArray(n.items) ? n.items : []).slice(0, 12).map((x) => (typeof x === 'string' ? { label: x, status: 'todo' } : x || {}))
      return h('ol', { className: 'dui-steps' }, it.map((x, i) => h('li', { key: i, className: String(x.status ?? 'todo') }, h('span', { className: 'dui-dot' }, x.status === 'done' ? I('check') : x.status === 'failed' ? I('x') : null), h('span', null, h('b', null, duiStr(x.label ?? x.title)), x.detail ? h('small', null, duiStr(x.detail)) : null)))) }
    case 'compare': { const it = (Array.isArray(n.items) ? n.items : []).slice(0, 4)
      return h('div', { className: 'dui-compare n' + it.length }, it.map((c, i) => h('div', { key: i, className: 'dui-cmp' }, h('p', { className: 'dui-cmphd' }, h('b', null, duiStr(c?.title)), c?.badge ? h('span', { className: 'dui-badge' }, duiStr(c.badge)) : null),
        duiPairs(c?.rows).slice(0, 8).map(([k, v], j) => h('div', { key: j, className: 'dui-kv' }, h('span', null, k), h('b', null, v)))))) }
    case 'keyValue': return h('div', { className: 'dui-kvs' }, duiPairs(n.items).slice(0, 24).map(([k, v, t], j) => h('div', { key: j, className: 'dui-kv' + (t ? ' ' + t : '') }, h('span', null, k), h('b', null, v))))
    case 'table': { const cols = (Array.isArray(n.columns) ? n.columns : []).slice(0, 8).map((c) => (typeof c === 'object' && c ? duiStr(c.label) : duiStr(c))), rows = (Array.isArray(n.rows) ? n.rows : []).slice(0, 50)
      if (!rows.length) return h('p', { className: 'dui-bad' }, '暂无数据')
      const numCol = cols.map((_, ci) => rows.every((r) => typeof (Array.isArray(r) ? r[ci] : null) === 'number'))
      return h('div', { className: 'mdtbl' }, h('table', null, cols.length ? h('thead', null, h('tr', null, cols.map((c, i) => h('th', { key: i, className: numCol[i] ? 'num' : '' }, c)))) : null,
        h('tbody', null, rows.map((r, i) => h('tr', { key: i }, (Array.isArray(r) ? r : Object.values(r ?? {})).slice(0, 8).map((c, j) => h('td', { key: j, className: numCol[j] ? 'num' : '' }, duiStr(c)))))))) }
    case 'list': return h('div', { className: 'dui-list' }, (Array.isArray(n.items) ? n.items : []).slice(0, 50).map((x, i) => { x = typeof x === 'string' ? { title: x } : x || {}
      return h('div', { key: i, className: 'dui-li' }, h('span', null, h('b', null, duiStr(x.title)), x.subtitle ? h('small', null, duiStr(x.subtitle)) : null), x.trailing != null ? h('span', { className: 'dui-trail ' + (duiTone(x.tone) ?? '') }, duiStr(x.trailing)) : null) }))
    case 'options': { const it = (Array.isArray(n.options) ? n.options : Array.isArray(n.items) ? n.items : []).slice(0, 8).map((x) => (typeof x === 'string' ? { label: x } : x || {}))
      return h('div', { className: 'dui-opts' }, n.title || n.prompt ? h('p', { className: 'dui-title' }, duiStr(n.title ?? n.prompt)) : null, it.map((x, i) => h('button', { key: i, className: 'dui-opt', disabled: !onPick, onClick: () => onPick?.(duiStr(x.value ?? x.label)) }, h('b', null, duiStr(x.label)), x.description ? h('small', null, duiStr(x.description)) : null))) }
    case 'confirm': return h('div', { className: 'dui-confirm' }, n.text || n.title ? h('p', null, duiStr(n.text ?? n.title)) : null, h('div', { className: 'row2' },
      h('button', { className: 'btn sec small', disabled: !onPick, onClick: () => onPick?.(duiStr(n.cancelLabel) || '先不要') }, duiStr(n.cancelLabel) || '取消'),
      h('button', { className: 'btn small', disabled: !onPick, onClick: () => onPick?.(duiStr(n.confirmLabel) || '确认') }, duiStr(n.confirmLabel) || '确认')))
    case 'image': { const s = String(n.src ?? ''); return /^data:image\/(png|jpe?g|webp|gif);base64,/.test(s) || safeUrl(s) ? h('figure', { className: 'dui-img' }, h('img', { src: s, alt: duiStr(n.alt), loading: 'lazy' }), n.caption ? h('figcaption', null, duiStr(n.caption)) : null) : h('p', { className: 'dui-bad' }, '图片无法显示') }
    case 'code': return h(CodeBlock, { lang: duiStr(n.lang ?? n.language), code: duiStr(n.code ?? n.text) })
    default: return h('p', { className: 'dui-bad' }, '这部分无法显示')
  }
}
/** rows / items：[[名称, 值]]、[{ label, value, tone }] 或 { 名称: 值 } → [[名称, 值, 色调]] */
function duiPairs(x) {
  if (Array.isArray(x)) return x.map((r) => (Array.isArray(r) ? [duiStr(r[0]), duiStr(r[1]), null] : r && typeof r === 'object' ? [duiStr(r.label ?? r.name ?? r.key), duiStr(r.value), duiTone(r.tone)] : [duiStr(r), '', null]))
  if (x && typeof x === 'object') return Object.entries(x).map(([k, v]) => [k, duiStr(v), null])
  return []
}
function DuiMetric({ n, tone }) {
  const v = n.value, m = typeof v === 'string' ? /^([^\d-+]*)([-+]?[\d.,]+)(.*)$/.exec(v) : null
  const trend = (Array.isArray(n.trend) ? n.trend : Array.isArray(n.spark) ? n.spark : []).slice(0, 30)
  return h('div', { className: 'dui-metric ' + (tone ?? '') }, h('small', null, duiStr(n.label ?? n.title)),
    h('p', { className: 'dui-mv' }, typeof v === 'number' ? duiNum(v) : m ? [m[1], h('span', { key: 'n' }, m[2]), m[3] ? h('em', { key: 'u' }, m[3]) : null] : duiStr(v), n.unit ? h('em', null, ' ' + duiStr(n.unit)) : null),
    trend.filter((x) => typeof x === 'number').length >= 2 ? h(DuiSpark, { pts: trend }) : null,
    n.caption || n.delta ? h('small', { className: 'dui-cap' }, duiStr(n.delta ?? n.caption)) : null)
}
function DuiSpark({ pts }) {
  const nums = pts.filter((x) => typeof x === 'number'), lo = Math.min(...nums), hi = Math.max(...nums), W = 120, H = 24, k = hi - lo || 1
  let d = '', pen = false; pts.forEach((v, i) => { if (typeof v !== 'number') { pen = false; return } const x = (i / Math.max(1, pts.length - 1)) * W, y = H - 2 - ((v - lo) / k) * (H - 4); d += (pen ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); pen = true })
  return h('svg', { className: 'dui-spark', viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', 'aria-hidden': true }, h('path', { d, style: { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, vectorEffect: 'non-scaling-stroke' } }))
}
function DuiProgress({ n, tone }) {
  const max = Number(n.max) > 0 ? Number(n.max) : 100, v = Math.max(0, Math.min(max, Number(n.value) || 0)), pct = Math.round((v / max) * 100)
  const cap = n.caption != null ? duiStr(n.caption) : pct + '%'
  if (n.shape === 'ring') { const r = 26, c = 2 * Math.PI * r
    return h('div', { className: 'dui-ring ' + (tone ?? '') }, h('svg', { viewBox: '0 0 64 64', width: 64, height: 64, role: 'img', 'aria-label': duiStr(n.label) + ' ' + cap }, h('circle', { cx: 32, cy: 32, r, style: { fill: 'none', stroke: 'var(--fill)', strokeWidth: 6 } }), h('circle', { cx: 32, cy: 32, r, transform: 'rotate(-90 32 32)', style: { fill: 'none', stroke: 'currentColor', strokeWidth: 6, strokeLinecap: 'round', strokeDasharray: (c * pct) / 100 + ' ' + c } }), h('text', { x: 32, y: 36, textAnchor: 'middle', style: { fontSize: 13, fontWeight: 600, fill: 'var(--text-1)' } }, cap)), n.label ? h('small', null, duiStr(n.label)) : null) }
  return h('div', { className: 'dui-prog ' + (tone ?? '') }, h('p', null, h('span', null, duiStr(n.label)), h('small', null, cap)), h('div', { className: 'bar', role: 'progressbar', 'aria-valuenow': v, 'aria-valuemax': max }, h('i', { style: { width: pct + '%' } })))
}
/** 刻度：0 起，取 1 / 2 / 2.5 / 5 × 10ⁿ 的整齐步长 */
function duiTicks(max, count = 4) {
  if (!(max > 0)) return [0, 1]
  const raw = max / count, p = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw)
  const out = []; for (let v = 0; v <= max + step * 0.001; v += step) out.push(+v.toFixed(10)); if (out[out.length - 1] < max) out.push(+(out[out.length - 1] + step).toFixed(10)); return out
}
function DuiChart({ n }) {
  const kind = ['bar', 'hbar', 'line', 'donut', 'pie'].includes(n.kind) ? n.kind : 'bar'
  const cats = (Array.isArray(n.categories) ? n.categories : Array.isArray(n.labels) ? n.labels : []).slice(0, 60).map(duiStr)
  let series = (Array.isArray(n.series) ? n.series : Array.isArray(n.values) ? [{ values: n.values }] : []).slice(0, 6).map((s) => ({ name: duiStr(s?.name), values: (Array.isArray(s?.values) ? s.values : Array.isArray(s?.data) ? s.data : []).slice(0, cats.length || 60).map((v) => (typeof v === 'number' && isFinite(v) ? v : null)) }))
  series = series.filter((s) => s.values.some((v) => v != null))
  if (!series.length) return h('p', { className: 'dui-bad' }, '暂无数据')
  const unit = n.unit ? duiStr(n.unit) : '', label = (cats.length ? cats : series[0].values.map((_, i) => String(i + 1)))
  const legend = series.length > 1 || (kind === 'donut' || kind === 'pie') ? h('div', { className: 'dui-legend' }, ((kind === 'donut' || kind === 'pie') ? label : series.map((s, i) => s.name || '第 ' + (i + 1) + ' 组')).map((t, i) => h('span', { key: i }, h('i', { style: { background: DUI_COLORS[i % DUI_COLORS.length] } }), t))) : null
  const title = n.title ? h('p', { className: 'dui-title' }, duiStr(n.title)) : null, cap = n.caption ? h('small', { className: 'dui-cap' }, duiStr(n.caption)) : null
  const aria = (n.title ? duiStr(n.title) + '：' : '') + label.map((c, i) => c + ' ' + series.map((s) => duiNum(s.values[i]) + unit).join('、')).join('；')
  let svg
  if (kind === 'donut' || kind === 'pie') {
    const vals = series[0].values.map((v) => Math.max(0, v ?? 0)), sum = vals.reduce((a, b) => a + b, 0) || 1, R = 70, r0 = kind === 'pie' ? 0 : 44
    let a0 = -Math.PI / 2; const arcs = vals.map((v, i) => { const a1 = a0 + (v / sum) * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0, p = (a, rr) => (90 + rr * Math.cos(a)).toFixed(2) + ' ' + (90 + rr * Math.sin(a)).toFixed(2)
      const d = v >= sum ? 'M' + p(0, R) + 'A' + R + ' ' + R + ' 0 1 1 ' + p(Math.PI - 0.0001, R) + 'A' + R + ' ' + R + ' 0 1 1 ' + p(0, R) + (r0 ? 'M' + p(0, r0) + 'A' + r0 + ' ' + r0 + ' 0 1 0 ' + p(Math.PI - 0.0001, r0) + 'A' + r0 + ' ' + r0 + ' 0 1 0 ' + p(0, r0) : '') + 'Z'
        : 'M' + p(a0, R) + 'A' + R + ' ' + R + ' 0 ' + big + ' 1 ' + p(a1, R) + (r0 ? 'L' + p(a1, r0) + 'A' + r0 + ' ' + r0 + ' 0 ' + big + ' 0 ' + p(a0, r0) : 'L90 90') + 'Z'
      a0 = a1; return h('path', { key: i, d, style: { fill: DUI_COLORS[i % DUI_COLORS.length], fillRule: 'evenodd', stroke: 'var(--bg)', strokeWidth: 1.5 } }) })
    svg = h('svg', { className: 'dui-svg donut', viewBox: '0 0 180 180', role: 'img', 'aria-label': aria }, arcs, r0 ? h('text', { x: 90, y: 96, textAnchor: 'middle', style: { fontSize: 18, fontWeight: 700, fill: 'var(--text-1)' } }, duiNum(sum, true) + unit) : null)
    return h('div', { className: 'dui-chart' }, title, svg, legend, cap)
  }
  const all = series.flatMap((s) => s.values).filter((v) => v != null), hi = Math.max(0, ...all), lo = Math.min(0, ...all)
  const ticks = duiTicks(hi - lo > 0 ? hi : 1), top = ticks[ticks.length - 1]
  if (kind === 'hbar') { // 横条：名字长、项目少时好读；每条后面直接写数
    const W = 320, rowH = series.length > 1 ? 14 * series.length + 10 : 26, H = label.length * rowH + 8, LW = Math.min(110, 12 + Math.max(...label.map((t) => t.length)) * 12), VW = 70, BW = W - LW - VW
    svg = h('svg', { className: 'dui-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': aria }, label.map((c, i) => h('g', { key: i },
      h('text', { x: LW - 8, y: i * rowH + rowH / 2 + 8, textAnchor: 'end', style: { fontSize: 12, fill: 'var(--text-2)' } }, c.length > 8 ? c.slice(0, 7) + '…' : c),
      series.map((s, j) => { const v = s.values[i], bh = series.length > 1 ? 12 : 18, y = i * rowH + 4 + (series.length > 1 ? j * 14 : (rowH - bh) / 2 - 1), w = v == null ? 0 : Math.max(v > 0 ? 2 : 0, (v / top) * BW)
        return h('g', { key: j }, h('rect', { x: LW, y, width: w, height: bh, rx: 3, style: { fill: DUI_COLORS[j % DUI_COLORS.length] } }), v != null ? h('text', { x: LW + w + 6, y: y + bh / 2 + 4, style: { fontSize: 11.5, fill: 'var(--text-1)', fontWeight: 600 } }, duiNum(v, true) + unit) : null) }))))
    return h('div', { className: 'dui-chart' }, title, svg, legend, cap)
  }
  // 竖条 / 折线：左边刻度、下面类别；类别多时隔几个写一个名字
  const W = 320, H = 190 + (unit ? 14 : 0), L = 44, B = 28, T = unit ? 24 : 10, R = 8, PW = W - L - R, PH = H - T - B, y = (v) => T + PH - (v / top) * PH, step = PW / label.length
  const every = Math.ceil(label.length / Math.max(1, Math.floor(PW / 34)))
  const grid = ticks.map((t, i) => h('g', { key: 'g' + i }, h('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), style: { stroke: 'var(--line)', strokeWidth: 1 } }), h('text', { x: L - 6, y: y(t) + 4, textAnchor: 'end', style: { fontSize: 10.5, fill: 'var(--text-3)' } }, duiNum(t, true))))
  const xl = label.map((c, i) => (i % every ? null : h('text', { key: 'x' + i, x: L + step * i + step / 2, y: H - 9, textAnchor: 'middle', style: { fontSize: 11, fill: 'var(--text-2)' } }, c.length > 6 ? c.slice(0, 5) + '…' : c)))
  let marks
  if (kind === 'line') marks = series.map((s, j) => { let d = '', pen = false; s.values.forEach((v, i) => { if (v == null) { pen = false; return } d += (pen ? 'L' : 'M') + (L + step * i + step / 2).toFixed(1) + ' ' + y(v).toFixed(1); pen = true })
    return h('g', { key: j }, h('path', { d, style: { fill: 'none', stroke: DUI_COLORS[j % DUI_COLORS.length], strokeWidth: 2.2, strokeLinejoin: 'round', strokeLinecap: 'round' } }), label.length <= 16 ? s.values.map((v, i) => (v == null ? null : h('circle', { key: i, cx: L + step * i + step / 2, cy: y(v), r: 2.8, style: { fill: DUI_COLORS[j % DUI_COLORS.length] } }))) : null) })
  else { const gw = step * 0.7, bw = gw / series.length
    marks = series.map((s, j) => s.values.map((v, i) => { if (v == null) return null; const x = L + step * i + (step - gw) / 2 + j * bw, hgt = Math.max(v > 0 ? 1.5 : 0, (v / top) * PH)
      return h('g', { key: j + '-' + i }, h('rect', { x: x + 0.5, y: y(0) - hgt, width: Math.max(1, bw - 1), height: hgt, rx: Math.min(3, bw / 3), style: { fill: DUI_COLORS[j % DUI_COLORS.length] } }),
        series.length === 1 && label.length <= 8 ? h('text', { x: x + bw / 2, y: y(0) - hgt - 4, textAnchor: 'middle', style: { fontSize: 10.5, fontWeight: 600, fill: 'var(--text-1)' } }, duiNum(v, true)) : null) })) }
  svg = h('svg', { className: 'dui-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': aria }, grid, marks, xl, unit ? h('text', { x: 4, y: 11, style: { fontSize: 10.5, fill: 'var(--text-3)' } }, '单位：' + unit) : null)
  return h('div', { className: 'dui-chart' }, title, svg, legend, cap)
}
