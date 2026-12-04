// 日志与诊断：最近的内核日志（内存里留 2000 行，另外每天一个文件、留 3 天）、App 闪退记录（安卓外壳写进 crash/）、设备信息。
// 给人看、给 AI 分析、上报给我们之前，都先脱敏：去掉密钥、令牌、长的十六进制串（钥匙、公钥）、手机号、邮箱、文件路径里的用户名。
// 上报只在用户自己点了以后才发，发什么先给用户看。
import fs from 'node:fs'
import path from 'node:path'

export function scrub(s) {
  return String(s ?? '')
    .replace(/\b(sk|pk|ak|rk)-[A-Za-z0-9_-]{12,}/g, '$1-***')
    .replace(/\b(Bearer|Nostr|OSS|token|secret|key|password|passwd|authorization)(["'\s:=]+)[^\s"',;]{6,}/gi, '$1$2***')
    .replace(/\b[0-9a-f]{40,}\b/gi, (m) => m.slice(0, 6) + '…')
    .replace(/\b(nsec|npub)1[0-9a-z]{20,}/g, '$1…')
    .replace(/[?&](token|sig|signature|key|t)=[^&\s"]+/gi, (m) => m.split('=')[0] + '=***')
    .replace(/\b1[3-9]\d{9}\b/g, '1**********')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '***@***')
    .replace(/(\/(?:data\/user\/0|data\/data)\/)[^/\s]+/g, '$1…')
    .replace(/([A-Z]:\\Users\\)[^\\\s]+/gi, '$1…')
}

export function createDiag({ appDir }) {
  const LOGS = path.join(appDir, 'logs'), CRASH = path.join(appDir, 'crash')
  fs.mkdirSync(LOGS, { recursive: true })
  const ring = []
  const day = () => new Date().toISOString().slice(0, 10)
  let file = null, fileDay = null, written = 0
  function push(line) {
    const t = new Date().toISOString().slice(11, 19) + ' ' + String(line).replace(/\s+$/, '')
    ring.push(t); if (ring.length > 2000) ring.splice(0, ring.length - 2000)
    try {
      if (fileDay !== day()) { fileDay = day(); file = path.join(LOGS, 'kernel-' + fileDay + '.log'); written = fs.existsSync(file) ? fs.statSync(file).size : 0; cleanOld() }
      if (written < 2_000_000) { fs.appendFileSync(file, t + '\n'); written += t.length + 1 }
    } catch {}
  }
  function cleanOld() { try { for (const f of fs.readdirSync(LOGS)) { const m = /kernel-(\d{4}-\d{2}-\d{2})\.log$/.exec(f); if (m && Date.now() - Date.parse(m[1]) > 3 * 86400_000) fs.rmSync(path.join(LOGS, f), { force: true }) } } catch {} }
  // 接管 console：内核里所有 log 都走 console.error / console.log
  for (const k of ['error', 'log', 'warn']) { const orig = console[k].bind(console); console[k] = (...a) => { try { push(a.map((x) => (typeof x === 'string' ? x : x instanceof Error ? x.stack || x.message : JSON.stringify(x))).join(' ')) } catch {} orig(...a) } }
  process.on('uncaughtException', (e) => push('[未捕获的错误] ' + (e?.stack || e)))
  process.on('unhandledRejection', (e) => push('[没处理的 Promise 错误] ' + (e?.stack || e)))

  const crashes = () => { try { return fs.readdirSync(CRASH).filter((f) => f.endsWith('.txt')).sort().reverse().slice(0, 10).map((f) => ({ file: f, at: fs.statSync(path.join(CRASH, f)).mtimeMs, text: fs.readFileSync(path.join(CRASH, f), 'utf8').slice(0, 8000) })) } catch { return [] } }
  // number：鱼Sho号（方便按号码给某一台手机单独推测试版，排查特定机型）
  const device = () => ({ number: globalThis.__shoalNumber?.() || '', app: process.env.SHOAL_APP_VERSION || '', channel: process.env.SHOAL_APP_CHANNEL || '', device: process.env.SHOAL_DEVICE || '', android: process.env.SHOAL_ANDROID || '', webview: process.env.SHOAL_WEBVIEW || '', node: process.version, arch: process.arch })
  const errorsOnly = () => ring.filter((l) => /错|失败|没成|error|Error|fail|Uncaught|异常|退出|crash|超时|timeout/i.test(l))
  /** 给界面看、给 AI、上报：都是脱敏后的 */
  function report({ lines = 400 } = {}) {
    const d = device(), cr = crashes()
    let work = []; try { work = globalThis.__shoalWorkDiag?.() ?? [] } catch (e) { work = ['（读不到：' + e?.message + '）'] }
    return scrub(['## 设备', ...Object.entries(d).map(([k, v]) => k + ': ' + v), '', '## 电脑和派的活', ...work, '', '## 闪退记录（最近 ' + cr.length + ' 次）', ...cr.map((c) => '--- ' + new Date(c.at).toISOString() + '\n' + c.text), '', '## 最近的错误（' + errorsOnly().length + ' 条）', ...errorsOnly().slice(-80), '', '## 最近的日志', ...ring.slice(-lines)].join('\n'))
  }
  return { push, report, device, crashes: () => crashes().map(({ file, at, text }) => ({ file, at, head: scrub(text.split('\n').slice(0, 3).join(' ')).slice(0, 200) })), errors: () => scrub(errorsOnly().slice(-30).join('\n')).split('\n').filter(Boolean), clearCrashes() { try { fs.rmSync(CRASH, { recursive: true, force: true }) } catch {} } }
}
