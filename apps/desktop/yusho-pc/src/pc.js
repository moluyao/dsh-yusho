// 鱼Sho 电脑版界面的入口（DSH 前端插件 @local/yusho-pc）。
// 和手机版界面（yusho-ui）拼在同一个作用域里：h、api、I、useStore、MobileFrame、NeedCards 等都直接用手机版的。
// 不接管整页（手机版注册的是 root 插槽）：只往 DSH 网页版自己的外壳里放东西——
//   左栏：品牌（鱼Sho）、全局入口（需要你 / 会话 / 圈子 / Sho 酱 / 工作台）；“任务”就是 DSH 自己的工作区和会话列表；
//   主区：每个入口一个页面（DSH 的 main 插槽）。插件页、设置页、对话页、右栏都是 DSH 自己的。
// 设计稿：spike/pc-demo/v6（11-26 定）。

// 顺序：排在 DSH 的“插件”（0）、“自动化任务”（10）前面——需要你、会话、圈子、Sho 酱、工作台、插件（v6）
const PC_PANELS = [
  { id: 'yusho-inbox', label: '需要你', icon: 'bell', order: -50 },
  { id: 'yusho-chat', label: '会话', icon: 'message-circle', order: -40 },
  { id: 'yusho-circle', label: '圈子', icon: 'users', order: -30 },
  { id: 'yusho-sho', label: 'Sho 酱', icon: 'bot', order: -20 },
  { id: 'yusho-work', label: '工作台', icon: 'list-checks', order: -10 },
  { id: 'yusho-plugins', label: '插件', icon: 'layout-grid', order: -5 }, // 合起来的插件页（v6）；DSH 原来的插件页从这页的“DSH 插件管理”进
]
// Sho 酱的小脸（图标、首页）；由 build.mjs 换成内嵌图片
const PC_SHO_FACE = '__SHO_FACE__'

// 电脑上的说法：手机版界面里讲“这部手机”的句子，在电脑版里换掉（整句对整句，不做拼接；英文由同一本词典翻）
// 只换电脑上看得到、又说错了的；讲“手机上也收到了”这种本来就对的不动
IS_PC = true
// ── 图标统一用 DSH 的（11-29 全页审核）：自己图标集里和 DSH 意思一样的，换成引用 DSH 雪碧图里的 regular 图标（线宽 1、16 格）。
// 改的是雪碧图本身（<symbol id="i-…">），所以所有页面里 I('search') 这类调用一次全换，不用一处处改；图标集里缺的几个也补上
const PC_ICON_ALIAS = { search: 'search-outline', plus: 'plus-outline', settings: 'settings-outline', pencil: 'edit-outline', 'square-pen': 'edit-outline', pin: 'pin-outline', x: 'close-outline', check: 'check-outline',
  'chevron-down': 'chevron-down-outline', 'chevron-left': 'chevron-left-outline', 'chevron-right': 'chevron-right-outline', ellipsis: 'ellipsis-outline', 'refresh-cw': 'refresh-outline', download: 'download-outline', link: 'link-outline',
  users: 'users-outline', 'users-round': 'users-outline', 'user-round': 'user-outline', globe: 'globe-outline', clock: 'clock-outline', eye: 'eye-outline', 'eye-off': 'eye-off-outline', info: 'info-outline', 'list-checks': 'checklist-outline',
  archive: 'archive-outline', sparkles: 'sparkle', 'trash-2': 'trash-outline', 'triangle-alert': 'warning-triangle-outline', 'circle-alert': 'warning-outline', 'shield-check': 'shield-outline', send: 'send-outline', mic: 'microphone-outline', 'app-window': 'panel-left-outline!' }
// DSH 没有、我们也缺的几个（lucide 的画法）
const PC_ICON_EXTRA = { ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>', 'corner-down-right': '<path d="m15 10 5 5-5 5"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/>', 'user-x': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m17 8 5 5"/><path d="m22 8-5 5"/>' }
function pcIconAlias() {
  const sprite = document.querySelector('symbol[id^="i-"]')?.parentNode; if (!sprite) return false
  const NS = 'http://www.w3.org/2000/svg'
  for (const [ours, dsh0] of Object.entries(PC_ICON_ALIAS)) {
    const flip = dsh0.endsWith('!'), dsh = 'dsw-icon-' + dsh0.replace('!', '') + '-regular'
    if (!document.getElementById(dsh)) continue
    let s = document.getElementById('i-' + ours); if (!s) { s = document.createElementNS(NS, 'symbol'); s.id = 'i-' + ours; sprite.appendChild(s) }
    s.setAttribute('viewBox', '0 0 16 16'); s.innerHTML = '<g' + (flip ? ' transform="matrix(-1 0 0 1 16 0)"' : '') + '><use href="#' + dsh + '"/></g>'
  }
  for (const [id, body] of Object.entries(PC_ICON_EXTRA)) if (!document.getElementById('i-' + id)) { const s = document.createElementNS(NS, 'symbol'); s.id = 'i-' + id; s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = body; sprite.appendChild(s) }
  return true
}
// DSH 的雪碧图是它自己的界面挂上去的，晚一点才有：有了再换
{ let n = 0; const t = setInterval(() => { if ((document.getElementById('dsw-icon-search-outline-regular') && pcIconAlias()) || ++n > 60) clearInterval(t) }, 500) }

// 浏览器自己的右键菜单（查看源代码、翻译、截图、另存为…）在鱼Sho 里没用，还会让人觉得“这是个网页”：全局拦掉。
// 输入框和选中的文字上保留（要复制粘贴）；鱼Sho 和 DSH 自己的右键菜单先处理（它们自己 preventDefault），不受影响
document.addEventListener('contextmenu', (e) => {
  if (e.defaultPrevented || PC_HOSTED) return
  if (e.target?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')) return
  if (String(window.getSelection?.() ?? '').trim()) return
  e.preventDefault()
})
// 服务器版：界面上的“这台电脑”说成“这台服务器”（内核 /api/status 的 pcServer 告诉我们是不是服务器版；状态到之前按电脑说）
PC_FIX = (t) => (store.status?.pcServer && (t.includes('这台电脑') || /this computer/i.test(t)) ? t.split('这台电脑').join('这台服务器').replace(/\bthis computer\b/g, 'this server').replace(/\bThis computer\b/g, 'This server') : t)
PC_TEXT = {
  '好友在聊天页右上角能看到“和 TA 的 Agent 聊”。你的 Agent 回答好友时是隔离的：只用人设陪聊、回答一般问题，看不到你的记忆、聊天和文件，不能用任何工具，也不会替你答应事情；每个好友每小时最多问 30 次。单个好友可以在 TA 的资料页里另外设。': '好友和你的聊天窗口里能看到“和 TA 的 Agent 聊”。你的 Agent 回答好友时是隔离的：只用人设陪聊、回答一般问题，看不到你的记忆、聊天和文件，不能用任何工具，也不会替你答应事情；每个好友每小时最多问 30 次。单个好友可以在 TA 的资料里另外设。',
  '发诊断报告时会带上你的鱼Sho号和手机型号。我们可能会针对你的问题单独给你推一个测试版，请留意圈子页左上角铃铛里的“通知”，或者到“设置 › 检查更新”里看。装上后再试一下，有问题接着反馈。': '发诊断报告时会带上你的鱼Sho号和这台电脑的系统版本。我们可能会针对你的问题单独给你推一个测试版，请留意圈子里铃铛图标下的“通知”。装上后再试一下，有问题接着反馈。',
  '不想复制密钥？用 DeepSeek 官方账号登录：会打开 DeepSeek 官网，用手机号和验证码登录、同意授权，回到 App 就好了。手机号和验证码只在 DeepSeek 官网填，鱼Sho 拿不到。': '不想复制密钥？用 DeepSeek 官方账号登录：会打开 DeepSeek 官网，用手机号和验证码登录、同意授权，再回到鱼Sho 就好了。手机号和验证码只在 DeepSeek 官网填，鱼Sho 拿不到。',
  '换语言后 App 会重新打开：界面、助理说话、写日记都会用新的语言。Switching restarts the app.': '换语言后鱼Sho 会重新打开：界面、助理说话、写日记都会用新的语言。Switching restarts YuSho.',
  '会附上 App 的版本号，方便我们查问题。不会附上你的聊天、文件。': '会附上鱼Sho 的版本号，方便我们查问题。不会附上你的聊天、文件。',
  // 设置 › 助理的权限：手机那张权限卡说的是“App”（12-01）
  'App 的设置': '鱼Sho 的设置',
  '助理和工作秘书能看、能管 App 里的哪些东西。每一类先定一个默认，两位可以单独改；不单独改就跟默认走。“可管理”的操作（发消息、改备注、改设置、管群）还要按下面的审批来。助理可以把事交给工作秘书做，但工作秘书没权限的照样做不了。': '助理和工作秘书能看、能管鱼Sho 里的哪些东西。每一类先定一个默认，两位可以单独改；不单独改就跟默认走。“可管理”的操作（发消息、改备注、改设置、管群）还要按“设置 › 审批”来。助理可以把事交给工作秘书做，但工作秘书没权限的照样做不了。',
  '更新于 2026 年 11 月。鱼Sho 的原则：你的数据尽量留在你自己的手机上；要发出去的，只发做这件事必需的那一部分。': '更新于 2026 年 11 月。鱼Sho 的原则：你的数据尽量留在你自己的设备上；要发出去的，只发做这件事必需的那一部分。',
  // 关于页：手机的说法换成电脑的（11-30 设置审计）
  '鱼Sho 是 Agent 时代的聊天 App：你、你的 Agent、你的人，在同一个对话里。个人助理住在手机里，能把活交给你电脑上的 Agent，也能和朋友、群一起用 Agent。': '鱼Sho 是 Agent 时代的聊天软件：你、你的 Agent、你的人，在同一个对话里。电脑版和手机用同一个鱼Sho号：手机派来的活在这台电脑上做，这台电脑也能把活交给别的电脑、和朋友、群一起用 Agent。',
  '你的对话、身份钥匙都存在你自己的手机上；和电脑、朋友之间的消息是端到端加密的，服务器只转发看不懂的密文。': '你的对话、身份钥匙都存在你自己的设备上（这台电脑、你的手机）；设备之间、和朋友之间的消息是端到端加密的，服务器只转发看不懂的密文。',
  '模型：你在“设置 › 模型”里填的那家（密钥只存在手机上）。朗读：在线的微软朗读，连不上时用手机自带的声音。鱼Sho号和中继：yusho.chat。': '模型：你在“设置 › 模型”里填的那家（密钥只存在这台电脑上）。朗读：在线的微软朗读。鱼Sho号和中继：yusho.chat。',
  '记住的以后聊天、派活都会用上；随时能在“助理 → 记忆”里删。': '记住的以后聊天、派活都会用上；随时能在左栏她的页面 › 记忆 里删。',
  '摸摸她的头、戳戳脸、长按抱抱；点一下左下角的投喂按钮或者把它拖到她嘴边就能喂': '摸摸她的头、戳戳脸、长按抱抱；点下面的“喂她”，或者把它拖到她嘴边就能喂',
  '电脑上的 Agent 要权限时': '手机或群里派来的活要权限时',
  "助理说话、打电话、朗读都用这里选的声音。云端声音更像真人，要用你自己的密钥（按字数计费）；连不上时自动退回免费的在线声音，再不行才用手机自带的。": "助理说话、打电话、朗读都用这里选的声音。云端声音更像真人，要用你自己的密钥（按字数计费）；连不上时自动退回免费的在线声音，再不行才用电脑自带的。",
  "离线（手机上）": "离线（只在手机上能用）",
  "MCP 是给 AI 用的“外部工具”标准。很多服务提供网络版地址（https://…/mcp），加上以后助理就能直接用那个服务的工具。手机上只能连网络版；要在电脑上跑程序的那种请装在电脑的 DSH 里。": "MCP 是给 AI 用的“外部工具”标准。在这里加一个服务的网络地址（https://…/mcp），Sho 酱、工作秘书和 DSH 的任务都能用它的工具。要在本机跑程序的那种（npx、uvx 启动的），到“插件”页里加。",
  "发诊断报告时会带上你的鱼Sho号和手机型号。我们可能会针对你的问题单独给你推一个测试版，请留意圈子页左上角铃铛里的“通知”，或者到“设置 › 检查更新”里看。装上后再试一下，有问题接着反馈。": "发诊断报告时会带上你的鱼Sho号和电脑的系统版本。我们可能会针对你的问题单独给你推一个测试版，请留意圈子页右上角铃铛里的“通知”。装上后再试一下，有问题接着反馈。",
  "手机上的助理要做工作目录以外的事时": "助理要做工作目录以外的事时",
  "token 数是模型服务每次返回的实际用量。DeepSeek 的费用按官方价格估算（北京时间工作日 9–12 点、14–18 点是高峰，其余时间半价），中文界面显示人民币，英文显示美元；没算进去的有：DSH 后台起标题、压缩长对话时的调用和联网搜索，所以会比 DeepSeek 后台的账单略少，以账单为准。别家的模型点一下填单价就能算。只统计这部手机上用的。": "token 数是模型服务每次返回的实际用量。DeepSeek 的费用按官方价格估算（北京时间工作日 9–12 点、14–18 点是高峰，其余时间半价），中文界面显示人民币，英文显示美元；没算进去的有：DSH 后台起标题、压缩长对话时的调用和联网搜索，所以会比 DeepSeek 后台的账单略少，以账单为准。别家的模型点一下填单价就能算。只统计这台电脑上用的（其他设备的在各自设备上看）。",
  "改名字和头像（只在你这部手机上）": "改名字和头像（只在这台电脑上）",
  "照样收，只是圈子左上角不再提醒": "照样收，只是圈子页右上角和左栏不再提醒",
  '在你的手机里待着': '在你的电脑上待着',
  '这部手机': '这台电脑',
  '这部手机和电脑': '这台电脑和别的设备',
  '这部手机 · ': '这台电脑 · ',
  '一个服务可以开几个模型。对话顶上点模型名就能换模型、调思考深度，工作秘书和助理可以各用各的。密钥只存在这部手机里。': '一个服务可以开几个模型。对话顶上点模型名就能换模型、调思考深度，工作秘书和助理可以各用各的。密钥只存在这台电脑上。',
  '你的对话、身份钥匙都存在你自己的手机上；和电脑、朋友之间的消息是端到端加密的，服务器只转发看不懂的密文。': '你的对话、身份钥匙都存在你自己的设备上；和手机、朋友之间的消息是端到端加密的，服务器只转发看不懂的密文。',
  '消息只有你和对方看得到，我们的服务器也看不到。身份钥匙在你手机上，设个恢复密码，换手机也找得回来。': '消息只有你和对方看得到，我们的服务器也看不到。身份钥匙在你自己的设备上，设个恢复密码，换电脑也找得回来。',
  '再点一次：删除好友（聊天记录留在手机上）': '再点一次：删除好友（聊天记录留在这台电脑上）',
  '删除（只删这部手机上的）': '删除（只删这台电脑上的）',
  '只在你手机上生效，TA 不会知道。以后想看了，在 设置 › 圈子 里恢复。': '只在这台电脑上生效，TA 不会知道。以后想看了，在 设置 › 圈子 里恢复。',
  '只在这部手机上找，不联网。': '只在这台电脑上找，不联网。',
  '只存在你手机上，对方看不到。': '只存在这台电脑上，对方看不到。',
  '只存在这部手机上，每一轮都会附给助理。': '只存在这台电脑上，每一轮都会附给助理。',
  '小应用存的数据在这部手机上；删掉小应用时它的数据一起删。': '小应用存的数据在这台电脑上；删掉小应用时它的数据一起删。',
  '手机上的助理想做这一步': '助理想做这一步',
  '会用备份里的内容替换这部手机上现在的聊天记录、身份和设置（备份里没有的不动）。恢复完内核会重启一下。': '会用备份里的内容替换这台电脑上现在的聊天记录、身份和设置（备份里没有的不动）。恢复完内核会重启一下。',
  '改名字和头像（只在你这部手机上）': '改名字和头像（只在这台电脑上）',
  '每个工作秘书有自己的名字、头像、模型、做事风格和对话记录。换到用别的模型的秘书时，内核会重启一下（约 10 秒）。名字和头像只在这部手机上。': '每个工作秘书有自己的名字、头像、模型、做事风格和对话记录。换到用别的模型的秘书时，内核会重启一下（约 10 秒）。名字和头像只在这台电脑上。',
  '每天她会把前一天的对话整理成几句话，之后几天聊天时用得上。只存在这部手机上。': '每天她会把前一天的对话整理成几句话，之后几天聊天时用得上。只存在这台电脑上。',
  '聊天记录留在你手机上。': '聊天记录留在这台电脑上。',
  '鱼Sho 在这部手机上一共占用': '鱼Sho 在这台电脑上一共占用',
  '模型：你在“设置 › 模型”里填的那家（密钥只存在手机上）。朗读：在线的微软朗读，连不上时用手机自带的声音。鱼Sho号和中继：yusho.chat。': '模型：你在“设置 › 模型”里填的那家（密钥只存在这台电脑上）。朗读：在线的微软朗读。鱼Sho号和中继：yusho.chat。',
  '手机里跑助理的运行环境（MIT）': '跑助理的运行环境（MIT）',
  '改文件、跑命令都发生在你的电脑上；要紧的操作先在手机上问你。': '改文件、跑命令都发生在你的电脑上；要紧的操作先问你（电脑和手机上都会提醒）。',
  '还没连电脑。先在“设置 › 这部手机和电脑”里接入一台。': '还没连别的电脑。先在“设置 › 这台电脑和别的设备”里接入一台。',
  '点上面的“用别的 App 打开”，交给手机上能打开它的 App。': '点上面的“用别的程序打开”，交给电脑上能打开它的程序。',
}

// “需要你”一共几件：和手机版底栏“会话”上的数字同一个算法，再加好友申请、群里叫你的 Agent、想记住的事
// 停在一步等你的工作流（工作台的接口，不在内核的 net 里）：30 秒问一次，“需要你”的数字和卡片都用它
let pcWfWait = []
const pcWfIsWait = (w) => w.run && (w.run.state === 'wait' || (typeof dkRunState === 'function' && dkRunState({ ...w.run, at: w.run.at ?? w.last }) === 'wait'))
function pcWfPoll() { api('GET', '/api/pc/workflows').then((j) => { const x = (j.items ?? []).filter(pcWfIsWait); if (x.length !== pcWfWait.length || x.some((w, i) => w.id !== pcWfWait[i]?.id)) { pcWfWait = x; setStore({ wfRev: Date.now() }) } }).catch(() => {}) }
setTimeout(pcWfPoll, 4000); setInterval(pcWfPoll, 30_000)
function pcNeedCount(net) {
  if (!net) return 0
  return pcWfWait.length + pcDshList().length + (net.localQs?.length ?? 0) + (net.localAsks?.length ?? 0) + (net.tasks ?? []).filter(liveAsk).length + (net.plans ?? []).filter((p) => p.status === 'proposed').length
    + (net.social?.requests?.length ?? 0) + (net.groupAsks?.length ?? 0) + (net.social?.agentAsks?.length ?? 0) + (net.memoryPending?.length ? 1 : 0) /* 想记住的几件事在需要你里是一张卡 */
}

// ── 需要你：所有设备、所有群里等你的事，一页处理完（v6）
function PcInboxTab({ push }) {
  const { net } = useStore()
  const plans = (net?.plans ?? []).filter((p) => p.status === 'proposed')
  const reqs = net?.social?.requests ?? []
  const n = pcNeedCount(net)
  return h('div', { className: 'page pc-page' }, h(Top, { title: '需要你', wide: true }),
    h('div', { className: 'body pc-body' },
      h('p', { className: 'pc-lead' }, '所有设备、所有群里等你的事都在这里。手机上也会收到，哪边先处理都行。'),
      h(PcDshCards),
      plans.map((p) => h(PlanCard, { key: p.id, p })),
      h(NeedCards),
      reqs.length ? h(Card, { title: '想加你的人' }, reqs.map((r) => h(RequestRow, { key: r.pk, r }))) : null,
      PC_HANDLED.length ? [h('p', { key: 'hh', className: 'sec' }, '刚处理的'), h('div', { key: 'hl', className: 'list pc-handled' }, PC_HANDLED.slice(0, 8).map((x, i) => h('div', { key: i, className: 'row' }, h('span', { className: 'rowic' }, I('check')), h('span', { className: 'rowt' }, h('b', null, x.t), h('small', null, ago(x.at))))))] : null,
      !n ? h(DkCalmEmpty, { title: '没有等你的事了', text: '新的会在这里出现，也会弹桌面通知。' }) : null))
}

// ── 工作台：工作流（定时、长任务；DSH 的自动化任务也算）+ 网站和工具（Agent 做的页面）+ 交出去的活 + 成果（v6）
const PC_WORK_SEGS = [['flow', '工作流'], ['tools', '网站和工具'], ['handed', '交给电脑的活'], ['out', '成果']]
function PcWorkTab({ push }) {
  const [seg, setSeg] = useState('flow')
  return h('div', { className: 'page pc-page' },
    h(Top, { title: '工作台', wide: true, right: seg === 'flow' ? h('button', { className: 'btn pri s pc-topbtn', onClick: () => window.dispatchEvent(new Event('yusho-wf-new')) }, I('plus'), '新工作流') : null }),
    h('div', { className: 'body pc-body pc-wide' },
      h('div', { className: 'seg pc-seg', role: 'group', 'aria-label': '工作台分类' }, PC_WORK_SEGS.map(([id, l]) => h('button', { key: id, 'aria-pressed': seg === id, onClick: () => setSeg(id) }, l))),
      seg === 'flow' ? [h(PcFlows, { key: 'f' }), h(LongTasks, { key: 'lt' })]
      : seg === 'tools' ? h(PcToolsList, { push })
      : seg === 'handed' ? h(PcHandedList, { push })
      : h(OutputsPage, { embed: true, push })))
}
// ── 工作台 · 工作流（v6）：一条 = DSH 的一个定时任务；每次跑开一件新任务，工作秘书按步骤做，每步可以交给不同的人
const PC_WF_WHO = [['self', '这台电脑的 DSH'], ['codex', 'Codex（子 Agent）'], ['claude', 'Claude Code（子 Agent）'], ['me', '你自己']]
const PC_WEEK = ['一', '二', '三', '四', '五', '六', '日']
const pcWfWhoName = (k) => (String(k).startsWith('device:') ? k.slice(7) : PC_WF_WHO.find((x) => x[0] === k)?.[1] ?? k)
function pcWfTrig(t) {
  const EN = UI_LANG === 'en', EN_WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  if (t?.kind === 'daily') return (EN ? 'Daily ' : '每天 ') + (t.time || '09:00')
  if (t?.kind === 'weekly') return EN ? 'Every ' + (t.days ?? [1]).map((d) => EN_WD[d - 1]).join(', ') + ' ' + (t.time || '09:00') : '每周' + (t.days ?? [1]).map((d) => PC_WEEK[d - 1]).join(dkL()) + ' ' + (t.time || '09:00')
  if (t?.kind === 'every') return EN ? 'Every ' + (t.hours || 12) + ' hours' : '每隔 ' + (t.hours || 12) + ' 小时'
  return tr('手动')
}
function PcWhoAv({ k }) {
  if (k === 'me') return h('span', { className: 'pcwf-av me', title: tr('你自己') }, I('user-round'))
  if (String(k).startsWith('device:')) return h('span', { className: 'pcwf-av dev', title: k.slice(7) }, I('laptop'))
  return h('span', { className: 'pcwf-av', title: tr(pcWfWhoName(k)) }, h(AgentAv, { name: k === 'self' ? 'dsh' : k, size: 22 }))
}
let pcWfOpen = null // 别处（任务页的“从哪来”）要工作台一打开就进某条工作流
// 任务页顶上的“从哪来”（v6）：工作流开的任务显示“工作流 · 名字”，点一下回到那条工作流
const PC_ORIGIN = {}
function PcOrigin({ sessionId }) {
  const [o, setO] = useState(PC_ORIGIN[sessionId])
  useEffect(() => { if (sessionId && !(sessionId in PC_ORIGIN)) api('GET', '/api/pc/session/origin?sid=' + encodeURIComponent(sessionId)).then((j) => { PC_ORIGIN[sessionId] = j.origin; setO(j.origin) }).catch(() => {}); else setO(PC_ORIGIN[sessionId]) }, [sessionId])
  if (!o) return null
  if (o.kind === 'phone') return h('span', { className: 'yu-pc-chip from', title: tr('从哪来') }, I('smartphone'), tr('来自手机'))
  if (o.kind === 'secretary') return h('button', { className: 'yu-pc-chip from', title: tr('从哪来'), onClick: () => dkGo('yusho-chat', { kind: 'work' }) }, I('bot'), tr('来自工作秘书'))
  return h('button', { className: 'yu-pc-chip from', title: tr('从哪来'), onClick: () => { pcWfOpen = o.id; pcCtx?.get('layout')?.selectPanel('yusho-work') } }, I(o.via === 'phone' ? 'smartphone' : o.via === 'group' ? 'users-round' : 'list-checks'), tr('工作流') + ' · ' + o.name + (o.via === 'phone' ? tr(' · 从手机叫的') : o.via === 'group' ? tr(' · 群里叫的') : ''))
}
const pcOpenSession = (sid) => { try { (pcCtx?.get('uiWorkspace') ?? pcCtx?.uiWorkspace)?.openSession(sid) } catch (e) { pcToast(e.message, true) } }
function PcFlows() {
  const [items, setItems] = useState(null), [open, setOpen] = useState(() => { const x = pcWfOpen; pcWfOpen = null; return x }), [err, setErr] = useState('')
  const load = () => api('GET', '/api/pc/workflows').then((j) => { setItems(j.items); setErr('') }).catch((e) => { setItems((x) => x ?? []); setErr(e.message) })
  useEffect(() => { load(); const t = setInterval(load, 15_000); const nw = () => setOpen('new'); window.addEventListener('yusho-wf-new', nw); return () => { clearInterval(t); window.removeEventListener('yusho-wf-new', nw) } }, [])
  const run = (w, e) => { e?.stopPropagation(); api('POST', '/api/pc/workflows/run?id=' + w.id, {}).then((j) => { pcToast(tr('开始跑了：') + w.name); load(); if (j.sid) pcOpenSession(j.sid) }).catch((x) => pcToast(x.message, true)) }
  const toggle = (w, on) => api('POST', '/api/pc/workflows/toggle?id=' + w.id, { on }).then(load).catch((x) => pcToast(x.message, true))
  if (open === 'new' || open?.edit) return h(PcFlowEdit, { w: open === 'new' ? null : open.edit, ai: open === 'new' || !!open.ai, onDone: (saved) => { load(); setOpen(saved ? saved.id : open?.edit?.id ?? null) } })
  const cur = open && items?.find((w) => w.id === open)
  if (cur) return h(PcFlowDetail, { w: cur, onBack: () => setOpen(null), onEdit: (ai) => setOpen({ edit: cur, ai }), onRun: () => run(cur), onGone: () => { setOpen(null); load() } })
  return h('div', null,
    h('div', { className: 'pc-note' }, I('info'), h('span', null, '原来的“自动化”也在这里：给工作流设一个时间，它就会自己跑。连续 3 次没做成会暂停，并进“需要你”。')),
    err ? h(Hint, { bad: true }, err) : null,
    items == null ? h(Hint, null, '读取中…') : items.length ? h('div', { className: 'pcwf-list' }, items.map((w) => {
      const bad = w.fails >= 3, manual = w.trig.kind === 'manual', on = w.status === 'active'
      const who = [...new Set(w.steps.map((s) => s.who))]
      return h('div', { key: w.id, className: 'pcwf-r', role: 'button', tabIndex: 0, onClick: () => setOpen(w.id), onKeyDown: (e) => { if (e.key === 'Enter') setOpen(w.id) } },
        h('span', { className: 'pcwf-i' + (bad ? ' bad' : '') }, I(w.trig.kind === 'every' ? 'repeat' : 'list-checks')),
        h('span', { className: 'pcwf-t' }, h('b', null, w.name), h('small', null, w.steps.map((s) => s.n).join(' → '))),
        h('span', { className: 'pcwf-e' }, who.slice(0, 4).map((k) => h(PcWhoAv, { key: k, k }))),
        h('span', { className: 'pcwf-g' }, I(manual ? 'hand' : on ? 'clock' : 'pause'), manual ? tr('手动') : on ? pcWfTrig(w.trig) : tr('已暂停')),
        h('span', { className: 'pcwf-l' + (bad ? ' bad' : '') }, bad ? tr('连续 3 次没做成') : w.last ? ago(w.last) + ' · ' + tr('跑过') : tr('还没跑过')),
        h('button', { className: 'btn sec s', onClick: (e) => run(w, e) }, I('zap'), '跑一次'),
        manual ? h('span', { className: 'pcwf-sp' }) : h('input', { type: 'checkbox', role: 'switch', className: 'pcwf-sw', checked: on, title: tr('按时间自动跑'), onClick: (e) => e.stopPropagation(), onChange: (e) => toggle(w, e.target.checked) }))
    })) : h('div', { className: 'pc-empty' }, h('img', { src: PC_SHO_FACE, alt: '' }), h('b', null, '还没有工作流'), h('small', null, '把反复做的事拆成几步，每步交给谁做，可以到点自己跑。')),
    h('div', { className: 'pcwf-foot' },
      h('button', { className: 'pc-link', onClick: () => pcCtx?.get('layout')?.selectPanel('schedules') }, I('calendar-clock'), h('span', null, h('b', null, '在 DSH 的“自动化任务”里看'), h('small', null, '工作流在 DSH 里就是定时任务，两边是同一份')))))
}
function PcFlowDetail({ w, onBack, onEdit, onRun, onGone }) {
  const [runs, setRuns] = useState(null)
  const load = () => api('GET', '/api/pc/workflows/runs?id=' + w.id).then((j) => setRuns(j.runs)).catch(() => setRuns([]))
  useEffect(() => { load(); const t = setInterval(load, 10_000); return () => clearInterval(t) }, [w.id, w.last])
  const del = async () => { if (!await dkConfirm(tr('删掉这条工作流？跑过的任务还留在左栏“任务”里。'), { danger: true, ok: tr('删掉') })) return; api('DELETE', '/api/pc/workflows?id=' + w.id).then(onGone).catch((x) => pcToast(x.message, true)) }
  const manual = w.trig.kind === 'manual'
  return h('div', { className: 'pcwf-d' },
    h('div', { className: 'pcwf-dh' },
      h('button', { className: 'ib', onClick: onBack, 'aria-label': '回工作台' }, I('chevron-left')),
      h('span', { className: 'pcwf-dt' }, h('b', null, w.name), h('span', { className: 'tag' }, '工作流'), h('small', null, I('clock'), manual ? tr('手动') : w.status === 'active' ? pcWfTrig(w.trig) : tr('已暂停'))),
      h('button', { className: 'btn sec s', onClick: () => onEdit(true) }, I('sparkles'), '让工作秘书改'),
      h('button', { className: 'btn sec s', onClick: () => onEdit(false) }, I('pencil'), '自己改'),
      h('button', { className: 'btn sec s', onClick: del }, I('x'), '删掉'),
      h('button', { className: 'btn pri s', onClick: onRun }, I('zap'), '跑一次')),
    w.fails >= 3 ? h('div', { className: 'pc-note bad' }, I('circle-alert'), h('span', null, tr('连续 3 次没做成，先暂停了：') + (w.lastError || ''))) : null,
    h('div', { className: 'pcwf-cols' },
      h('div', null, h('p', { className: 'sec' }, '步骤'),
        h('ol', { className: 'pcwf-steps' }, w.steps.map((s, i) => h('li', { key: i }, h('span', { className: 'num' }, i + 1), h('span', { className: 'tx' }, h('b', null, s.n), h('small', null, h(PcWhoAv, { k: s.who }), tr(pcWfWhoName(s.who)), s.who === 'me' ? h('span', { className: 'tag need' }, '要你来') : String(s.who).startsWith('device:') ? h('span', { className: 'tag' }, '经中继') : null))))),
        w.note ? h('p', { className: 'pcwf-hint' }, w.note) : null,
        h('p', { className: 'pcwf-hint' }, '每次跑都会在左栏“任务”里开一件新任务，工作秘书按这几步做；要你来的那一步，会在那件任务里问你。')),
      h('div', null, h('p', { className: 'sec' }, '运行记录'),
        runs == null ? h(Hint, null, '读取中…') : runs.length ? h('div', { className: 'pcwf-runs' }, runs.map((r) => h('div', { key: r.sid + r.at, className: 'pcwf-run' },
          h('span', { className: 'k' }, new Date(r.at).toLocaleString(UI_LANG === 'en' ? 'en' : 'zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })),
          h('span', { className: 'tag ' + (r.state === 'done' ? 'ok' : r.state === 'run' ? 'run' : '') }, r.state === 'done' ? '停下了' : r.state === 'run' ? '在做' : '找不到了'),
          h('span', { className: 'v' }, r.text || ''),
          r.state !== 'gone' ? h('button', { className: 'btn sec s', onClick: () => pcOpenSession(r.sid) }, '打开那次任务') : null))) : h(Hint, null, '还没跑过。点“跑一次”试试。'))))
}
function PcFlowEdit({ w, ai, onDone }) {
  const { net } = useStore()
  const [f, setF] = useState(() => w ? JSON.parse(JSON.stringify({ name: w.name, steps: w.steps, trig: { time: '09:00', days: [1], hours: 12, ...w.trig }, note: w.note || '', call: { phone: w.call?.phone !== false, group: !!w.call?.group } })) : { name: '', steps: [{ n: '', who: 'self' }], trig: { kind: 'manual', time: '09:00', days: [1], hours: 12 }, note: '', call: { phone: true, group: false } })
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const set = (p) => setF((x) => ({ ...x, ...p })), setT = (p) => set({ trig: { ...f.trig, ...p } })
  const setS = (i, p) => set({ steps: f.steps.map((s, j) => (j === i ? { ...s, ...p } : s)) })
  const move = (i, d) => { const s = [...f.steps]; const [x] = s.splice(i, 1); s.splice(i + d, 0, x); set({ steps: s }) }
  const devs = [...new Set((net?.members ?? []).map((m) => m.name).filter(Boolean))]
  const [ask, setAsk] = useState(''), [drafting, setDrafting] = useState(false), [drafted, setDrafted] = useState(false), askRef = useRef(null)
  useEffect(() => { if (ai) setTimeout(() => askRef.current?.focus(), 50) }, [])
  const draft = () => { if (!ask.trim() || drafting) return; setDrafting(true); setErr(''); api('POST', '/api/pc/workflows/draft', { id: w?.id, ask }).then((j) => { setF((x) => ({ call: x.call, trig: { time: '09:00', days: [1], hours: 12, ...j.draft.trig }, name: j.draft.name, steps: j.draft.steps, note: j.draft.note || '' })); setDrafted(true); setAsk('') }).catch((e) => setErr(e.message)).finally(() => setDrafting(false)) }
  const save = () => { setBusy(true); setErr(''); api('POST', '/api/pc/workflows', { id: w?.id, ...f }).then((j) => onDone(j.item)).catch((e) => { setErr(e.message); setBusy(false) }) }
  return h('div', { className: 'pcwf-d pcwf-ed' },
    h('div', { className: 'pcwf-dh' }, h('button', { className: 'ib', onClick: () => onDone(null), 'aria-label': '不改了' }, I('chevron-left')), h('span', { className: 'pcwf-dt' }, h('b', null, w ? '改工作流' : '新工作流'))),
    h('div', { className: 'pcwf-ask' }, I('sparkles'),
      h('input', { ref: askRef, value: ask, maxLength: 600, disabled: drafting, placeholder: tr(w ? '说一句要怎么改，比如：最后加一步发到手机' : '说一句要做什么，比如：每周五 18 点读本周的任务写周报，我看过再发'), onChange: (e) => setAsk(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter' && !e.isComposing) draft() }, 'aria-label': tr('让工作秘书改') }),
      h('button', { className: 'btn pri s', disabled: drafting || !ask.trim(), onClick: draft }, drafting ? '整理中…' : w ? '让工作秘书改' : '帮我搭')),
    drafted ? h('div', { className: 'pc-note' }, I('info'), h('span', null, 'Sho 改好了，下面看一眼，没问题再保存。')) : null,
    h('label', { className: 'pcwf-f' }, h('span', null, '名字'), h('input', { value: f.name, maxLength: 60, placeholder: tr('比如：每周写周报'), onChange: (e) => set({ name: e.target.value }) })),
    h('div', { className: 'pcwf-f' }, h('span', null, '步骤'),
      h('div', { className: 'pcwf-es' }, f.steps.map((s, i) => h('div', { key: i, className: 'pcwf-er' },
        h('span', { className: 'num' }, i + 1),
        h('input', { value: s.n, maxLength: 80, placeholder: tr('这一步做什么'), onChange: (e) => setS(i, { n: e.target.value }) }),
        h('select', { value: s.who, onChange: (e) => setS(i, { who: e.target.value }), 'aria-label': tr('谁来做') },
          PC_WF_WHO.map(([k, n]) => h('option', { key: k, value: k }, tr(n))),
          devs.map((d) => h('option', { key: d, value: 'device:' + d }, d + tr('（经中继）')))),
        h('button', { className: 'ib', disabled: i === 0, onClick: () => move(i, -1), 'aria-label': tr('往前挪') }, I('arrow-up')),
        h('button', { className: 'ib', disabled: f.steps.length < 2, onClick: () => set({ steps: f.steps.filter((_, j) => j !== i) }), 'aria-label': tr('删掉这一步') }, I('x')))),
        f.steps.length < 20 ? h('button', { className: 'btn sec s', onClick: () => set({ steps: [...f.steps, { n: '', who: 'self' }] }) }, I('plus'), '加一步') : null)),
    h('div', { className: 'pcwf-f' }, h('span', null, '什么时候跑'),
      h('div', { className: 'pcwf-trig' },
        h('select', { value: f.trig.kind, onChange: (e) => setT({ kind: e.target.value }), 'aria-label': tr('什么时候跑') }, [['manual', '只在点“跑一次”时'], ['daily', '每天'], ['weekly', '每周'], ['every', '每隔几小时']].map(([k, n]) => h('option', { key: k, value: k }, tr(n)))),
        f.trig.kind === 'weekly' ? h('span', { className: 'pcwf-days' }, PC_WEEK.map((d, i) => { const on = (f.trig.days ?? []).includes(i + 1); return h('button', { key: d, className: 'chip' + (on ? ' on' : ''), 'aria-pressed': on, onClick: () => setT({ days: on ? f.trig.days.filter((x) => x !== i + 1) : [...(f.trig.days ?? []), i + 1].sort() }) }, tr(d)) })) : null,
        f.trig.kind === 'daily' || f.trig.kind === 'weekly' ? h('input', { type: 'time', value: f.trig.time || '09:00', onChange: (e) => setT({ time: e.target.value }) }) : null,
        f.trig.kind === 'every' ? h('span', { className: 'pcwf-every' }, h('input', { type: 'number', min: 1, max: 720, value: f.trig.hours || 12, onChange: (e) => setT({ hours: Number(e.target.value) }) }), h('span', null, '小时')) : null)),
    // 除了按时间，还能叫它跑（v6“什么时候跑：时间、从手机叫、在群里叫”）：对这台电脑的 DSH 说“跑工作流 名字”
    h('div', { className: 'pcwf-f' }, h('span', null, '还能这样叫它跑'),
      h('label', { className: 'pcwf-call' }, h('input', { type: 'checkbox', checked: f.call?.phone !== false, onChange: (e) => set({ call: { ...f.call, phone: e.target.checked } }) }), h('span', null, h('b', null, '从手机叫'), h('small', null, UI_LANG === 'en' ? 'In the phone app, tell this computer’s DSH “run workflow ' + (f.name || 'name') + '”' : '在手机上和这台电脑的 DSH 说“跑工作流 ' + (f.name || '名字') + '”'))),
      h('label', { className: 'pcwf-call' }, h('input', { type: 'checkbox', checked: !!f.call?.group, onChange: (e) => set({ call: { ...f.call, group: e.target.checked } }) }), h('span', null, h('b', null, '在群里叫'), h('small', null, '群里 @ 这台电脑的 DSH 说“跑工作流 …”；谁能叫照群里的设置，公开的群只有你能叫')))),
    h('label', { className: 'pcwf-f' }, h('span', null, '补充说明（可不填）'), h('textarea', { rows: 3, value: f.note, maxLength: 600, placeholder: tr('比如：产出放在“周报”文件夹，做完发到手机'), onChange: (e) => set({ note: e.target.value }) })),
    err ? h(Hint, { bad: true }, err) : null,
    h('div', { className: 'pcwf-foot' }, h('button', { className: 'btn pri s', disabled: busy, onClick: save }, busy ? '保存中…' : '保存'), h('button', { className: 'btn sec s', onClick: () => onDone(null) }, '不改了')))
}

// ── DSH 任务（左栏“任务”）里等你的事：审批直接在这里批，提问点过去在那件任务里答
const pcDshList = () => store.pcDsh ?? []
const pcDshText = (x) => {
  if (x.kind === 'approval') { const d = x.displayReason; return (d && (d[UI_LANG === 'en' ? 'en' : 'zh-CN'] || d.zh || d['zh-Hans'] || d.en)) || x.reason || x.toolName || '' }
  const q = x.questions?.[0]; return (q?.question || q?.header || '') + (x.questions?.length > 1 ? tr('（共 ') + x.questions.length + tr(' 个问题）') : '')
}
function PcDshCards() {
  const { pcDsh } = useStore()
  const [busy, setBusy] = useState('')
  if (!pcDsh?.length) return null
  const ans = (x, o) => { setBusy(x.key); x.answer(o).catch((e) => pcToast(e.message, true)).finally(() => setBusy('')) }
  return h(Card, { need: true, title: '任务里等你的' }, pcDsh.map((x) => h('div', { key: x.key, className: 'pc-dsh' },
    h('span', { className: 'pc-dsh-ic' }, I(x.kind === 'approval' ? 'shield-check' : 'message-circle')),
    h('span', { className: 'pc-dsh-t' }, h('small', null, x.kind === 'approval' ? '要你批' : '在问你'), h('span', null, pcDshText(x))),
    h('span', { className: 'pc-dsh-a' },
      x.kind === 'approval' ? [
        h('button', { key: 'y', className: 'btn pri s', disabled: busy === x.key || !x.answerable, onClick: () => ans(x, 'allowed-once') }, '允许这一次'),
        h('button', { key: 'n', className: 'btn sec s', disabled: busy === x.key || !x.answerable, onClick: () => ans(x, 'rejected') }, '拒绝')] : null,
      h('button', { className: 'btn ' + (x.kind === 'approval' ? 'sec' : 'pri') + ' s', onClick: () => pcOpenSession(x.sessionId) }, x.kind === 'approval' ? '看那件任务' : '去回答')))))
}

// ── 皮肤（v6：设置 › 外观）：选一个主色，整个窗口都换——鱼Sho 自己的页面换 --brand 一组变量（pc.css），
// DSH 的部分用 DSH 自己的主题接口 overrideTokens 换主色和按钮。“墨”就是 DSH 原来的黑白，不改 DSH。深浅跟 DSH 的设置走
const PC_SKIN_K = 'yu-pc-accent'
const PC_SKINS = [['sea', '海面', '#3A58EE', '鱼Sho 的蓝'], ['ink', '墨', '#1F2328', '和 DSH 原来一样的黑白'], ['sakura', '樱', '#D9577A', '柔和的樱花粉'], ['mint', '薄荷', '#0E7C86', '安静的青绿']]
// DSH 的主色：[浅色主色, 深色主色, 浅色按下, 深色按下, 浅色文字, 深色文字]
const PC_DSH_TOK = {
  sea: ['#3A58EE', '#6F86F2', '#2C45C8', '#879BFF', '#3A58EE', '#879BFF'],
  sakura: ['#D9577A', '#E0688A', '#B83A5E', '#F28AA6', '#C13F63', '#F28AA6'],
  mint: ['#0E7C86', '#2FA5AE', '#0A6169', '#4CC3CC', '#0E7C86', '#4CC3CC'],
}
let pcTheme = null, pcThemeOff = null
const pcSkin = () => (PC_SKINS.some(([k]) => k === localStorage.getItem(PC_SKIN_K)) ? localStorage.getItem(PC_SKIN_K) : 'sea')
function pcApplySkin() {
  const k = pcSkin()
  document.documentElement.dataset.yuAccent = k
  pcThemeOff?.(); pcThemeOff = null
  const t = PC_DSH_TOK[k]
  if (!t || !pcTheme) return
  const m = (a, b) => ({ light: a, dark: b })
  // 由主色算浅色底、深色字（DSH 默认这些都是蓝的：链接、自己发的消息气泡、左栏选中项、轨迹页的强调色……不一起换，换了皮肤任务页里还是一片蓝）
  const mix = (hex, base, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k + parseInt(base.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('')
  const full = {
    '--dsw-alias-brand-primary': m(t[0], t[1]), '--dsw-alias-button-primary-fill': m(t[0], t[1]), '--dsw-alias-button-primary-hover': m(t[2], t[3]), '--dsw-alias-brand-text': m(t[4], t[5]),
    '--dsw-alias-link': m(t[4], t[5]),
    '--dsw-specific-bubble': m(mix(t[0], '#ffffff', 0.1), mix(t[1], '#1c1d22', 0.22)), // 任务页里自己发的消息气泡
    '--dsw-alias-button-info-fill': m(t[0], t[1]), '--dsw-alias-button-info-hover': m(t[2], t[3]), // 输入框的发送按钮
    '--dsw-specific-bubble-highlight': m(mix(t[0], '#ffffff', 0.2), mix(t[1], '#1c1d22', 0.32)),
    '--dsw-specific-sidebar-nav-item-active-accent': m(mix(t[0], '#ffffff', 0.12), mix(t[1], '#1c1d22', 0.22)),
    '--dsw-alias-trajectory-accent': m(t[0], t[1]),
    '--dsw-alias-label-primary-bluish': m(mix(t[0], '#000000', 0.55), mix(t[1], '#ffffff', 0.7)),
    '--dsw-alias-interactive-bg-hover-accent': m(t[0] + '22', t[1] + '2e'),
    // 12-01 用户：换皮肤只变了“新任务”按钮。整个窗口一起带上主色：左栏底色、左栏选中项、按下 / 选中的底、选中的边、多选底、焦点框
    '--dsw-specific-sidebar-fill': m(mix(t[0], '#f9fafb', 0.05), mix(t[1], '#1b1b1c', 0.07)),
    '--dsw-specific-sidebar-nav-item-active': m(mix(t[0], '#ffffff', 0.14), mix(t[1], '#1b1b1c', 0.26)),
    '--dsw-alias-interactive-bg-active': m(t[0] + '1f', t[1] + '33'),
    '--dsw-alias-border-selected': m(mix(t[0], '#ffffff', 0.55), mix(t[1], '#1b1b1c', 0.6)),
    '--dsw-alias-bg-multi-select': m(mix(t[0], '#ffffff', 0.08), mix(t[1], '#1b1b1c', 0.18)),
    '--dsw-specific-selector': m(mix(t[0], '#ffffff', 0.08), mix(t[1], '#1b1b1c', 0.18)),
    '--dsw-focus-ring-color': m(t[0], t[1]),
  }
  // DSH 只认它登记过的变量名；万一哪个改了名，退回只换主色（按钮的底默认就跟着主色）
  try { pcThemeOff = pcTheme.overrideTokens('yusho-pc-skin', full) } catch {
    const ok = {}; for (const [k, v] of Object.entries(full)) { try { pcTheme.overrideTokens('yusho-pc-skin-probe', { [k]: v })?.(); ok[k] = v } catch {} }
    try { pcThemeOff = pcTheme.overrideTokens('yusho-pc-skin', ok) } catch (e) { console.warn('[鱼Sho] DSH 的主色没换成：', e?.message) }
  }
}
const PC_THEMES = [['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']]
function PcLookPage({ pop }) {
  const [sk, setSk] = useState(pcSkin()), [th, setTh] = useState(() => pcTheme?.getTheme?.().preference ?? 'system')
  const pick = (k) => { localStorage.setItem(PC_SKIN_K, k); setSk(k); pcApplySkin() }
  const pickTh = (k) => { try { pcTheme?.setTheme(k); setTh(k) } catch (e) { pcToast(e.message, true) } }
  return h('div', { className: 'page' }, h(Top, { title: '外观', onBack: pop }),
    h('div', { className: 'body pc-look' },
      h('p', { className: 'sec' }, '皮肤'),
      h('div', { className: 'pc-skins', role: 'radiogroup', 'aria-label': tr('皮肤') }, PC_SKINS.map(([k, n, c, d]) => h('button', { key: k, className: 'pc-skin' + (sk === k ? ' on' : ''), role: 'radio', 'aria-checked': sk === k, style: { '--sk': c }, onClick: () => pick(k) },
        h('span', { className: 'pc-skin-mock', 'aria-hidden': true }, h('i', { className: 'nb' }), h('i', { className: 'l1' }), h('i', { className: 'l2' }), h('i', { className: 'me' })),
        h('b', null, n), h('small', null, d)))),
      h('p', { className: 'pcwf-hint' }, '换的是整个窗口的主色：按钮、选中、自己发的消息，DSH 的任务页也跟着换。'),
      // 深浅色：找外观的人第一个想到的就是它（11-30 审计）。和 DSH 设置里的是同一个开关，在哪边改都一样
      h('p', { className: 'sec' }, '深浅'),
      h('div', { className: 'dk-seg pc-themeseg', role: 'radiogroup', 'aria-label': tr('深浅') }, PC_THEMES.map(([k, l]) => h('button', { key: k, role: 'radio', 'aria-checked': th === k, className: th === k ? 'on' : '', onClick: () => pickTh(k) }, l))),
      h('p', { className: 'pcwf-hint' }, '和 DSH 设置里的“外观”是同一个开关。字体、字号在 ', h('button', { className: 'link', onClick: () => dkGo('yusho-account', { set: 'dsh' }) }, 'DSH 的设置'), ' 里调。')))
}
// 工作台 · 网站和工具（v6 的卡片网格）：Agent 做的页面（小应用）。每张：缩略图（图标 + 它自己的颜色）、名字、说明、只在本机还是发布了；最后一张“做一个新的”
// 小应用自己的颜色（和手机上的图标同一套）
const PC_TONE = { blue: '#3A58EE', coral: '#E0553D', green: '#1F9563', teal: '#1A88A0', amber: '#C27E0E', violet: '#7550DC', pink: '#E0457F', indigo: '#5440E0', red: '#D93A2F' }
const PC_TOOL_TINTS = ['#3A58EE', '#0E7C86', '#D9577A', '#B7791F', '#7A5FD6', '#2F855A']
const pcTint = (id) => PC_TOOL_TINTS[[...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % PC_TOOL_TINTS.length]
function PcToolsList({ push }) {
  const [apps, setApps] = useState(null)
  useEffect(() => { api('GET', '/api/apps').then((j) => setApps(j.apps)).catch(() => setApps([])) }, [])
  const make = () => { DRAFT['a:work'] = tr('帮我做一个页面：'); push({ kind: 'assistant', lane: 'work' }) }
  return h('div', null,
    h('div', { className: 'pc-note' }, I('info'), h('span', null, 'Agent 给你做的页面都在这里，现在只在这台电脑上能用。说一句想要什么，工作秘书写好放进来。')),
    apps == null ? h(Hint, null, '读取中…') : h('div', { className: 'pc-tgrid' },
      apps.map((a) => h('button', { key: a.id, className: 'pc-tcard', style: { '--tc': PC_TONE[a.tone] ?? pcTint(a.id) }, onClick: () => push({ kind: 'app', id: a.id }) },
        h('span', { className: 'pc-tthumb', 'aria-hidden': true }, h(AppIc, { a, cls: 'appic pc-toolic' })),
        h('span', { className: 'pc-tmeta' }, h('b', null, a.title), h('span', { className: 'tag' }, '页面')),
        h('small', null, a.description || a.desc || ''),
        h('span', { className: 'pc-tfoot' }, h('span', { className: 'tag' }, I('laptop'), '只在本机'), h('span', { className: 'sp' }), a.enabled ? null : h('span', null, '没启用'), a.updatedAt ? h('span', null, ago(a.updatedAt) + ' · ' + tr('更新')) : null))),
      h('button', { className: 'pc-tcard pc-tnew', onClick: make }, I('plus'), h('b', null, '做一个新的'), h('small', null, '说一句想要什么，Agent 写好放这里'))),
    apps?.length ? h('button', { className: 'btn sec s', style: { marginTop: 14 }, onClick: () => push({ kind: 'apps' }) }, '管理：启用、权限、删除') : null)
}
function PcHandedList({ push }) {
  const { net } = useStore()
  const when = (t) => t.endAt ?? t.updated ?? t.at ?? 0
  const all = (net?.tasks ?? []).filter((t) => !t.archived).sort((a, b) => when(b) - when(a))
  return h('div', null,
    h('p', { className: 'pc-lead' }, '交给别的电脑、好友的 Agent 的活。这台电脑上 DSH 自己做的，在左栏“工作区”里。'),
    all.length ? h('div', { className: 'list' }, all.map((t) => h(TaskRow, { key: t.id, t, push, onLong: () => {} }))) : h(Card, null, h(Hint, null, '还没有交给别的电脑的活。')))
}

// 主区页面外面套一层：DSH 的主区是一整块，我们的页面用手机版的宽屏三栏（列表 + 详情）
const pcWrap = (child, full) => h('div', { className: 'yu-pc' + (full ? ' full' : '') }, child)
const pcGate = (view) => function PcGated(props) { const { net } = useStore(); return (net?.pcLogin && !net.pcLogin.loggedIn) || localStorage.getItem('yu-show-login') === '1' ? pcWrap(h(PcLoginPage)) : view(props) } // yu-show-login：开发时预览登录页 // props：DSH 插槽给的（renderFactorySlot 等），设置页要用
const pcSoftGate = (view) => view // 不拦；没登录的提示在顶栏（不挤页面）
const PC_VIEWS0 = {
  'yusho-inbox': () => h(DkInbox),
  'yusho-chat': () => h(DkChats),
  'yusho-circle': () => h(DkCircle),
  // Sho 酱：左边她的形象和惦记的事，右边一打开就是和她的聊天（v6）
  'yusho-sho': () => h(DkSho),
  'yusho-work': () => h(DkWork),
  'yusho-plugins': () => h(DkPlugins),
}

const PC_NEED_ID = new Set(['yusho-chat', 'yusho-circle']) // 好友、群、消息都挂在鱼Sho号上：没登录就是空的，直接给扫码页
const PC_VIEWS = Object.fromEntries(Object.entries(PC_VIEWS0).map(([k, v]) => [k, PC_NEED_ID.has(k) ? pcGate(v) : pcSoftGate(v)]))
function pcPanelIcon(name) { return function YushoPanelIcon() { return h('span', { className: 'yu-pc-ic' }, I(name)) } }
// 左栏行尾的数字：需要你（橙色）、会话里的未读
function pcTrailing(id) {
  return function YushoPanelTrailing({ wide }) {
    const { net } = useStore()
    const n = id === 'yusho-inbox' ? pcNeedCount(net) : id === 'yusho-chat' ? (net?.social?.friends ?? []).reduce((s, f) => s + (f.muted ? 0 : f.unread || 0), 0) + (net?.social?.groups ?? []).reduce((s, g) => s + (g.muted ? 0 : g.unread || 0), 0) : id === 'yusho-circle' && localStorage.getItem('yu-notice-quiet') !== '1' ? (net?.social?.noticesUnread ?? 0) + (net?.social?.requests?.length ?? 0) : 0
    if (!n) return null
    return wide ? h('span', { className: 'yu-pc-n' + (id === 'yusho-inbox' ? ' need' : '') }, n > 99 ? '99+' : n) : h('span', { className: 'yu-pc-dot' })
  }
}
function PcBrandMark({ size }) { return h('img', { src: PC_SHO_FACE, width: size, height: size, alt: '', className: 'yu-pc-mark' }) }
function PcBrandName() { return h('span', { className: 'yu-pc-brand' }, '鱼Sho') }
function PcHeroMark() {
  const comp = useCompanion(), al = store.net?.aliases?.life
  const u = al?.avatar ? blobUrl('/api/alias-avatar?key=life', al.avatar) : customAvatar(comp?.hasAvatar) ?? shoImg('avatar')
  return h('img', { src: u, alt: '', className: 'yu-pc-hero', title: al?.name || comp?.persona?.name || 'Sho 酱' })
}
// DSH 画的菜单里的说法：整段文字完全一样才换，不动用户内容
// 12-01：选“让工作秘书判断”时 DSH 弹的确认框（@deepseek-ai/dsh-client-ui-permission-presets 的 accessZh / accessEn：auto.confirm.*、auto.description）
// 也换成工作秘书的口气。原文在 DSH 0.2.3 里逐字核对过；DSH 改了原文就对不上、照旧显示 DSH 的说法，不会显示错
const PC_DSH_TEXT = {
  '自动审查': '让工作秘书判断', 'Auto review': 'Let the secretary decide',
  '确认启用自动审查（实验）？': '让工作秘书帮你把关',
  '自动审查不使用沙箱。每次原生工具调用和 PTC 内层调用前，都会由与当前 agent 相同的模型进行审查；审查拒绝的调用由你批准或拒绝。此功能仍属实验性，可能误放行或误拒绝，并会消耗额外 token。': '开了以后，工作秘书在每次动手前先看一眼：普通操作直接做，有风险的才停下来问你。它不在沙箱里跑，判断用的是这个任务的模型。你纠正过它的判断，它会记下来，下次照着做。',
  '我已了解这些风险，并愿意继续': '知道了：它不在沙箱里跑',
  '启用自动审查': '就这样',
  '无沙箱运行；每次原生工具调用和 PTC 内层调用前由同一模型进行实验性审查。': '每次要动手前，工作秘书先看一遍：普通的直接做，有风险、不可逆的才停下问你。用的是这件任务的模型',
  'Enable Auto review (experimental)?': 'Let the secretary watch over this task',
  'Auto review runs without a sandbox. Before every native tool call and PTC inner call, the same model as the current agent reviews whether to allow it; you approve or reject each call it denies. This feature is experimental, can falsely allow or deny actions, and uses additional tokens.': 'Once on, the secretary takes a look before every action: routine steps go ahead, risky ones stop and ask you. It runs outside the sandbox and judges with this task’s model. When you correct a call, it remembers and follows that next time.',
  'I understand these risks and want to continue': 'Got it: it runs outside the sandbox',
  'Enable Auto review': 'Sounds good',
  'Run without a sandbox after an experimental same-model review of every native tool call and PTC inner call.': 'Before every action the secretary takes a look: routine steps go ahead, risky or irreversible ones stop and ask you. Uses this task’s model',
}
// 长句再按开头认一遍：DSH 以后改个标点、加半句，确认框照样是工作秘书的口气
const PC_DSH_HEAD = [['确认启用自动审查', '确认启用自动审查（实验）？'], ['自动审查不使用沙箱', '自动审查不使用沙箱。每次原生工具调用和 PTC 内层调用前，都会由与当前 agent 相同的模型进行审查；审查拒绝的调用由你批准或拒绝。此功能仍属实验性，可能误放行或误拒绝，并会消耗额外 token。'],
  ['Enable Auto review', 'Enable Auto review (experimental)?'], ['Auto review runs without a sandbox', 'Auto review runs without a sandbox. Before every native tool call and PTC inner call, the same model as the current agent reviews whether to allow it; you approve or reject each call it denies. This feature is experimental, can falsely allow or deny actions, and uses additional tokens.']]
let PC_DSH_LANGS_OFF = null
const pcDshSay = (t) => PC_DSH_TEXT[t] ?? (t.length > 12 ? PC_DSH_TEXT[PC_DSH_HEAD.find(([a]) => t.startsWith(a))?.[1]] : undefined)
function pcDshRelabel(root) {
  if (!PC_DSH_LANGS_OFF) PC_DSH_LANGS_OFF = new Set(['日本語', 'Español', 'Français', 'Deutsch', 'Русский', 'Português'])
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.nodeValue.trim(), r = pcDshSay(t); if (r) n.nodeValue = n.nodeValue.replace(t, r) }
  // 确认框的读屏名（aria-label = 原标题）一起换
  for (const d of [root, ...(root.querySelectorAll?.('[role="dialog"][aria-label]') ?? [])]) { const a = d.matches?.('[role="dialog"][aria-label]') && pcDshSay(d.getAttribute('aria-label').trim()); if (a) d.setAttribute('aria-label', a) }
  // 模式菜单里的“工作秘书”预设藏掉：用输入框上面的“工作秘书”开关（预设留着给工作流到点自动跑用，run.mjs 生成，名字固定“工作秘书”）。
  // DSH 的预设没有“不在菜单里显示”的开关（dsh-agent-preset 的配置只有 id / name / description / order / plugins），只能在这里藏。
  // 认法：一项的名字正好是“工作秘书”（DSH 把名字放在单独的一格里），或者整项以“工作秘书”开头、带着 run.mjs 写的说明（新旧两版说明都认）
  for (const it of root.querySelectorAll?.('[role="menuitemradio"], [role="menuitem"], [role="option"]') ?? []) {
    const name = it.querySelector('[class*="itemName"]')?.textContent.trim(), all = it.textContent.trim()
    // 12-02 用户：鱼Sho 只有中文、英文两种；DSH 语言菜单里另外六种（日、西、法、德、俄、葡）在电脑版里藏掉（DSH 的语言包没有“去掉”的接口）
    if (PC_DSH_LANGS_OFF.has(all)) { it.style.display = 'none'; continue }
    if (/^(让工作秘书判断|Let the secretary decide)/.test(all) && window.__yuPcSecOn === false) { (it.closest('[class*="itemWrap"]') ?? it).style.display = 'none'; continue }
    if (name === '工作秘书' || (/^工作秘书/.test(all) && /工作流到点自动跑|叫进任务里帮忙|输入框上面的“工作秘书”开关/.test(all))) (it.closest('[class*="itemWrap"]') ?? it).style.display = 'none'
  }
}
// DSH 的浮层（菜单、确认框、提示）挂在 body 上；确认框外面还套一层 role="presentation"，所以往里找一层
const PC_DSH_LAYER = '[role="menu"], [role="listbox"], [role="dialog"], [role="tooltip"], [data-radix-popper-content-wrapper]'
if (!PC_HOSTED) new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches?.(PC_DSH_LAYER) || n.querySelector?.(PC_DSH_LAYER))) pcDshRelabel(n) }).observe(document.body, { childList: true, subtree: true })

// ── 顶栏（v6 的 caption）：左边小 IP 头像 + 鱼Sho，中间搜索（= Ctrl K），右边几台设备在不在线；在电脑版外壳里再加最小化 / 最大化 / 关闭。
// 用 DSH 自己的“Windows 标题栏”模式让出顶上 40px（html[data-windows-titlebar]，DSH 的布局、左栏开关、圆角都按它排），不自己挪 DSH 的版面
const PC_CAP_H = 40
if (!PC_HOSTED) { document.documentElement.setAttribute('data-windows-titlebar', ''); document.documentElement.style.setProperty('--dsh-windows-titlebar-height', PC_CAP_H + 'px') }
function PcCaption() {
  const { net } = useStore(), conn = useDkConn()
  const sh = usePcShell()
  // 登录好了说一声；第一次打开还没登录：直接去扫码页（只这一次，以后从顶栏的“扫码登录”进）
  useEffect(() => { pcAfterLogin() }, [])
  useEffect(() => { if (net?.pcLogin && !net.pcLogin.loggedIn && !localStorage.getItem('yu-pc-welcomed')) { localStorage.setItem('yu-pc-welcomed', '1'); dkGo('yusho-chat') } }, [!!net?.pcLogin])
  const others = dkLiveOthers(net)
  const on = (m) => Date.now() - (m.lastSeen ?? 0) < 600_000
  const dev = (key, icon, name, ok, tip) => h('span', { key, className: 'pc-cap-dev' + (ok ? ' on' : ''), title: name + ' · ' + tr(tip) }, h('i'), I(icon))
  // 窗口按钮的图标照 Windows 的样子画（细线、10px），不用通用图标
  const WIN_IC = { min: 'M1 5.5h9', max: 'M1.5 1.5h8v8h-8z', restore: 'M3 3h6.5v6.5H3zM3 3V1.5h6.5V8H9', close: 'M1.5 1.5l8 8M9.5 1.5l-8 8' }
  const win = (op, ic, tip) => h('button', { key: op, className: 'pc-cap-wb' + (op === 'close' ? ' x' : ''), title: tr(tip), 'aria-label': tr(tip), onClick: () => pcShellSend({ type: 'win', op }) }, h('svg', { viewBox: '0 0 11 11', width: 11, height: 11, 'aria-hidden': true }, h('path', { d: WIN_IC[ic], fill: 'none', stroke: 'currentColor', strokeWidth: 1 })))
  return h('div', { className: 'pc-cap', role: 'banner' },
    h('span', { className: 'pc-cap-brand' }, h('img', { src: PC_SHO_FACE, alt: '' }), h('span', null, '鱼Sho')),
    h('button', { className: 'pc-cap-search', onClick: () => dkPalette('') }, I('search'), h('span', null, '搜任务、好友、群、文件，或者直接说要做什么'), h('span', { className: 'pc-cap-keys' }, h('kbd', null, 'Ctrl'), h('kbd', null, 'K'))),
    h('span', { className: 'pc-cap-sp' }),
    net?.pcLogin && !net.pcLogin.loggedIn ? h('button', { className: 'pc-cap-login', title: tr('好友、群和手机派来的活要扫码登录后才有；其他功能照常能用'), onClick: () => dkGo('yusho-chat') }, I('smartphone'), tr('还没登录 · 扫码登录')) : null,
    h('button', { className: 'pc-cap-devs', title: tr('设备：点开看账号与设备'), onClick: () => dkGo('yusho-account', { set: 'account' }) },
      dev('me', 'laptop', tr(store.status?.pcServer ? '这台服务器' : '这台电脑'), !!conn?.online, conn?.online ? '接单中' : conn?.why ?? '没开接单'),
      dev('phone', 'smartphone', tr('我的手机'), !!net?.online, net?.online ? '连着中继，手机收得到' : '连不上中继'),
      ...others.map((m) => dev(m.pk, 'monitor', dkPcName(m), on(m), on(m) ? '在线' : m.lastSeen ? '最近在线 ' + ago(m.lastSeen) : '不在线'))),
    sh?.frameless ? [win('min', 'min', '最小化'), win('max', sh.maximized ? 'restore' : 'max', sh.maximized ? '还原' : '最大化'), win('close', 'close', '关掉窗口：鱼Sho 留在托盘，手机派来的活照样做')] : null)
}

// 左栏最下面：这台电脑连没连上、手机在不在线
function PcFooterStatus({ wide }) {
  const { net } = useStore()
  const on = !!net?.online, inn = !!net?.pcLogin?.loggedIn
  const needKey = pcNeedTitles(net).join(' | ')
  useEffect(() => { if (inn) pcNotify(net) }, [needKey, inn]) // 网络数据是原地更新的，按“要你做的事”列表变没变来触发
  useEffect(() => { if (!PC_SHELL && 'Notification' in window && Notification.permission === 'default') { const ask = () => { Notification.requestPermission().catch(() => {}); removeEventListener('click', ask) }; addEventListener('click', ask, { once: true }) } }, [])
  const pr = net?.social?.me?.presence ?? { mode: 'online' }
  const comp = useCompanion(); if (comp?.persona?.name) pcShoName = tr(comp.persona.name) // 左栏显示助理现在的名字
  useEffect(() => { pcRelabelSho() }, [comp?.persona?.name])
  usePcShellFeed(net)
  const label = !inn ? '还没登录' : !on ? '离线' : pr.mode === 'busy' ? (pr.text ? '忙碌：' + pr.text : '忙碌') : pr.mode === 'invisible' ? '隐身' : '在线'
  return h('span', { className: 'yu-pc-foots' },
    h('button', { className: 'yu-pc-foot', onClick: () => pcCtx?.get('layout')?.selectPanel('yusho-account'), title: tr('鱼Sho 的设置') }, I('settings'), wide ? h('span', null, '设置') : null),
    inn ? h('button', { className: 'yu-pc-foot st', onClick: () => dkGo('yusho-account', { set: 'profile', sub: { kind: 'presence' } }), title: (inn ? tr('鱼Sho号 ') + (net?.number ?? '') + ' · ' : '') + tr(on ? '连着中继' : '连不上中继') + tr(' · 点了改我的状态（在线 / 忙碌 / 隐身）') }, h('i', { className: on ? (pr.mode === 'busy' ? 'busy' : pr.mode === 'invisible' ? 'inv' : 'on') : '' }), wide ? h('small', null, label) : null) : null)
}

// ── 扫码登录（电脑上，12-01 按登录流程评审重做）
// 没登录时“会话”“圈子”显示这一页（别的页照常能用，顶栏有“扫码登录”）。每一步都有反馈：生成中 → 等扫码 → 已扫码，等手机允许 →
// 身份到了，等你在这里确认是哪个鱼Sho号（防别人看到你的码，抢先把他的号登到你电脑上）→ 换身份（带超时和出口）→ 登录好了
const pcWhere = () => tr(store.status?.pcServer ? '这台服务器' : '这台电脑')
const pcEditionKey = () => (store.status?.pcHosted ? 'plugin' : store.status?.pcServer ? 'server' : 'pc')
// 换身份（登录、退出都要重启内核）：等接口回来、状态对上才刷新；20 秒提示慢，60 秒给出口（以前没有超时，接口断一下就永远“几秒钟就好”）
function usePcSwitch() {
  const [sw, setSw] = useState(null)
  useEffect(() => {
    if (!sw) return
    const t = setInterval(() => {
      api('GET', '/api/pc/login').then((j) => { if (j.loggedIn === (sw.kind === 'login')) { if (sw.kind === 'login') sessionStorage.setItem('yu-pc-justin', j.number ?? '1'); location.reload() } }).catch(() => {})
      setSw((x) => (x ? { ...x, sec: Math.round((Date.now() - x.t0) / 1000) } : x))
    }, 1500)
    return () => clearInterval(t)
  }, [sw?.t0])
  return [sw, (kind = 'login', number = null) => setSw({ kind, number, t0: Date.now(), sec: 0 })]
}
const PC_STUCK = {
  pc: '鱼Sho 没有自己起来。点“重新打开”；还不行就退出鱼Sho（托盘图标右键 › 退出）再打开。',
  server: '服务没有自己起来。在服务器上运行 systemctl restart yusho，再刷新这个页面。',
  plugin: 'DSH 要重新启动才能换身份。用 systemd 等方式运行的会自己起来；在终端里直接运行的，请再运行一次 dsh web，然后刷新这个页面。',
}
function PcSwitchScreen({ sw }) {
  const slow = sw.sec >= 20, stuck = sw.sec >= 60
  const title = sw.kind === 'login' ? (sw.number ? tr('正在切换到鱼Sho号 ') + sw.number : tr('正在换成你的身份')) : tr('正在退出登录')
  return h('div', { className: 'pc-login pc-switch' }, h('div', { className: 'pc-switch-in', role: 'status', 'aria-live': 'polite' },
    h('img', { className: 'pc-login-sho', src: PC_SHO_FACE, alt: '' }),
    h('h1', null, title),
    !stuck ? h('div', { className: 'pc-switch-bar', 'aria-hidden': true }, h('i')) : null,
    h('p', null, stuck ? tr(PC_STUCK[pcEditionKey()]) : slow ? tr('比平时慢，再等一下…') : sw.kind === 'login' ? tr('鱼Sho 会重启一下，几秒钟就好。聊天记录已经从手机拿过来了。') : tr('删掉') + pcWhere() + tr('上的身份和聊天记录，然后重启一下。')),
    stuck ? h('div', { className: 'pc-login-btns' },
      h(DkBtn, { kind: 'pri', onClick: () => location.reload() }, pcEditionKey() === 'pc' ? '重新打开' : '刷新页面'),
      h(DkBtn, { kind: 'ghost', onClick: () => dkGo('yusho-account', { set: 'diag' }) }, '看日志')) : null))
}
function pcFmtLeft(s) { return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') }
function PcLoginPage() {
  const comp = useCompanion()
  const [offer, setOffer] = useState(null), [m, setM] = useState(null), [err, setErr] = useState(''), [left, setLeft] = useState(0), [info, setInfo] = useState(null), [busy, setBusy] = useState(false), [note, setNote] = useState('')
  const [sw, startSwitch] = usePcSwitch()
  const [getApp, setGetApp] = useState(false)
  const flight = useRef(false), wait = useRef(2), retry = useRef(null)
  // 拿一个新码：同时只发一个请求；失败按 2、4、8…30 秒退避重试（以前每秒重试，刷爆中继）
  const fresh = async () => {
    if (flight.current) return; flight.current = true; clearTimeout(retry.current)
    try { const o = await api('POST', '/api/pc/login/offer'); setErr(''); wait.current = 2; setOffer(o); setM(await api('GET', '/api/qr?fmt=matrix&text=' + encodeURIComponent(o.qr))) }
    catch (e) { setErr(e.message); retry.current = setTimeout(fresh, wait.current * 1000); wait.current = Math.min(wait.current * 2, 30) }
    finally { flight.current = false }
  }
  useEffect(() => { fresh(); return () => clearTimeout(retry.current) }, [])
  const stage = info?.stage && offer && (info.stage.code === offer.code || info.stage.stage === 'confirm') ? info.stage : null
  // 每 2 秒问一次：手机扫了没、点了允许还是拒绝
  useEffect(() => { const t = setInterval(() => api('GET', '/api/pc/login').then((j) => { setInfo(j); if (j.loggedIn) location.reload() }).catch(() => {}), 2000); api('GET', '/api/pc/login').then(setInfo).catch(() => {}); return () => clearInterval(t) }, [])
  // 倒计时：到 0 换一个新码——手机已经扫过、正在确认时不换
  useEffect(() => { if (!offer) return; const t = setInterval(() => { const s = Math.max(0, Math.round((offer.expires - Date.now()) / 1000)); setLeft(s); if (!s && stage?.stage !== 'scanned' && stage?.stage !== 'confirm') fresh() }, 1000); return () => clearInterval(t) }, [offer, stage?.stage])
  // 手机上点了“不是我的电脑”、或这里点了“不是我”：说一声，换一个新码
  // 被拒、没确认：用警示色说一声，换新码；手机再次扫码（进入下一步）时这句就收起来
  useEffect(() => { if (stage?.stage === 'rejected') { setNote(tr('手机上点了“不是我的电脑”，换了一个新码')); fresh() } else if (stage?.stage === 'declined') { setNote(tr('没有登录。换了一个新码')); fresh() } else if (stage?.stage === 'scanned' || stage?.stage === 'confirm') setNote('') }, [stage?.stage, stage?.at])
  const decide = async (yes) => { setBusy(true); try { await api('POST', '/api/pc/login/decide', { yes }); if (yes) startSwitch('login', stage?.number) } catch (e) { pcToast(e.message, true) } setBusy(false) }
  if (sw) return pcWrap(h(PcSwitchScreen, { sw }))
  const ed = pcEditionKey(), where = pcWhere()
  const out = info?.lastLogout && !sessionStorage.getItem('yu-pc-outseen-' + info.lastLogout.at) ? info.lastLogout : null
  // 右边：二维码一栏（按每一步换内容）
  const right = stage?.stage === 'confirm'
    ? h('div', { className: 'pc-login-card confirm', role: 'dialog', 'aria-label': tr('确认登录') },
        h('span', { className: 'pc-login-ic' }, I('smartphone')),
        h('h2', null, stage.number ? tr('鱼Sho号 ') + stage.number + tr(' 要登录') + where : tr('有个鱼Sho号要登录') + where),
        h('p', null, tr('从「') + (stage.phone || tr('手机')) + tr('」发来。是你自己的号才点“登录”；不认识这个号，点“不是我”。')),
        ed === 'plugin' ? h('p', { className: 'pc-login-small' }, '登录后 DSH 会重启一次。') : null,
        h('div', { className: 'pc-login-btns' }, h(DkBtn, { kind: 'ghost', disabled: busy, onClick: () => decide(false) }, '不是我'), h(DkBtn, { kind: 'pri', disabled: busy, onClick: () => decide(true) }, '登录')))
    : h('div', { className: 'pc-login-card' },
        h('div', { className: 'pc-login-qr' + (stage?.stage === 'scanned' ? ' scanned' : '') + (m ? '' : ' empty') }, m ? h(QrSvg, { m, size: 224 }) : h('span', null, err ? tr('没拿到二维码') : tr('正在准备二维码…')),
          stage?.stage === 'scanned' ? h('div', { className: 'pc-login-qrmask' }, I('smartphone'), h('b', null, '已扫码'), h('span', null, '请在手机上点“允许登录”')) : null),
        offer ? [h('div', { key: 'fl', className: 'pc-login-fpl' }, tr('扫码后手机上会显示这台电脑的指纹，和下面一样才是这台：')), h('div', { key: 'fp', className: 'pc-login-fp' }, offer.fingerprint),
          h('div', { key: 'c', className: 'pc-login-small' }, tr('扫不了？在手机上输入登录码 '), h('b', null, offer.code.slice(0, 3) + ' ' + offer.code.slice(3))),
          h('div', { key: 'l', className: 'pc-login-small' }, stage?.stage === 'scanned' ? tr('手机正在确认，二维码先不换') : [pcFmtLeft(left) + tr(' 后换新码') + ' · ', h('button', { key: 'b', className: 'pc-login-link', onClick: () => { setNote(''); fresh() } }, '换一个')])] : null,
        err ? h('p', { className: 'pc-login-err', role: 'alert' }, err, ' ', h('button', { className: 'pc-login-link', onClick: () => { wait.current = 2; fresh() } }, '再试一次')) : null,
        note ? h('p', { className: 'pc-login-note', role: 'status' }, I('circle-alert'), note) : null,
        // 先装了电脑版、手机上还没有鱼Sho 的人：二维码下面给一个出口（次要动作，不和“扫码”抢）
        h('div', { className: 'pc-login-nophone' }, h('button', { className: 'pc-login-nophone-b', onClick: () => setGetApp(true), 'aria-haspopup': 'dialog' }, I('smartphone'), h('span', null, '还没有手机版？'))))
  return pcWrap(h('div', { className: 'pc-login' }, getApp ? h(PcGetAppDialog, { onClose: () => setGetApp(false) }) : null, h('div', { className: 'pc-login-in' },
    h('div', { className: 'pc-login-l' },
      out ? h(DkNote, { tone: out.why === 'kicked' ? 'need' : 'plain' }, out.why === 'kicked' ? tr('你的手机让') + where + tr('退出了登录，身份和聊天记录已删掉。要再用，重新扫码。') : tr('已经退出登录。') + where + tr('上的身份和聊天记录已删掉。'), ' ', h('button', { className: 'pc-login-link', onClick: () => { sessionStorage.setItem('yu-pc-outseen-' + out.at, '1'); setInfo({ ...info, lastLogout: null }) } }, '知道了')) : null,
      h('h1', null, '用手机登录鱼Sho'),
      h('p', { className: 'pc-login-sub' }, tr('登录后，') + where + tr('和手机是同一个鱼Sho号：好友、群、聊天记录都同步过来，手机派来的活在这里做。')),
      h('ol', null, h('li', null, '打开手机鱼Sho：设置 › 这部手机和电脑 › 登录电脑'), h('li', null, '点“扫一扫”，扫右边的二维码'), h('li', null, tr('看手机上的指纹和右边一样，点“允许登录”，再在这里点“登录”'))),
      // 12-02 用户：登录和连接是两回事、入口也不同，要写清楚（另一台手机从“接入电脑上的 Agent”扫了登录码，提示不对）
      h('div', { className: 'pc-login-kinds' },
        h('p', null, h('b', null, tr('这是“登录”')), tr('：让这台电脑用你的鱼Sho号，聊天、好友、助理都和手机同步。手机上的入口是 设置 › 这部手机和电脑 › 登录电脑。')),
        h('p', null, h('b', null, tr('“连接”是另一回事')), tr('：把一台电脑上的 Codex、Claude Code 接到你的手机上派活，扫的是那台电脑连接器的配对码，入口是 设置 › 这部手机和电脑 › 接入电脑上的 Agent。登录好的电脑会自动连接，不用再配对。'))),
      h('div', { className: 'pc-login-warn' }, I('shield-check'), h('span', null, '只扫你自己面前这台电脑上的码。有人发给你二维码、或让你报出登录码，都是骗局。')),
      h('details', { className: 'pc-login-more' }, h('summary', null, '会传过来什么？'),
        h('p', null, tr('你的身份钥匙、好友和群、聊天记录，加密传过来，服务器看不到。存在') + where + tr('上。') + (ed === 'server' ? tr('能打开这个网页的人就能用你的号：网页的访问口令别外传。') : '') + tr('不用了或丢了：手机 › 设置 › 这部手机和电脑，让它退出。'))),
      h('div', { className: 'pc-login-btns' }, h(DkBtn, { kind: 'ghost', onClick: () => dkGo('yusho-work') }, '先不登录'), h('span', { className: 'pc-login-small' }, tr('任务、') + dkShoName(comp) + tr('、工作台、插件照常能用')))),
    right,
    h('img', { className: 'pc-login-fig', src: shoImg('listen') ?? PC_SHO_FACE, alt: '' }))))
}
// 登录好了：刷新后说一声是哪个号；这台电脑上还开着旧的单独连接器时提醒一下（手机里会看到两台）
// “还没有手机版？”：一个小对话框——官网（有各平台下载）的二维码 + 一句怎么做 + 用浏览器打开官网。
// 样子照 DSH 的对话框（遮罩、16 圆角、标题 16/600、正文 13、32 高按钮）；挂在 body 上盖住整个窗口；Esc、点遮罩都能关，关了焦点回到原来的按钮
const PC_SITE = 'https://yusho.chat'
function PcGetAppDialog({ onClose }) {
  const [m, setM] = useState(null), [err, setErr] = useState(false), box = useRef(null)
  useEffect(() => {
    const back = document.activeElement
    api('GET', '/api/qr?fmt=matrix&text=' + encodeURIComponent(PC_SITE)).then(setM).catch(() => setErr(true))
    setTimeout(() => box.current?.querySelector('.yu-getapp-go')?.focus(), 30)
    return () => { try { back?.focus?.({ preventScroll: true }) } catch {} }
  }, [])
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose() }
    if (e.key === 'Tab') { const f = [...box.current.querySelectorAll('button')]; const i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus() } }
  }
  const el = h('div', { className: 'yu-getapp', role: 'presentation', onMouseDown: (e) => { if (e.target === e.currentTarget) onClose() }, onKeyDown: onKey },
    h('div', { ref: box, className: 'yu-getapp-in', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'yu-getapp-t' },
      h('div', { className: 'yu-getapp-h' }, h('h2', { id: 'yu-getapp-t' }, '先装手机版'), h('button', { className: 'yu-getapp-x', onClick: onClose, 'aria-label': tr('关闭') }, I('x'))),
      h('div', { className: 'yu-getapp-qr' }, m ? h(QrSvg, { m, size: 168 }) : h('span', null, err ? tr('二维码没出来，点下面的按钮去官网') : tr('正在准备二维码…'))),
      h('p', null, '用手机扫一扫，下载鱼Sho 手机版；装好后再回来扫这一页的二维码登录'),
      h('small', null, 'yusho.chat'),
      h('div', { className: 'yu-getapp-f' }, h('button', { className: 'yu-getapp-btn', onClick: onClose }, '知道了'), h('button', { className: 'yu-getapp-btn pri yu-getapp-go', onClick: () => openUrl(PC_SITE) }, I('globe'), h('span', null, '在浏览器里打开官网')))))
  return ReactDOM?.createPortal ? ReactDOM.createPortal(el, document.body) : el
}
function pcAfterLogin() {
  const n = sessionStorage.getItem('yu-pc-justin'); if (!n) return
  sessionStorage.removeItem('yu-pc-justin')
  setTimeout(() => { pcToast(tr('登录好了') + (n !== '1' ? tr(' · 鱼Sho号 ') + n : '') + tr(' · 聊天记录已同步')); api('GET', '/api/pc/connector').then((c) => { if (dkDupConn(store.net, c)) pcToast(tr('这台电脑上还开着旧的单独连接器，手机里会看到两台。到“设置 › 账号与设备”断开旧的')) }).catch(() => {}) }, 1500)
}
let pcCtx = null // DSH 前端的上下文：跳到 DSH 自己的页面（自动化任务）时用

// ── 任务页（DSH 的对话页）上鱼Sho 加的东西（v6）：页头“发给…”、输入框左边“交给谁”、发送前“做完发到手机”
// 下拉菜单画到 body 上（DSH 说输入框会裁掉浮层），按按钮的位置摆
function pcPop({ anchor, onClose, children, up }) {
  const r = anchor?.getBoundingClientRect(); if (!r) return null
  const st = up ? { left: Math.min(r.left, innerWidth - 300), bottom: innerHeight - r.top + 6, maxHeight: Math.max(160, r.top - 14) } : { left: Math.min(Math.max(8, r.right - 280), innerWidth - 300), top: r.bottom + 6, maxHeight: Math.max(160, innerHeight - r.bottom - 14) }
  const el = h('div', { className: 'yu-pc-popwrap', tabIndex: -1, ref: (n) => n?.focus({ preventScroll: true }), onKeyDown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }, onMouseDown: (e) => { if (e.target === e.currentTarget) onClose() } }, h('div', { className: 'yu-pc-pop', style: { ...st, overflowY: 'auto' }, role: 'menu' }, children))
  return ReactDOM?.createPortal ? ReactDOM.createPortal(el, document.body) : el
}
function pcToast(text, bad) {
  let box = document.getElementById('yu-pc-toasts'); if (!box) { box = document.createElement('div'); box.id = 'yu-pc-toasts'; document.body.append(box) }
  const el = document.createElement('div'); el.className = 'yu-pc-toast mini' + (bad ? ' bad' : ''); el.textContent = tr(text); box.append(el); setTimeout(() => el.remove(), 3500)
}
function PcSendResult({ sessionId }) {
  const { net } = useStore()
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), btn = useRef(null)
  if (!net?.pcLogin?.loggedIn) return null
  const send = async (to, label) => { setOpen(false); setBusy(true); try { await api('POST', '/api/pc/session/send', { sid: sessionId, ...to }); pcToast('发给了' + label) } catch (e) { pcToast(e.message, true) } setBusy(false) }
  const fr = (net.social?.friends ?? []).slice(0, 8), gs = (net.social?.groups ?? []).slice(0, 8)
  return h('span', { className: 'yu-pc-hdr' },
    h('button', { ref: btn, className: 'yu-pc-ib', onClick: () => setOpen(!open), disabled: busy, title: tr(busy ? '在发…' : '发给…：把这件任务最新的结果发到手机、好友或群'), 'aria-label': tr('发给…') }, DkDsw('share-outline-regular')), // 只放图标：页头留给标题
    open ? pcPop({ anchor: btn.current, onClose: () => setOpen(false), children: [
      h('div', { key: 'h', className: 'yu-pc-pop-h' }, '把最新的结果发给…'),
      h('button', { key: 'p', className: 'yu-pc-pop-i', onClick: () => send({ to: 'phone' }, '我的手机') }, I('smartphone'), h('span', null, '我的手机', h('small', null, '记进手机上工作秘书的对话，弹通知'))),
      fr.length ? h('div', { key: 'fh', className: 'yu-pc-pop-h' }, '好友') : null,
      ...fr.map((f) => h('button', { key: f.pk, className: 'yu-pc-pop-i', onClick: () => send({ pk: f.pk }, fname(f)) }, I('user-round'), h('span', null, fname(f)))),
      gs.length ? h('div', { key: 'gh', className: 'yu-pc-pop-h' }, '群') : null,
      ...gs.map((g) => h('button', { key: g.gid, className: 'yu-pc-pop-i', onClick: () => send({ gid: g.gid }, g.name) }, I('users'), h('span', null, g.name)))] }) : null)
}
function PcPhoneToggle({ sessionId }) {
  const { net } = useStore()
  const [on, setOn] = useState(false)
  useEffect(() => { if (net?.pcLogin?.loggedIn) api('GET', '/api/pc/session/watch?sid=' + encodeURIComponent(sessionId)).then((j) => setOn(!!j.on)).catch(() => {}) }, [sessionId, !!net?.pcLogin?.loggedIn])
  if (!net?.pcLogin?.loggedIn) return null
  const flip = async () => { const v = !on; setOn(v); try { await api('POST', '/api/pc/session/watch', { sid: sessionId, on: v }); pcToast(v ? '这件任务每做完一轮，结果都会发到手机' : '做完不发手机了') } catch (e) { setOn(!v); pcToast(e.message, true) } }
  return h('button', { className: 'yu-pc-chip' + (on ? ' on' : ''), onClick: flip, 'aria-pressed': on, title: tr(on ? '已打开 · 每做完一轮，结果发到手机' : '已关闭 · 打开后每做完一轮，结果发到手机') }, I('smartphone'), tr('发到手机'))
}
// 交给谁：在输入框最前面加一句交代（工作秘书照这句交给对应的 Agent / 电脑）。默认“Sho 安排”：她按活的类型自己挑
const PC_ROUTES = [['self', '这台电脑的 DSH', '自己做：读写文件、跑命令、上网'], ['', '工作秘书安排', '工作秘书按活的类型挑：一次性、不用批的交给子 Agent；要批、要接着聊的走连接器；其余 DSH 自己做'], ['codex', 'Codex', '交给本机的 Codex 子 Agent（一次性，要权限的会被拒）'], ['claude', 'Claude Code', '交给本机的 Claude Code 子 Agent（一次性）']]
function PcRoutePicker({ sessionId }) {
  const { net } = useStore(), v = useDkSessions(), c = useDkSctx(sessionId)
  const subs = useDkConn()?.agents ?? []
  const s = v?.byId?.[sessionId], sec = dkSecOn(s, c) // 工作秘书在不在这件任务里
  const [open, setOpen] = useState(false), btn = useRef(null)
  const r0 = c?.route === 'auto' ? '' : c?.route
  const pick = r0 === '' && !sec ? 'self' : r0 ?? (sec ? '' : 'self')
  const ms = dkLiveOthers(net).flatMap((m) => m.agents.map((a) => ({ k: 'm:' + m.pk + ':' + a, name: AGENT_NAME[agentKey(a)] ?? a, where: m.name })))
  // 选了就记在这件任务的设置里，下一步时作为上下文交给模型（不往输入框里插一句话）
  const choose = (k) => { setOpen(false); if (!sessionId) return; dkSetSctx(sessionId, { route: k === '' ? 'auto' : k }).catch((e) => pcToast(e.message, true)) }

  const label = pick.startsWith('m:') ? (ms.find((x) => x.k === pick)?.name ?? '') + ' · ' + (ms.find((x) => x.k === pick)?.where ?? '') : (PC_ROUTES.find((x) => x[0] === pick)?.[1] ?? '这台电脑的 DSH')
  return h('span', { className: 'yu-pc-hdr' },
    h('button', { ref: btn, className: 'yu-pc-chip', onClick: () => setOpen(!open), 'aria-haspopup': 'menu', 'aria-expanded': open, title: tr('交给谁做：这台电脑的 DSH 自己做，或者交给子 Agent、别的电脑') }, DkDsw('users-outline-regular'), h('span', { className: 'yu-pc-chip-k' }, tr('交给')), h('span', null, tr(label)), DkDsw('chevron-down-outline-regular', 14)),
    open ? pcPop({ anchor: btn.current, up: true, onClose: () => setOpen(false), children: [
      h('div', { key: 'h', className: 'yu-pc-pop-h' }, '交给谁'),
      ...PC_ROUTES.filter(([k]) => (k !== '' || sec) && ((k !== 'codex' && k !== 'claude') || subs?.includes(k))).map(([k, n, d]) => h('button', { key: k || 'auto', className: 'yu-pc-pop-i' + (pick === k ? ' on' : ''), onClick: () => choose(k) }, I(k === 'codex' || k === 'claude' ? 'bot' : k === 'self' ? 'laptop' : 'sparkles'), h('span', null, n, h('small', null, d)))),
      ms.length ? h('div', { key: 'mh', className: 'yu-pc-pop-h' }, '连着的电脑（经中继）') : null,
      ...ms.map((x) => h('button', { key: x.k, className: 'yu-pc-pop-i' + (pick === x.k ? ' on' : ''), onClick: () => choose(x.k) }, I('laptop'), h('span', null, x.name, h('small', null, x.where))))] }) : null)
}

// ── 桌面通知（v6）：“需要你”多了一件，右下角弹一张卡片（窗口没在看时也发系统通知），点“去处理”到“需要你”
let pcNeedSeen = null
// 等你的每一件事：标题 + 能在通知里直接点的按钮（和“需要你”页里同一组接口）。记住要你批的不能自己消失
let pcShoName = null
const PC_HANDLED = [] // 刚处理的（这次打开以来，从“等你的事”里消失的）：给“需要你”页底下列出来
function pcNeedItems(net) {
  if (!net) return []
  const post = (p, b) => () => api('POST', p, b).then(() => poll())
  const fname2 = (pk) => { const f = (net.social?.friends ?? []).find((y) => y.pk === pk); return (f && (f.remark || f.name)) || '好友' }
  return [
    ...pcDshList().map((x) => x.kind === 'approval'
      ? { k: 'dsa' + x.key, t: tr('任务里要你批：') + pcDshText(x), acts: [['允许这一次', () => x.answer('allowed-once').catch(() => {}), 1], ['拒绝', () => x.answer('rejected').catch(() => {})]] }
      : { k: 'dsq' + x.key, t: tr('任务里在问你：') + pcDshText(x), acts: [] }),
    ...(net.localAsks ?? []).map((a) => ({ k: 'la' + a.id, t: '助理想做一步：' + a.tool, acts: [['允许这一次', post('/api/local-approve', { id: a.id, allow: true }), 1], ['拒绝', post('/api/local-approve', { id: a.id, allow: false })]] })),
    ...(net.tasks ?? []).filter(liveAsk).map((t) => { const o = t.approval.options, yes = o.find((x) => x.kind === 'allow_once') ?? o.find((x) => !x.kind?.startsWith('reject')), no = o.find((x) => x.kind?.startsWith('reject')) ?? o[o.length - 1]
      return { k: 'ta' + t.id + t.approval.request_id, t: (AGENT_NAME[agentKey(t.agent)] ?? t.agent) + ' 想做一步：' + t.title, acts: [['允许这一次', post('/api/approve', { task_id: t.id, option_id: yes.id }), 1], ['拒绝', post('/api/approve', { task_id: t.id, option_id: no.id })]] } }),
    ...(net.plans ?? []).filter((p) => p.status === 'proposed').map((p) => ({ k: 'pl' + p.id, t: '计划等你看：' + (p.title ?? ''), acts: [['开始执行', post('/api/plans/' + p.id + '/start'), 1], ['不做了', post('/api/plans/' + p.id + '/drop')]] })),
    ...(net.social?.requests ?? []).map((r) => ({ k: 'rq' + r.pk, t: '想加你为好友：' + (r.name || (r.number ? '鱼Sho号 ' + r.number : '有人')), acts: [['通过', post('/api/social/accept', { pk: r.pk }), 1], ['忽略', post('/api/social/ignore', { pk: r.pk })]] })),
    ...(net.groupAsks ?? []).map((q) => ({ k: 'ga' + q.id, t: '群里有人想叫你的 Agent：' + q.caller + ' · ' + q.group, acts: [['同意', post('/api/social/group-ask', { id: q.id, ok: true }), 1], ['拒绝', post('/api/social/group-ask', { id: q.id, ok: false })]] })),
    ...(net.social?.agentAsks ?? []).map((x) => ({ k: 'aa' + x.id, t: tr('有好友想叫你的 Agent：') + fname2(x.from) + dkC() + x.text, acts: [['这次可以', post('/api/social/agent-request', { id: x.id, how: 'once' }), 1], ['拒绝', post('/api/social/agent-request', { id: x.id, how: 'deny' })]] })),
    ...(net.memoryPending?.length ? [{ k: 'mem', t: '助理想记住 ' + net.memoryPending.length + ' 件事', acts: [] }] : []),
  ]
}
const pcNeedTitles = (net) => pcNeedItems(net).map((x) => x.k)
function pcNotify(net) {
  const items = pcNeedItems(net), now = new Set(items.map((x) => x.k))
  if (pcNeedSeen == null) { pcNeedSeen = new Map(items.map((x) => [x.k, x.t])); return } // 刚打开时已经有的，不弹
  const justLocal = PC_HANDLED[0]?.local && Date.now() - PC_HANDLED[0].at < 8000 // 刚在这里点掉的已经记过一句了，别再记一条重复的
  for (const [k, t] of pcNeedSeen) if (!now.has(k)) { if (!justLocal) PC_HANDLED.unshift({ t, at: Date.now() }); if (PC_HANDLED.length > 20) PC_HANDLED.pop(); document.querySelector('.yu-pc-toast[data-k="' + CSS.escape(k) + '"]')?.remove() }
  const fresh = items.filter((x) => !pcNeedSeen.has(x.k)); pcNeedSeen = new Map(items.map((x) => [x.k, x.t]))
  for (const it of fresh.slice(0, 3)) {
    let box = document.getElementById('yu-pc-toasts'); if (!box) { box = document.createElement('div'); box.id = 'yu-pc-toasts'; document.body.append(box) }
    const el = document.createElement('div'); el.className = 'yu-pc-toast'; el.setAttribute('role', 'alert'); el.dataset.k = it.k
    el.innerHTML = '<div class="h"><img alt=""><span></span><button class="x">×</button></div><b></b><div class="f"></div>'
    el.querySelector('img').src = PC_SHO_FACE; el.querySelector('.h span').textContent = tr('鱼Sho · 需要你'); el.querySelector('.x').setAttribute('aria-label', tr('关闭')); el.querySelector('b').textContent = tr(it.t)
    const f = el.querySelector('.f')
    // 直接在通知里处理（v6）：主按钮橙色，其余灰色；处理完卡片自己收起。最后一个“去看看”到“需要你”页
    for (const [label, fn, pri] of it.acts) { const b = document.createElement('button'); b.className = pri ? 'go' : 'sec'; b.textContent = tr(label); b.onclick = async () => { b.disabled = true; try { await fn(); el.remove() } catch (e) { b.disabled = false; el.querySelector('b').textContent = tr(e.message) } }; f.append(b) }
    const g = document.createElement('button'); g.className = it.acts.length ? 'link' : 'go'; g.textContent = tr(it.acts.length ? '去看看' : '去处理'); g.onclick = () => { pcCtx?.get('layout')?.selectPanel('yusho-inbox'); el.remove() }; f.append(g)
    el.querySelector('.x').onclick = () => el.remove()
    box.append(el); while (box.children.length > 3) box.firstElementChild.remove() // 要你批的事不自己消失：处理了、关掉了才走；最多叠 3 张
    if (PC_SHELL) { if (pcNotiOn('n_need')) pcShellSend({ type: 'notify', title: tr('鱼Sho · 需要你'), body: tr(it.t), tag: 'need:' + it.k }) }
    else if (document.hidden && pcNotiOn('n_need') && 'Notification' in window && Notification.permission === 'granted') { try { new Notification(tr('鱼Sho · 需要你'), { body: tr(it.t), icon: PC_SHO_FACE }) } catch {} }
  }
}

// ── 设置（v6：按用途分组，一处）。左边是分组列表，点一项右边打开手机版同一个设置页；最上面是账号（鱼Sho号、登录着、退出登录）
// DSH 自己的设置（模型接口、Agent 循环、Shell、子 Agent…）在 DSH 左栏最下面，这里放一个入口
const PC_SET_GROUPS = [
  ['你', [['user-round', '我的资料', 'profile'], ['monitor', '这台电脑和别的设备', 'devices']]],
  ['AI', [['sparkles', '模型', 'model'], ['bot-message-square', '工作秘书', 'secretaries'], ['library', '技能', 'skills'], ['link', '外部工具（MCP）', 'mcp'], ['shield-check', '审批', 'approvals']]],
  ['Sho 酱', [['bot', '人设', 'persona'], ['bell', '主动找你与惦记的事', 'reach'], ['volume-2', '声音', 'voice'], ['mic', '语音识别', 'asr']]],
  ['聊天', [['moon', '勿扰与隐私', 'quiet'], ['arrow-right-left', '直连传文件', 'lanfiles']]],
  ['这台电脑', [['palette', '外观', 'appearance'], ['folder', '存储', 'storage'], ['archive', '备份与恢复', 'backup']]],
  ['其他', [['terminal', '日志与诊断', 'diag'], ['info', '功能介绍', 'tours'], ['message-square-text', '建议与反馈', 'feedback'], ['circle-dot', '关于鱼Sho', 'aboutapp']]],
]
function PcSettingsTab({ push }) {
  const { net } = useStore()
  const [info, setInfo] = useState(null), [arm, setArm] = useState(false), [err, setErr] = useState('')
  const [switching, startSwitch] = usePcSwitch()
  useEffect(() => { api('GET', '/api/pc/login').then(setInfo).catch(() => {}) }, [])
  const out = async () => { if (!arm) return setArm(true); try { await api('POST', '/api/pc/logout'); startSwitch() } catch (e) { setErr(e.message) } }
  if (switching) return h('div', { className: 'page' }, h(Top, { title: '设置' }), h('div', { className: 'body' }, h(Hint, null, '正在退出登录，鱼Sho 会重启一下…')))
  return h('div', { className: 'page' }, h(Top, { title: '设置' }),
    h('div', { className: 'body' },
      h(Card, null,
        h('b', null, (net?.social?.me?.name || '我') + ' · 鱼Sho号 ' + (net?.number ?? '—')),
        h(Hint, null, '指纹 ' + (net?.fingerprint ?? '') + (info?.loggedIn ? ' · 用「' + (info.phone || '手机') + '」扫码登录' : '')),
        h(Btn, { kind: arm ? 'pri' : 'sec', small: true, onClick: out }, arm ? '确定退出登录（删掉这台电脑上的身份和聊天）' : '退出登录'),
        h(Err, { msg: err })),
      PC_SET_GROUPS.map(([g, items]) => [h('p', { key: 'h' + g, className: 'sec' }, g), h('div', { key: 'l' + g, className: 'list' }, items.map(([ic, t, kind]) => h(Row, { key: kind, icon: ic, title: t, onClick: () => push({ kind }) })))]),
      h('p', { className: 'sec' }, 'DSH'),
      h('div', { className: 'list' }, h(Row, { icon: 'settings', title: 'DSH 的设置', sub: '在左栏最下面的“更多”里：模型接口、Agent 循环、Shell、子 Agent、联网搜索', onClick: () => { document.querySelector('button[aria-label="账号菜单"], button[aria-label="Account menu"]')?.click() /* DSH 的设置在它左栏最下面的“更多”菜单里 */ } }))))
}
function apply(ctx) {
  pcCtx = ctx
  if (PC_HOSTED) return pcApplyHosted(ctx)
  // 电脑版自己的窗口里：手机界面里的 alert（多是报错、个别是提示）改成右下角的提示条，不弹浏览器那种系统框（插件版是别人的 DSH，不改全局）
  window.alert = (m) => pcToast(String(m ?? ''), /失败|没成|出错|错误|不能|无法|Error/i.test(String(m ?? '')))
  if (localStorage.getItem('yu-debug') === '1') { window.__yuPcCtx = ctx; window.__yuSetStore = (p) => setStore(p); window.__yuGetStore = () => store } // 调试用：控制台里看 DSH 的服务、临时改界面数据看样子
  // 插件页要的 DSH 接口：插件（装、开关）、MCP、Agent 预设、技能
  // 一个一个注入：哪个 DSH 没装（比如网页版没有 MCP 管理的接口），不会拖住别的
  for (const k of ['pluginManager', 'pluginInventory', 'agentPresets', 'skills', 'mcpManager', 'pluginMarket', 'session']) ctx.inject(['remote', 'remote.' + k], (c) => { dkR[k] = c.remote[k]; setStore({ dkR: Date.now() }); c.effect(() => () => { delete dkR[k] }, 'yusho-pc: 插件页接口 ' + k) })
  if (localStorage.getItem('yu-debug') === '1') window.__yuR = dkR
  // 皮肤和深浅：拿到 DSH 的主题接口后换主色；鱼Sho 页面的 data-theme 跟着 DSH 当前的深浅
  document.documentElement.dataset.yuAccent = pcSkin()
  document.documentElement.classList.add('yu-pc-app')
  // 弹窗（手机组件的 .sheet）的落点：整个窗口最上面一层。主区的 .yu-pc 有 transform，里面的 fixed 只能盖住主区
  if (!document.querySelector('.yu-pc-ovl')) { const ov = document.createElement('div'); ov.className = 'yu-pc yu-pc-ovl'; ov.innerHTML = '<div class="yu"></div>'; document.body.prepend(ov) } // 手机搬来的底部弹层在电脑上改成居中对话框（pc.css）
  ctx.inject(['theme'], (c) => {
    pcTheme = c.theme
    const sync = (snap) => { const cs = snap?.active?.colorScheme; if (cs === 'dark' || cs === 'light') document.documentElement.dataset.theme = cs }
    sync(c.theme.getTheme()); c.on('theme/change', sync)
    pcApplySkin()
    c.effect(() => () => { pcThemeOff?.(); pcThemeOff = null; pcTheme = null }, 'yusho-pc: 皮肤')
  })
  // DSH 任务里等你的审批、提问（工作流里“要你来”的那一步也是提问）：DSH 网页自己的待办列表，拿来放进“需要你”和桌面通知
  ctx.inject(['uiSession'], (c) => {
    const o = c.uiSession.pendingInteractions
    const upd = () => { const m = o.getSnapshot(); setStore({ pcDsh: m ? [...m.values()].filter((x) => x && (x.kind === 'approval' || x.kind === 'question' || x.kind === 'plan-review')) : [] }) }
    c.effect(() => { upd(); return o.subscribe(upd) }, 'yusho-pc: DSH 任务里等你的事')
  })
  // 手机版第一次打开走引导（“住在手机里的助理”）；电脑版第一次打开是扫码登录，不走手机的引导
  if (!localStorage.getItem(ONB_K)) localStorage.setItem(ONB_K, 'pc')
  document.documentElement.dataset.yuLang = UI_LANG // 样式里按语言换 DSH 新会话页的大标题
  // 网络状态、未读要一直刷新（左栏的数字用得上），不只在打开鱼Sho 的页面时
  poll(); setInterval(() => { if (!document.hidden) poll() }, 4000)
  for (const p of PC_PANELS) {
    ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: p.id, order: p.order, label: p.id === 'yusho-sho' ? () => pcShoName || tr(p.label) : tr(p.label) }, pcPanelIcon(p.icon)))
    ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({ name: 'sidebar.panellist.trailing', id: p.id }, pcTrailing(p.id)))
    ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: p.id }, PC_VIEWS[p.id]))
  }
  // 左上角品牌：优先级 10（数字小的显示）。独立版关了 DSH 官方品牌，显示鱼Sho；插件版装在别人的 DSH 里，DSH 自己的品牌（0）照常显示
  ctx.slots.inject('sidebar.brand.mark', () => ctx.slots.register({ name: 'sidebar.brand.mark', priority: 10 }, PcBrandMark))
  ctx.slots.inject('sidebar.brand.name', () => ctx.slots.register({ name: 'sidebar.brand.name', priority: 10 }, PcBrandName))
  ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({ name: 'conversation.hero.brand.mark' }, PcHeroMark))
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'yusho-account' }, pcSoftGate((p) => h(DkSettings, p))))
  // 任务页（DSH 的对话页）：页头“发给…”、输入框左边“交给谁”、发送前“做完发到手机”
  ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({ name: 'conversation.session.header.actions', id: 'yusho-state', order: 20, inject: (sessionId) => ({ sessionId }) }, PcTaskState))
  // 用户消息上面一行“从手机发的”（v6）：DSH 给每条用户消息留了 conversation.chat.user.before（liveshare 用它标“来自共享会话”）
  ctx.slots.inject('conversation.chat.user.before', () => ctx.slots.register({ name: 'conversation.chat.user.before', id: 'yusho-from-phone', select: (o) => pcPhoneSource(o?.source) }, PcUserOrigin))
  ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({ name: 'conversation.session.header.actions', id: 'yusho-origin', order: 30, inject: (sessionId) => ({ sessionId }) }, PcOrigin))
  // 新任务首屏：包住 DSH 的首屏，空白首页时在输入框下面放说明、建议、设备（v6）
  ctx.slots.inject('conversation.hero.options', () => ctx.slots.register({ name: 'conversation.hero.options', id: 'yusho-secretary' }, PcHeroSecretary))
  ctx.slots.inject('conversation.hero.frame', () => ctx.slots.register({ name: 'conversation.hero.frame', id: 'yusho-newtask' }, PcHeroFrame))
  // 会话面板（DSH 右边那一栏）里加一段“接力”：从哪来 → 谁在做 → 交到哪（v6 的“接力”页签）
  ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({ name: 'conversation.session.panel.section', id: 'yusho-relay', order: 100, label: () => trx('接力'), inject: (sessionId) => ({ sessionId }) }, PcRelaySection))
  ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({ name: 'conversation.session.header.actions', id: 'yusho-send', order: 40, inject: (sessionId) => ({ sessionId }) }, PcSendResult))
  ctx.slots.inject('conversation.input.left', () => ctx.slots.register({ name: 'conversation.input.left', id: 'yusho-route', order: 50, inject: (sessionId) => ({ sessionId }) }, PcRoutePicker))
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({ name: 'conversation.input.right', id: 'yusho-phone', order: 50, inject: (sessionId) => ({ sessionId }) }, PcPhoneToggle))
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({ name: 'sidebar.footer.action', id: 'yusho-status', order: 0 }, PcFooterStatus))
  // Ctrl K 搜索面板（v6）：放在 DSH 的整窗叠加层里
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'yusho-palette', order: 50 }, DkPalette))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'yusho-ctx', order: 60 }, DkCtxHost))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'yusho-ask', order: 70 }, DkAskHost))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'yusho-caption', order: 5 }, PcCaption))
  // 注意：DSH 的词典每个命名空间只能注册一次（再注册会让 DSH 自己的插件起不来），所以不改 DSH 新会话页的大标题
  setTimeout(() => pinApply(), 0) // 固定到左栏的（pin.js）
}

// 这条用户消息是不是从手机派来的：内核替手机发进 DSH 时 requestId 用 req-yph- 开头（shoal-mobile 的 __shoalDshRun.prompt），DSH 把它记在 source.rpcId
function pcPhoneSource(src) { return src?.kind === 'user' && typeof src.rpcId === 'string' && src.rpcId.startsWith('req-yph-') ? true : null }
const PcUserOrigin = ({ matched }) => h('span', { className: 'yu-pc-uorigin' }, I('smartphone'), tr('从手机发的'))

// 壳里：托盘上的数（等你的事 + 没看的消息）、新消息通知、DSH 任务做完的通知
const pcSeenMsg = new Map(), pcSeenRun = new Set()
function usePcShellFeed(net) {
  const v = useDkSessions()
  const chats = [...(net?.social?.friends ?? []).map((f) => ['friend', f.pk, dkFname(f), f]), ...(net?.social?.groups ?? []).map((g) => ['group', g.gid, g.name, g])]
  const unread = chats.reduce((s, [, , , x]) => s + (x.muted ? 0 : x.unread || 0), 0)
  const n = pcNeedCount(net) + unread
  useEffect(() => { if (PC_SHELL) pcShellSend({ type: 'unread', n }) }, [n])
  useEffect(() => {
    if (!PC_SHELL || !net) return
    for (const [kind, id, name, x] of chats) {
      const k = kind + ':' + id, at = x.last?.at ?? 0, before = pcSeenMsg.get(k)
      pcSeenMsg.set(k, at)
      if (before === undefined || at <= before || x.muted || !(x.unread > 0) || !pcNotiOn('n_msg')) continue
      pcShellSend({ type: 'notify', title: name, body: String(x.last?.text ?? tr('[新消息]')).slice(0, 120), tag: 'chat:' + JSON.stringify(kind === 'group' ? { kind: 'group', gid: id } : { kind: 'friend', pk: id }) })
    }
  }, [chats.map(([k, id, , x]) => k + id + (x.last?.at ?? 0)).join('|')])
  useEffect(() => {
    if (!PC_SHELL || !v) return
    for (const id of v.ids ?? []) {
      const s = v.byId[id]; if (!s || s.blank || s.parentId) continue
      if (s.running) { pcSeenRun.add(id); continue }
      if (pcSeenRun.has(id)) { pcSeenRun.delete(id); if (pcNotiOn('n_done')) pcShellSend({ type: 'notify', title: tr('任务做完了'), body: s.displayTitle || s.title || '', tag: 'task:' + id }) }
    }
  }, [v])
}

// 左栏那一行的字：DSH 只在登记时读一次标签，换了角色就把那一行的字直接换掉（DSH 再画时标签函数给的也是新名字）
function pcRelabelSho() {
  const name = pcShoName; if (!name) return
  const row = [...document.querySelectorAll('button[class*="_panelRow"]')].find((b) => b.querySelector('.yu-pc-ic') && b.dataset.yuSho === '1' || (b.querySelector('.yu-pc-ic') && /^(Sho 酱|Sho)$/.test(b.getAttribute('aria-label') ?? '')))
  if (!row) return
  row.dataset.yuSho = '1'; row.setAttribute('aria-label', name)
  const w = document.createTreeWalker(row, NodeFilter.SHOW_TEXT); let n
  while ((n = w.nextNode())) { const t = n.textContent.trim(); if (t && t !== name && (t === 'Sho 酱' || t === 'Sho' || t === row.dataset.yuShoWas)) { n.textContent = name; break } }
  row.dataset.yuShoWas = name
}

// ── 改了要重启才生效的设置（模型、长对话压缩、外部工具 MCP、插件）：电脑版自己重启内核（12-01：以前这一步在电脑上什么也不做，加了模型对话里还是“无模型”）
function pcRestartScreen(text) {
  let el = document.getElementById('yu-pc-restart'); if (!el) { el = document.createElement('div'); el.id = 'yu-pc-restart'; document.body.append(el) }
  el.innerHTML = ''; el.className = 'yu-pc-restart'; el.setAttribute('role', 'status')
  const box = document.createElement('div'); box.className = 'yu-pc-restart-in'
  const img = document.createElement('img'); img.src = PC_SHO_FACE; img.alt = ''
  const t = document.createElement('b'); t.textContent = tr('正在应用新设置')
  const p = document.createElement('p'); p.textContent = text
  const bar = document.createElement('div'); bar.className = 'pc-switch-bar'; bar.append(document.createElement('i'))
  // 已经等了多久（12-01：冷启动时 DSH 要读几千个模块文件，加上杀毒扫描能到 60–80 秒；不显示在走的数字，用户以为卡死了）
  const sec = document.createElement('small'); sec.className = 'yu-pc-restart-sec'; sec.setAttribute('aria-hidden', 'true')
  box.append(img, t, bar, p, sec); el.append(box)
  return p
}
const pcWaited = (s) => (UI_LANG === 'en' ? 'Waited ' + s + ' s' : '已等 ' + s + ' 秒')
window.__yuPcRestart = async () => {
  try { await api('POST', '/api/pc/restart') } catch (e) { pcToast(e.message, true); return }
  const p = pcRestartScreen(tr('鱼Sho 重启一下，让 DSH 读到新的设置。通常几秒钟；电脑刚开机或很忙时，可能要一两分钟。'))
  const sec = p.parentNode.querySelector('.yu-pc-restart-sec')
  const t0 = Date.now(); let down = false
  const tick = setInterval(async () => {
    const s = Math.round((Date.now() - t0) / 1000); if (sec && s >= 3) sec.textContent = pcWaited(s) // 头几秒不显示：通常这时已经好了
    try { await api('GET', '/api/status'); if (down || Date.now() - t0 > 8000) { clearInterval(tick); location.reload() } } catch { down = true }
    if (Date.now() - t0 > 60_000 && !p.dataset.slow) { p.dataset.slow = '1'; p.textContent = tr(store.status?.pcServer ? '比平时慢，再等一下。一直没好的话，在服务器上运行 systemctl restart yusho，再刷新这个页面。' : '比平时慢，再等一下。一直没好的话，退出鱼Sho（托盘图标右键 › 退出）再打开。') }
  }, 1500) // 超过一分钟只是换说明，接着等：起来了照样自动刷新
}

// 手机搬来的弹层（.sheet）：电脑上按 Esc 关掉最上面那个（点它的遮罩，和点空白处一样）
document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; const s = [...document.querySelectorAll('.yu-pc-app .sheet')].pop(); const sc = s?.querySelector(':scope > .scrim'); if (sc) { e.stopPropagation(); sc.click() } }, true)

// ── 插件版（12-02 用户）：装进官方 DSH，左栏只加一个“鱼Sho”入口，点进去上面一排二级页签；
//    每个功能能开关（鱼Sho › 设置 › 功能，开关存在内核 /api/modules，依赖关系也在内核），没开的不出现。
//    不动 DSH 原来的界面：不换品牌、不占顶栏、不换皮肤和说法、不拦右键；任务页的东西（工作秘书开关、交给谁、发到手机…）只在开了对应功能时才加
const PC_HOST_TABS = [['yusho-inbox', '需要你', 'bell', 'inbox'], ['yusho-chat', '会话', 'message-circle', 'chat'], ['yusho-circle', '圈子', 'users', 'circle'], ['yusho-sho', '助理', 'bot', 'assistant'], ['yusho-work', '工作台', 'list-checks', 'workbench'], ['yusho-plugins', '插件', 'layout-grid', 'plugins'], ['yusho-account', '设置', 'settings', null]]
let pcMods = null; const pcModSubs = new Set()
const pcLoadMods = () => api('GET', '/api/modules').then((j) => { pcMods = j; pcModSubs.forEach((f) => f(j)); return j }).catch(() => null)
function usePcMods() { const [m, set] = useState(pcMods); useEffect(() => { pcModSubs.add(set); if (!pcMods) pcLoadMods(); return () => { pcModSubs.delete(set) } }, []); return m }
const pcModOn = (id) => !PC_HOSTED || !id || pcMods?.modules?.[id] !== false
function PcHostHome(props) {
  const mods = usePcMods(), [tab, setTab] = useState(() => pcHostTab ?? (() => { try { return localStorage.getItem('yu-host-tab') } catch { return null } })() ?? 'yusho-chat')
  useEffect(() => { pcHostTabSubs.add(setTab); return () => { pcHostTabSubs.delete(setTab) } }, [])
  const { net } = useStore()
  const tabs = PC_HOST_TABS.filter(([, , , m]) => !m || mods?.modules?.[m] !== false)
  const cur = tabs.some(([k]) => k === tab) ? tab : tabs[0]?.[0] ?? 'yusho-account'
  const badge = (k) => { const n = k === 'yusho-inbox' ? pcNeedCount(net) : k === 'yusho-chat' ? (net?.social?.friends ?? []).reduce((s, f) => s + (f.muted ? 0 : f.unread || 0), 0) + (net?.social?.groups ?? []).reduce((s, g) => s + (g.muted ? 0 : g.unread || 0), 0) : 0; return n ? h('span', { className: 'yu-host-n' + (k === 'yusho-inbox' ? ' need' : '') }, n > 99 ? '99+' : n) : null }
  const View = cur === 'yusho-account' ? pcSoftGate((p) => h(DkSettings, p)) : PC_VIEWS[cur]
  return h('div', { className: 'yu-host' },
    h('nav', { className: 'yu-host-tabs', role: 'tablist', 'aria-label': '鱼Sho' },
      h('span', { className: 'yu-host-brand' }, h('img', { src: PC_SHO_FACE, alt: '' }), '鱼Sho'),
      tabs.map(([k, l, ic]) => h('button', { key: k, role: 'tab', 'aria-selected': cur === k, className: cur === k ? 'on' : '', onClick: () => pcSetHostTab(k) }, I(ic), h('span', null, k === 'yusho-sho' ? pcShoName || tr(l) : tr(l)), badge(k)))),
    h('div', { className: 'yu-host-body' }, h(View, { ...props, key: cur })))
}
function pcFilterHostCss() {
  // 电脑版的样式里有一部分是改 DSH 自己界面的（皮肤、顶栏、左栏、DSH 组件的类名）。插件版只留管鱼Sho 自己页面的规则：
  // 选择器里要有鱼Sho 自己的类（.yu… / .dk-… / .pc-… / .sheet…），而且不碰 DSH 的类名（[class*="_…"]）
  // 手机界面的样式（yu-style）里也有 html、body、* 这种全局规则：一样过滤；只设变量的 :root / html[…] 规则留着（鱼Sho 页面的颜色、深色都靠它）
  // 留：带类名的（鱼Sho 的类名都是普通名字；DSH 的类名是 CSS Modules 打出来的 _xxx_哈希，我们只能用 [class*="_…"] 去碰它，这种去掉）。
  // 去：纯元素选择器（html、body、*、button、input…）这种会改到整页的
  const ours = (sel) => /\.[A-Za-z_-]/.test(sel) && !/\[class\*=/.test(sel) && !/data-windows-titlebar|data-yu-accent/.test(sel)
  const rootOnly = (sel) => /^(:root|html)(\[[^\]]*\]|:[\w-]+(\([^)]*\))?)*$/.test(sel)
  const walk = (list) => {
    for (let i = list.cssRules.length - 1; i >= 0; i--) {
      const r = list.cssRules[i]
      if (r.selectorText != null) { const vars = [...r.style].every((p) => p.startsWith('--')); const keep = r.selectorText.split(',').map((x) => x.trim()).filter((x) => ours(x) || (vars && rootOnly(x))); if (!keep.length) list.deleteRule(i); else if (keep.length !== r.selectorText.split(',').length) r.selectorText = keep.join(', ') }
      else if (r.cssRules) { walk(r); if (!r.cssRules.length) list.deleteRule(i) }
    }
  }
  for (const id of ['yu-style', 'yu-pc-style']) { const sh = document.getElementById(id)?.sheet; if (sh) try { walk(sh) } catch (e) { console.warn('[鱼Sho] 样式过滤出错', id, e) } }
}
function pcApplyHosted(ctx) {
  for (const k of ['pluginManager', 'pluginInventory', 'agentPresets', 'skills', 'mcpManager', 'pluginMarket', 'session']) ctx.inject(['remote', 'remote.' + k], (c) => { dkR[k] = c.remote[k]; setStore({ dkR: Date.now() }); c.effect(() => () => { delete dkR[k] }, 'yusho: ' + k) })
  pcFilterHostCss()
  document.documentElement.classList.add('yu-host-app')
  // 弹窗落点（和独立版一样放在最上层），“yu-pc-app”只加在这一层上，不加在整个页面上（那个类在独立版里会改 DSH 的东西）
  if (!document.querySelector('.yu-pc-ovl')) { const ov = document.createElement('div'); ov.className = 'yu-pc yu-pc-ovl yu-pc-app'; ov.innerHTML = '<div class="yu"></div>'; document.body.prepend(ov) }
  ctx.inject(['theme'], (c) => { const sync = (snap) => { const cs = snap?.active?.colorScheme; if (cs === 'dark' || cs === 'light') document.documentElement.dataset.theme = cs }; sync(c.theme.getTheme()); c.on('theme/change', sync) })
  ctx.inject(['uiSession'], (c) => {
    const o = c.uiSession.pendingInteractions
    const upd = () => { const m = o.getSnapshot(); setStore({ pcDsh: m ? [...m.values()].filter((x) => x && (x.kind === 'approval' || x.kind === 'question' || x.kind === 'plan-review')) : [] }) }
    c.effect(() => { upd(); return o.subscribe(upd) }, 'yusho: DSH 任务里等你的事')
  })
  if (!localStorage.getItem(ONB_K)) localStorage.setItem(ONB_K, 'pc')
  poll(); setInterval(() => { if (!document.hidden) poll() }, 4000)
  pcLoadMods()
  // 左栏：只有一个入口
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: 'yusho', order: 50, label: () => '鱼Sho' }, function YushoHostIcon() { return h('img', { className: 'yu-host-ic', src: PC_SHO_FACE, alt: '' }) }))
  ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({ name: 'sidebar.panellist.trailing', id: 'yusho' }, function YushoHostTrailing({ wide }) { const { net } = useStore(); const n = pcNeedCount(net); return n ? (wide ? h('span', { className: 'yu-pc-n need' }, n > 99 ? '99+' : n) : h('span', { className: 'yu-pc-dot' })) : null }))
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'yusho' }, function YushoHostMain(p) { return h('div', { className: 'yu-pc yu-host-root' }, h('div', { className: 'yu' }, h(PcHostHome, p))) }))
  // 开了对应功能才往 DSH 的任务页里加东西（开关改了要刷新一下页面才加 / 去掉：DSH 的插槽在启动时登记）
  pcLoadMods().then((j) => {
    const m = j?.modules ?? {}
    if (m.secretary) ctx.slots.inject('conversation.hero.options', () => ctx.slots.register({ name: 'conversation.hero.options', id: 'yusho-secretary' }, PcHeroSecretary))
    if (m.taskui) {
      ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({ name: 'conversation.session.header.actions', id: 'yusho-state', order: 20, inject: (sessionId) => ({ sessionId }) }, PcTaskState))
      ctx.slots.inject('conversation.chat.user.before', () => ctx.slots.register({ name: 'conversation.chat.user.before', id: 'yusho-from-phone', select: (o) => pcPhoneSource(o?.source) }, PcUserOrigin))
      ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({ name: 'conversation.session.header.actions', id: 'yusho-origin', order: 30, inject: (sessionId) => ({ sessionId }) }, PcOrigin))
      ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({ name: 'conversation.session.panel.section', id: 'yusho-relay', order: 100, label: () => trx('接力'), inject: (sessionId) => ({ sessionId }) }, PcRelaySection))
      ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({ name: 'conversation.session.header.actions', id: 'yusho-send', order: 40, inject: (sessionId) => ({ sessionId }) }, PcSendResult))
      ctx.slots.inject('conversation.input.left', () => ctx.slots.register({ name: 'conversation.input.left', id: 'yusho-route', order: 50, inject: (sessionId) => ({ sessionId }) }, PcRoutePicker))
      ctx.slots.inject('conversation.input.right', () => ctx.slots.register({ name: 'conversation.input.right', id: 'yusho-phone', order: 50, inject: (sessionId) => ({ sessionId }) }, PcPhoneToggle))
    }
  })
  setTimeout(() => pinApply(), 0) // 固定到左栏的（pin.js）
  // 鱼Sho 自己页面里的右键菜单（会话列表等）、搜索面板（会话里的搜索框点开）、确认框
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'yusho-ctx', order: 60 }, DkCtxHost))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'yusho-palette', order: 50 }, DkPalette))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'yusho-ask', order: 70 }, DkAskHost))
}
