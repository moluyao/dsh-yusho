#!/usr/bin/env node
// 鱼Sho 服务器版（网页版）：在 Linux / 服务器上跑完整的 DSH 网页版 + 鱼Sho（会话、圈子、Sho 酱、工作台、接单），用浏览器打开。
// 装法、参数都和 DSH 官方网页版一样：npm i -g @yusho/server，然后 yusho（相当于 dsh web）。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const HELP = `鱼Sho 服务器版 ${PKG.version}（完整的 DeepSeek Harness 网页版 + 鱼Sho）

用法：
  yusho                       在本机 127.0.0.1:8791 起来，打印带一次性口令的登录地址
  yusho --port 8080           换端口
  yusho url                   服务在跑时，再打印一次登录地址
  yusho --version | --help

放到公网（和 DSH 一样，推荐放在反向代理后面，代理负责 HTTPS）：
  yusho --host 10.0.0.5 --public-url https://yusho.example.com/ --trusted-host yusho.example.com
  自己提供 HTTPS：yusho --host 10.0.0.5 --tls-cert fullchain.pem --tls-key privkey.pem

登录保护（官方插件「登录与安全」：访问密码、登录页、IP 封禁、访问记录）：
  放到公网（给了 --public-url）时自动打开；只在本机用时默认关，加 --login 打开、--no-login 强制关。
  第一次打开时没有密码，会生成一个随机密码打印在日志里（只显示这一次）。
  yusho password            重新生成一个随机密码并打印（忘了密码时用；登录后可以在 设置 › 插件 › 登录与安全 里改）

其它：
  --data <目录>     数据放哪（默认 ~/.yusho：身份、聊天记录、DSH 的任务、工作区、日志）
  --name <名字>     手机里看到的这台机器叫什么（默认主机名）

传给 DSH 网页的参数（--host --port --tls-cert --tls-key --public-url --trusted-host）原样交给 DSH，规则见 DSH 文档“在反向代理之后发布 Web UI”。
登录地址里带着一次性口令，只发给你自己；打开后用手机鱼Sho 扫码登录，就和手机是同一个号。`

const argv = process.argv.slice(2)
if (argv.includes('--help') || argv.includes('-h') || argv[0] === 'help') { console.log(HELP); process.exit(0) }
if (argv.includes('--version') || argv.includes('-v')) { console.log(PKG.version); process.exit(0) }
const [maj, min] = process.versions.node.split('.').map(Number)
if (maj < 24 || (maj === 24 && min < 11)) { console.error(`鱼Sho 要 Node 24.11 或更新（现在是 ${process.versions.node}）。装法见 https://nodejs.org/`); process.exit(1) }

// 参数：DSH 网页自己的原样转交；我们自己的（--data --name）留下
const DSH_FLAGS = new Set(['--host', '--port', '--tls-cert', '--tls-key', '--public-url', '--trusted-host'])
const dshArgs = [], opt = {}
let cmd = 'start'
for (let i = 0; i < argv.length; i++) {
  const a = argv[i], [k, inline] = a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, null]
  const val = () => (inline ?? argv[++i])
  if (DSH_FLAGS.has(k)) { const v = val(); if (v == null) { console.error(k + ' 后面要跟一个值'); process.exit(2) } dshArgs.push(k, v); if (k === '--port') opt.port = v }
  else if (k === '--data') opt.data = val()
  else if (k === '--name') opt.name = val()
  else if (a === '--login') opt.login = true
  else if (a === '--no-login') opt.login = false
  else if (a === 'password' && i === 0) cmd = 'password'
  else if (a === 'url' && i === 0) cmd = 'url'
  else if (a === 'start' && i === 0) cmd = 'start'
  else { console.error('不认识的参数：' + a + '\n\n' + HELP); process.exit(2) }
}
const DATA = path.resolve(opt.data || process.env.YUSHO_DATA_DIR || path.join(os.homedir(), '.yusho'))
const STATE = path.join(DATA, 'server.json'), SECRET = path.join(DATA, 'data', 'local-secret')

async function uiUrl(kport) {
  const secret = fs.readFileSync(SECRET, 'utf8').trim()
  const r = await fetch(`http://127.0.0.1:${kport}/api/ui-url`, { headers: { 'x-shoal-secret': secret }, signal: AbortSignal.timeout(3000) })
  return (await r.json()).url
}

// 登录保护的数据（密码哈希、封禁、访问记录、上传的登录页背景）
const LOGIN_DIR = path.join(DATA, 'login')
async function loginStore() {
  const { LoginStore } = await import(new URL('../node_modules/@local/yusho-web-login/login-store.mjs', import.meta.url).href)
  fs.mkdirSync(LOGIN_DIR, { recursive: true })
  return new LoginStore({ file: path.join(LOGIN_DIR, 'state.json'), fallbackPassword: undefined }).load()
}
async function newPassword(store) { const r = await store.resetPassword(); await store.flush(); return r.password }
if (cmd === 'password') {
  const store = await loginStore(), pw = await newPassword(store)
  console.log('新的访问密码（只显示这一次，记好）：\n\n  ' + pw + '\n\n正在跑的鱼Sho 要重启一下才用新密码（systemctl restart yusho，或者 Ctrl+C 再 yusho）。登录后可以在 设置 › 插件 › 登录与安全 里改成自己的。')
  process.exit(0)
}

if (cmd === 'url') {
  try { const st = JSON.parse(fs.readFileSync(STATE, 'utf8')); const u = await uiUrl(st.kernelPort); if (!u) throw new Error('还在启动'); console.log(u) } catch (e) { console.error('拿不到登录地址：' + e.message + '（服务在跑吗？数据目录是 ' + DATA + '）'); process.exit(1) }
  process.exit(0)
}

// 网页参数 → 环境变量（鱼Sho 的 web-startup 读它们；DSH 自己的命令行解析在进程里用不上）
function webEnv(args) {
  const e = {}, trusted = []
  for (let i = 0; i < args.length; i += 2) {
    const k = args[i], v = args[i + 1]
    if (k === '--host') e.YUSHO_WEB_HOST = v
    else if (k === '--port') e.SHOAL_WEB_PORT = v
    else if (k === '--public-url') e.YUSHO_WEB_PUBLIC_URL = v
    else if (k === '--trusted-host') trusted.push(v)
    else if (k === '--tls-cert') e.YUSHO_WEB_TLS_CERT = path.resolve(v)
    else if (k === '--tls-key') e.YUSHO_WEB_TLS_KEY = path.resolve(v)
  }
  if (trusted.length) e.YUSHO_WEB_TRUSTED = trusted.join(',')
  if (['0.0.0.0', '::', '[::]'].includes(e.YUSHO_WEB_HOST)) { console.error('--host 不能写通配地址（' + e.YUSHO_WEB_HOST + '）：会把能跑命令的界面暴露给整个网络。写一个具体的网卡地址，或者放在反向代理后面'); process.exit(2) }
  if (!!e.YUSHO_WEB_TLS_CERT !== !!e.YUSHO_WEB_TLS_KEY) { console.error('--tls-cert 和 --tls-key 要一起给'); process.exit(2) }
  return e
}
const free = (prefer) => new Promise((ok) => { const s = net.createServer(); s.once('error', () => { const t = net.createServer(); t.listen(0, '127.0.0.1', () => { const p = t.address().port; t.close(() => ok(p)) }) }); s.listen(prefer, '127.0.0.1', () => s.close(() => ok(prefer))) })
fs.mkdirSync(DATA, { recursive: true })
// 登录保护：放到公网就打开（--no-login 可以强制关，自己负责）；第一次没有密码就生成一个
const LOGIN = opt.login ?? dshArgs.includes('--public-url')
if (LOGIN && !process.env.DSH_WEB_LOGIN_PASSWORD) {
  const store = await loginStore()
  if (!store.hasStoredPassword) console.log('\n登录保护打开了，生成了访问密码（只显示这一次，记好；忘了用 yusho password 重新生成）：\n\n  ' + (await newPassword(store)) + '\n')
}
const kport = await free(8777), tport = await free(8778)
fs.writeFileSync(STATE, JSON.stringify({ kernelPort: kport, pid: process.pid, at: Date.now(), version: PKG.version }))

const env = {
  ...process.env,
  YUSHO_RELEASE: '1', YUSHO_SERVER: '1', YUSHO_PC_ROOT: ROOT,
  SHOAL_APP_DIR: path.join(DATA, 'data'), SHOAL_DSH_HOME: path.join(DATA, 'dsh-home'), YUSHO_PC_DOCS: path.join(DATA, 'documents'),
  SHOAL_PORT: String(kport), SHOAL_TOOLS_PORT: String(tport), SHOAL_WEB_PORT: String(opt.port || 8791),
  SHOAL_DSH_ARGS: '[]',
  ...webEnv(dshArgs), SHOAL_APP_VERSION: PKG.version, SHOAL_APP_CHANNEL: 'release',
  ...(opt.name ? { YUSHO_PC_NAME: opt.name } : {}),
  ...(LOGIN ? { YUSHO_WEB_LOGIN: '1', YUSHO_WEB_LOGIN_DIR: LOGIN_DIR } : {}),
}
delete env.SHOAL_LOCAL_SECRET // 口令由 run.mjs 生成、存在数据目录里（yusho url 要用）
console.log(`鱼Sho 服务器版 ${PKG.version} 正在启动…（数据：${DATA}）`)
const child = spawn(process.execPath, [path.join(ROOT, 'run.mjs')], { env, stdio: ['ignore', 'inherit', 'inherit'], cwd: ROOT })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig))
child.on('exit', (code, sig) => { try { fs.rmSync(STATE, { force: true }) } catch {} process.exit(code ?? (sig ? 0 : 1)) })

// 就绪后打印登录地址（内核从 DSH 拿到的、带一次性口令的地址；放在反向代理后面时是 --public-url 那个）
for (let i = 0; i < 300; i++) {
  await new Promise((ok) => setTimeout(ok, 1000))
  let u = null; try { u = await uiUrl(kport) } catch {}
  // DSH 没起来（内核会留着报错）：服务器上没人看界面，直接说清楚、退出（systemd 会按 Restart 再起）
  if (!u && i > 5) { let st = null; try { st = await (await fetch(`http://127.0.0.1:${kport}/api/status`, { headers: { 'x-shoal-secret': fs.readFileSync(SECRET, 'utf8').trim() }, signal: AbortSignal.timeout(3000) })).json() } catch {}
    if (st?.bootErr) { console.error('\n鱼Sho 没起来：' + String(st.bootErr).split('\n')[0] + '\n完整的出错信息在上面的日志里。'); child.kill('SIGTERM'); setTimeout(() => process.exit(1), 3000); break } }
  if (u) { const pub = LOGIN && u.includes('?token=') ? u.slice(0, u.indexOf('?')) : null
    console.log(pub ? `\n鱼Sho 起来了。用浏览器打开 ${pub} ，输入访问密码登录（忘了：yusho password${opt.data ? ' --data ' + DATA : ''}）。\n本机直接打开（不经代理）也可以用：yusho url${opt.data ? ' --data ' + DATA : ''}\n` : `\n鱼Sho 起来了。用浏览器打开（地址里有一次性口令，只发给你自己）：\n\n  ${u}\n\n打开后用手机鱼Sho 扫码登录。以后再要地址：yusho url${opt.data ? ' --data ' + DATA : ''}\n`); break }
}
