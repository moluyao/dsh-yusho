/* 老网页视图（安卓 10 自带的 Chrome 74 一类）缺的函数：在所有脚本之前补上。只补没有的，新手机上什么都不做。写成 ES5，老浏览器也能解析 */
(function () {
  var def = function (o, k, v) { if (o && !(k in o)) Object.defineProperty(o, k, { value: v, writable: true, configurable: true }) }
  if (!Promise.withResolvers) Promise.withResolvers = function () { var a, b; var p = new this(function (r, j) { a = r; b = j }); return { promise: p, resolve: a, reject: b } }
  var at = function (i) { i = Math.trunc ? Math.trunc(i) || 0 : (i | 0); if (i < 0) i += this.length; return i < 0 || i >= this.length ? undefined : this[i] }
  def(Array.prototype, 'at', at); def(String.prototype, 'at', function (i) { var s = String(this); i = Math.trunc(i) || 0; if (i < 0) i += s.length; return i < 0 || i >= s.length ? undefined : s.charAt(i) })
  try { var TA = Object.getPrototypeOf(Int8Array.prototype); def(TA, 'at', at) } catch (e) {}
  def(Array.prototype, 'findLast', function (f, t) { for (var i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return this[i] })
  def(Array.prototype, 'findLastIndex', function (f, t) { for (var i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return i; return -1 })
  def(Array.prototype, 'toSorted', function (c) { return this.slice().sort(c) })
  def(Array.prototype, 'toReversed', function () { return this.slice().reverse() })
  def(Array.prototype, 'toSpliced', function () { var a = this.slice(); a.splice.apply(a, arguments); return a })
  def(Array.prototype, 'with', function (i, v) { var a = this.slice(); if (i < 0) i += a.length; a[i] = v; return a })
  def(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k) })
  def(Object, 'groupBy', function (xs, f) { var o = Object.create(null), i = 0; Array.from(xs).forEach(function (x) { var k = f(x, i++); (o[k] = o[k] || []).push(x) }); return o })
  if (typeof Map !== 'undefined') def(Map, 'groupBy', function (xs, f) { var m = new Map(), i = 0; Array.from(xs).forEach(function (x) { var k = f(x, i++); if (!m.has(k)) m.set(k, []); m.get(k).push(x) }); return m })
  def(String.prototype, 'replaceAll', function (a, b) { if (a instanceof RegExp) { if (!a.global) throw new TypeError('replaceAll needs a global RegExp'); return this.replace(a, b) } return this.split(String(a)).join(typeof b === 'function' ? b(a) : b) })
  if (!Promise.allSettled) Promise.allSettled = function (ps) { return Promise.all(Array.from(ps).map(function (p) { return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v } }, function (r) { return { status: 'rejected', reason: r } }) })) }
  if (typeof AggregateError === 'undefined') { window.AggregateError = function (errs, msg) { var e = new Error(msg || 'All promises were rejected'); e.name = 'AggregateError'; e.errors = errs; return e } }
  if (!Promise.any) Promise.any = function (ps) { return new Promise(function (ok, no) { var arr = Array.from(ps), n = arr.length, errs = []; if (!n) return no(new AggregateError([])); arr.forEach(function (p, i) { Promise.resolve(p).then(ok, function (e) { errs[i] = e; if (--n === 0) no(new AggregateError(errs)) }) }) }) }
  if (typeof structuredClone === 'undefined') window.structuredClone = function clone(v, seen) {
    seen = seen || new Map(); if (v === null || typeof v !== 'object') return v; if (seen.has(v)) return seen.get(v)
    var out; if (v instanceof Date) return new Date(v.getTime()); if (v instanceof RegExp) return new RegExp(v.source, v.flags)
    if (ArrayBuffer.isView(v)) return v.slice ? v.slice() : new v.constructor(v); if (v instanceof ArrayBuffer) return v.slice(0)
    if (v instanceof Map) { out = new Map(); seen.set(v, out); v.forEach(function (x, k) { out.set(clone(k, seen), clone(x, seen)) }); return out }
    if (v instanceof Set) { out = new Set(); seen.set(v, out); v.forEach(function (x) { out.add(clone(x, seen)) }); return out }
    out = Array.isArray(v) ? [] : {}; seen.set(v, out); Object.keys(v).forEach(function (k) { out[k] = clone(v[k], seen) }); return out
  }
  if (window.crypto && !crypto.randomUUID && crypto.getRandomValues) crypto.randomUUID = function () { var b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1) }).join(''); return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20) }
  if (typeof AbortSignal !== 'undefined') {
    if (!AbortSignal.timeout) AbortSignal.timeout = function (ms) { var c = new AbortController(); setTimeout(function () { try { c.abort(new DOMException('signal timed out', 'TimeoutError')) } catch (e) { c.abort() } }, ms); return c.signal }
    if (!AbortSignal.any) AbortSignal.any = function (ss) { var c = new AbortController(); for (var i = 0; i < ss.length; i++) { var s = ss[i]; if (s.aborted) { c.abort(s.reason); return c.signal } s.addEventListener('abort', function (e) { c.abort(e.target.reason) }, { once: true }) } return c.signal }
    def(AbortSignal.prototype, 'throwIfAborted', function () { if (this.aborted) throw this.reason || new DOMException('aborted', 'AbortError') })
  }
  if (typeof Element !== 'undefined') def(Element.prototype, 'replaceChildren', function () { while (this.firstChild) this.removeChild(this.firstChild); for (var i = 0; i < arguments.length; i++) this.append(arguments[i]) })
  if (typeof queueMicrotask === 'undefined') window.queueMicrotask = function (f) { Promise.resolve().then(f) }
  // Chrome 84 起才有：弱引用（这里换成普通引用，只是少回收一点内存）、回收通知（什么都不做）
  if (typeof WeakRef === 'undefined') { window.WeakRef = function (t) { this._t = t }; window.WeakRef.prototype.deref = function () { return this._t } }
  if (typeof FinalizationRegistry === 'undefined') { window.FinalizationRegistry = function () {}; window.FinalizationRegistry.prototype.register = function () {}; window.FinalizationRegistry.prototype.unregister = function () { return false } }
  def(Object, 'fromEntries', function (it) { var o = {}; Array.from(it).forEach(function (kv) { o[kv[0]] = kv[1] }); return o })
  def(String.prototype, 'trimStart', String.prototype.trimLeft); def(String.prototype, 'trimEnd', String.prototype.trimRight)
  if (typeof globalThis === 'undefined') window.globalThis = window
  if (typeof ResizeObserver === 'undefined') { window.ResizeObserver = function (cb) { this._cb = cb }; window.ResizeObserver.prototype.observe = function () {}; window.ResizeObserver.prototype.unobserve = function () {}; window.ResizeObserver.prototype.disconnect = function () {} }
  // Chrome 84 起 flex 布局才认 gap（我们的界面到处用它排间距）：老网页视图上给 flex 容器的子元素补上同样大小的外边距
  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    var probe = function () { var d = document.createElement('div'); d.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden'; d.appendChild(document.createElement('div')); d.appendChild(document.createElement('div')); document.body.appendChild(d); var ok = d.scrollHeight === 1; d.remove(); return ok }
    var start = function () {
      if (probe()) return
      document.documentElement.classList.add('no-flexgap')
      var px = function (v) { var n = parseFloat(v); return isNaN(n) ? 0 : n }
      var fix = function (el) {
        var cs = getComputedStyle(el); if (cs.display !== 'flex' && cs.display !== 'inline-flex') return
        var rg = px(cs.rowGap), cg = px(cs.columnGap); if (!rg && !cg) return
        var col = cs.flexDirection.indexOf('column') === 0, wrap = cs.flexWrap !== 'nowrap', first = true
        for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
          if (getComputedStyle(c).position === 'absolute' || c.hidden) continue
          if (wrap) { c.style.marginRight = cg + 'px'; c.style.marginBottom = rg + 'px' }
          else if (!first) { if (col) c.style.marginTop = rg + 'px'; else c.style.marginLeft = cg + 'px' }
          first = false
        }
      }
      var queued = false, pending = []
      var flush = function () { queued = false; var list = pending; pending = []; list.forEach(function (n) { if (n.nodeType !== 1 || !n.isConnected) return; fix(n); var all = n.querySelectorAll('*'); for (var i = 0; i < all.length; i++) fix(all[i]) }) }
      var add = function (n) { pending.push(n); if (!queued) { queued = true; requestAnimationFrame(flush) } }
      new MutationObserver(function (ms) { ms.forEach(function (m) { if (m.type === 'childList') { add(m.target); m.addedNodes.forEach(function (n) { if (n.nodeType === 1) add(n) }) } else if (m.type === 'attributes') add(m.target) }) }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
      add(document.body)
    }
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start)
  }
  // Chrome 87 起才有：按“字”切文字。老手机上按码点切（emoji 组合会被拆开，但不影响用）
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'undefined') {
    Intl.Segmenter = function (loc, opt) { this.g = (opt && opt.granularity) || 'grapheme' }
    Intl.Segmenter.prototype.segment = function (s) {
      s = String(s); var parts = [], i = 0
      if (this.g === 'grapheme') Array.from(s).forEach(function (c) { parts.push({ segment: c, index: i, input: s }); i += c.length })
      else s.split(/(\s+|[　-〿＀-￯]|[^\s　-〿＀-￯]+)/).forEach(function (c) { if (c) { parts.push({ segment: c, index: i, input: s, isWordLike: /\S/.test(c) }); i += c.length } })
      parts[Symbol.iterator] = Array.prototype[Symbol.iterator]
      parts.containing = function (k) { for (var j = 0; j < parts.length; j++) if (k >= parts[j].index && k < parts[j].index + parts[j].segment.length) return parts[j] }
      return parts
    }
  }
})();
