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
  if (!ms.length) return '还没有连上电脑。请用户在电脑上装鱼Sho 连接器（DSH 插件 yusho-connect，或 npx yusho-connect），再在 App 的 圈子 →“+”→ 接入电脑上的 Agent 里扫码。'
  return ms.map((m) => `${m.name}：可以派给 ${m.agents.join('、')}${n.online() ? '' : '（手机现在连不上中继）'}`).join('\n')
}

export function apply(ctx) {
  // 老的安卓网页视图（Chrome 119 以前，比如 113）没有 Promise.withResolvers、AbortSignal.any（116 起才有）：DSH 网页的启动脚本和连接层都用它，
  // 缺了就报错、连接层一直断开重连。在页面最前面补上（新的网页视图本来就有，这段什么也不做）
  ctx.inject(['webServer'], (c) => {
    const POLYFILL = '<script>if(!Promise.withResolvers){Promise.withResolvers=function(){var a,b;var p=new this(function(r,j){a=r;b=j});return{promise:p,resolve:a,reject:b}}}if(!AbortSignal.any){AbortSignal.any=function(ss){var c=new AbortController();for(var i=0;i<ss.length;i++){var s=ss[i];if(s.aborted){c.abort(s.reason);break}s.addEventListener("abort",function(){c.abort(this.reason)},{once:true})}return c.signal}}</script>'
    c.effect(() => c.webServer.tapIndex((html) => { const m = /<head(?:\s[^>]*)?>/i.exec(html); return m ? html.slice(0, m.index + m[0].length) + POLYFILL + html.slice(m.index + m[0].length) : POLYFILL + html }), 'shoal-mobile: 老网页视图补 Promise.withResolvers')
  })
  // 定时（提醒、定时任务）：DSH 的 schedule 服务。交给启动器给界面用：列出全部、删一个、暂停 / 恢复
  ctx.inject(['schedule'], (c) => {
    c.effect(() => {
      globalThis.__shoalSchedule = {
        list: () => c.schedule.catalog(),
        remove: (id) => c.schedule.remoteEdit({ id, action: 'delete' }),
        update: (id, patch) => c.schedule.remoteEdit({ id, action: 'update', patch }),
      }
      return () => { delete globalThis.__shoalSchedule }
    }, 'shoal-mobile: 定时交给界面')
  })
  // DSH 网页前端的连接层一打开就订阅宿主的“转发事件”流（$events）。完整 DSH 由 dsh-api-remotes 提供这个流，
  // 它会把审批、提问转发给网页——手机上审批和提问走启动器（SDK），不能让网页抢走。这里登记一个永远不发事件的空流：
  // 网页的连接握手能完成，不再每隔几秒断开重连（以前控制台里一直是 connection lost, retry #N）
  ctx.inject(['typertGateway'], (c) => {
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
      '做（或改）一个 App 里的“小应用”：一个单文件网页（HTML，CSS 和 JS 都写在里面），用户在 App 里点开就能用，比如学日语卡片、记账、番茄钟。',
      '同一个 id 再调用就是改版。做完告诉用户：到“助理 → 小应用”里试一下，满意了点“启用”。',
      '限制：不能联网（不能引用外部的脚本、样式、图片、字体，也不能 fetch），所有东西写在这一个文件里；手机竖屏，字号不小于 16px，按钮至少 44px 高。',
      '能用的接口（在页面里直接用全局对象 yusho，都返回 Promise）：',
      'await yusho.ai("问题")：让 AI 回答（要在 permissions 里声明 "ai"）；',
      'await yusho.storage.get("键")、await yusho.storage.set("键", 值)：存取这个小应用自己的数据，值可以是任何 JSON（要声明 "storage"）；',
      'await yusho.speak("文字", "语言")：朗读出声（App 负责：先用免费的在线朗读，没网时用手机的系统语音），语言用 BCP-47，例如 "ja-JP"、"en-US"、"zh-CN"（要声明 "speak"）。朗读一律用 yusho.speak，不要用浏览器的 speechSynthesis（小应用里没有）；',
      'await yusho.card.set({ title: "标题", lines: ["一行字", …] })：在 App 的副屏放一张小卡片（标题 20 字内、最多 4 行、每行 60 字内），显示这个小应用的近况，比如“今天背了 12 个词”“本月支出 ¥1,280”；状态变了就再调一次，yusho.card.set(null) 撤掉（要声明 "card"）。',
      '不要声明用不到的权限。图标：先读技能 app-icon，按它画一个 SVG 填进 icon_svg；icon 再填一个 emoji 作后备。',
    ].join(''),
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '英文小写、数字和 -，例如 learn-japanese' },
        title: { type: 'string', description: '给用户看的名字，例如“学日语”' },
        description: { type: 'string', description: '一句话说明它能干什么' },
        icon: { type: 'string', description: '一个 emoji，例如 🗾（SVG 图标用不了时显示）' },
        icon_svg: { type: 'string', description: '按技能 app-icon 画的 SVG 图标（viewBox 0 0 64 64，不超过 4 KB）' },
        permissions: { type: 'array', items: { type: 'string', enum: ['ai', 'storage', 'speak', 'card'] } },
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
      const dir = path.join(process.env.SHOAL_APPS_DIR || 'apps', id)
      fs.mkdirSync(dir, { recursive: true })
      let old = {}; try { old = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')) } catch {}
      const perms = [...new Set((args?.permissions ?? []).filter((p) => p === 'ai' || p === 'storage' || p === 'speak' || p === 'card'))]
      // 模型偶尔把工具调用的格式漏进参数里（比如标题后面跟着 </title><parameter=…），只取第一个尖括号之前的字
      const clean = (v, n) => String(v ?? '').split('<')[0].replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n)
      const icon = [...clean(args?.icon, 16)].slice(0, 2).join('') || old.icon || ''
      let iconSvg = old.iconSvg || ''
      if (args?.icon_svg) { const r = safeSvg(args.icon_svg); if (r.error) return '图标不合格：' + r.error + '。按技能 app-icon 的规格重画，再调用一次。'; iconSvg = r.svg }
      // 改版保留置顶的意愿；要重新启用后才显示在会话页
      const meta = { id, title: clean(args?.title, 30) || id, description: clean(args?.description, 200), icon, iconSvg, permissions: perms, version: (old.version ?? 0) + 1, updatedAt: Date.now(), createdAt: old.createdAt ?? Date.now(), enabled: false, granted: [], pinned: !!old.pinned, pinnedAt: old.pinnedAt ?? null }
      // 改版后要用户重新确认：权限变了、代码变了，都重新试过再启用
      fs.writeFileSync(path.join(dir, 'index.html'), html)
      fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify(meta))
      return `小应用「${meta.title}」第 ${meta.version} 版做好了（id: ${id}，权限：${perms.join('、') || '无'}）。请告诉用户：到“助理 → 小应用”里点开试一下，满意了点“启用”${old.version ? '（改版后要重新启用）' : ''}。`
    },
  }))

  // 助理页的 Sho 酱（生活线）看工作那边：最近聊了什么、派给电脑的活怎么样。只读，不碰生活线的记录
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
      '把一件活交给用户电脑上的一个 Agent 去做。电脑接单后马上返回，不等它做完；做完的结果会自动送回这段对话，到时候你再告诉用户。',
      '适合手机上做不了的事：写代码、改项目里的文件、跑测试、在电脑上整理文件。手机上自己能做的（上网查、记待办、读写 App 里的笔记）不要派。',
      'agent 从 computer_members 返回的名字里选；不确定就用 codex。instruction 写清楚要做什么、做完要交回什么，一件活一次调用。',
      '用户给出的原话——要写进文件的内容、文件名、名字、数字、引号里的字——必须一字不改地照抄进 instruction，不要改写、润色或换说法。',
      '你的工作目录、文件路径都在手机上，电脑上没有，绝不要写进 instruction。用户说“它的工作目录”“工作目录里”指的是电脑上那个 Agent 自己的工作目录：照样写“在你的工作目录里”，由电脑决定具体在哪。只有用户明确给了电脑上的路径（比如 D:/…）才照抄那个路径。',
      '电脑上的 Agent 要权限（比如改文件）时，会在用户手机上弹出“需要你”，由用户本人允许或拒绝，你不用、也不能替用户批。',
      '要派给别人的东西会离开这部手机，只派用户要你做的事。',
    ].join(''),
    parameters: {
      type: 'object',
      properties: {
        agent: { type: 'string', description: 'Agent 名字，例如 codex、claude、dsh' },
        instruction: { type: 'string', description: '交给它的指令（中文即可），写清楚要做什么、交回什么' },
        title: { type: 'string', description: '给用户看的一句话标题，10 个字左右，例如“修 calc.py 的加法”' },
      },
      required: ['agent', 'instruction'],
      additionalProperties: false,
    },
    output: TEXT,
    timeoutMs: 60000,
    async execute(args) {
      const n = net()
      if (!n) return '派活功能没有启动。'
      if (!n.members().length) return membersText()
      const agent = String(args?.agent ?? '').trim().toLowerCase()
      const instruction = String(args?.instruction ?? '').trim().slice(0, 8000)
      if (!instruction) return '没有指令。'
      try {
        const t = await n.dispatch({ agent, instruction, title: String(args?.title ?? '').trim().slice(0, 40) })
        const r = await n.waitAck(t.id, 30000)
        if (r?.status === 'sent') return `已经发给电脑（任务号 ${t.id}），但电脑 30 秒没回应，可能没开机、没联网，或者电脑上的执行端没在运行。告诉用户这个情况；电脑一回应，进度会出现在 App 的“交给电脑的活”里。`
        if (r?.status === 'failed') { n.markReported(r.id); return n.report(r) } // 这一轮里就说了，不用再转告
        return `${agent} 已经接单（任务号 ${t.id}），正在电脑上做。现在还没有结果——不要猜测或编造结果。告诉用户已经交出去了，一般要几分钟；做完后结果会自动送回这段对话。`
      } catch (e) {
        return `没能交出去：${e?.message ?? e}`
      }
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
