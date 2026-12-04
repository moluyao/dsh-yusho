/**
 * 手机上的 shell：命令在 App 内置的 Linux（proot + Alpine）里跑。
 * App 的工作目录按原路径挂进 Linux，助理的文件工具和命令行看到的是同一批文件。
 * 内置 Linux 还没装好时，第一次跑命令会先装（解开基础系统 + 从国内镜像装 bash、git、node、python）。
 * 用不了内置 Linux 的设备（比如电脑上测试），明确告诉它把活交给电脑。
 */
import { ShellExecutor } from '@deepseek-ai/dsh-shell'

export const name = 'shoal-mobile-shell'

const ENV_OVERRIDES = { NO_COLOR: '1', FORCE_COLOR: '0', TERM: 'dumb', PAGER: 'cat', GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0', CI: '1' }

/** 收一路输出：留前 max 字节，超了记“截断”；reader 按字节偏移增量读 */
function collector(max) {
  let buf = Buffer.alloc(0), total = 0, truncated = false
  return {
    push(d) { total += d.length; if (buf.length < max) { const room = max - buf.length; buf = Buffer.concat([buf, d.length > room ? d.subarray(0, room) : d]); if (d.length > room) truncated = true } else truncated = true },
    get text() { return buf.toString('utf8') }, get truncated() { return truncated }, get total() { return total },
    reader: { readFrom(from) { const f = Math.max(0, Math.min(from, buf.length)); return { text: buf.subarray(f).toString('utf8'), nextOffset: buf.length, lossy: truncated || from > buf.length } } },
  }
}

export default class PhoneShell extends ShellExecutor {
  constructor(ctx) { super(ctx) }
  /** 命令关在 App 自己的私有目录里（内置 Linux + 工作目录），按“只能写工作区”对待 */
  get sandboxMode() { return 'workspace-write' }
  resolve(request) {
    const lx = globalThis.__shoalLinux
    const timeoutMs = Math.min(Math.max(1000, Number(request.timeoutMs) || 120_000), 600_000)
    return { command: String(request.command ?? ''), workdir: request.workdir ?? lx?.workspace ?? process.cwd(), timeoutMs, onExpiry: request.onExpiry ?? 'kill', stdoutMaxBytes: request.stdoutMaxBytes ?? 64_000, signal: request.signal, stdin: request.stdin, env: request.env, dshEnv: request.dshEnv, sandboxPolicy: request.sandboxPolicy }
  }
  async execute(spec) {
    const lx = globalThis.__shoalLinux
    if (!lx?.linux?.supported()) throw new Error('这台设备上用不了内置 Linux。需要跑命令、改项目、跑测试时，用 dispatch_to_computer 交给用户电脑上的 Agent。')
    await lx.linux.ensure()
    const out = collector(spec.stdoutMaxBytes), err = collector(64_000)
    let timedOut = false, aborted = false, readOut = 0, readErr = 0, settle
    const proc = lx.linux.spawnIn(spec.command, { cwd: spec.workdir, env: { ...ENV_OVERRIDES, ...(spec.env ?? {}), ...(spec.dshEnv ?? {}) } })
    const done = new Promise((ok) => (settle = ok))
    const h = {
      status: 'running', exitCode: null, signal: null, done,
      observed: { stdout: out.reader, stderr: err.reader },
      readOutput() { const a = out.reader.readFrom(readOut), b = err.reader.readFrom(readErr); readOut = a.nextOffset; readErr = b.nextOffset; return { delta: a.text + b.text, lossy: a.lossy || b.lossy } },
      kill() { if (h.status !== 'running') return false; try { proc.kill('SIGKILL') } catch {} return true },
      async result() {
        await done
        if (h.spawnError) throw h.spawnError
        return { exitCode: h.exitCode, signal: h.signal, timedOut, aborted, timeoutMs: spec.timeoutMs, stdout: { text: out.text, truncated: out.truncated }, stderr: { text: err.text, truncated: err.truncated }, sandbox: { mode: 'workspace-write', denied: false } }
      },
    }
    proc.stdout.on('data', (d) => out.push(d)); proc.stderr.on('data', (d) => err.push(d))
    if (spec.stdin !== undefined) proc.stdin.end(spec.stdin); else proc.stdin.end()
    const timer = spec.onExpiry === 'kill' ? setTimeout(() => { timedOut = true; h.kill() }, spec.timeoutMs) : null
    const onAbort = () => { aborted = true; h.kill() }
    spec.signal?.addEventListener?.('abort', onAbort, { once: true })
    proc.on('error', (e) => { h.spawnError = e; h.status = 'killed'; clearTimeout(timer); settle() })
    proc.on('close', (code, sig) => { clearTimeout(timer); spec.signal?.removeEventListener?.('abort', onAbort); h.exitCode = code; h.signal = sig; h.status = sig || timedOut || aborted ? 'killed' : 'completed'; settle() })
    return h
  }
}
