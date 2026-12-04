// 技术验证驱动：用官方 SDK 协议（stdio 上的 JSON-RPC）驱动裁剪后的 DSH，跑一轮真实对话。
// 用法：node run.mjs "要说的话"
// 密钥从 ~/.dsh/.credentials.yaml 读进内存，只通过环境变量传给子进程，不打印、不落盘。
// DSH_HOME 用本目录下的 home/，不碰你平时用的 ~/.dsh。
import { spawn } from 'node:child_process'
import { readFileSync, rmSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const DSH_ROOT = process.env.DSH_ROOT || 'D:/ruanjian/dsh'
const cred = readFileSync(resolve(homedir(), '.dsh/.credentials.yaml'), 'utf8')
const key = (cred.match(/^\s+DEEPSEEK_API_KEY:\s*['"]?([^'"\s]+)/m) || [])[1]
if (!key) throw new Error('没找到 DEEPSEEK_API_KEY')

const trace = resolve(here, 'loaded.txt'); rmSync(trace, { force: true })
const args = ['--import', pathToFileURL(resolve(here, 'trace-hooks.mjs')).href, `${DSH_ROOT}/node_modules/@deepseek-ai/dsh/lib/bin.js`, '--profile', 'sdk-minimal', '--patch', resolve(here, process.env.PATCH || 'mobile.patch.yml')]
const t0 = Date.now()
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a)
const child = spawn(`${DSH_ROOT}/node/node.exe`, args, {
  cwd: resolve(here, 'workspace'), stdio: ['pipe', 'pipe', 'pipe'],
  env: { ...process.env, DSH_HOME: resolve(here, 'home'), DEEPSEEK_API_KEY: key, SHOAL_WORKSPACE: resolve(here, 'workspace'), SHOAL_TRACE: trace, SHOAL_CRED_PATH: resolve(homedir(), '.dsh/.credentials.yaml') },
})
let err = ''
child.stderr.on('data', (d) => { err += d; if (process.env.VERBOSE) process.stderr.write(d) })
let buf = '', id = 0
const pend = new Map()
child.stdout.on('data', (d) => {
  buf += d; let i
  while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue; let m; try { m = JSON.parse(line) } catch { continue } onMsg(m) }
})
const send = (method, params) => new Promise((ok, no) => { const i = ++id; pend.set(i, { ok, no }); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n') })
const events = []
function onMsg(m) {
  if (m.id != null && !m.method && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); return m.error ? p.no(new Error(JSON.stringify(m.error))) : p.ok(m.result) }
  if (m.method === 'approval/request') { log('请求批准：', m.params.toolName, '→ 允许一次'); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { outcome: 'allowed-once' } }) + '\n'); return }
  if (m.method === 'session.event') { const e = m.params.event; events.push(e); if (process.env.EVENTS) log('事件', e.type, JSON.stringify(e).slice(0, 240)) }
  if (m.method === 'session.status') log('状态：', m.params.status)
}
child.on('exit', (c) => log('DSH 进程退出', c))

const prompt = process.argv[2] || '用一句话介绍你自己，然后列出你现在能用的工具名。'
try {
  const init = await send('initialize', { cwd: resolve(here, 'workspace'), provider: process.env.PROVIDER || 'deepseek', model: process.env.MODEL || 'deepseek-v4-flash', approvalRequests: true })
  log('已启动：', JSON.stringify(init))
  const sid = 'spike-' + Date.now()
  await send('session/prompt', { sessionId: sid, contentBlocks: [{ type: 'text', text: prompt }] })
  await send('session/wait', { sessionId: sid })
  log('这一轮结束')
  writeFileSync(resolve(here, 'last-events.json'), JSON.stringify(events, null, 1))
  const types = {}; for (const e of events) types[e.type] = (types[e.type] || 0) + 1
  log('事件类型：', JSON.stringify(types))
  await send('shutdown', undefined).catch(() => {})
} catch (e) { log('出错：', e.message); console.log(err.slice(-3000)) }
setTimeout(() => { child.kill(); process.exit(0) }, 1500)
