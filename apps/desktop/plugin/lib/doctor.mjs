// 鱼Sho 插件版的“自检 / 修复”（12-03）：插件出了错不拖垮用户的 DSH，还能让 DSH 里的 AI 帮忙修。
//   - 记下后端各处出的错（内核没起来、某个子插件启动报错）
//   - 读用户 DSH 的版本，和插件测过的版本比：更新了就提示“没测过”
//   - 前端（lib/client.js 里的出错保护）问 /api/yusho-doctor：
//       {op:'status'} → 版本、错误、有没有新版插件、修复用的提示词
//       {op:'repair', errors} → 在 DSH 里开一件新任务，把出错信息和修法交给 DSH 自己的 AI，返回 sessionId
// 这一段和鱼Sho 内核、shoal-mobile 都无关：它们全坏了它也要能用，所以只用 DSH 自己的服务。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { findPkgVersion } from './backup.mjs'

const UPDATE_URL = 'https://yusho.chat/update/plugin/latest.json'
const MAX_ERR = 30

// 版本比较：0.2.3-alpha.2 这种（主版本号.次.修订-预发布），预发布比正式版小
export function cmpVer(a, b) {
  const p = (v) => { const m = /^(\d+)\.(\d+)\.(\d+)(?:-([\w.]+))?/.exec(String(v ?? '')); return m ? { n: [+m[1], +m[2], +m[3]], pre: m[4] ? m[4].split('.') : [] } : null }
  const x = p(a), y = p(b); if (!x || !y) return 0
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] < y.n[i] ? -1 : 1
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const s = x.pre[i], t = y.pre[i]; if (s === undefined) return -1; if (t === undefined) return 1
    const ns = /^\d+$/.test(s), nt = /^\d+$/.test(t)
    if (ns && nt) { if (+s !== +t) return +s < +t ? -1 : 1 } else if (s !== t) return ns ? -1 : nt ? 1 : s < t ? -1 : 1
  }
  return 0
}

export function createDoctor({ pkgDir, dataDir, home }) {
  const pkg = (() => { try { return JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')) } catch { return {} } })()
  const plugin = pkg.version ?? null
  const tested = pkg.dsh?.tested ?? null // 打包时写进去：这一版是在哪个 DSH 上测的
  // DSH 的命令行入口（process.argv[1] 是 …/@deepseek-ai/dsh/lib/bin.js 或它起的子进程）往上找；找不到再从插件目录往上找
  // YUSHO_TEST_DSH_VERSION：只用于测试“DSH 比测过的新”时的提示
  const dsh = process.env.YUSHO_TEST_DSH_VERSION || findPkgVersion('@deepseek-ai/dsh', [process.argv[1], process.argv[2], pkgDir])
  const errors = []
  let latest = null, latestAt = 0
  const D = {
    plugin, dsh, tested,
    // newer：用户的 DSH 比测过的新（只提示，照常加载）；older：比测过的旧（package.json 里也写了最低版本）
    newer: !!(dsh && tested && cmpVer(dsh, tested) > 0),
    older: !!(dsh && tested && cmpVer(dsh, tested) < 0),
    kernel: 'starting',
    note(where, e) {
      const msg = String(e?.message ?? e ?? '未知错误').slice(0, 2000)
      errors.push({ where, message: msg, stack: String(e?.stack ?? '').slice(0, 4000), at: new Date().toISOString() })
      if (errors.length > MAX_ERR) errors.splice(0, errors.length - MAX_ERR)
    },
    errors: () => errors.slice(),
    async checkLatest(force = false) {
      if (!force && latest && Date.now() - latestAt < 10 * 60_000) return latest
      try {
        const r = await fetch(UPDATE_URL, { signal: AbortSignal.timeout(8000), cache: 'no-store' })
        const j = r.ok ? await r.json() : null
        latest = j && /^\d+\.\d+\.\d+/.test(String(j.version)) && /^https:\/\//.test(String(j.url)) ? { version: j.version, url: j.url, newer: cmpVer(j.version, plugin) > 0, notes: String(j.notes ?? '').slice(0, 300) } : null
        latestAt = Date.now()
      } catch { /* 没网：不提示 */ }
      return latest
    },
    status() {
      return { plugin, dsh, tested, newer: D.newer, older: D.older, kernel: D.kernel, errors: errors.slice(-10), latest, home, dataDir, pkgDir, platform: `${process.platform} ${os.release()}`, node: process.version }
    },
    // 交给 DSH 里 AI 的话：讲清现状、能做什么、哪些要先问用户、哪些绝不能碰
    prompt({ clientErrors = [], lang = 'zh' } = {}) {
      const errs = [...clientErrors.slice(-5).map((e) => ({ ...e, where: '界面 · ' + (e.where ?? '') })), ...errors.slice(-5)]
      const errText = errs.length ? errs.map((e, i) => `${i + 1}. [${e.where}] ${e.message}${e.stack ? '\n' + String(e.stack).split('\n').slice(0, 8).join('\n') : ''}`).join('\n\n') : (lang === 'en' ? '(no error recorded — the user says something is wrong)' : '（没有记下错误，是用户觉得哪里不对）')
      // 开头一句按情况说：有错误 → 修；没错误但 DSH 比测过的新 → 检查兼容；都没有 → 用户觉得不对
      const ask = errs.length ? 'fix' : D.newer ? 'check' : 'look'
      const upd = latest?.newer ? (lang === 'en' ? `A newer YuSho plugin is out: ${latest.version} (${latest.url}).` : `鱼Sho 插件有新版 ${latest.version}（${latest.url}）。`) : ''
      if (lang === 'en') return [
        ask === 'fix' ? `The YuSho plugin (dsh-yusho ${plugin}) has a problem in this DeepSeek Harness. Please help me fix it.` : ask === 'check' ? `My DSH (${dsh}) is newer than the version the YuSho plugin (dsh-yusho ${plugin}) was tested on (${tested}). Please check whether YuSho still works properly here and fix anything that does not.` : `Something seems off with the YuSho plugin (dsh-yusho ${plugin}) in this DeepSeek Harness. Please check it.`,
        ...(errs.length ? ['', 'Errors:', errText] : []), '',
        `Environment: DSH ${dsh ?? 'unknown'} (the plugin was tested on DSH ${tested ?? 'unknown'}${D.newer ? ' — this DSH is newer than that' : ''}), ${process.platform} ${os.release()}, Node ${process.version}.`,
        `Plugin installed at: ${pkgDir}`, `DSH home: ${home}`, `YuSho data (identity, friends, chats): ${dataDir}`, upd, '',
        'Work through these steps and tell me the result of each:',
        `1. Check for a newer plugin: read ${UPDATE_URL}. If its version is newer than ${plugin}, ask me, then run: dsh plugin --profile web add <url from that file>. Afterwards tell me to restart DSH.`,
        '2. If there is no newer version, or the problem is still there after updating: find the cause from the errors above (if any), the DSH logs, and by trying the YuSho pages. If an API changed in a newer DSH, you may make the smallest temporary fix inside the plugin folder. Back up every file you change as <name>.bak first, and tell me exactly what you changed. Such a fix is overwritten by the next plugin update — that is expected.',
        `3. If it cannot be fixed: suggest either disabling the plugin for now (dsh plugin --profile web remove dsh-yusho — data is kept) or going back to DSH ${tested ?? 'the tested version'}. Ask me before doing either.`,
        '4. Finally write a short report (versions, error, what you did) that I can send to the YuSho developers.',
        `Never delete or edit anything in ${dataDir} (it holds my YuSho identity and chats). Do not touch other DSH plugins or settings.`,
      ].filter((x) => x !== null).join('\n')
      return [
        ask === 'fix' ? `鱼Sho 插件（dsh-yusho ${plugin}）在这个 DeepSeek Harness 里出错了，请帮我修好。` : ask === 'check' ? `我的 DSH（${dsh}）比鱼Sho 插件（dsh-yusho ${plugin}）测过的版本（${tested}）新，请帮我检查鱼Sho 在这里还能不能正常用，有不对的地方帮我修。` : `鱼Sho 插件（dsh-yusho ${plugin}）在这个 DeepSeek Harness 里用着不太对，请帮我检查一下。`,
        ...(errs.length ? ['', '出的错：', errText] : []), '',
        `环境：DSH ${dsh ?? '未知'}（插件是在 DSH ${tested ?? '未知'} 上测的${D.newer ? '，这个 DSH 比它新' : ''}），${process.platform} ${os.release()}，Node ${process.version}。`,
        `插件装在：${pkgDir}`, `DSH 的家目录：${home}`, `鱼Sho 的数据（身份、好友、聊天记录）：${dataDir}`, upd, '',
        '按这个顺序来，每一步做完告诉我结果：',
        `1. 查有没有新版插件：读 ${UPDATE_URL}，如果里面的版本比 ${plugin} 新，先问我，再跑：dsh plugin --profile web add <那个文件里的 url>。装完让我重启 DSH。`,
        '2. 没有新版、或者更新了还不对：根据上面的错误（如果有）、DSH 的日志，再打开鱼Sho 各个页面试一试，找原因。如果是新版 DSH 改了接口，可以在插件目录里做最小的临时修改；改之前把要改的文件备份成 <文件名>.bak，改完告诉我改了哪里。这种修改下次更新插件时会被覆盖，这是正常的。',
        `3. 实在修不好：建议先停用鱼Sho（dsh plugin --profile web remove dsh-yusho，数据不会丢），或者把 DSH 退回到 ${tested ?? '测过的版本'}。这两件都要先问我。`,
        '4. 最后写一份简短的问题报告（版本、错误、你做了什么），我可以发给鱼Sho 的开发者。',
        `不要删、也不要改 ${dataDir} 里的任何东西（那是我的鱼Sho 身份和聊天记录）。别的 DSH 插件和设置也不要动。`,
      ].filter((x) => x !== null).join('\n')
    },
  }
  return D
}

// 在宿主 DSH 里登记 /api/yusho-doctor（经 DSH 的登录保护）。只用 DSH 自己的 connection / sessionController / uiWorkspace 不需要
export function registerDoctor(ctx, D) {
  let sc = null, ws = null
  ctx.inject(['sessionController'], (c) => { c.effect(() => { sc = c.sessionController; return () => { if (sc === c.sessionController) sc = null } }, 'dsh-yusho: 修复用的会话') })
  ctx.inject(['workspaceRegistry'], (c) => { c.effect(() => { ws = c.workspaceRegistry; return () => { if (ws === c.workspaceRegistry) ws = null } }, 'dsh-yusho: 修复任务的工作区') })
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
  ctx.inject(['connection'], (c) => {
    c.effect(() => c.connection.fetch.register({
      path: '/api/yusho-doctor', methods: ['POST'], requestBody: 'buffered',
      fetch: async (request) => {
        let b = {}; try { b = await request.json() } catch {}
        const lang = b.lang === 'en' ? 'en' : 'zh'
        const clientErrors = Array.isArray(b.errors) ? b.errors.slice(-10).map((e) => ({ where: String(e?.where ?? '').slice(0, 200), message: String(e?.message ?? '').slice(0, 2000), stack: String(e?.stack ?? '').slice(0, 4000) })) : []
        try {
          if (b.op === 'status') { await D.checkLatest(!!b.force); return json(200, { ...D.status(), prompt: D.prompt({ clientErrors, lang }) }) }
          if (b.op === 'repair') {
            if (!sc) return json(503, { error: lang === 'en' ? 'DSH sessions are not ready yet — try again in a moment' : 'DSH 的会话服务还没准备好，过一会儿再试' })
            await D.checkLatest()
            const cwd = D.status().home
            const r = await sc.create({ cwd })
            try { await (await ws?.resolveByPath(cwd))?.attachSession(r.sessionId) } catch {}
            await sc.prompt({ requestId: 'req-' + crypto.randomUUID(), sessionId: r.sessionId, mode: 'queue', content: [{ type: 'text', text: D.prompt({ clientErrors, lang }) }] }, AbortSignal.timeout(60_000))
            return json(200, { sessionId: r.sessionId })
          }
          return json(400, { error: 'unknown op' })
        } catch (e) { D.note('自检接口', e); return json(500, { error: String(e?.message ?? e) }) }
      },
    }), 'dsh-yusho: 自检 / 修复')
  })
}
