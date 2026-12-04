import fs from 'node:fs'
/**
 * 鱼Sho 手机版的“派活”工具：手机上的助理用它把活交给已连上的电脑上的 Agent（Codex、Claude Code、DSH）。
 * 网络（身份、中继、配对、任务状态）在启动器的 net.mjs 里，同一个进程，通过 globalThis.__shoalNet 拿到。
 * 这里只把它包成模型能调用的工具。审批不经过模型：电脑上的 Agent 要权限时，请求直接出现在手机页面上，由用户本人点。
 */
export const name = 'shoal-mobile'
export const inject = ['tools']

const TEXT = { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: String(v) }] }
const net = () => globalThis.__shoalNet

// 小应用图标：只收简单的矢量图形。界面用 <img> 显示（本来就不会执行脚本），这里再按白名单查一遍
const SVG_TAGS = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'lineargradient', 'radialgradient', 'stop', 'defs'])
export function safeSvg(src) {
  const svg = String(src ?? '').trim()
  if (svg.length > 6000) return { error: '超过 6 KB' }
  if (!/^<svg[\s>]/i.test(svg) || !/<\/svg>$/i.test(svg)) return { error: '要是一个完整的 <svg>…</svg>' }
  if (/<!|<\?/.test(svg)) return { error: '不能有注释、DOCTYPE 或 CDATA' }
  for (const m of svg.matchAll(/<\/?\s*([a-zA-Z][\w:-]*)([^>]*)>/g)) {
    if (!SVG_TAGS.has(m[1].toLowerCase())) return { error: '不能用 <' + m[1] + '>' }
    if (/\son\w+\s*=|href\s*=|\sstyle\s*=|url\(\s*['"]?(?!#)/i.test(m[2])) return { error: '不能有事件、链接、style 或外部引用' }
  }
  return { svg: /xmlns=/.test(svg.slice(0, 200)) ? svg : svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"') }
}

function membersText() {
  const n = net()
  if (!n) return '派活功能没有启动。'
  const ms = n.members()
  if (!ms.length) return '还没有连上电脑。请用户在电脑上装鱼Sho 连接器（对电脑上的 Claude Code / Codex 说“按 yusho.chat/connect.md 帮我连上鱼Sho”；或者自己装：npm install -g @yusho/dsh-yusho-connect --registry=https://registry.npmmirror.com），再在 App 的 圈子 →“+”→ 接入电脑上的 Agent 里扫码。'
  return ms.map((m) => `${m.name}：可以派给 ${m.agents.join('、')}${n.online() ? '' : '（手机现在连不上中继）'}`).join('\n')
}

export function apply(ctx) {
  // 边写边显示：DSH 每收到模型的一小段（正文、思考）就发一个 agent/assistant-stream；JSON-RPC 不转发它，所以在这里（同一个进程）接住交给启动器
  // 调试用：现在登记了哪些工具（看助理到底拿不拿得到）
  globalThis.__shoalToolNames = () => { try { return ctx.tools.definitions().map((d) => d.name) } catch (e) { return ['ERR ' + (e?.message ?? e)] } }
  ctx.on('agent/assistant-stream', (e) => { try { globalThis.__shoalStream?.(e?.frame) } catch {} })
  // 老的安卓网页视图（Chrome 119 以前，比如 113）没有 Promise.withResolvers、AbortSignal.any（116 起才有）：DSH 网页的启动脚本和连接层都用它，
  // 缺了就报错、连接层一直断开重连。在页面最前面补上（新的网页视图本来就有，这段什么也不做）
  ctx.inject(['webServer'], (c) => {
    // 老网页视图（安卓 10 自带 Chrome 74 一类）缺的函数，见 polyfill.js；所有脚本前面先补上
    const POLYFILL = '<script>' + fs.readFileSync(new URL('./polyfill.js', import.meta.url), 'utf8').replace(/<\/script/gi, '<\\/script') + '</script>'
    c.effect(() => c.webServer.tapIndex((html) => { const m = /<head(?:\s[^>]*)?>/i.exec(html); return m ? html.slice(0, m.index + m[0].length) + POLYFILL + html.slice(m.index + m[0].length) : POLYFILL + html }), 'shoal-mobile: 老网页视图补 Promise.withResolvers')
  })
  // 定时（提醒、定时任务）：DSH 的 schedule 服务。交给启动器给界面用：列出全部、删一个、暂停 / 恢复
  // DeepSeek 官方账号（DSH 自带的账号登录）：内核用它查状态、登录、退出、查余额
  ctx.inject(['deepseekAccount'], (c) => {
    c.effect(() => { globalThis.__shoalDsAcc = c.deepseekAccount; return () => { if (globalThis.__shoalDsAcc === c.deepseekAccount) globalThis.__shoalDsAcc = null } })
  })
  // 电脑版：读 DSH 会话（左栏“任务”）这一轮的结果——“发给…”“做完发到手机”用。wait 在会话停下来（或超时）时返回最近的助理消息
  ctx.inject(['sessionController'], (c) => {
    c.effect(() => {
      globalThis.__shoalDshWait = (sessionId, timeoutMs = 1000, afterSeq, maxMessages = 1) => c.sessionController.wait({ sessionId, timeoutMs, maxMessages, ...(afterSeq != null ? { afterSeq } : {}) }, AbortSignal.timeout(timeoutMs + 10_000))
      return () => { delete globalThis.__shoalDshWait }
    }, 'shoal-mobile: 读会话结果')
  })
  // 电脑版：定时 / 工作流用“每次开一件新任务”时，新会话是 DSH 网页版的会话控制器建的，建好就有一个活着的 Agent 占着写入；
  // 我们插进来的 SDK 服务（给鱼Sho 内核用）抢着再打开同一个会话就会报“already owned by an active write handle”。
  // 排在它前面：已经有活着的 Agent 就直接用它（审批、提问照 DSH 网页的做法），没有才交给 SDK 服务。手机上不登记，照旧
  if (process.env.SHOAL_PLATFORM === 'pc') ctx.inject(['agents'], (c) => {
    c.on('schedule/resolve-agent', (sessionId, next) => c.agents.get(sessionId) ?? next(), true)
  })
  // 电脑版接单：手机派给“这台电脑的 DSH”的活，开成网页版左栏里看得到的一件任务（默认工作区、工作秘书预设），把活发进去。
  // 这件任务里要你批的事：网页上照常弹，同时交给连接器发到手机，哪边先批算哪边（__shoalDshApproval 由内核登记）
  if (process.env.SHOAL_PLATFORM === 'pc') ctx.inject(['sessionController'], (c) => {
    c.effect(() => {
      globalThis.__shoalDshRun = {
        async create(cwd, agentPreset) {
          const r = await c.sessionController.create({ cwd, ...(agentPreset ? { agentPreset } : {}) })
          try { await (await c.get('workspaceRegistry')?.resolveByPath(cwd))?.attachSession(r.sessionId) } catch {}
          return r.sessionId
        },
        prompt: (sessionId, text, o) => c.sessionController.prompt({ requestId: (o?.local ? 'req-' : 'req-yph-') + crypto.randomUUID() /* yph = 手机派来的：电脑版在这条用户消息上标“从手机发的” */, sessionId, mode: 'queue', content: [{ type: 'text', text }] }, AbortSignal.timeout(60_000)),
        cancel: (sessionId) => c.sessionController.cancel({ sessionId }),
        // 这件任务叫起来的子 Agent（它们的会话记着父任务），还在不在做
        async kids(sessionId) { const v = await c.sessionController.list({}); return (v?.items ?? []).filter((x) => x.parentSessionId === sessionId).map((x) => ({ id: x.sessionId, running: !!x.running })) },
      }
      return () => { delete globalThis.__shoalDshRun }
    }, 'shoal-mobile: 电脑版接单开任务')
    c.on('approval/request', (req, next) => {
      const sid = req?.agent?.session?.id, hook = globalThis.__shoalDshApproval
      const phone = sid && hook ? hook(sid, req) : null
      if (!phone) return next()
      // 手机先批了：网页上那张“要你批”也要收起——给这次请求挂一个我们能触发的取消信号，网页那边看到取消就撤掉
      const ac = new AbortController()
      try { Object.defineProperty(req, 'signal', { value: req.signal ? AbortSignal.any([req.signal, ac.signal]) : ac.signal, configurable: true, writable: true }) } catch {}
      const web = next()
      return Promise.race([web.then((o) => { phone.done(o === 'allowed-once' ? 'allow' : 'reject'); return o }), phone.answer.then((a) => { if (a) ac.abort(); return a === 'allow' ? 'allowed-once' : a === 'reject' ? 'rejected' : web })])
    }, true)
  })
  ctx.inject(['schedule'], (c) => {
    c.effect(() => {
      globalThis.__shoalSchedule = {
        list: () => c.schedule.catalog(),
        remove: (id) => c.schedule.remoteEdit({ id, action: 'delete' }),
        update: (id, patch) => c.schedule.remoteEdit({ id, action: 'update', patch }),
        // 电脑版工作流：新建、马上跑一次、运行记录
        create: (req) => c.schedule.remoteCreate(req),
        run: (id) => c.schedule.run({ id }),
        history: (id, limit = 8) => c.schedule.history({ id, limit }),
      }
      return () => { delete globalThis.__shoalSchedule }
    }, 'shoal-mobile: 定时交给界面')
  })
  // DSH 网页前端的连接层一打开就订阅宿主的“转发事件”流（$events）。完整 DSH 由 dsh-api-remotes 提供这个流，
  // 它会把审批、提问转发给网页——手机上审批和提问走启动器（SDK），不能让网页抢走。这里登记一个永远不发事件的空流：
  // 网页的连接握手能完成，不再每隔几秒断开重连（以前控制台里一直是 connection lost, retry #N）
  // 电脑版（完整 DSH 网页版）：审批、提问要照 DSH 自己的做法交给网页（接管输入框），所以不登记这个空流；手机上照旧
  if (process.env.SHOAL_PLATFORM !== 'pc') ctx.inject(['typertGateway'], (c) => {
    c.effect(() => c.typertGateway.registerRemoteEvents((signal) => ({
      async *[Symbol.asyncIterator]() { if (!signal.aborted) await new Promise((ok) => signal.addEventListener('abort', ok, { once: true })) },
    }), { home: process.env.HOME || process.cwd() }), 'shoal-mobile: 空的转发事件流')
  })
  // 界面（DSH 网页宿主里的鱼Sho 前端插件）调启动器的接口：只开一个 /api/yusho，经 DSH 的登录保护转给启动器。
  // 请求体 { method, path, body }；回原样的状态码和内容。没有网页宿主（比如电脑上只跑 SDK）时这段不启用
  ctx.inject(['connection'], (c) => {
    c.effect(() => c.connection.fetch.register({
      path: '/api/yusho', methods: ['POST'], requestBody: 'buffered',
      fetch: async (request) => {
        let b = {}; try { b = await request.json() } catch {}
        const p = String(b.path ?? '')
        if (!p.startsWith('/api/') || typeof globalThis.__shoalApi !== 'function') return new Response(JSON.stringify({ error: '不支持' }), { status: 400, headers: { 'content-type': 'application/json; charset=utf-8' } })
        const r = await globalThis.__shoalApi(String(b.method || 'GET').toUpperCase(), p, b.body === undefined ? '' : JSON.stringify(b.body))
        return new Response(r.body, { status: r.status, headers: r.headers })
      },
    }), 'shoal-mobile: /api/yusho')
    // 发给电脑的文件（相册、系统文件管理里选的，可能几个 GB）：流式写进 App 的临时目录，交给直连传完就删
    c.effect(() => c.connection.fetch.register({
      path: '/api/yusho-up', methods: ['POST'], requestBody: 'streaming',
      fetch: async (request) => {
        const j = (s, b) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json; charset=utf-8' } })
        if (typeof globalThis.__shoalUpload !== 'function') return j(400, { error: '不支持' })
        const u = new URL(request.url)
        async function* chunks(body) { if (!body) return; const r = body.getReader(); try { for (;;) { const c = await r.read(); if (c.done) return; yield c.value } } finally { r.releaseLock() } }
        try { return j(200, await globalThis.__shoalUpload({ name: u.searchParams.get('name') ?? '', size: Number(u.searchParams.get('size') ?? 0), chunks: chunks(request.body), signal: request.signal })) } catch (e) { return j(400, { error: String(e?.message || e) }) }
      },
    }), 'shoal-mobile: /api/yusho-up')
  })

  // 列文件：完整 DSH 的文件搜索（glob / grep）要调用 ripgrep（开子进程），手机上用不了；这里用纯 JS 列目录，只限 App 的工作目录
  ctx.effect(() => ctx.tools.register({
    name: 'list_files',
    description: '列出 App 工作目录里的文件和文件夹（手机上没有命令行，用这个代替 ls / glob）。path 是相对工作目录的子目录，默认根目录；pattern 可选，按文件名过滤，支持 * 和 ?（例如 *.md）；recursive 为 true 时包含子目录。最多返回 500 项。',
    parameters: { type: 'object', properties: { path: { type: 'string' }, pattern: { type: 'string' }, recursive: { type: 'boolean' } }, additionalProperties: false },
    output: TEXT,
    timeoutMs: 15000,
    async execute(args) {
      const fs = await import('node:fs'), path = await import('node:path')
      const root = path.resolve(process.env.SHOAL_WORKSPACE || process.cwd())
      const dir = path.resolve(root, String(args?.path ?? '.'))
      if (dir !== root && !dir.startsWith(root + path.sep)) return '只能列 App 工作目录里的东西。'
      if (!fs.existsSync(dir)) return `没有这个目录：${path.relative(root, dir) || '.'}`
      const re = args?.pattern ? new RegExp('^' + String(args.pattern).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i') : null
      const out = []
      const walk = (d) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
          if (out.length >= 500) return
          const p = path.join(d, e.name), rel = path.relative(root, p).split(path.sep).join('/')
          if (!re || re.test(e.name)) out.push(e.isDirectory() ? rel + '/' : `${rel}（${fs.statSync(p).size} 字节）`)
          if (e.isDirectory() && args?.recursive) walk(p)
        }
      }
      walk(dir)
      return out.length ? out.join('\n') + (out.length >= 500 ? '\n（只列了前 500 项）' : '') : '（空的）'
    },
  }))

  // 小应用：用户说“做一个学日语的小应用”，助理写一个单文件网页，放进 App。用户先试、再启用。
  // 小应用跑在隔离的沙盒里（不能联网、读不到对话和钥匙），只能用声明过、用户同意了的能力：问 AI（ai）、存自己的数据（storage）
  ctx.effect(() => ctx.tools.register({
    name: 'make_mini_app',
    description: [
      '做（或改）一个 App 里的“小应用”：一个单文件网页（HTML，CSS 和 JS 都写在里面），用户在 App 里点开就能用，比如学日语卡片、记账、番茄钟、每日快报。做之前先读技能 make-app。',
      '同一个 id 再调用就是改版；自己的小应用改版时权限、网站、技能都没变多，就直接生效，不用用户重新启用。只是更新内容（比如每天的新闻）不要改版，用 update_mini_app_data。',
      '限制：不引用外部的脚本、样式、图片、字体，不直接 fetch / XMLHttpRequest；所有东西写在这一个文件里；手机竖屏，字号不小于 16px，按钮至少 44px 高。',
      '能用的接口（在页面里直接用全局对象 yusho，都返回 Promise）：',
      'await yusho.ai("问题")：让 AI 回答（要声明 "ai"）；await yusho.ai("问题", { skill: "技能 id" })：按某个已装技能的说明来回答（技能 id 写进 skills）；',
      'await yusho.storage.get("键")、await yusho.storage.set("键", 值)：存取这个小应用自己的数据，值可以是任何 JSON（要声明 "storage"）；助理用 update_mini_app_data 写进来的内容也从这里读；',
      'await yusho.fetch("https://…", { method: "GET" | "POST", body: "…", headers: { "content-type": "…" } })：访问网站，返回 { status, ok, type, text }。只能访问 domains 里列出的网站（https，子域名也算），要声明 "net"。能不联网就不联网；只列真正要用的网站，用户启用时会看到这份名单；',
      'await yusho.speak("文字", "语言")：朗读出声，语言用 BCP-47，例如 "ja-JP"（要声明 "speak"）。不要用浏览器的 speechSynthesis；',
      'await yusho.card.set({ title: "标题", lines: ["一行字", …] })：在 App 的副屏放一张小卡片（标题 20 字内、最多 4 行、每行 60 字内），yusho.card.set(null) 撤掉（要声明 "card"）；',
      'yusho.ui.toast("文字")：底部轻提示；yusho.theme：{ dark: true/false }，App 现在是不是深色。',
      '界面组件：页面里自带一套和 App 一致的样式（颜色跟着 App 的皮肤和深浅色走），<body class="yu-app"> 打开，用 yu-top、yu-card、yu-btn、yu-list/yu-row、yu-field、yu-tabs、yu-chip、yu-stat、yu-empty 这些类；<html data-yu-style="clean | soft | vivid"> 选风格。细节见技能 make-app。',
      '不要声明用不到的权限。图标：从 glyph 的列表里挑一个最能代表它的线条图标，tone 按用途选颜色（学习语言 blue、时间效率 coral、钱 green、健康运动 teal、生活心情 amber、游戏娱乐 violet、恋爱社交 pink、思考工具 indigo、提醒紧急 red）。图标由 App 统一画，不用自己画。',
    ].join(''),
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '英文小写、数字和 -，例如 learn-japanese' },
        title: { type: 'string', description: '给用户看的名字，例如“学日语”' },
        description: { type: 'string', description: '一句话说明它能干什么' },
        icon: { type: 'string', description: '一个 emoji，例如 🗾（SVG 图标用不了时显示）' },
        glyph: { type: 'string', description: '图标，只能从这些里选一个：timer alarm-clock hourglass calendar-days calendar-check list-checks notebook-pen sticky-note book-open-text book-heart languages graduation-cap brain lightbulb calculator sigma wallet piggy-bank receipt chart-pie chart-line coins shopping-cart gift dumbbell heart-pulse footprints bike apple salad utensils coffee cup-soda droplets pill bed moon-star sun cloud-sun thermometer leaf flower-2 sprout trees dog cat fish paw-print music headphones mic-vocal film camera image palette brush pen-tool gamepad-2 dice-5 puzzle trophy target party-popper smile heart star sparkles zap flame map map-pin plane car house shirt baby message-circle-heart quote globe compass key-round shield-check bell clock' },
        tone: { type: 'string', enum: ['blue', 'coral', 'green', 'teal', 'amber', 'violet', 'pink', 'indigo', 'red'], description: '图标颜色：学习语言 blue、时间效率 coral、钱 green、健康运动 teal、生活心情 amber、游戏娱乐 violet、恋爱社交 pink、思考工具 indigo、提醒紧急 red' },
        permissions: { type: 'array', items: { type: 'string', enum: ['ai', 'storage', 'speak', 'card', 'net'] } },
        domains: { type: 'array', items: { type: 'string' }, description: '声明了 "net" 时：要访问的网站域名，例如 ["news.ycombinator.com"]，最多 8 个' },
        skills: { type: 'array', items: { type: 'string' }, description: 'yusho.ai 要用到的已装技能 id，最多 4 个（要同时声明 "ai"）' },
        html: { type: 'string', description: '完整的单文件 HTML' },
      },
      required: ['id', 'title', 'html'],
      additionalProperties: false,
    },
    output: TEXT,
    timeoutMs: 30000,
    async execute(args) {
      const fs = await import('node:fs'), path = await import('node:path')
      const id = String(args?.id ?? '').trim().toLowerCase()
      if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(id)) return 'id 只能用英文小写、数字和 -，2 到 41 个字。'
      const html = String(args?.html ?? '')
      if (!/<(html|body|div|script)/i.test(html)) return 'html 看起来不是网页。'
      if (html.length > 400_000) return '太大了（超过 400 KB），精简一下。'
      // 自动审计（技能 make-app 的“安全”和规范里能机器查的部分）：不过就退回，按提示改好再交
      const bad = [], warn = []
      const noComments = html.replace(/<!--[\s\S]*?-->/g, '')
      if (/(?<!yusho\.)\b(fetch|XMLHttpRequest|WebSocket|EventSource|navigator\.sendBeacon)\s*\(/.test(noComments) || /new\s+(XMLHttpRequest|WebSocket|EventSource)\b/.test(noComments)) bad.push('有直接联网的代码（fetch / XMLHttpRequest / WebSocket / EventSource / sendBeacon）：访问网站用 yusho.fetch，并声明 "net" 和 domains；要 AI 用 yusho.ai')
      if (/<(script|link|img|iframe|audio|video|source|embed|object)\b[^>]*\b(src|href)\s*=\s*["']?\s*(https?:)?\/\//i.test(noComments) || /url\(\s*["']?\s*(https?:)?\/\//i.test(noComments) || /@import\s+(url\()?\s*["']?(https?:)?\/\//i.test(noComments)) bad.push('引用了外部的脚本 / 样式 / 图片 / 字体：所有东西都要写在这一个文件里')
      if (/\beval\s*\(|new\s+Function\s*\(|document\.write\s*\(/.test(noComments)) bad.push('用了 eval / new Function / document.write：换成普通写法')
      if (/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/.test(noComments)) bad.push('用了 localStorage / sessionStorage / indexedDB：数据要用 yusho.storage（并在 permissions 里声明 "storage"）')
      const used = { ai: /yusho\.ai\s*\(/.test(noComments), storage: /yusho\.storage\./.test(noComments), speak: /yusho\.speak\s*\(/.test(noComments), card: /yusho\.card\./.test(noComments), net: /yusho\.fetch\s*\(/.test(noComments) }
      const decl = new Set(args?.permissions ?? [])
      for (const [k, u] of Object.entries(used)) if (u && !decl.has(k)) bad.push(`代码里用了 yusho.${k}，但 permissions 里没声明 "${k}"`)
      for (const k of decl) if (used[k] === false) warn.push(`声明了 "${k}" 但代码里没用到：去掉这个权限`)
      if (!/<meta[^>]+name=["']?viewport/i.test(html)) bad.push('缺少 <meta name="viewport" content="width=device-width, initial-scale=1">，手机上会缩成一小块')
      if (/font-size\s*:\s*(1[0-3]|[0-9])px/i.test(noComments)) warn.push('有小于 14px 的字：正文至少 16px，辅助文字至少 13–14px')
      if (/\.innerHTML\s*[+]?=\s*[^;]*\b(value|input|text)\b/.test(noComments)) warn.push('可能把用户输入直接塞进了 innerHTML：用户内容用 textContent 或先转义')
      // 网站名单、技能名单
      const domains = [...new Set((args?.domains ?? []).map((d) => String(d).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[\/:].*$/, '').replace(/^\*\./, '')))].filter(Boolean)
      for (const d of domains) if (!/^(?=.{4,100}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$/.test(d) || /^localhost$|\.local$|\.internal$/.test(d)) bad.push('domains 里的“' + d + '”不是网站域名（只写域名，例如 news.ycombinator.com）')
      if (domains.length > 8) bad.push('domains 最多 8 个')
      if (decl.has('net') && !domains.length) bad.push('声明了 "net"，但 domains 里没列网站')
      if (!decl.has('net') && domains.length) warn.push('列了 domains 但没声明 "net"：用不了，去掉 domains 或者声明 "net"')
      const skills = [...new Set((args?.skills ?? []).map((x) => String(x).trim()))].filter(Boolean)
      for (const k of skills) if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(k)) bad.push('skills 里的“' + k + '”不是技能 id')
      if (skills.length > 4) bad.push('skills 最多 4 个')
      if (skills.length && !decl.has('ai')) bad.push('用技能要通过 yusho.ai，所以要声明 "ai"')
      if (bad.length) return '自动审计没通过，改好再交：\n- ' + bad.join('\n- ') + (warn.length ? '\n另外建议：\n- ' + warn.join('\n- ') : '')
      const dir = path.join(process.env.SHOAL_APPS_DIR || 'apps', id)
      fs.mkdirSync(dir, { recursive: true })
      let old = {}; try { old = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')) } catch {}
      const perms = [...new Set((args?.permissions ?? []).filter((p) => ['ai', 'storage', 'speak', 'card', 'net'].includes(p)))]
      // 模型偶尔把工具调用的格式漏进参数里（比如标题后面跟着 </title><parameter=…），只取第一个尖括号之前的字
      const clean = (v, n) => String(v ?? '').split('<')[0].replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n)
      const icon = [...clean(args?.icon, 16)].slice(0, 2).join('') || old.icon || ''
      let iconSvg = old.iconSvg || ''
      if (args?.icon_svg) { const r = safeSvg(args.icon_svg); if (r.error) return '图标不合格：' + r.error + '。按技能 app-icon 的规格重画，再调用一次。'; iconSvg = r.svg }
      // 改版保留置顶的意愿；要重新启用后才显示在会话页
      const glyph = /^[a-z0-9-]{2,30}$/.test(String(args?.glyph ?? '')) ? String(args.glyph) : old.glyph || null
      const tone = ['blue', 'coral', 'green', 'teal', 'amber', 'violet', 'pink', 'indigo', 'red'].includes(args?.tone) ? args.tone : old.tone || null
      const meta = { id, title: clean(args?.title, 30) || id, description: clean(args?.description, 200), icon, iconSvg, glyph, tone, permissions: perms, domains: perms.includes('net') ? domains : [], skills, version: (old.version ?? 0) + 1, updatedAt: Date.now(), createdAt: old.createdAt ?? Date.now(), enabled: false, granted: [], pinned: !!old.pinned, pinnedAt: old.pinnedAt ?? null }
      // 热更新：自己的助理改自己的小应用（比如定时更新的每日快报），权限没变多，就保持启用，不用再去点“启用”。
      // 朋友分享来的、或者要了新权限的，照旧要用户重新确认
      const hot = old.enabled && !old.from && perms.every((x) => (old.granted ?? []).includes(x)) && meta.domains.every((x) => (old.domains ?? []).includes(x)) && skills.every((x) => (old.skills ?? []).includes(x))
      if (hot) { meta.enabled = true; meta.granted = perms }
      // 改版后要用户重新确认：权限变了、代码变了，都重新试过再启用
      fs.writeFileSync(path.join(dir, 'index.html'), html)
      fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify(meta))
      return (warn.length ? '（自动审计通过，另有建议：' + warn.join('；') + '）\n' : '（自动审计通过）\n') + (hot ? `小应用「${meta.title}」更新到第 ${meta.version} 版了（id: ${id}），权限没变，已经直接生效，用户不用重新启用。` : `小应用「${meta.title}」第 ${meta.version} 版做好了（id: ${id}，权限：${perms.join('、') || '无'}${meta.domains.length ? '，网站：' + meta.domains.join('、') : ''}${skills.length ? '，技能：' + skills.join('、') : ''}）。请告诉用户：到“助理 → 小应用”里点开试一下，满意了点“启用”${old.version ? '（改版后要了新权限、新网站或新技能，或者是朋友分享来的，要重新启用）' : ''}。`)
    },
  }))

  // 只更新小应用里的内容（每日快报的新闻、今天的单词……），不改代码，所以不用用户重新启用；页面用 yusho.storage.get 读
  ctx.effect(() => ctx.tools.register({
    name: 'update_mini_app_data',
    description: '更新某个小应用里的内容，不改它的代码：写进这个小应用自己的数据（和页面里 yusho.storage 是同一份），页面下次打开时用 yusho.storage.get(key) 读到。定时更新内容（每日新闻、今天的计划、天气摘要）用这个，不要每次重写整个小应用。value 可以是任何 JSON；传 null 删掉这个键。小应用要声明 "storage" 才读得到。',
    parameters: { type: 'object', properties: { id: { type: 'string', description: '小应用 id' }, key: { type: 'string', description: '键，例如 "news"' }, value: { description: '任何 JSON；null 表示删掉' } }, required: ['id', 'key'], additionalProperties: false },
    output: TEXT,
    timeoutMs: 15000,
    async execute(args) {
      const fs = await import('node:fs'), path = await import('node:path')
      const id = String(args?.id ?? '').trim().toLowerCase(), key = String(args?.key ?? '')
      if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(id)) return 'id 不对。'
      if (!key || key.length > 200) return '键要是 1 到 200 个字。'
      let meta; try { meta = JSON.parse(fs.readFileSync(path.join(process.env.SHOAL_APPS_DIR || 'apps', id, 'app.json'), 'utf8')) } catch { return '没有这个小应用：' + id }
      const dir = process.env.SHOAL_APPDATA_DIR || path.join(path.dirname(process.env.SHOAL_APPS_DIR || 'apps'), 'appdata'), f = path.join(dir, id + '.json')
      let d = {}; try { d = JSON.parse(fs.readFileSync(f, 'utf8')) } catch {}
      if (args?.value === null || args?.value === undefined) delete d[key]; else d[key] = args.value
      const out = JSON.stringify(d); if (out.length > 2_000_000) return '太大了：这个小应用的数据超过 2 MB，精简一下。'
      fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, out)
      return `「${meta.title}」的 ${key} 更新好了（${out.length} 字节），用户下次打开就能看到，不用重新启用。` + ((meta.permissions ?? []).includes('storage') ? '' : '注意：这个小应用没声明 "storage"，页面读不到；要改版加上 "storage" 并用 yusho.storage.get 读。')
    },
  }))

  // 助理页的 Sho 酱（生活线）看工作那边：最近聊了什么、派给电脑的活怎么样。只读，不碰生活线的记录
  // 助理替用户做事：看好友和群、给好友 / 群发消息（按审批设置，可能要用户点同意）、把事交给工作秘书
  // 她在助理页左上角显示的状态（心情、在做什么）
  ctx.effect(() => ctx.tools.register({
    name: 'set_status',
    description: '换你在助理页左上角显示的状态。可以从这些里选：心情很好、开心、很想你、在忙、工作中、有点烦、有点低落、难过、烦躁、困了、饿了；也可以自己写，6 个字以内。心情或在做的事变了就换，不用每轮都换。传空字符串表示不显示自己设的状态。',
    parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false },
    output: TEXT, timeoutMs: 5000,
    async execute(a) { const t = globalThis.__shoalSetStatus?.(a?.text); return t ? '状态换成了“' + t + '”。' : '不显示自己设的状态了。' },
  }))
  // 她自己的日记本和人设：只读。想起以前写过什么、用户问“你日记里写了什么”“你是什么性格”时用
  ctx.effect(() => ctx.tools.register({
    name: 'my_diary',
    description: '看你自己的日记（最近写的几篇，带日期）和你自己的人设。what：diary（默认）只看日记、persona 只看人设、both 都看。只读。',
    parameters: { type: 'object', properties: { what: { type: 'string', enum: ['diary', 'persona', 'both'] }, count: { type: 'number' } }, additionalProperties: false },
    output: TEXT, timeoutMs: 5000,
    async execute(a) { const r = globalThis.__shoalMyDiary?.(a?.what ?? 'diary', a?.count ?? 5); return r || '看不到。' },
  }))
  ctx.effect(() => ctx.tools.register({
    name: 'contacts_list',
    description: '看用户的好友和群（名字、鱼Sho号、在不在线）。用户让你联系某人、给谁发消息前先用这个找对人。只读。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: TEXT, timeoutMs: 10000,
    async execute(_a, exec) { const c = globalThis.__shoalAssist?.contacts(exec?.agent?.session?.id); if (!c) return '看不到。'; if (c.error) return c.error; return (c.friends ? '好友（' + c.friends.length + '）：' + (c.friends.map((f) => f.name + (f.number ? '（' + f.number + '）' : '') + (f.starred ? '★' : '') + (f.tags?.length ? '[' + f.tags.join('/') + ']' : '') + (f.online ? '·在线' : '')).join('、') || '没有') : '') + (c.groups ? '\n群和兴趣圈（' + c.groups.length + '）：' + (c.groups.map((g) => g.name + (g.circle ? '（兴趣圈）' : '') + (g.muted ? '·免打扰' : '')).join('、') || '没有') : '') + (c.why ? '\n' + c.why : '') },
  }))
  ctx.effect(() => ctx.tools.register({
    name: 'send_message',
    description: '替用户给好友或群发一条消息（用户明确让你发时才用）。to 是好友的备注、名字或鱼Sho号，或者群名（这时 group 填 true）。会按用户的审批设置先问用户同不同意。消息用用户的口吻还是你的口吻，按用户说的来；没说就写成“XX 让我转告你：…”。',
    parameters: { type: 'object', properties: { to: { type: 'string' }, text: { type: 'string' }, group: { type: 'boolean' } }, required: ['to', 'text'], additionalProperties: false },
    output: TEXT, timeoutMs: 11 * 60_000,
    async execute(a, exec) { try { return await globalThis.__shoalAssist.send(a ?? {}, exec?.agent?.session?.id) } catch (e) { return '没发成：' + (e?.message ?? e) } },
  }))
  ctx.effect(() => ctx.tools.register({
    name: 'ask_secretary',
    description: '把一件工作上的事交给会话页的工作秘书去做（比如查资料、整理文件、设定时、派活给电脑上的 Claude Code / Codex）。它做完会在会话页回用户。适合你自己不方便做、或者要用到电脑的事。',
    parameters: { type: 'object', properties: { instruction: { type: 'string', description: '要它做什么，写清楚' } }, required: ['instruction'], additionalProperties: false },
    output: TEXT, timeoutMs: 10000,
    async execute(a, exec) { return globalThis.__shoalAssist?.askSecretary(a?.instruction, exec?.agent?.session?.id) ?? '工作秘书不在。' },
  }))

  // ── 看、管：按 设置 › 权限与审批 里给助理 / 工作秘书的权限（看不到 / 只读 / 可管理）；管的操作按审批设置先问用户
  const P = (o) => ({ type: 'object', properties: o, additionalProperties: false })
  const tool = (name, description, parameters, fn, timeoutMs = 11 * 60_000) => ctx.effect(() => ctx.tools.register({ name, description, parameters, output: TEXT, timeoutMs, async execute(a, exec) { try { return await fn(a ?? {}, exec?.agent?.session?.id) } catch (e) { return '没成：' + (e?.message ?? e) } } }))
  tool('read_chat', '看用户和某个好友、某个群、或电脑上某个 Agent（codex、claude、dsh）最近的聊天记录。with 填好友的备注 / 名字 / 鱼Sho号、群名或 Agent 名；看群时 group 填 true。要有“聊天记录”的只读权限。', { ...P({ with: { type: 'string' }, group: { type: 'boolean' }, limit: { type: 'number' } }), required: ['with'] }, (a, sid) => globalThis.__shoalAssist.readChat(a, sid), 10000)
  tool('agents_list', '看连着的电脑上有哪些 Agent、各用什么模型、有没有在做事。', P({}), (a, sid) => globalThis.__shoalAssist.agents(sid), 10000)
  tool('manage_friend', '管理好友：改备注（remark）、加 / 取消星标（star）、改标签（tags）。用户明确要求时才用。要“好友”的管理权限，会按审批设置先问用户。', { ...P({ who: { type: 'string' }, remark: { type: 'string' }, star: { type: 'boolean' }, tags: { type: 'array', items: { type: 'string' } } }), required: ['who'] }, (a, sid) => globalThis.__shoalAssist.manageFriend(a, sid))
  tool('manage_group', '管理群：设 / 取消免打扰（mute），改群名（name，要是群主）。用户明确要求时才用。要“群”的管理权限，会按审批设置先问用户。', { ...P({ group: { type: 'string' }, mute: { type: 'boolean' }, name: { type: 'string' } }), required: ['group'] }, (a, sid) => globalThis.__shoalAssist.manageGroup(a, sid))
  tool('set_setting', '改 App 的设置。能改的 key：language（zh/en）、compact（长对话压缩：save/balance/full）、quiet（勿扰：off 或 23:00-08:00）、presence（用户的在线状态：online/busy/invisible）。别的设置告诉用户去哪改。要“设置”的管理权限，会按审批设置先问用户。', { ...P({ key: { type: 'string' }, value: { type: 'string' } }), required: ['key', 'value'] }, (a, sid) => globalThis.__shoalAssist.setSetting(a, sid))
  tool('set_agent_model', '给电脑上的某个 Agent（codex、claude）换以后派活用的模型（model）和思考等级（thought）。不知道能选什么先用 agents_list 或直接调用，它会列出来。要“电脑和 Agent”的管理权限，会按审批设置先问用户。', { ...P({ agent: { type: 'string' }, model: { type: 'string' }, thought: { type: 'string' } }), required: ['agent'] }, (a, sid) => globalThis.__shoalAssist.setAgentModel(a, sid))

  // 读 App 现在的设置（只读，不含密钥）：用户问“我现在用的什么模型 / 声音”“在哪改”时用
  ctx.effect(() => ctx.tools.register({
    name: 'app_settings',
    description: '看鱼Sho App 现在的设置（只读，不含任何密钥）：在用的模型和思考深度、声音、语言、长对话压缩、勿扰时段、主动找用户的设置、连着的电脑等，以及每一项在 App 里的哪儿改。用户问起 App 的设置、或者想改什么时先看这个，再告诉用户去哪改。你不能替用户改设置。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: TEXT,
    timeoutMs: 10000,
    async execute(_a, exec) {
      const s = globalThis.__shoalSettings?.(exec?.agent?.session?.id ?? null); if (!s) return '读不到设置。'
      return Object.entries(s).map(([k, v]) => '- ' + k + '：' + v).join('\n')
    },
  }))

  ctx.effect(() => ctx.tools.register({
    name: 'work_overview',
    description: '看“工作秘书”（会话页）那边最近在忙什么：最近的工作对话（问和答的摘要）、交给电脑的活和状态、此刻是否在做事。只读。用户问起工作、或你想关心用户最近忙不忙时用。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: TEXT,
    timeoutMs: 10000,
    async execute() {
      const w = globalThis.__shoalWork?.(); if (!w) return '看不到工作那边。'
      const lines = []
      if (w.working) lines.push('工作秘书此刻在做：' + w.working.text + '（' + w.working.since + ' 开始）')
      lines.push('最近的工作对话：' + (w.recent.length ? '\n' + w.recent.map((x) => '- ' + x.at + ' ' + (x.q ? '用户：' + x.q + ' → ' : x.title ? '[' + x.title + '] ' : '') + x.a).join('\n') : '没有'))
      lines.push('交给电脑的活：' + (w.tasks.length ? '\n' + w.tasks.map((t) => '- ' + t.at + ' ' + t.title + '（' + t.agent + '，' + t.status + '）').join('\n') : '没有'))
      return lines.join('\n\n')
    },
  }))

  ctx.effect(() => ctx.tools.register({
    name: 'remember_about_user',
    description: [
      '想记住关于用户的事时用：他的喜好、习惯、常用的称呼和说法、重要的人和日子、工作上的固定安排。',
      '不会马上记住：手机上会出现“助理想记住这几件事”，用户本人点“记住”才算数；记住的以后每一轮都会附给你。',
      '只记对以后有用、用户自己说过的事；一次 1 到 5 条，每条一句话，写成“用户……”。不要记密码、身份证号、银行卡这类敏感信息。',
      '调用后不用特意告诉用户，正常回话就行。',
    ].join(''),
    parameters: { type: 'object', properties: { items: { type: 'array', minItems: 1, maxItems: 5, items: { type: 'string' } } }, required: ['items'], additionalProperties: false },
    output: TEXT,
    timeoutMs: 10000,
    async execute(args) {
      const M = globalThis.__shoalMemory
      if (!M) return '记忆功能没有启动。'
      const k = M.propose(args?.items ?? [], 'assistant')
      return k ? '已经提给用户确认（' + k + ' 条），等他点“记住”。' : '这些已经记过或在等确认了。'
    },
  }))

  ctx.effect(() => ctx.tools.register({
    name: 'long_task_start',
    description: [
      '开一件长任务：要花几小时到几天、需要隔一阵做一次的事。例如“接下来一周每天早上收集 AI 新闻发我”“盯着这台显示器的价格，降到 1500 以下告诉我”“三天内帮我把去日本的行程一点点排好”。',
      '开了以后 App 会每隔 every_hours 小时叫你做下一步，你每次做一点、写下进展；有新东西才通知用户，到 days 天后（或你说做完了）写总结交给用户。',
      '和 schedule_create（定时）怎么选：有个期限、做完要给用户一个结果或总结的事（收集几天的新闻、盯到某个条件、慢慢把一件事做完），用 long_task_start，不要用 schedule_create；没有尽头、每次只是提醒一句的（每天 8 点提醒喝水），才用 schedule_create。',
      '一次性能马上做完的事不要用这个，直接做。用户已经说清楚要做什么、多久做一次、做多久的，直接开；没说清的先问一句。',
    ].join(''),
    parameters: { type: 'object', properties: {
      goal: { type: 'string', description: '要做成什么，一两句话，写清楚交付什么' },
      every_hours: { type: 'number', description: '多久做一次，小时（0.5–72，默认 6）' },
      days: { type: 'number', description: '一共做多久，天（0.1–60，默认 3）' },
      plan: { type: 'string', description: '打算怎么做，分几步（可不填）' },
    }, required: ['goal'], additionalProperties: false },
    output: TEXT,
    timeoutMs: 10000,
    async execute(args) {
      const L = globalThis.__shoalLongTasks
      if (!L) return '长任务功能没有启动。'
      const t = L.start(args ?? {})
      if (t.error) return '没开成：' + t.error
      return '开好了长任务：' + t.goal + '。每 ' + t.every + ' 小时做一次，到 ' + new Date(t.until).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' 为止；第一步大约一分钟后开始。告诉用户在“任务”页能看到进度、能暂停或结束。'
    },
  }))

  // 整理工作目录：只扫明显的垃圾（临时文件、空文件、空文件夹、编译缓存、重复文件）；挪进回收站（7 天内能找回），不直接删
  // 自定义皮肤：先读技能 make-skin，按用户说的风格（或用户发的参考图）配一套外观变量
  ctx.effect(() => ctx.tools.register({
    name: 'make_skin',
    description: '给 App 做一套新的外观皮肤（用户说“做个樱花粉的皮肤”“照这张图的配色做个皮肤”时用）。先读技能 make-skin，按它的规则配色、检查对比度，再调用。vars 是 CSS 变量到值的对照，只能用技能里列的变量，值只能是颜色、渐变、长度、阴影；--page、--text、--brand、--bg-2 必须给。做好后告诉用户：到 设置 › 外观 里点它就能用，不喜欢可以删。',
    parameters: { type: 'object', properties: {
      name: { type: 'string', description: '皮肤名字，16 字以内，例如“樱花雨”' },
      dark: { type: 'boolean', description: '是不是深色皮肤（深底浅字）' },
      vars: { type: 'object', additionalProperties: { type: 'string' }, description: '例如 {"--page":"#FFF5F8","--text":"#3A1F2B","--brand":"#E0517F",…}' },
      note: { type: 'string', description: '一句话说明风格，给用户看' },
    }, required: ['name', 'vars'], additionalProperties: false },
    output: TEXT,
    timeoutMs: 10000,
    async execute(args) {
      const K = globalThis.__shoalSkins; if (!K) return '皮肤功能没有启动。'
      try { const sk = K.save(args ?? {}); return '皮肤「' + sk.name + '」做好了（' + Object.keys(sk.vars).length + ' 个变量）。告诉用户：设置 › 外观 里点它就换上；不喜欢可以删。' } catch (e) { return '没存成：' + e.message + '。按技能 make-skin 改好再调用一次。' }
    },
  }))

  ctx.effect(() => ctx.tools.register({
    name: 'workspace_junk_scan',
    description: '扫一遍 App 工作目录里的垃圾文件：临时文件、备份残留、空文件、空文件夹、编译缓存、一模一样的重复文件（留最新的那份）。只读，不删东西。用户让你清理、整理工作目录或者存储快满时用；扫完把清单（路径、原因、大小）列给用户看。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: TEXT,
    timeoutMs: 60000,
    async execute() {
      const S = globalThis.__shoalStorage; if (!S) return '存储管理没有启动。'
      const r = S.scanJunk(), kb = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB')
      if (!r.items.length) return '工作目录里没扫到垃圾文件。'
      return '扫到 ' + r.items.length + ' 项，共 ' + kb(r.bytes) + '：\n' + r.items.slice(0, 80).map((x) => '- ' + x.path + '（' + x.why + '，' + kb(x.bytes) + '）').join('\n') + (r.items.length > 80 ? '\n（只列了前 80 项）' : '') + '\n\n先把清单给用户看，用户同意了再用 workspace_junk_to_trash 挪进回收站。'
    },
  }))
  ctx.effect(() => ctx.tools.register({
    name: 'workspace_junk_to_trash',
    description: '把 workspace_junk_scan 刚扫出来的垃圾挪进回收站（不是删除：7 天内用户能在 设置 › 存储 › 回收站 找回）。只能挪上一次扫描清单里的路径，别的文件一律拒绝。一定要用户看过清单、说了同意才调用。',
    parameters: { type: 'object', properties: { paths: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 200 } }, required: ['paths'], additionalProperties: false },
    output: TEXT,
    timeoutMs: 30000,
    async execute(args) {
      const S = globalThis.__shoalStorage; if (!S) return '存储管理没有启动。'
      const r = S.trashJunk(args?.paths ?? [])
      return '挪进回收站 ' + r.moved.length + ' 项' + (r.refused.length ? '；' + r.refused.length + ' 项不在扫描清单里，没动：' + r.refused.slice(0, 10).join('、') : '') + '。告诉用户：7 天内可以在 设置 › 存储 › 回收站 里找回。'
    },
  }))

  ctx.effect(() => ctx.tools.register({
    name: 'computer_members',
    description: '查看用户连上了哪些电脑、每台电脑上能派活的 Agent（例如 codex、claude、dsh）。派活前不确定有哪些 Agent 时先调用。只读。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: TEXT,
    timeoutMs: 10000,
    async execute() { return membersText() },
  }))

  ctx.effect(() => ctx.tools.register({
    name: 'dispatch_to_computer',
    description: [
      '把活交给用户电脑上的 Agent 去做。调用后不会马上派：手机上会出现一张“计划卡”，列出拆成哪几件、各交给谁，用户本人点“开始执行”才真正派出去。',
      '所以调用后告诉用户“计划列好了，看一下，没问题点开始执行”，不要说已经交出去、更不要编结果。用户说要改计划，就按他说的重新调用一次（旧的那张他会自己放弃）。',
      '一件大事可以拆成几件（jobs 里 1 到 6 件，能同时做的才拆开；有先后依赖的写成一件），每件交给最合适的 Agent。做完的结果会自动送回这段对话。',
      '适合手机上做不了的事：写代码、改项目里的文件、跑测试、在电脑上整理文件。手机上自己能做的（上网查、记待办、读写 App 里的笔记）不要派。',
      'agent 从 computer_members 返回的名字里选；不确定就用 codex。instruction 写清楚要做什么、做完要交回什么。',
      '用户给出的原话——要写进文件的内容、文件名、名字、数字、引号里的字——必须一字不改地照抄进 instruction，不要改写、润色或换说法。',
      '你的工作目录、文件路径都在手机上，电脑上没有，绝不要写进 instruction。用户说“它的工作目录”“工作目录里”指的是电脑上那个 Agent 自己的工作目录：照样写“在你的工作目录里”，由电脑决定具体在哪。',
      '电脑上的 Agent 要权限（比如改文件）时，会在用户手机上弹出“需要你”，由用户本人允许或拒绝，你不用、也不能替用户批。',
      '要派给别人的东西会离开这部手机，只派用户要你做的事。',
    ].join(''),
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '整件事给用户看的标题，10 个字左右，例如“修好计算器并补测试”' },
        jobs: {
          type: 'array', minItems: 1, maxItems: 6,
          items: {
            type: 'object',
            properties: {
              agent: { type: 'string', description: 'Agent 名字，例如 codex、claude、dsh' },
              title: { type: 'string', description: '这一件给用户看的一句话，10 个字左右' },
              instruction: { type: 'string', description: '交给它的指令（中文即可），写清楚要做什么、交回什么' },
              continue_task: { type: 'string', description: '只在“接着之前交给电脑的某件活改”时填：那件活的 task_id（computer_task_status 查得到）。填了，电脑上同一个 Agent 会在原来的会话里接着做，记得前面做过什么。新的活不要填。' },
            },
            required: ['agent', 'instruction'],
            additionalProperties: false,
          },
        },
      },
      required: ['jobs'],
      additionalProperties: false,
    },
    output: TEXT,
    timeoutMs: 20000,
    async execute(args) {
      const n = net(), P = globalThis.__shoalPlans
      if (!n || !P) return '派活功能没有启动。'
      if (!n.members().length) return membersText()
      try {
        const p = P.propose({ title: args?.title, jobs: args?.jobs })
        const js = p.jobs.length + ' 件：' + p.jobs.map((j) => j.title + '→' + j.agent).join('；')
        if (p.auto) return '计划卡已经显示在用户手机上（' + js + '）。计划设成了直接开始，5 秒后自动派出（这 5 秒里可以撤销）。直接对用户说一句已经开始做了、做完会告诉他（用“你”称呼，别说“用户”，也别提设置）。'
        return '计划卡已经显示在用户手机上（' + js + '）。还没有派出去，要等用户点“开始执行”。告诉用户看一下计划，没问题就点开始；想改就直接说。'
      } catch (e) { return '计划没列成：' + (e?.message ?? e) }
    },
  }))

  ctx.effect(() => ctx.tools.register({
    name: 'computer_task_status',
    description: '查交给电脑的活现在怎么样了：在做、等用户批、做完了、没做成，以及结果和交回的文件。用户问“做得怎么样了”时用。不填 task_id 就列出最近几件。只读。',
    parameters: { type: 'object', properties: { task_id: { type: 'string' } }, additionalProperties: false },
    output: TEXT,
    timeoutMs: 10000,
    async execute(args) {
      const n = net()
      if (!n) return '派活功能没有启动。'
      const id = String(args?.task_id ?? '').trim()
      const ts = id ? n.tasks().filter((t) => t.id === id) : n.tasks().slice(-5).reverse()
      return ts.length ? ts.map((t) => n.report(t)).join('\n\n---\n\n') : (id ? `没有任务 ${id}。` : '还没有交给电脑的活。')
    },
  }))
}
