// 鱼Sho 插件版（宿主一侧）：装进用户自己的 DSH（dsh plugin --profile web add dsh-yusho-<版本>.tgz）后，
// 在 DSH 进程里把鱼Sho 内核（和手机、电脑独立版同一份 launcher.mjs）以“寄住”模式（SHOAL_HOSTED=1）跑起来。
//
// 和独立版的分别（方案 R7：插件里不带重的 AI）：
//   - 模型：用你在 DSH 里配好的默认模型（agentDefaultModel），鱼Sho 不另外要密钥；
//   - 会话：Sho 酱、工作秘书、派来的活都开在这个 DSH 的会话库里，左栏“任务”里看得到；
//   - DSH 的插件、技能、MCP、权限预设全都照用。
// 鱼Sho 自己的数据（身份、好友、聊天记录）放在 DSH 家目录下的 yusho/ 里，卸载插件不会删。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import net from 'node:net'
import { PassThrough } from 'node:stream'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createDoctor, registerDoctor } from './doctor.mjs'
import { backupOnVersionChange } from './backup.mjs'

export const name = 'dsh-yusho'
export const inject = ['agentDefaultModel', 'llm']

const here = path.dirname(fileURLToPath(import.meta.url))
const PKG = path.resolve(here, '..')

// 直接问模型一句（起草、判断这种不用工具的小事）：走宿主 DSH 的 llm 服务，用默认模型
async function hostDraft(ctx, system, user, maxTokens = 400) {
  const route = ctx.agentDefaultModel.currentSelection()
  const signal = AbortSignal.timeout(90_000)
  const call = await ctx.llm.prepareCall({ provider: route.provider, model: route.model, maxTokens }, signal)
  const messages = [{ id: crypto.randomUUID(), role: 'user', content: [{ type: 'text', text: String(user ?? '') }], source: { kind: 'dsh-yusho' } }]
  let text = ''
  for await (const c of call.stream({ ...call.config, messages, system: String(system ?? ''), purpose: 'yusho-draft', signal })) if (c.type === 'text-delta') text += c.text
  return text
}

// 出错隔离（12-03）：这里任何一步出错都只记下来交给“自检”（左栏鱼Sho 显示修复页），绝不往外抛——
// 往外抛会让 DSH 把这个插件标成加载失败，用户的整个 DSH 都可能跟着出问题
export function apply(ctx, config = {}) {
  const home = path.resolve(process.env.DSH_HOME || path.join(process.env.HOME || process.env.USERPROFILE || '.', '.dsh'))
  const data = path.resolve(config.dataDir || process.env.YUSHO_DATA_DIR || path.join(home, 'yusho'))
  const D = (globalThis.__yushoDoctor ??= createDoctor({ pkgDir: PKG, dataDir: data, home }))
  const log = (...a) => (ctx.logger?.info ? ctx.logger.info('[鱼Sho] ' + a.join(' ')) : console.error('[鱼Sho]', ...a))
  try { registerDoctor(ctx, D) } catch (e) { D.note('自检接口', e); log('自检接口没登记上：' + (e?.message ?? e)) }
  try { applyHost(ctx, config, { home, data, D, log }) } catch (e) { D.note('插件启动', e); D.kernel = 'failed'; log('插件启动出错（DSH 照常用，左栏鱼Sho 里可以让 AI 修复）：' + (e?.stack || e?.message || e)) }
}

function applyHost(ctx, config, { home, data, D, log }) {
  // 和 SDK 接口之间的内存管道：补丁里 sdk-jsonrpc-server 的 input / output 也取这一对（谁先到谁建）
  globalThis.__yushoPipes ??= { toDsh: new PassThrough(), fromDsh: new PassThrough() }
  globalThis.__yushoHostModel = () => { try { return ctx.agentDefaultModel.currentSelection() } catch { return null } }
  globalThis.__yushoHostDraft = (system, user, maxTokens) => hostDraft(ctx, system, user, maxTokens)
  // DSH 的 SDK 服务要等 sdkAppStartup 才开始收发（原本由 dsh-sdk-app 解析完命令行后发）。插件版不解析宿主的命令行，直接发
  ctx.provide('sdkAppStartup', { accepted: true })
  // 内核一个进程只起一次（它开着中继连接和本机端口，不能随插件热重载反复起）
  if (globalThis.__yushoKernel) return
  fs.mkdirSync(data, { recursive: true })
  // 版本提示：用户的 DSH 比这一版插件测过的新 / 旧，后台日志里记一笔（界面上鱼Sho 页面顶上也会提示）
  if (D.newer) log(`你的 DSH 是 ${D.dsh}，这一版鱼Sho 插件（${D.plugin}）是在 DSH ${D.tested} 上测的；有问题可以在左栏鱼Sho 里让 AI 检查`)
  if (D.older) log(`你的 DSH 是 ${D.dsh}，比这一版鱼Sho 插件测过的 ${D.tested} 旧，建议更新 DSH`)
  // 换版本前备份鱼Sho 自己的数据（身份、好友、聊天记录）：插件或 DSH 的版本和上次不一样时复制一份，只留最近 3 份
  try { backupOnVersionChange({ stateFile: path.join(data, 'versions.json'), dest: path.join(home, 'yusho-backups'), sources: [{ name: 'yusho', dir: data, skip: ['logs', 'versions.json'] }], versions: { app: D.plugin, dsh: D.dsh }, log }) } catch (e) { log('换版本备份出错（照常启动）：' + e.message) }
  // 内核本机接口的口令（只有这台机器上的脚本用；网页界面走 DSH 自己的 /api/yusho，不经这个端口）
  const sf = path.join(data, 'local-secret'); let secret = ''
  try { secret = fs.readFileSync(sf, 'utf8').trim() } catch {}
  if (!/^[\w-]{24,}$/.test(secret)) { secret = crypto.randomBytes(24).toString('base64url'); fs.writeFileSync(sf, secret, { mode: 0o600 }) }
  const conn = path.join(PKG, 'connector/lib/connector.mjs')
  Object.assign(process.env, {
    SHOAL_HOSTED: '1',
    SHOAL_APP_VERSION: (() => { try { return JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8')).version } catch { return '' } })(),
    SHOAL_APP_CHANNEL: 'release',
    SHOAL_PLATFORM: 'pc',
    SHOAL_APP_DIR: data,
    SHOAL_LOCAL_SECRET: secret,
    // 端口和独立版、服务器版错开（同一台机器上可能都装着）
    ...(fs.existsSync(conn) && config.connector !== false ? { YUSHO_CONNECTOR: conn } : {}),
  })
  log('插件版启动，数据在 ' + data)
  // 本机端口被别的程序占着时（另一个 DSH、电脑版鱼Sho、别的软件），内核监听失败会让整个 DSH 进程退出——
  // 所以先找空端口：从配置的端口往后试，换了就在日志里说一声（网页界面走 DSH 自己的 /api/yusho，不依赖这个端口）
  const wantPort = Number(config.port || process.env.YUSHO_PLUGIN_PORT || 8787), wantTools = Number(config.toolsPort || process.env.YUSHO_PLUGIN_TOOLS_PORT || 8788)
  globalThis.__yushoKernel = (async () => {
    const port = await freePort(wantPort, [wantTools]), tools = await freePort(wantTools, [port])
    if (!port) throw new Error('本机端口 ' + wantPort + ' 起往后 50 个都被占用了，可以在插件配置里改 port')
    if (port !== wantPort) log('本机端口 ' + wantPort + ' 被占用，改用 ' + port)
    if (tools && tools !== wantTools) log('预览端口 ' + wantTools + ' 被占用，改用 ' + tools)
    Object.assign(process.env, { SHOAL_PORT: String(port), SHOAL_TOOLS_PORT: String(tools || wantTools) })
    return import(pathToFileURL(path.join(PKG, 'app/launcher.mjs')).href)
  })().then((m) => { D.kernel = 'ok'; return m }).catch((e) => { log('内核没起来：' + (e?.stack || e?.message || e)); D.note('鱼Sho 内核启动', e); D.kernel = 'failed'; globalThis.__yushoKernel = null })
}

// 找一个本机空端口：从 want 起往后试 50 个（跳过 avoid 里的）；都占着返回 0
async function freePort(want, avoid = []) {
  for (let p = want; p < want + 50 && p < 65536; p++) {
    if (avoid.includes(p)) continue
    const ok = await new Promise((r) => { const s = net.createServer(); s.once('error', () => r(false)); s.listen(p, '127.0.0.1', () => s.close(() => r(true))) })
    if (ok) return p
  }
  return 0
}
