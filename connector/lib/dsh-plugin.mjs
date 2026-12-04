// 鱼Sho 连接器的 DSH 插件（宿主一侧）：在 DSH 里一直运行连接器；网页版侧栏“鱼Sho”面板用下面这些接口。
// 接口注册在 DSH 的 /api 通道上（connection.fetch），经过 DSH 自己的浏览器登录保护，只有你本人能调。
// 这台电脑上已经有独立的后台连接器在跑（yusho-connect 命令）时，这里不再连中继，免得同一个身份收两遍消息。
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createConnector } from './connector.mjs'
import { handleApi } from './api.mjs'

export const name = 'dsh-yusho-connect'
export const inject = []

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readVer = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')).version ?? null } catch { return null } }
// 用户 DSH 的版本：从 DSH 命令行入口（process.argv[1]）往上找 @deepseek-ai/dsh 的 package.json
function dshVersion() {
  for (const s of [process.argv[1], PKG_DIR]) {
    if (!s) continue
    let d = path.resolve(s)
    for (let i = 0; i < 12; i++) {
      for (const p of [path.join(d, 'package.json'), path.join(d, 'node_modules/@deepseek-ai/dsh/package.json')]) { try { const j = JSON.parse(fs.readFileSync(p, 'utf8')); if (j.name === '@deepseek-ai/dsh') return j.version } catch {} }
      const up = path.dirname(d); if (up === d) break; d = up
    }
  }
  return null
}
// 面板出错时“让 AI 修复”交给 DSH 里 AI 的话
function repairPrompt(errors, startErr) {
  const me = readVer(path.join(PKG_DIR, 'package.json')), dsh = dshVersion()
  const errs = [...errors.slice(-5), ...(startErr ? [{ where: '连接器启动', message: String(startErr?.message ?? startErr), stack: String(startErr?.stack ?? '') }] : [])]
  const errText = errs.length ? errs.map((e, i) => `${i + 1}. [${e.where}] ${e.message}${e.stack ? '\n' + String(e.stack).split('\n').slice(0, 8).join('\n') : ''}`).join('\n\n') : '（没有记下错误，是用户觉得哪里不对）'
  return [
    `鱼Sho 连接器（@yusho/dsh-yusho-connect ${me ?? '未知版本'}）在这个 DeepSeek Harness（DSH ${dsh ?? '未知'}）里出错了，请帮我修好。`,
    '', '出的错：', errText, '',
    `环境：${process.platform} ${os.release()}，Node ${process.version}。连接器装在：${PKG_DIR}。配对过的手机和设置在 ${path.join(os.homedir(), '.yusho-connect')}。`, '',
    '按这个顺序来，每一步做完告诉我结果：',
    `1. 查有没有新版：npm view @yusho/dsh-yusho-connect version --registry=https://registry.npmmirror.com。比 ${me} 新的话，先问我，再跑 dsh plugin --profile web add @yusho/dsh-yusho-connect --registry=https://registry.npmmirror.com，装完让我重启 DSH。`,
    '2. 没有新版、或者更新了还报错：照 https://yusho.chat/connect.md 的说明检查（旧名字 dsh-yusho-skill 没删干净、两个一起装着，都会出问题）。根据错误找原因；要改插件文件的话先备份成 .bak，并告诉我改了哪里。',
    '3. 实在修不好：建议先停用（dsh plugin --profile web remove @yusho/dsh-yusho-connect，配对不会丢），要先问我。',
    '4. 最后写一份简短的问题报告（版本、错误、你做了什么），我可以发给鱼Sho 的开发者。',
    `不要删、也不要改 ${path.join(os.homedir(), '.yusho-connect')} 里的东西（那是这台电脑的身份和配对）。别的 DSH 插件和设置也不要动。`,
  ].join('\n')
}

export function apply(ctx) {
  let conn = null, err = null
  const log = (...a) => ctx.logger?.info?.('[鱼Sho] ' + a.join(' ')) ?? console.log('[鱼Sho]', ...a)
  ctx.effect(() => {
    let stopped = false
    createConnector({ name: os.hostname(), log, owner: 'DSH' }).then(async (c) => { if (stopped) return; await c.start(); conn = c }).catch((e) => { err = e; log('连接器没起来：' + (e?.message ?? e)) })
    return () => { stopped = true; conn?.stop() }
  }, 'yusho-connect: 连接器')

  const J = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
  const need = () => { if (!conn) throw new Error(err ? '连接器没起来：' + err.message : '连接器还在启动'); return conn }
  // 面板出错时“让 AI 修复”：在 DSH 里开一件任务，把出错信息和修法交给 DSH 自己的 AI（只用 DSH 的会话服务，连接器坏了也能用）
  let sc = null
  ctx.inject(['sessionController'], (c) => { c.effect(() => { sc = c.sessionController; return () => { if (sc === c.sessionController) sc = null } }, 'yusho-connect: 修复任务') })
  ctx.inject(['connection'], (c) => {
    c.effect(() => c.connection.fetch.register({ path: '/api/yusho-connect/repair', methods: ['POST'], requestBody: 'buffered', fetch: async (req) => {
      try {
        let b = {}; try { b = await req.json() } catch {}
        const errors = Array.isArray(b.errors) ? b.errors.slice(-10).map((e) => ({ where: String(e?.where ?? '').slice(0, 200), message: String(e?.message ?? '').slice(0, 2000), stack: String(e?.stack ?? '').slice(0, 4000) })) : []
        if (!sc) return J({ error: 'DSH 的会话服务还没准备好，过一会儿再试' }, 503)
        const cwd = os.homedir()
        const r = await sc.create({ cwd })
        await sc.prompt({ requestId: 'req-' + crypto.randomUUID(), sessionId: r.sessionId, mode: 'queue', content: [{ type: 'text', text: repairPrompt(errors, err) }] }, AbortSignal.timeout(60_000))
        return J({ sessionId: r.sessionId })
      } catch (e) { return J({ error: String(e?.message ?? e) }, 500) }
    } }), 'yusho-connect: 修复')
  })
  for (const [n, methods] of [['status', ['GET']], ['pair', ['POST']], ['restore', ['POST']], ['answer', ['POST']], ['cancel', ['POST']], ['remove', ['POST']]]) {
    const path = '/api/yusho-connect/' + n
    ctx.inject(['connection'], (c) => {
      c.effect(() => c.connection.fetch.register({ path, methods, requestBody: 'buffered', fetch: async (req) => { try { let b = {}; if (req.method === 'POST') { try { b = await req.json() } catch {} } return J(await handleApi(need(), n, b)) } catch (e) { return J({ error: String(e?.message ?? e) }, 400) } } }), 'yusho-connect: ' + path)
    })
  }
}
