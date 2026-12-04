// 内置 Linux：proot + Alpine。手机上不能直接执行下载来的程序（安卓 10 起只许执行 App 自带的库文件），
// 所以 proot 当作 libproot.so 装在 App 的库目录里；Alpine 里的程序都由 proot 的加载器去跑，不受这个限制。
//
// 第一次用时：解开随 App 带的 Alpine 基础系统（约 4 MB），再从国内镜像装 bash、git、node、python（约 40 MB）。
// App 的工作目录按原路径挂进 Linux，所以助理的文件工具和命令行看到的是同一批文件。
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

const MIRRORS = ['https://mirrors.tuna.tsinghua.edu.cn/alpine', 'https://mirrors.aliyun.com/alpine', 'https://mirrors.ustc.edu.cn/alpine', 'https://dl-cdn.alpinelinux.org/alpine']
const BRANCH = 'v3.22'
export const BASE_PKGS = ['bash', 'coreutils', 'git', 'nodejs', 'npm', 'python3', 'py3-pip', 'curl', 'tar', 'xz', 'zip', 'unzip', 'jq', 'ca-certificates']
const PATH_IN = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'

export function createLinux({ appDir, workspace, kernelDir, log = () => {} }) {
  const LX = path.join(appDir, 'linux'), ROOT = path.join(LX, 'rootfs'), TMP = path.join(LX, 'tmp'), STATE = path.join(LX, 'state.json')
  const native = process.env.SHOAL_NATIVE_DIR || ''
  const proot = path.join(native, 'libproot.so'), loader = path.join(native, 'libprootloader.so')
  const arch = process.arch === 'arm64' ? 'arm64' : process.arch === 'x64' ? 'x64' : null
  const supported = () => process.platform !== 'win32' && !!native && !!arch && fs.existsSync(proot)
  const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')) } catch { return {} } }
  const writeState = (s) => { fs.mkdirSync(LX, { recursive: true }); fs.writeFileSync(STATE, JSON.stringify({ ...readState(), ...s })) }
  let phase = null, lastErr = null, logTail = [], busy = null
  const note = (line) => { logTail.push(String(line).slice(0, 300)); if (logTail.length > 40) logTail = logTail.slice(-40) }

  /** 在 Linux 里跑一条命令。返回子进程（调用方自己收输出、管超时） */
  function spawnIn(command, { cwd = workspace, env = {}, shell = '/bin/bash', binds = [] } = {}) {
    const inner = fs.existsSync(path.join(ROOT, shell.slice(1))) ? shell : '/bin/sh'
    const roots = [workspace, ...binds], wd = cwd && roots.some((r) => cwd === r || cwd.startsWith(r + path.sep)) ? cwd : workspace
    fs.mkdirSync(TMP, { recursive: true })
    const args = ['-0', '--link2symlink', '--kill-on-exit', '-r', ROOT, '-b', '/dev', '-b', '/proc', '-b', '/sys', '-b', '/dev/urandom:/dev/random', '-b', workspace, ...binds.flatMap((d) => ['-b', d]), '-b', TMP + ':/tmp', '-w', wd, inner, '-c', 'unset LD_LIBRARY_PATH PROOT_LOADER PROOT_LOADER_32 PROOT_TMP_DIR; ' + command]
    // proot 是 Termux 编的：要从 App 的库目录找 libtalloc.so；进了 Linux 以后把这些变量清掉，免得 Alpine 的程序去加载安卓的库
    return spawn(proot, args, { cwd: LX, env: { PATH: PATH_IN, HOME: '/root', LANG: 'C.UTF-8', TERM: 'dumb', LD_LIBRARY_PATH: native, PROOT_LOADER: loader, PROOT_LOADER_32: path.join(native, 'libprootloader32.so'), PROOT_TMP_DIR: TMP, ...env }, stdio: ['pipe', 'pipe', 'pipe'] })
  }
  /** 跑完一条命令，拿到全部输出（安装、状态检查用） */
  function exec(command, opts = {}) {
    return new Promise((ok) => {
      let out = '', p
      try { p = spawnIn(command, opts) } catch (e) { return ok({ code: -1, out: String(e?.message ?? e) }) }
      const t = setTimeout(() => p.kill('SIGKILL'), opts.timeoutMs ?? 600_000)
      p.stdout.on('data', (d) => { out += d; if (opts.onLine) String(d).split('\n').filter(Boolean).forEach(opts.onLine) })
      p.stderr.on('data', (d) => { out += d; if (opts.onLine) String(d).split('\n').filter(Boolean).forEach(opts.onLine) })
      p.stdin.end()
      p.on('error', (e) => { clearTimeout(t); ok({ code: -1, out: out + String(e?.message ?? e) }) })
      p.on('close', (code) => { clearTimeout(t); ok({ code, out }) })
    })
  }
  const run0 = (cmd, args) => new Promise((ok, no) => { const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }); let e = ''; p.stderr.on('data', (d) => (e += d)); p.on('error', no); p.on('close', (c) => (c === 0 ? ok() : no(new Error(cmd + ' 退出码 ' + c + '：' + e.slice(-300))))) })

  async function extractBase() {
    phase = 'extracting'; note('解开 Alpine 基础系统…')
    const tgz = path.join(kernelDir, 'assets', 'linux', 'alpine-' + arch + '.tar.gz')
    if (!fs.existsSync(tgz)) throw new Error('安装包里没有这个手机能用的 Linux 系统（' + arch + '）')
    fs.rmSync(ROOT, { recursive: true, force: true }); fs.mkdirSync(ROOT, { recursive: true })
    await run0(fs.existsSync('/system/bin/tar') ? '/system/bin/tar' : 'tar', ['-xzf', tgz, '-C', ROOT])
    fs.writeFileSync(path.join(ROOT, 'etc/resolv.conf'), 'nameserver 223.5.5.5\nnameserver 119.29.29.29\nnameserver 8.8.8.8\n')
    fs.writeFileSync(path.join(ROOT, 'etc/profile.d/yusho.sh'), 'export PS1="\\w $ "\nexport PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple\nexport npm_config_registry=https://registry.npmmirror.com\n')
    writeState({ base: Date.now() })
  }
  async function installPkgs(pkgs) {
    phase = 'installing'
    for (const m of MIRRORS) {
      fs.writeFileSync(path.join(ROOT, 'etc/apk/repositories'), m + '/' + BRANCH + '/main\n' + m + '/' + BRANCH + '/community\n')
      note('从 ' + m.replace(/^https:\/\//, '').split('/')[0] + ' 装：' + pkgs.join(' '))
      const r = await exec('apk update -q && apk add --no-progress ' + pkgs.join(' '), { shell: '/bin/sh', onLine: note })
      if (r.code === 0) { writeState({ pkgs: [...new Set([...(readState().pkgs ?? []), ...pkgs])], mirror: m }); return }
      note('这个镜像没装成，换下一个')
    }
    throw new Error('几个镜像都没装成，看看网络')
  }
  const ready = () => fs.existsSync(path.join(ROOT, 'bin/bash')) && !!readState().pkgs?.includes('bash')
  /** 准备好 Linux（没装就装）。同一时间只装一次，别的调用等着 */
  function ensure() {
    if (!supported()) return Promise.reject(new Error('这台设备上用不了内置 Linux'))
    if (ready()) return Promise.resolve()
    if (busy) return busy
    lastErr = null
    busy = (async () => {
      try { if (!fs.existsSync(path.join(ROOT, 'etc/alpine-release'))) await extractBase(); await installPkgs(BASE_PKGS); phase = null; note('装好了') }
      catch (e) { lastErr = e.message; phase = null; note('没装成：' + e.message); throw e }
      finally { busy = null }
    })()
    return busy
  }
  /** 只要基础系统（解压用的 tar 之类）：不装软件包、不用联网 */
  async function ensureBase() {
    if (!supported()) throw new Error('这台设备上用不了内置 Linux')
    if (fs.existsSync(path.join(ROOT, 'etc/alpine-release'))) return
    if (busy) { await busy.catch(() => {}); if (fs.existsSync(path.join(ROOT, 'etc/alpine-release'))) return }
    try { await extractBase() } finally { phase = null }
  }
  function dirSize(d) { let n = 0; const walk = (p) => { let st; try { st = fs.lstatSync(p) } catch { return } if (st.isDirectory()) { for (const f of fs.readdirSync(p)) walk(path.join(p, f)) } else n += st.size }; walk(d); return n }
  const status = () => ({ supported: supported(), ready: ready(), phase, error: lastErr, pkgs: readState().pkgs ?? [], mirror: readState().mirror ?? null, log: logTail.slice(-12), arch })
  async function add(pkgs) { const list = pkgs.filter((p) => /^[a-z0-9][a-z0-9.+_-]{0,60}$/.test(p)); if (!list.length) throw new Error('包名不对'); await ensure(); await installPkgs(list); phase = null }
  function reset() { if (busy) throw new Error('正在装，等装完再重置'); fs.rmSync(LX, { recursive: true, force: true }); logTail = []; lastErr = null }
  return { supported, ready, ensure, ensureBase, status, spawnIn, exec, add, reset, size: () => (fs.existsSync(ROOT) ? dirSize(ROOT) : 0), root: ROOT }
}
