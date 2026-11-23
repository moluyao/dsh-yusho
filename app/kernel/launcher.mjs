// 鱼Sho 手机内核启动器（第二步）：在同一个 Node 里拉起裁剪后的 DSH，不开子进程、不用命令行。
// 对外：本机 HTTP（127.0.0.1:PORT），给 App 里的网页视图用：
//   GET  /            聊天页（index.html）
//   GET  /api/status  内核状态：Node 版本、启动用时、内存、模型设置好了没有
//   GET  /api/model   模型预设和当前设置（不返回密钥，只说有没有、末 4 位）
//   POST /api/model   {preset, baseURL, model, key?}  保存模型设置；密钥写进 App 私有目录的凭证文件（不回显、不打日志）
//                     DSH 只在启动时读模型设置，所以保存后要重启内核（返回 restart: true，App 会自动重启）
//   POST /api/ask     {text}           跑一轮，返回助理的回答和用到的工具
//   GET  /api/net     手机身份指纹、连上的电脑、派出去的活（含要你批的事）
//   POST /api/pair    {code}           输入电脑上的 6 位连接码，连上电脑
//   POST /api/approve {task_id, option_id}  批 / 拒电脑上的 Agent 要的权限（用手机身份签名）
// 电脑上试：DSH_ROOT=<DSH 安装目录> node launcher.mjs   手机上：由 App 用 nodejs-mobile 启动，DSH_ROOT 指向打包进去的依赖
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { speakOnline } from './tts.mjs'
import { createCompanion } from './companion.mjs'
import { createSkills } from './skills.mjs'

const t0 = Date.now()
const here = path.dirname(fileURLToPath(import.meta.url))
const APP = path.resolve(process.env.SHOAL_APP_DIR || path.join(here, 'data'))        // 手机上是 App 的私有目录
const DSH_ROOT = path.resolve(process.env.DSH_ROOT || here)                              // 里面有 node_modules/@deepseek-ai/dsh
const PORT = +(process.env.SHOAL_PORT || 8765)
// DSH 的 home 放在包目录里：profile 里的插件从 home 往上一层层找 node_modules，这样一定找得到
const HOME = process.env.SHOAL_DSH_HOME || path.join(DSH_ROOT, 'dsh-home') /* 电脑上试时放到测试目录，不写进 DSH 安装目录 */, WS = path.join(APP, 'workspace'), CRED = path.join(APP, 'credentials.yaml'), MODEL = path.join(APP, 'model.json')
for (const d of [HOME, WS]) fs.mkdirSync(d, { recursive: true })
if (!fs.existsSync(CRED)) fs.writeFileSync(CRED, 'version: 1\nrefs: {}\n', { mode: 0o600 })
const log = (...a) => console.error('[shoal ' + ((Date.now() - t0) / 1000).toFixed(1) + 's]', ...a) // 日志走 stderr：stdout 已经交给 DSH

// ── 模型：官方预设 + 自定义（中转）。都走 OpenAI 兼容接口
// 来源：DeepSeek https://api-docs.deepseek.com/ ；小米 MiMo https://mimo.mi.com/docs/zh-CN/quick-start/summary/first-api-call
const PRESETS = [
  { id: 'deepseek', label: 'DeepSeek 官方', baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-flash', models: ['deepseek-flash', 'deepseek-v4-pro'], keyHint: 'sk- 开头，在 platform.deepseek.com 创建' },
  { id: 'mimo', label: '小米 MiMo（按量计费）', baseURL: 'https://api.xiaomimimo.com/v1', model: 'mimo-v2.6-flash', models: ['mimo-v2.6-flash', 'mimo-v2.6-pro'], keyHint: 'sk- 开头，在 MiMo 开放平台的 API Keys 里创建' },
  { id: 'mimo-tp', label: '小米 MiMo Token Plan', baseURL: 'https://token-plan-cn.xiaomimimo.com/v1', model: 'mimo-v2.6-flash', models: ['mimo-v2.6-flash', 'mimo-v2.6-pro'], urls: ['https://token-plan-cn.xiaomimimo.com/v1', 'https://token-plan-sgp.xiaomimimo.com/v1', 'https://token-plan-ams.xiaomimimo.com/v1'], keyHint: 'tp-（个人）或 ttp-（团队）开头，在 Token Plan 管理页拿；链接用那一页上显示的区域' },
  { id: 'custom', label: '自定义（中转或其他 OpenAI 兼容服务）', baseURL: '', model: '', keyHint: '服务商给的密钥' },
]
// ── 密钥：只放在 App 私有目录的凭证文件里；同时放进本进程环境变量（DSH 的模型插件按名字读）
function readRefs() { const out = {}; for (const m of fs.readFileSync(CRED, 'utf8').matchAll(/^\s{2}([A-Z_]+):\s*'?([^'\n]*)'?$/gm)) out[m[1]] = m[2].replace(/''/g, "'"); return out }
function writeKey(name, value) {
  const refs = { ...readRefs(), [name]: value }
  fs.writeFileSync(CRED, 'version: 1\nrefs:\n' + Object.entries(refs).map(([k, v]) => '  ' + k + ": '" + String(v).replace(/'/g, "''") + "'").join('\n') + '\n', { mode: 0o600 })
  process.env[name] = value
}
for (const [k, v] of Object.entries(readRefs())) if (v) process.env[k] = v
// 电脑上试时：如果设了 MIMO_API_KEY 环境变量又还没保存过设置，默认用 MiMo Token Plan
const readModel = () => { try { return JSON.parse(fs.readFileSync(MODEL, 'utf8')) } catch { return process.env.MIMO_API_KEY && !process.env.SHOAL_MODEL_KEY ? { preset: 'mimo-tp', baseURL: PRESETS[2].baseURL, model: PRESETS[2].model, keyFrom: 'MIMO_API_KEY' } : null } }
const M = readModel()

// ── 外部工具（MCP）：用户在 App 里加的网络 MCP 服务（只支持 streamable-http；手机上不能开子进程，所以没有 stdio）。
//    启动前写成一份补丁，每个服务一行 dsh-mcp-client；工具名是 mcp__<名字>__<工具>。改了要重启内核
const MCP = path.join(APP, 'mcp.json'), MCP_PATCH = path.join(APP, 'mcp.patch.yml')
const readMcp = () => { try { return JSON.parse(fs.readFileSync(MCP, 'utf8')) } catch { return [] } }
{
  const list = readMcp()
  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'"
  fs.writeFileSync(MCP_PATCH, list.length ? '- insert:\n' + list.map((x) => `    - id: ${q('mcp-' + x.name)}\n      name: '@deepseek-ai/dsh-mcp-client'\n      config:\n        serverName: ${q(x.name)}\n        transport: streamable-http\n        url: ${q(x.url)}\n` + (x.token ? `        headers:\n          Authorization: ${q('Bearer ' + x.token)}\n` : '')).join('') : '[]\n', { mode: 0o600 })
}
const ready = () => !!(M && M.baseURL && M.model && (process.env.SHOAL_MODEL_KEY || (M.keyFrom && process.env[M.keyFrom])))
if (M) {
  // 补丁 mobile.patch.yml 从这些环境变量读模型设置（DSH 只在启动时读一次）
  process.env.SHOAL_MODEL_URL = M.baseURL; process.env.SHOAL_MODEL_ID = M.model
  process.env.SHOAL_MODEL_LABEL = (PRESETS.find((p) => p.id === M.preset)?.label ?? '自定义')
  if (!process.env.SHOAL_MODEL_KEY && M.keyFrom) process.env.SHOAL_MODEL_KEY = process.env[M.keyFrom] ?? ''
  if (M.preset === 'deepseek') process.env.DEEPSEEK_API_KEY = process.env.SHOAL_MODEL_KEY // DeepSeek 的联网搜索也用这个密钥
} else { process.env.SHOAL_MODEL_URL = 'http://127.0.0.1:9'; process.env.SHOAL_MODEL_ID = 'none'; process.env.SHOAL_MODEL_LABEL = '还没设置' }

// ── 安卓：App 目录里不准建硬链接（SELinux）。DSH 用硬链接做“目标已存在就失败”的独占创建；
//    被拒时退回 copyFile 的独占模式，语义一样（已存在照样报 EEXIST）。App 单进程，没有别的写入者。
if (process.platform === 'android') {
  const { default: fsp } = await import('node:fs/promises')
  const { syncBuiltinESMExports } = await import('node:module')
  const denied = (e) => e && (e.code === 'EACCES' || e.code === 'EPERM')
  const origP = fsp.link, origS = fs.linkSync, origC = fs.link
  fsp.link = async (a, b) => { try { return await origP(a, b) } catch (e) { if (!denied(e)) throw e; return fsp.copyFile(a, b, fs.constants.COPYFILE_EXCL) } }
  fs.linkSync = (a, b) => { try { return origS(a, b) } catch (e) { if (!denied(e)) throw e; return fs.copyFileSync(a, b, fs.constants.COPYFILE_EXCL) } }
  fs.link = (a, b, cb) => origC(a, b, (e) => (denied(e) ? fs.copyFile(a, b, fs.constants.COPYFILE_EXCL, cb) : cb(e)))
  syncBuiltinESMExports() // 让 import { link } from 'node:fs/promises' 也拿到新版本
}

// ── 网络：手机自己的身份、连上的电脑、派出去的活（net.mjs）。DSH 里的派活工具（@local/shoal-mobile）经 globalThis 拿到它
const { openNet } = await import('./net.mjs')
const net = await openNet({ dir: APP, filesDir: WS, idService: process.env.SHOAL_ID_SERVICE || 'https://yusho.chat', relayUrl: process.env.SHOAL_RELAY || 'wss://jj.moluyao.com/relay' /* 中继认证（NIP-42）现在认的是旧地址；relay.yusho.chat 是同一个中继，等电脑那边一起换 */, log: (...a) => log('[网络]', ...a) })
globalThis.__shoalNet = net

// ── 把 DSH 的 SDK 接口（stdio 上的 JSON-RPC）接到内存管道上
const toDsh = new PassThrough(), fromDsh = new PassThrough()
Object.defineProperty(process, 'stdin', { configurable: true, get: () => toDsh })
Object.defineProperty(process, 'stdout', { configurable: true, get: () => fromDsh })
let id = 0, buf = ''
const pend = new Map(), listeners = new Set()
// 手机自己的审批（DSH 的 approval/request）：等用户在页面上点。只认“允许一次 / 拒绝”，批过不留永久授权
const localAsks = new Map() // id -> { id, tool, reason, at, timer }
// 助理问用户的问题（ask_user_question）：等用户在页面上答。答案按 DSH 的格式 { answers: [{ id, selected[], custom? }] }，不答是 { cancelled: true }
const localQs = new Map() // id -> { id, rpcId, requestId, questions, at, timer }
function answerQuestion(id, result, why) {
  const q = localQs.get(id); if (!q) return false
  clearTimeout(q.timer); localQs.delete(id)
  toDsh.write(JSON.stringify({ jsonrpc: '2.0', id: q.rpcId, result }) + '\n')
  log('回答了助理的提问', why ?? '')
  return true
}
function answerLocal(id, outcome, why) {
  const a = localAsks.get(id); if (!a) return false
  clearTimeout(a.timer); localAsks.delete(id)
  toDsh.write(JSON.stringify({ jsonrpc: '2.0', id: a.id, result: { outcome } }) + '\n')
  log('手机审批', a.tool, outcome, why ?? '')
  return true
}
fromDsh.on('data', (d) => {
  buf += d; let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue
    let m; try { m = JSON.parse(line) } catch { const u = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+)/.exec(line); if (u) uiUrl = u[1]; else log('dsh:', line.slice(0, 200)); continue }
    if (m.id != null && !m.method && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.no(new Error(JSON.stringify(m.error))) : p.ok(m.result); continue }
    // 助理问你问题（ask_user_question）：放进“需要你”，弹通知；30 分钟没回答按“没回答”处理，助理会自己判断
    if (m.method === 'user-question/ask' && m.id != null) {
      const q = { id: String(m.id), rpcId: m.id, requestId: m.params?.requestId, questions: m.params?.questions ?? [], at: Date.now() }
      localQs.set(q.id, q)
      q.timer = setTimeout(() => answerQuestion(q.id, { cancelled: true }, '30 分钟没回答'), 30 * 60_000)
      notify({ kind: 'need', title: '助理问你', body: String(q.questions[0]?.question ?? '').slice(0, 160) })
      continue
    }
    if (m.method && m.method.startsWith('user-question/') && m.id == null) { for (const q of localQs.values()) if (q.requestId === m.params?.requestId) { clearTimeout(q.timer); localQs.delete(q.id) } continue } // 那边不等了
    // 手机上的助理要做一步需要批准的事（比如写工作目录外面）：放进“需要你”，弹通知，用户本人点允许 / 拒绝；10 分钟没人管按拒绝
    if (m.method === 'approval/request') {
      const a = { id: m.id, tool: m.params?.toolName ?? '未知操作', reason: m.params?.reason ?? '', sessionId: m.params?.sessionId, at: Date.now() }
      localAsks.set(String(m.id), a)
      a.timer = setTimeout(() => answerLocal(String(m.id), 'rejected', '10 分钟没人批，按拒绝处理'), 10 * 60_000)
      notify({ kind: 'need', title: '需要你：手机上的助理想做一步', body: `${a.tool}${a.reason ? '：' + a.reason : ''}`.slice(0, 160) })
      for (const f of listeners) f({ type: 'approval', tool: a.tool }, a.sessionId); continue
    }
    // 不认识的请求：马上回“不支持”，绝不能让助理一直等（之前没处理提问，一轮就卡死了）
    if (m.method && m.id != null) { log('不认识的请求，回不支持：', m.method); toDsh.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: '手机上暂不支持：' + m.method } }) + '\n'); continue }
    if (m.method === 'session.event') for (const f of listeners) f(m.params.event, m.params.sessionId)
    // 不是我们发起的轮次（提醒、定时任务到点时 DSH 自己在会话里跑一轮）：收下来写进对话，并弹通知
    if (m.method === 'session.event' && !activeSids.has(m.params.sessionId)) autoTurn(m.params.sessionId, m.params.event)
  }
})
const rpc = (method, params) => new Promise((ok, no) => { const i = ++id; pend.set(i, { ok, no }); toDsh.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n') })

// ── 启动 DSH（和 dsh 命令行一样调用 runProfile，只是不经过命令行和子进程）
process.env.DSH_HOME = HOME; process.env.SHOAL_WORKSPACE = WS; process.env.SHOAL_CRED_PATH = CRED; process.env.SHOAL_APPS_DIR = path.join(APP, 'apps'); process.env.DSH_BUNDLED_SKILL_DIR = path.join(here, 'skills') /* 随 App 带的技能（画小应用图标等），升级时跟着内核换 */
process.chdir(WS)
const dshLib = path.join(DSH_ROOT, 'node_modules/@deepseek-ai/dsh/lib')
let bootMs = null, bootErr = null, inited = false
const { runProfile } = await import(pathToFileURL(path.join(dshLib, 'profile-boot.js')).href)
const { loadLayeredEnv } = await import(pathToFileURL(path.join(DSH_ROOT, 'node_modules/@deepseek-ai/dsh-app-boot/lib/index.js')).href)
runProfile({ environment: loadLayeredEnv('dsh'), profile: process.env.SHOAL_PROFILE || 'sdk', patchFiles: [path.join(here, (process.env.SHOAL_PROFILE || 'sdk') === 'sdk' ? 'mobile-full.patch.yml' : 'mobile.patch.yml'), MCP_PATCH, ...(process.env.SHOAL_EXTRA_PATCH ? process.env.SHOAL_EXTRA_PATCH.split(';') : [])] /* 默认：完整 DSH 底座（官方 sdk 配置）+ 手机补丁；sdk-minimal 只留作对照 */, args: [] }).catch((e) => { bootErr = e; log('启动失败：', e?.stack || e) })
async function init() {
  const r = await rpc('initialize', { cwd: WS, provider: 'shoal', model: M.model, approvalRequests: true, capabilities: { userQuestions: true } })
  bootMs = Date.now() - t0; inited = true; log('内核就绪', bootMs + 'ms'); return r
}

// ── 本机 HTTP
// 两条线，各有自己的 DSH 会话、对话记录、排队：
//   work：会话页的“工作秘书”——工作、任务、派活给电脑。看不到生活那边聊了什么
//   life：助理页的 Sho 酱——陪伴、生活，用用户定的人设（可以是导入的酒馆角色），层级更高：能用 work_overview 看工作那边的记录
const LANES = { work: { hist: path.join(APP, 'history.json'), session: path.join(APP, 'session.txt'), sid: null, lock: Promise.resolve(), busy: 0, asking: null },
  life: { hist: path.join(APP, 'history-life.json'), session: path.join(APP, 'session-life.txt'), sid: null, lock: Promise.resolve(), busy: 0, asking: null } }
const laneOf = (x) => (x === 'life' ? LANES.life : LANES.work)
const activeSids = new Set()
const readHist = (lane = 'work') => { try { return JSON.parse(fs.readFileSync(laneOf(lane).hist, 'utf8')) } catch { return [] } }
const writeHist = (a, lane = 'work') => fs.writeFileSync(laneOf(lane).hist, JSON.stringify(a))
// 给生活线的 work_overview 工具用：工作那边最近聊了什么、派出去的活怎么样（只读）
globalThis.__shoalWork = () => {
  const h = readHist('work').slice(-15).map((x) => ({ at: new Date(x.at).toLocaleString('zh-CN', { hour12: false }), kind: x.kind ?? 'chat', q: x.q ? String(x.q).slice(0, 200) : undefined, a: String(x.a ?? x.error ?? '').replace(/\s+/g, ' ').slice(0, 300), title: x.title }))
  const t = net.tasks().slice(-8).map((x) => ({ title: x.title, agent: x.agent, status: x.status, at: new Date(x.at).toLocaleString('zh-CN', { hour12: false }) }))
  return { recent: h, tasks: t, working: LANES.work.asking ? { text: String(LANES.work.asking.text).slice(0, 120), since: new Date(LANES.work.asking.at).toLocaleTimeString('zh-CN') } : null }
}
const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)) }
async function tts(res, b) {
  const text = String(b?.text ?? '').trim().slice(0, 1000); if (!text) return json(res, 400, { error: '没有要读的字' })
  try { return json(res, 200, { mp3: (await speakOnline(text, String(b?.lang ?? ''))).toString('base64') }) }
  catch (e) { log('在线朗读失败：', e?.message); return json(res, 502, { error: '在线朗读没成：' + (e?.message ?? e), fallback: true }) }
}
// 先拼字节再解码：一个汉字可能被切在两块之间
const body = (req) => new Promise((ok) => { const bufs = []; req.on('data', (d) => bufs.push(d)); req.on('end', () => { try { ok(JSON.parse(Buffer.concat(bufs).toString('utf8') || '{}')) } catch { ok({}) } }) })
const modelView = () => { const k = process.env.SHOAL_MODEL_KEY || ''; return { presets: PRESETS, current: M ? { preset: M.preset, baseURL: M.baseURL, model: M.model } : null, hasKey: !!k, keyTail: k ? k.slice(-4) : null, ready: ready() } }

// ── 跑一轮：用户说的话和“电脑交回结果”都走这里。一个会话同一时间只跑一轮，后来的排队
// asking：正在跑（或排着）的这一轮——界面离开再回来、App 被切走再切回，都能看到“在做什么、用了哪些工具”
function turn(text, meta = {}) {
  const L = laneOf(meta.lane)
  L.busy++
  const p = L.lock.then(async () => {
    L.asking = { text: meta.show ?? text, kind: meta.kind ?? 'ask', title: meta.title, at: Date.now(), tools: [] }
    if (!inited) await init()
    // 同一个会话接着聊：会话号存在 App 目录里，重启 App 后也接得上（DSH 自己把会话记录存在 dsh-home 里）
    if (!L.sid) { try { L.sid = fs.readFileSync(L.session, 'utf8').trim() || null } catch {} ; if (L.sid) { try { await rpc('session/resume', { sessionId: L.sid }); log('恢复了上次的会话（' + (meta.lane ?? 'work') + '）') } catch (e) { log('恢复上次的会话失败，开新会话：', e?.message); L.sid = null } } }
    if (!L.sid) { L.sid = (meta.lane === 'life' ? 'l-' : 'm-') + Date.now(); fs.writeFileSync(L.session, L.sid) }
    const run = async (s) => {
      const events = [], seen = (e, s0) => { if (s0 && s0 !== s) return; events.push(e); if (e.type === 'tool/call' && L.asking && e.data?.name) L.asking.tools = [...new Set([...L.asking.tools, e.data.name])] }
      listeners.add(seen); activeSids.add(s)
      try { await rpc('session/prompt', { sessionId: s, contentBlocks: [{ type: 'text', text }] }); await rpc('session/wait', { sessionId: s }) } finally { listeners.delete(seen); activeSids.delete(s) }
      return events
    }
    const t = Date.now()
    let events
    try { events = await run(L.sid) } catch (e) { log('接着原会话失败，开新会话：', e?.message); L.sid = (meta.lane === 'life' ? 'l-' : 'm-') + Date.now(); fs.writeFileSync(L.session, L.sid); events = await run(L.sid) }
    const tools = events.filter((e) => e.type === 'tool/call').map((e) => e.data?.name)
    const last = events.filter((e) => e.type === 'assistant/message').pop()
    const a = (last?.data?.message?.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n')
    const end = events.filter((e) => e.type === 'turn/end').pop()?.data ?? null
    const err = end?.reason?.kind === 'error' ? end.reason.error?.message : null
    return { a, ms: Date.now() - t, tools: [...new Set(tools)], error: err ? '这一轮没做完：' + err : undefined }
  })
  L.lock = p.catch(() => {}).finally(() => { L.busy--; if (!L.busy) L.asking = null })
  return p
}

// ── 助理自己跑的一轮：提醒和定时任务到点时，DSH 往会话里插一条“[SCHEDULE REMINDER …]”再跑一轮。
//    我们没在等它，所以单独收：攒到这一轮结束，把助理的话写进对话（标“提醒”），并弹通知
const autoTurns = new Map() // sessionId -> { reminder, text }
function autoTurn(sid0, ev) {
  if (!ev?.type) return
  const t = autoTurns.get(sid0) ?? { reminder: false, text: '' }
  autoTurns.set(sid0, t)
  if (ev.type === 'user/message') { const s = (ev.data?.content ?? []).map((c) => c.text ?? '').join(''); if (/\[SCHEDULE/i.test(s)) t.reminder = true }
  if (ev.type === 'assistant/message') { const s = (ev.data?.message?.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n'); if (s.trim()) t.text = s }
  if (ev.type === 'turn/end') {
    autoTurns.delete(sid0)
    if (!t.text.trim()) return
    const item = { kind: t.reminder ? 'reminder' : 'auto', a: t.text, ms: 0, tools: [], at: Date.now() }
    const lane = sid0 === LANES.life.sid ? 'life' : 'work'
    writeHist([...readHist(lane), item].slice(-200), lane)
    notify({ kind: t.reminder ? 'reminder' : 'reply', lane, title: t.reminder ? '鱼Sho 提醒你' : '助理', body: t.text.replace(/[*`#|]/g, '').replace(/\s+/g, ' ').slice(0, 160) })
    log(t.reminder ? '提醒到点，已写进对话' : '助理自己跑了一轮，已写进对话')
  }
}

// ── 小应用问 AI：直接调模型接口（OpenAI 兼容），不经 DSH 会话——这样 AI 这边没有任何工具，
//    小应用就算写得不老实，也借不到“写文件、派活给电脑”这些本事（沙盒外的能力一律碰不到）
async function appAi(meta, q) {
  if (!ready()) throw new Error('还没设置模型')
  const r = await fetch(M.baseURL.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(90_000),
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (process.env.SHOAL_MODEL_KEY || '') },
    body: JSON.stringify({ model: M.model, messages: [{ role: 'system', content: `你在帮 App 里的小应用「${meta.title}」回答问题。只输出要的内容，不寒暄，不解释你是谁。用户的问题来自这个小应用的代码。` }, { role: 'user', content: q }], max_tokens: 2000 }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error('模型没回答：' + (j.error?.message || 'HTTP ' + r.status))
  return String(j.choices?.[0]?.message?.content ?? '')
}

// 直接问模型一句（不带工具）：写日记这类小事用
async function plainAsk(prompt) {
  if (!ready()) throw new Error('还没设置模型')
  const r = await fetch(M.baseURL.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(90_000),
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (process.env.SHOAL_MODEL_KEY || '') },
    body: JSON.stringify({ model: M.model, messages: [{ role: 'user', content: prompt }] }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error('模型没回答：' + (j.error?.message || 'HTTP ' + r.status))
  return String(j.choices?.[0]?.message?.content ?? '')
}
// Sho 酱的陪伴状态：人设、心情、好感、日记（见 companion.mjs）
const companion = createCompanion(APP, { log, askModel: plainAsk })
// 技能：随 App 带的（内核里）+ 用户装的（DSH 家目录，升级不丢）
const skills = createSkills({ bundled: path.join(here, 'skills'), home: HOME, log })

// ── 主动找你：每 10 分钟看一次该不该（规则在 companion.mjs）。生活线正忙、没设模型时不找
async function reachOut(force) {
  if (!ready() || LANES.life.busy || (!force && !companion.dueReach())) return
  companion.reached()
  const r = await turn(companion.reachPrompt(), { lane: 'life', kind: 'reach', show: companion.persona().name + '想和你说句话' })
  if (r.error || !String(r.a).trim()) return log('主动找你没成：', r.error)
  writeHist([...readHist('life'), { kind: 'reach', a: r.a, ms: r.ms, tools: r.tools, at: Date.now() }].slice(-200), 'life')
  notify({ kind: 'chat', title: companion.persona().name, body: String(r.a).replace(/\[贴纸:[^\]]+\]/g, '').replace(/[*`#|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160), lane: 'life' })
  log('主动找了用户一次')
}
setInterval(() => { reachOut(false).catch((e) => log('主动找你出错：', e?.message)) }, 10 * 60_000)

// ── 电脑交回结果：不用用户来问，助理自己在对话里说一声（产物下载解密完才说，这样能说清文件存在哪）
const reporting = new Set()
async function reportBack() {
  for (const t of net.tasks()) {
    if (!t.settled || t.reported || reporting.has(t.id)) continue
    reporting.add(t.id)
    const facts = net.report(t)
    let item
    try {
      if (!ready()) throw new Error('没设置模型')
      const r = await turn('[电脑交回了结果。这是 App 转来的消息，不是用户说的话]\n\n' + facts + '\n\n用一两句话告诉用户：先说做成了没有，再说要点；有交回的文件就说存在 App 里哪里。不要再派活。', { kind: 'report', title: t.title, show: '电脑交回了“' + t.title + '”，正在整理' })
      item = { kind: 'report', task: t.id, title: t.title, ...r, at: Date.now() }
    } catch (e) { item = { kind: 'report', task: t.id, title: t.title, a: facts, ms: 0, tools: [], at: Date.now() } }
    writeHist([...readHist(), item].slice(-200))
    notify({ kind: 'report', task: t.id, title: `电脑交回来了：${t.title}`, body: String(item.a || '').replace(/[*`#|]/g, '').replace(/\s+/g, ' ').slice(0, 160) })
    net.markReported(t.id); reporting.delete(t.id)
  }
}
net.onChange(() => { reportBack().catch((e) => log('转告结果失败：', e?.message)) })

// ── 给 App 外壳的通知：要你批的事、电脑交回来了。外壳的后台服务长轮询 GET /api/events?after=序号，App 不在前台时弹系统通知
const events = [], evWait = new Set(), askSeen = new Set()
net.setNotifier((e) => notify(e)) // 好友申请、好友发来的消息也弹通知
let evSeq = 0
// 每条通知带上“点开去哪”：好友聊天、群聊、圈子、联系人、Sho 酱的对话（工作 / 生活）、任务、需要你（会话页最上面）
function openOf(e) {
  if (e.open) return e.open
  if (e.peer) return { to: 'friend', pk: e.peer }
  if (e.gid) return { to: 'group', gid: e.gid }
  if (e.kind === 'need') return { to: 'chat' }
  if (e.kind === 'report') return { to: 'task' }
  if (e.kind === 'friend') return { to: 'contacts' }
  if (e.lane || e.kind === 'reply' || e.kind === 'reminder' || e.kind === 'reach') return { to: 'assistant', lane: e.lane ?? 'work' }
  return null
}
function notify(e) {
  events.push({ seq: ++evSeq, at: Date.now(), ...e, open: openOf(e) }); if (events.length > 50) events.shift()
  for (const f of evWait) f(); evWait.clear()
}
net.onChange(() => {
  for (const t of net.tasks()) {
    const k = t.approval && t.id + ':' + t.approval.request_id
    if (k && !askSeen.has(k)) { askSeen.add(k); notify({ kind: 'need', task: t.id, title: `需要你：电脑上的 ${t.agent} 想做一步`, body: `在做“${t.title}”：${String(t.approval.action).replace(/\s+/g, ' ').slice(0, 120)}` }) }
  }
})
// ── 本机接口。两条路进来：
//    1. 界面（DSH 网页宿主里的鱼Sho 前端插件）经 DSH 的 /api/yusho 转进来——有 DSH 的登录保护（cookie）；
//    2. 安卓外壳（等内核就绪、后台待命拿通知、拿界面地址）直连 127.0.0.1:PORT——要带外壳启动时给的密钥。
//    以前这个端口没有任何保护，手机上别的 App 也能调用；现在没有密钥一律拒绝（电脑上试时不设密钥就不检查）
let uiUrl = null
const LOCAL_SECRET = process.env.SHOAL_LOCAL_SECRET || ''
globalThis.__shoalApi = (method, url, bodyStr) => new Promise((ok) => {
  const req = new PassThrough(); req.method = method; req.url = url; req.headers = {}
  const res = { writeHead(s, h) { this.s = s; this.h = h }, end(d) { ok({ status: this.s ?? 200, headers: this.h ?? {}, body: d ?? '' }) } }
  handle(req, res).catch((e) => ok({ status: 500, headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ error: String(e?.message || e) }) }))
  req.end(bodyStr ?? '')
})
http.createServer((req, res) => {
  if (LOCAL_SECRET && req.headers['x-shoal-secret'] !== LOCAL_SECRET) { res.writeHead(403); return res.end('forbidden') }
  if (req.url === '/api/ui-url') return json(res, 200, { url: uiUrl })
  handle(req, res)
}).listen(PORT, '127.0.0.1', () => { log('本机服务 http://127.0.0.1:' + PORT); if (ready()) init().catch((e) => log('初始化失败：', e?.message)); reportBack().catch(() => {}) })
async function handle(req, res) {
  try {
    if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(fs.readFileSync(path.join(here, 'index.html'))) }
    if (req.url === '/api/trace' && globalThis.__shoalDumpTrace) return json(res, 200, { modules: globalThis.__shoalDumpTrace() })
    if (req.url === '/api/status') {
      const m = process.memoryUsage()
      return json(res, 200, { appVersion: process.env.SHOAL_APP_VERSION ?? null, node: process.version, mobile: process.versions.mobile ?? null, platform: process.platform + '/' + process.arch, bootMs, bootErr: bootErr ? String(bootErr.message || bootErr) : null, rssMB: Math.round(m.rss / 1048576), heapMB: Math.round(m.heapUsed / 1048576), ready: ready(), number: net.number(), model: M ? (process.env.SHOAL_MODEL_LABEL + ' · ' + M.model) : null, uptimeS: Math.round(process.uptime()) })
    }
    if (req.url === '/api/model' && req.method === 'GET') return json(res, 200, modelView())
    if (req.url === '/api/model' && req.method === 'POST') {
      const b = await body(req), p = PRESETS.find((x) => x.id === b.preset)
      const baseURL = String(b.baseURL || p?.baseURL || '').trim().replace(/\/+$/, ''), model = String(b.model || p?.model || '').trim()
      if (!p) return json(res, 400, { error: '先选一个模型服务' })
      if (!/^https?:\/\/[^\s]+$/.test(baseURL)) return json(res, 400, { error: '链接要以 http:// 或 https:// 开头', field: 'baseURL' })
      if (!model) return json(res, 400, { error: '要填模型名', field: 'model' })
      if (!b.key && !process.env.SHOAL_MODEL_KEY) return json(res, 400, { error: '要填密钥', field: 'key' })
      if (b.key) writeKey('SHOAL_MODEL_KEY', String(b.key).trim())
      fs.writeFileSync(MODEL, JSON.stringify({ preset: p.id, baseURL, model }), { mode: 0o600 })
      return json(res, 200, { ok: true, restart: true }) // DSH 只在启动时读模型设置：要重启内核
    }
    // 派活：连上的电脑、交出去的活、要你批的事
    if (req.url === '/api/net' && req.method === 'GET') return json(res, 200, { histLen: readHist().length, histLenLife: readHist('life').length, busy: LANES.work.busy + LANES.life.busy, asking: LANES.work.asking, askingLife: LANES.life.asking, localAsks: [...localAsks.values()].map(({ id, tool, reason, at }) => ({ id: String(id), tool, reason, at })), localQs: [...localQs.values()].map(({ id, questions, at }) => ({ id, questions, at })), social: net.social.view(), number: net.number(), recoveryAt: net.recoveryAt(), pk: net.pk, fingerprint: net.fingerprint, online: net.online(), device: process.env.SHOAL_DEVICE || null, members: net.members().map(({ pk, name, agents, added, backupAt }) => ({ pk, name, agents, added, backupAt })), tasks: net.tasks().slice(-30).reverse() })
    if (req.url === '/api/pair' && req.method === 'POST') { const b = await body(req); try { const m = await net.pair(b.code, process.env.SHOAL_DEVICE || '手机', b.pk); return json(res, 200, { ok: true, member: m }) } catch (e) { return json(res, 400, { error: e.message }) } }
    // 好友和聊天（social.mjs）：昵称、按号码查人、加好友、通过 / 忽略申请、聊天
    if (req.url.startsWith('/api/social/')) {
      const S = net.social, u = new URL(req.url, 'http://x'), op = u.pathname.slice('/api/social/'.length)
      try {
        if (req.method === 'GET' && op === 'chat') return json(res, 200, S.chat(String(u.searchParams.get('pk'))))
        if (req.method === 'GET' && op === 'moments') return json(res, 200, S.moments())
        if (req.method === 'GET' && op === 'media') { const m = S.mediaFile(u.searchParams.get('sha')); if (!m) return json(res, 404, { error: '图片还没下载好' }); res.writeHead(200, { 'content-type': m.type, 'cache-control': 'max-age=31536000, immutable' }); return res.end(fs.readFileSync(m.path)) }
        if (req.method === 'GET' && op === 'group') return json(res, 200, S.groupChat(String(u.searchParams.get('gid'))))
        if (req.method === 'GET' && op === 'lookup') return json(res, 200, await S.lookup(u.searchParams.get('number')))
        if (req.method === 'POST') {
          const b = await body(req)
          if (op === 'name') return json(res, 200, await S.setName(b.name))
          if (op === 'add') return json(res, 200, await S.addFriend(b.number, b.note))
          if (op === 'accept') { S.acceptRequest(String(b.pk)); return json(res, 200, { ok: true }) }
          if (op === 'ignore') { S.ignoreRequest(String(b.pk)); return json(res, 200, { ok: true }) }
          if (op === 'remove') { S.removeFriend(String(b.pk)); return json(res, 200, { ok: true }) }
          if (op === 'remark') return json(res, 200, S.setRemark(String(b.pk), b.remark))
          if (op === 'moment') return json(res, 200, await S.postMoment(b.text, b.image, b.imageType))
          if (op === 'send-image') return json(res, 200, await S.sendChatImage(String(b.pk), b.image, b.imageType))
          if (op === 'group-create') return json(res, 200, await S.createGroup(b.name, b.pks))
          if (op === 'group-send') return json(res, 200, await S.sendGroup(String(b.gid), b.text, b.image, b.imageType))
          if (op === 'group-add') return json(res, 200, await S.addToGroup(String(b.gid), b.pks))
          if (op === 'group-leave') return json(res, 200, await S.leaveGroup(String(b.gid)))
          if (op === 'moment-delete') return json(res, 200, await S.deleteMoment(String(b.id)))
          if (op === 'moment-like') return json(res, 200, await S.likeMoment(String(b.id), !!b.on))
          if (op === 'moment-comment') return json(res, 200, await S.commentMoment(String(b.id), b.text))
          if (op === 'moments-seen') { S.seenMoments(); return json(res, 200, { ok: true }) }
          if (op === 'send') return json(res, 200, await S.sendChat(String(b.pk), b.text))
        }
        return json(res, 404, { error: 'not found' })
      } catch (e) { return json(res, 400, { error: e.message }) }
    }
    // 恢复密码：设 / 改（手机上 argon2id 派生后加密身份，存到号码服务）；用鱼Sho号 + 恢复密码找回（成功后要重启）
    if (req.url === '/api/recovery' && req.method === 'POST') { const b = await body(req); try { return json(res, 200, { ok: true, ...(await net.setRecoveryPassword(String(b.password ?? ''))) }) } catch (e) { return json(res, 400, { error: e.message }) } }
    if (req.url === '/api/recover' && req.method === 'POST') { const b = await body(req); try { return json(res, 200, { ok: true, restart: true, ...(await net.recoverWithPassword(b.number, String(b.password ?? ''))) }) } catch (e) { return json(res, 400, { error: e.message }) } }
    // 从电脑恢复原来的身份：换了身份要重启（中继订阅、DSH 都按身份启动），返回 restart 让页面跳 shoal://restart
    if (req.url === '/api/restore' && req.method === 'POST') { const b = await body(req); try { const r = await net.restore(b.code, process.env.SHOAL_DEVICE || '手机', b.pk); return json(res, 200, { ok: true, restart: true, ...r }) } catch (e) { return json(res, 400, { error: e.message }) } }
    // 外壳的后台服务等通知：不带 after 时马上返回当前序号；带了就等到有新事（最多 25 秒）
    if (req.method === 'GET' && req.url.startsWith('/api/events')) {
      const a0 = new URL(req.url, 'http://x').searchParams.get('after'), after = a0 == null ? NaN : Number(a0) // 注意 Number(null) 是 0
      const pick = () => (Number.isFinite(after) ? events.filter((e) => e.seq > after) : [])
      if (!pick().length && Number.isFinite(after) && after >= 0) await new Promise((ok) => { const f = () => ok(); evWait.add(f); setTimeout(() => { evWait.delete(f); ok() }, 25000) })
      return json(res, 200, { seq: evSeq, events: pick() })
    }
    // ── 小应用：列出、取页面、启用 / 停用（启用时记下用户同意的权限）、删除；小应用调能力（只认声明过、用户同意了的权限）
    const APPS = path.join(APP, 'apps'), APPDATA = path.join(APP, 'appdata')
    const appMeta = (id) => { try { const m = JSON.parse(fs.readFileSync(path.join(APPS, id, 'app.json'), 'utf8')); m.title = String(m.title).split('<')[0].trim() || id; m.description = String(m.description ?? '').split('<')[0].trim(); return m } catch { return null } } // 名字里漏进来的工具调用格式去掉
    const okId = (id) => /^[a-z0-9][a-z0-9-]{1,40}$/.test(String(id ?? ''))
    if (req.url === '/api/apps' && req.method === 'GET') return json(res, 200, { apps: fs.existsSync(APPS) ? fs.readdirSync(APPS).map(appMeta).filter(Boolean).map((m) => { try { return { ...m, card: JSON.parse(fs.readFileSync(path.join(APPDATA, m.id + '.card.json'), 'utf8')) } } catch { return m } }).sort((x, y) => y.updatedAt - x.updatedAt) : [] })
    if (req.method === 'GET' && req.url.startsWith('/api/apps/html?')) {
      const id = new URL(req.url, 'http://x').searchParams.get('id')
      if (!okId(id) || !appMeta(id)) return json(res, 404, { error: '没有这个小应用' })
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); return res.end(fs.readFileSync(path.join(APPS, id, 'index.html')))
    }
    if (req.url === '/api/apps/enable' && req.method === 'POST') {
      const b = await body(req), m = okId(b.id) && appMeta(b.id); if (!m) return json(res, 404, { error: '没有这个小应用' })
      m.enabled = !!b.enabled; m.granted = m.enabled ? m.permissions : []; if (!m.enabled) m.pinned = false
      fs.writeFileSync(path.join(APPS, b.id, 'app.json'), JSON.stringify(m)); return json(res, 200, { ok: true })
    }
    // 置顶到“会话”左上角：最多 3 个，只有启用了的才能置顶
    if (req.url === '/api/apps/pin' && req.method === 'POST') {
      const b = await body(req), m = okId(b.id) && appMeta(b.id); if (!m) return json(res, 404, { error: '没有这个小应用' })
      if (b.pinned && !m.enabled) return json(res, 400, { error: '先启用，才能置顶' })
      const others = fs.readdirSync(APPS).map(appMeta).filter((x) => x && x.pinned && x.id !== m.id)
      if (b.pinned && others.length >= 3) return json(res, 400, { error: '最多置顶 3 个，先取消一个' })
      m.pinned = !!b.pinned; m.pinnedAt = m.pinned ? Date.now() : null
      fs.writeFileSync(path.join(APPS, b.id, 'app.json'), JSON.stringify(m)); return json(res, 200, { ok: true })
    }
    if (req.url === '/api/apps' && req.method === 'DELETE') {
      const b = await body(req); if (!okId(b.id) || !appMeta(b.id)) return json(res, 404, { error: '没有这个小应用' })
      fs.rmSync(path.join(APPS, b.id), { recursive: true, force: true }); fs.rmSync(path.join(APPDATA, b.id + '.json'), { force: true }); return json(res, 200, { ok: true })
    }
    // 试用时（还没启用）用它声明的权限——试用页上已经把权限摆给用户看；启用后只用用户同意过的
    if (req.url === '/api/apps/call' && req.method === 'POST') {
      const b = await body(req), m = okId(b.id) && appMeta(b.id); if (!m) return json(res, 404, { error: '没有这个小应用' })
      const allowed = m.enabled ? m.granted : m.permissions
      if (b.op === 'ai') {
        if (!allowed.includes('ai')) return json(res, 403, { error: '这个小应用没有“问 AI”的权限' })
        const q = String(b.prompt ?? '').slice(0, 4000); if (!q.trim()) return json(res, 400, { error: '没有问题' })
        return json(res, 200, { text: await appAi(m, q) })
      }
      if (b.op === 'get' || b.op === 'set') {
        if (!allowed.includes('storage')) return json(res, 403, { error: '这个小应用没有“存数据”的权限' })
        const f = path.join(APPDATA, b.id + '.json'); let d = {}; try { d = JSON.parse(fs.readFileSync(f, 'utf8')) } catch {}
        const k = String(b.key ?? ''); if (!k || k.length > 200) return json(res, 400, { error: '键要是 1 到 200 个字' })
        if (b.op === 'get') return json(res, 200, { value: d[k] ?? null })
        d[k] = b.value ?? null; const s = JSON.stringify(d); if (s.length > 2_000_000) return json(res, 413, { error: '这个小应用存的数据太多了（超过 2 MB）' })
        fs.mkdirSync(APPDATA, { recursive: true }); fs.writeFileSync(f, s); return json(res, 200, { ok: true })
      }
      // 卡片：小应用在副屏放一张小卡片（标题 + 最多 4 行字），比如“今天背了 12 个词”。传 null 就撤掉
      if (b.op === 'card') {
        if (!allowed.includes('card')) return json(res, 403, { error: '这个小应用没有“放卡片”的权限' })
        const cf = path.join(APPDATA, b.id + '.card.json')
        if (!b.card) { fs.rmSync(cf, { force: true }); return json(res, 200, { ok: true }) }
        const t = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n)
        const card = { title: t(b.card.title, 20), lines: (Array.isArray(b.card.lines) ? b.card.lines : [b.card.lines]).map((x) => t(x, 60)).filter(Boolean).slice(0, 4), at: Date.now() }
        if (!card.title && !card.lines.length) return json(res, 400, { error: '卡片要有标题或内容' })
        fs.mkdirSync(APPDATA, { recursive: true }); fs.writeFileSync(cf, JSON.stringify(card)); return json(res, 200, { ok: true })
      }
      if (b.op === 'speak') {
        if (!allowed.includes('speak')) return json(res, 403, { error: '这个小应用没有“朗读”的权限' })
        return tts(res, b)
      }
      return json(res, 400, { error: '不认识的操作' })
    }
    // ── 成果：App 工作目录里所有的文件（助理写的、电脑交回的），新的在前，最多 300 个
    if (req.url === '/api/outputs' && req.method === 'GET') {
      const out = [], walk = (d, depth) => { if (depth > 6) return; let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }) } catch { return } for (const e of es) { if (e.name.startsWith('.')) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p, depth + 1); else { try { const st = fs.statSync(p); out.push({ path: path.relative(WS, p).split(path.sep).join('/'), name: e.name, size: st.size, mtime: st.mtimeMs }) } catch {} } } }
      walk(WS, 0); out.sort((a, b) => b.mtime - a.mtime)
      return json(res, 200, { items: out.slice(0, 300), total: out.length })
    }
    // ── 定时（提醒、定时任务）：DSH 的 schedule 服务（shoal-mobile 插件交过来的）
    if (req.url === '/api/schedules' && req.method === 'GET') { const S = globalThis.__shoalSchedule; if (!S) return json(res, 503, { error: '定时功能还没准备好' }); return json(res, 200, { items: await S.list() }) }
    if (req.url === '/api/schedules' && req.method === 'DELETE') { const S = globalThis.__shoalSchedule; if (!S) return json(res, 503, { error: '定时功能还没准备好' }); const b = await body(req); return json(res, 200, await S.remove(String(b.id ?? ''))) }
    if (req.url === '/api/schedules' && req.method === 'PATCH') { const S = globalThis.__shoalSchedule; if (!S) return json(res, 503, { error: '定时功能还没准备好' }); const b = await body(req); try { return json(res, 200, await S.update(String(b.id ?? ''), b.patch ?? {})) } catch (e) { return json(res, 400, { error: e.message }) } }
    // ── 技能（任务页的“技能”块）和贴纸
    if (req.url === '/api/skills' && req.method === 'GET') return json(res, 200, { skills: skills.list() })
    if (req.method === 'GET' && req.url.startsWith('/api/skills/get?')) { try { return json(res, 200, skills.get(new URL(req.url, 'http://x').searchParams.get('id'))) } catch (e) { return json(res, 404, { error: e.message }) } }
    if (req.url === '/api/skills/toggle' && req.method === 'POST') { const b = await body(req); try { return json(res, 200, { skills: skills.toggle(b.id, b.enabled) }) } catch (e) { return json(res, 400, { error: e.message }) } }
    if (req.url === '/api/skills' && req.method === 'DELETE') { const b = await body(req); try { return json(res, 200, { skills: skills.remove(b.id) }) } catch (e) { return json(res, 400, { error: e.message }) } }
    if (req.method === 'GET' && (req.url === '/api/skills/catalog' || req.url === '/api/skills/catalog?force=1')) { try { const c = await skills.catalog(req.url.endsWith('force=1')); return json(res, 200, { ...c, skills: c.skills.map(({ files, ...x }) => x) }) } catch (e) { return json(res, 502, { error: '读不到技能清单：' + e.message }) } }
    if (req.url === '/api/skills/install-catalog' && req.method === 'POST') { const b = await body(req); try { return json(res, 200, await skills.installFromCatalog(b.id)) } catch (e) { return json(res, 400, { error: e.message }) } }
    if (req.url === '/api/skills/install' && req.method === 'POST') { const b = await body(req); try { return json(res, 200, await skills.install(b.url)) } catch (e) { log('装技能失败：', e?.message); return json(res, 400, { error: e.message }) } }
    if (req.url === '/api/stickers' && req.method === 'GET') return json(res, 200, { packs: skills.stickerPacks() })
    if (req.method === 'GET' && req.url.startsWith('/api/sticker?')) {
      const q = new URL(req.url, 'http://x').searchParams, p = skills.stickerFile(q.get('pack') || null, q.get('name') || '')
      if (!p) return json(res, 404, { error: '没有这张贴纸' })
      const ext = path.extname(p).slice(1).toLowerCase()
      res.writeHead(200, { 'content-type': ext === 'svg' ? 'image/svg+xml' : 'image/' + (ext === 'jpg' ? 'jpeg' : ext), 'cache-control': 'max-age=86400' }); return res.end(fs.readFileSync(p))
    }
    // ── Sho 酱：陪伴状态、摸摸、喂小鱼干、人设
    if (req.url === '/api/companion' && req.method === 'GET') {
      const y = new Date(Date.now() - 86400_000).toLocaleDateString('sv-SE')
      companion.diaryTick(readHist('life').filter((h) => h.q && new Date(h.at).toLocaleDateString('sv-SE') === y).map((h) => String(h.q).slice(0, 40)))
      return json(res, 200, companion.state())
    }
    if (req.url === '/api/companion/prefs' && req.method === 'POST') return json(res, 200, { prefs: companion.setPrefs(await body(req)) })
    if (req.url === '/api/companion/reach-now' && req.method === 'POST') { reachOut(true).catch(() => {}); return json(res, 200, { ok: true }) } // 测试用：马上主动找一次
    if (req.url === '/api/companion/pet' && req.method === 'POST') return json(res, 200, { ...companion.pet(), state: companion.state() })
    if (req.url === '/api/companion/feed' && req.method === 'POST') return json(res, 200, { ...companion.feed(), state: companion.state() })
    if (req.url === '/api/companion/persona' && req.method === 'POST') return json(res, 200, { persona: companion.setPersona(await body(req)) })
    if (req.url === '/api/companion/persona' && req.method === 'DELETE') return json(res, 200, { persona: companion.resetPersona() })
    // 导入酒馆角色卡（界面已从 PNG 里取出 JSON；PNG 本身当这个角色的形象图）
    if (req.url === '/api/companion/import' && req.method === 'POST') { const b = await body(req); try { return json(res, 200, companion.importCard(b.card, b.avatar)) } catch (e) { return json(res, 400, { error: e.message }) } }
    if (req.url === '/api/companion/avatar' && req.method === 'POST') { const b = await body(req); try { const r = companion.setAvatar(b.image); companion.setPrefs({ look: 'custom' }); return json(res, 200, r) } catch (e) { return json(res, 400, { error: e.message }) } }
    if (req.url === '/api/companion/avatar' && req.method === 'DELETE') { companion.setPrefs({ look: 'sho' }); return json(res, 200, companion.clearAvatar()) }
    if (req.url === '/api/companion/avatar' && req.method === 'GET') {
      const p = companion.avatarFile(); if (!p) return json(res, 404, { error: '没有自定义形象' })
      const buf = fs.readFileSync(p), type = buf[0] === 0xff ? 'image/jpeg' : buf.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : 'image/png'
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' }); return res.end(buf)
    }
    // 扫码用的 jsQR：用到时再取（不打进界面包，打开 App 更快）
    if (req.method === 'GET' && req.url === '/api/asset/lib/jsqr.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'max-age=86400' }); return res.end(fs.readFileSync(path.join(here, 'assets', 'lib', 'jsqr.js'))) }
    // 随内核带的图：电脑 Agent 的头像（agents/）、助理可选的形象（looks/）
    if (req.method === 'GET' && /^\/api\/asset\/(agents|looks)\/[a-z0-9-]+\.webp$/.test(req.url)) {
      const p = path.join(here, 'assets', ...req.url.slice('/api/asset/'.length).split('/')); if (!fs.existsSync(p)) return json(res, 404, { error: '没有这张图' })
      res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'max-age=86400' }); return res.end(fs.readFileSync(p))
    }
    // 助理的形象：Sho 酱（默认）/ 大肥鱼 / 自己上传的图（上传走 /api/companion/avatar）
    if (req.url === '/api/companion/look' && req.method === 'POST') {
      const b = await body(req)
      if (b.look === 'dafeiyu') { companion.setAvatar(fs.readFileSync(path.join(here, 'assets', 'looks', 'dafeiyu.webp')).toString('base64')); companion.setPrefs({ look: 'dafeiyu' }) }
      else if (b.look === 'sho') { companion.clearAvatar(); companion.setPrefs({ look: 'sho' }) }
      else return json(res, 400, { error: '不认识的形象' })
      return json(res, 200, { ok: true })
    }
    // 直接和电脑上的某个 Agent 说话（不经过 Sho 酱）。电脑那边每件活是新开的会话，所以把和它最近几轮的问答附在前面，让它接得上
    if (req.url === '/api/agent/ask' && req.method === 'POST') {
      const b = await body(req), text = String(b.text ?? '').trim().slice(0, 6000)
      if (!text) return json(res, 400, { error: '没有内容' })
      const prev = net.tasks().filter((t) => t.to === b.to && t.agent === b.agent && t.settled).slice(-3)
      const ctx = prev.map((t) => '我：' + String(t.q ?? t.instruction).slice(0, 300) + '\n你：' + String(t.status === 'done' ? t.text ?? '' : '（没做成：' + (t.reason ?? '') + '）').replace(/\s+/g, ' ').slice(0, 500)).join('\n\n')
      const instruction = (ctx ? '[我们之前说过的（只作参考，不用再做）]\n' + ctx + '\n\n[现在]\n' : '') + text
      try { const t = await net.dispatch({ agent: String(b.agent ?? ''), to: String(b.to ?? ''), instruction, q: text, direct: true }); return json(res, 200, { id: t.id }) }
      catch (e) { return json(res, 400, { error: e.message }) }
    }
    // Sho 酱的状态图（待机、在做、干饭……），随内核带
    if (req.method === 'GET' && /^\/api\/sho\/[a-z-]+\.webp$/.test(req.url)) {
      const p = path.join(here, 'assets', 'sho', req.url.slice(9)); if (!fs.existsSync(p)) return json(res, 404, { error: '没有这张图' })
      res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'max-age=86400' }); return res.end(fs.readFileSync(p))
    }
    // 朗读（设置页“试一下朗读”用）：在线朗读拿到 mp3 交给界面播放；失败时界面退回手机的系统语音引擎
    if (req.url === '/api/tts' && req.method === 'POST') return tts(res, await body(req))
    // ── 文件：列出 App 工作目录（只读列表）；打开、分享、另存由界面和安卓外壳做
    if (req.method === 'GET' && req.url.startsWith('/api/files')) {
      const rel = new URL(req.url, 'http://x').searchParams.get('dir') || '.', d = path.resolve(WS, rel)
      if (d !== WS && !d.startsWith(WS + path.sep)) return json(res, 400, { error: '只能看 App 工作目录里的东西' })
      if (!fs.existsSync(d)) return json(res, 404, { error: '没有这个目录' })
      const items = fs.readdirSync(d, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')).map((e) => { const p = path.join(d, e.name), st = fs.statSync(p); return { name: e.name, dir: e.isDirectory(), size: st.size, mtime: st.mtimeMs, path: path.relative(WS, p).split(path.sep).join('/') } }).sort((x, y) => (y.dir - x.dir) || y.mtime - x.mtime)
      return json(res, 200, { dir: path.relative(WS, d).split(path.sep).join('/'), items })
    }
    // 外部工具（MCP）：列出 / 加 / 删。密钥不回显，只说有没有。改了要重启内核（返回 restart）
    if (req.url === '/api/mcp' && req.method === 'GET') return json(res, 200, { servers: readMcp().map(({ name, url, token }) => ({ name, url, hasToken: !!token })) })
    if (req.url === '/api/mcp' && (req.method === 'POST' || req.method === 'DELETE')) {
      const b = await body(req), list = readMcp(), name = String(b.name ?? '').trim()
      if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) return json(res, 400, { error: '名字只能用英文字母、数字、- 和 _，最多 32 个字', field: 'name' })
      let next
      if (req.method === 'DELETE') next = list.filter((x) => x.name !== name)
      else {
        const url = String(b.url ?? '').trim()
        if (!/^https:\/\/\S+$/.test(url)) return json(res, 400, { error: '地址要以 https:// 开头（手机上只能连网络上的 MCP 服务）', field: 'url' })
        next = [...list.filter((x) => x.name !== name), { name, url, ...(String(b.token ?? '').trim() ? { token: String(b.token).trim() } : {}) }]
      }
      fs.writeFileSync(MCP, JSON.stringify(next), { mode: 0o600 })
      return json(res, 200, { ok: true, restart: true })
    }
    if (req.url === '/api/local-answer' && req.method === 'POST') {
      const b = await body(req), q = localQs.get(String(b.id))
      if (!q) return json(res, 400, { error: '这个问题已经不用回答了' })
      if (b.cancel) { answerQuestion(q.id, { cancelled: true }, '用户选了不回答'); return json(res, 200, { ok: true }) }
      const answers = q.questions.map((x) => { const a = (b.answers ?? []).find((y) => y.id === x.id) ?? {}; return { id: x.id, selected: (a.selected ?? []).map(String).filter((s) => (x.options ?? []).some((o) => o.label === s)), ...(String(a.custom ?? '').trim() ? { custom: String(a.custom).trim().slice(0, 2000) } : {}) } })
      answerQuestion(q.id, { answers }, '用户在手机上答的'); return json(res, 200, { ok: true })
    }
    if (req.url === '/api/local-approve' && req.method === 'POST') { const b = await body(req); const ok = answerLocal(String(b.id), b.allow ? 'allowed-once' : 'rejected', '用户在手机上点的'); return json(res, ok ? 200 : 400, ok ? { ok: true } : { error: '这件事已经不用批了' }) }
    if (req.url === '/api/approve' && req.method === 'POST') { const b = await body(req); try { await net.approve(String(b.task_id), String(b.option_id)); return json(res, 200, { ok: true }) } catch (e) { return json(res, 400, { error: e.message }) } }
    if (req.url === '/api/cancel' && req.method === 'POST') { const b = await body(req); await net.cancel(String(b.task_id)); return json(res, 200, { ok: true }) }
    if (req.url === '/api/members' && req.method === 'DELETE') { const b = await body(req); net.forget(String(b.pk)); return json(res, 200, { ok: true }) }
    // 打开文件：只认 App 工作目录里的文件（电脑交回的、助理写的笔记……），出不了这个目录
    if (req.method === 'GET' && req.url.startsWith('/api/file?')) {
      const rel = new URL(req.url, 'http://x').searchParams.get('p') || ''
      const f = path.resolve(WS, rel)
      if (!f.startsWith(WS + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return json(res, 404, { error: '没有这个文件' })
      const ext = path.extname(f).toLowerCase()
      const type = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'text/plain; charset=utf-8', '.pdf': 'application/pdf' }[ext] || 'text/plain; charset=utf-8'
      res.writeHead(200, { 'content-type': type, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" })
      return res.end(fs.readFileSync(f))
    }
    if (req.method === 'GET' && (req.url === '/api/history' || req.url.startsWith('/api/history?'))) return json(res, 200, { items: readHist(new URL(req.url, 'http://x').searchParams.get('lane') ?? 'work') })
    if (req.method === 'DELETE' && (req.url === '/api/history' || req.url.startsWith('/api/history?'))) { const lane = new URL(req.url, 'http://x').searchParams.get('lane') ?? 'work', L = laneOf(lane); writeHist([], lane); try { fs.rmSync(L.session) } catch {} ; L.sid = null; return json(res, 200, { ok: true }) }
    if (req.method === 'POST' && req.url === '/api/ask') {
      const b = await body(req); if (!b.text) return json(res, 400, { error: '没有内容' })
      if (!ready()) return json(res, 400, { error: '先设置模型（链接、模型名、密钥）' })
      // 人设和此刻的语气附在用户的话前面（用户看不到；对话记录里只存原话）。生活线用用户定的人设，工作线是工作秘书
      const lane = b.lane === 'life' ? 'life' : 'work'
      if (lane === 'life') companion.userTalked()
      const r = await turn(companion.wrap(b.text, lane), { show: b.text, lane })
      companion.turnDone(!r.error)
      const item = { q: b.text, ...r, at: Date.now() }
      writeHist([...readHist(lane), item].slice(-200), lane) // 对话记录存进 App 目录：从后台清掉再打开也还在
      // 做得久的（比如做小应用）用户多半已经切走了：做完弹一条（App 在前台时外壳不弹）
      const who = lane === 'life' ? companion.persona().name : '工作秘书'
      if (r.ms > 20000) notify({ kind: 'reply', lane, title: r.error ? who + '没做成' : who + '做好了', body: String(r.error || r.a || '').replace(/[*`#|]/g, '').replace(/\s+/g, ' ').slice(0, 160) })
      return json(res, 200, item)
    }
    json(res, 404, { error: 'not found' })
  } catch (e) { log('请求出错：', e?.message); json(res, 500, { error: String(e?.message || e) }) }
}
