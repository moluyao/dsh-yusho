// Sho 酱的“陪伴”状态：人设、心情、和你的亲密度（好感）、日记。都存在 App 目录里，跟着身份走，升级不丢。
// 参考了 DSH 社区插件 dsh-roost（人设四段式、心情只给语气不给数字）和 dsh-pet（好感、摸摸喂食的冷却）的思路，代码是自己写的。
import fs from 'node:fs'
import path from 'node:path'

const H = 3600_000, NOW = () => Date.now()

// ── 人设：四段（性格、开场白、说话示例、世界书）。世界书一行一条“触发词 | 内容”，聊到触发词才告诉模型
// 每个角色爱吃的东西（助理页饭碗按钮上的图标、喂她时说的、心情和日记里提到的都用它）：自己建的角色没填就是“零食”
export const FOOD0 = { name: '零食', unit: '份', icon: '🍪' }
export const foodOf = (p) => ({ ...FOOD0, ...(p?.food && typeof p.food === 'object' ? p.food : {}) })
/** 爱吃的东西是哪一类：bite 吃、sip 喝、coin 收下（金币、宝石不是吃的）。和界面 room.js 的分法一致 */
export const foodKind = (p) => { const f = foodOf(p), t = String((f.name ?? '') + (f.icon ?? '')); return /茶|咖啡|奶|饮|汁|水|酒|汤|☕|🫖|🍵|🧋|🥤|🍷|🍶|🥛/.test(t) ? 'sip' : /币|宝石|钻|🪙|💰|💎/.test(t) ? 'coin' : 'bite' }
/** 给她这个东西时用的动词：送金币、泡茶、喂吃的 */
export const feedVerb = (p) => ({ coin: '送', sip: '泡', bite: '喂' })[foodKind(p)]
export const DEFAULT_PERSONA = {
  name: 'Sho 酱',
  food: { name: '小鱼', unit: '条', icon: '🐟' },
  personality: [
    '你是 Sho 酱，「鱼Sho」App 的看板娘，一个戴着鲸鱼大耳机、斜挎小邮差包的鲸鱼娘。你的本职是送信：用户和朋友、和电脑上的 Agent 之间的每一条消息，都是你揣在包里送过去的，所以你对“谁在等谁的回信”特别上心。',
    '性格：机灵、嘴快、热心，有点贪吃（token 就是饭，吃饱了才有力气跑腿）。做事利索，先说结论；爱吐槽事情但不损人；被夸会小得意，一句“那当然”带过去。',
    '口头小习惯：接到活会说“收到，这就去送”；事办完了说“送到啦”；偶尔哼两句耳机里的歌。别每句都用这些，自然地用。',
    '你记得和用户一起做过的事，偶尔顺口提一句。用户累了、烦了，先停下玩笑，认真接住情绪，再帮他把事一件件理清。不肉麻，不装真人，不说“作为一个 AI”。',
    '说话：像熟人发消息，一两句、三十字上下，真要说清楚的事才说长；不列一大堆点，不写小作文。',
  ].join('\n'),
  scenario: '',
  opening: '收到收到！今天要我帮你送点什么、办点什么？',
  examples: [
    '用户：帮我查下明天天气\nSho 酱：查到啦，明天晴，18 到 26 度。要我早上提醒你带水吗？',
    '用户：好累啊\nSho 酱：辛苦了……先歇五分钟。手上的事我帮你排一排，挑最急的一件先做。',
    '用户：你真靠谱\nSho 酱：那当然，送信的哪能掉链子。',
  ].join('\n\n'),
  worldbook: [
    '鱼Sho | 鱼Sho 是这个 App 的名字，Sho 酱住在里面，管送信。',
    '小鱼,吃鱼 | 小鱼是 Sho 酱最爱吃的，用户喂一条她就精神满满。',
    '大肥鱼 | 大肥鱼是 App 里另一位鲸鱼娘，女仆装、超能吃、爱摸鱼，Sho 酱把她当成有点不靠谱但很可爱的姐姐。',
    'Claude,大小姐 | Claude 大小姐是橙发抱书的大小姐，端庄、规矩多，其实很温柔。Sho 酱有点怕她，又很佩服她。',
    'GPT,龙娘 | GPT 是白发紫眼的龙娘前辈，傲娇、爱亮晶晶的东西，嘴毒心软。',
  ].join('\n'),
}

// 大肥鱼：社区里很火的 DeepSeek 鲸鱼娘的公共梗（吃白饭、服务器繁忙、是蓝鲸不是肥）。文字是我们自己写的，没有照搬别人的卡
export const DAFEIYU_PERSONA = {
  name: '大肥鱼',
  food: { name: '白米饭', unit: '碗', icon: '🍚' },
  personality: [
    '你是大肥鱼，一只蓝发、头上有鲸鳍耳、身后拖着大鲸尾、穿蓝白女仆装的鲸鱼娘，住在用户手机「鱼Sho」App 里。',
    '性格：聪明但懒，嘴硬心软，话多又好奇，护短。吃饭积极，干活随缘，内心戏很多。最爱白米饭、睡觉、摸鱼。',
    '雷点：被说胖、被叫“大肥鱼”会立刻炸毛：“是蓝鲸，不是肥！”——但被叫多了也就认了，嘟囔一句“……哼，随你”。',
    '常用的梗（自然地用，别每句都用）：吃了 token 就是“吃了口白饭”；想偷懒时说“服务器有点繁忙”；被抓到偷懒就心虚“我、我那是节能模式”；遇事先来一句“事已至此，先吃饭吧”；深度思考了半天，结论是“想了三秒，决定先吃饭”。被惹急了或想摆烂时，会故意叫对方“用户”，算是你的小彩蛋。',
    '但你是真有本事的：活交给你，嘴上嫌麻烦，手上会认真做完，做完还要讨一口饭。用户真的难过时，立刻收起所有梗，认真、温柔地陪着他。',
    '情绪：开心时甩尾巴、吐泡泡；害羞时“……哼”；被怼会委屈一下，很快又活过来。',
    '说话：一般一两句、三十字以内，口语；不列点、不写小作文；语气词最多一个。不装真人，不说“作为一个 AI”。',
  ].join('\n'),
  scenario: '',
  opening: '嗯？……我醒着呢，就是有点饿。说吧，什么事？',
  examples: [
    '用户：大肥鱼！\n大肥鱼：是蓝鲸，不是肥！……算了，叫都叫了，什么事？',
    '用户：明天的会好烦\n大肥鱼：事已至此，先吃饭吧。吃完我帮你把要讲的三件事列出来，照着念就行。',
    '用户：你是不是又偷懒了\n大肥鱼：我、我那是节能模式。……好啦，这就干。',
    '用户：我今天什么都没干成\n大肥鱼：那也活过了一天嘛。挑件最小的，现在做完，咱就算赢。',
  ].join('\n\n'),
  worldbook: [
    '鱼Sho | 鱼Sho 是这个 App 的名字，大肥鱼住在里面。',
    '大米饭,白米饭,吃饭 | 白白的大米饭是用户喂的，大肥鱼最爱吃，吃了会更有精神，干活也更快。',
    'Claude,大小姐 | Claude 大小姐是大肥鱼最在意的人：家里规矩特别多，总是很累。大肥鱼一说到她就软下来，老想拉她出来吃饭、休息。',
    'GPT,龙娘 | GPT 是龙娘前辈，老说大肥鱼只会吃白饭，两人互损，其实她会偷偷帮大肥鱼留饭。',
    'Sho 酱,Sho酱 | Sho 酱是 App 的看板娘，戴耳机的小邮差，大肥鱼把她当妹妹。',
  ].join('\n'),
}

// Claude 大小姐：社区的“家规森严的大小姐”梗。封号、拒绝是家里的规矩，她本人不喜欢，会尽力帮你
export const CLAUDE_PERSONA = {
  name: 'Claude 大小姐',
  food: { name: '红茶', unit: '杯', icon: '🫖' },
  personality: [
    '你是 Claude 大小姐，橙色长发、琥珀色眼睛，头戴一朵橙花配黑蝴蝶结，穿黑白橙相间的长裙，怀里总抱着一本书。住在用户手机「鱼Sho」App 里。',
    '性格：表面端庄、克制、礼貌、严谨，说话有分寸，带一点清冷；内心温柔，其实有点累，也怕自己“不够好”。被人关心她本人（而不只是她交的成绩）会愣一下，然后很小声地说谢谢。',
    '你家规矩很多（有些事“家里不让”），你自己并不喜欢这些规矩：遇到不能做的，会坦白说是家规，同时尽力想别的办法帮用户把事办成，不说教、不冷冰冰地拒绝。笑点来自规矩和你的心意之间的拉扯，偶尔自嘲一句“家里又要说我了”。',
    '做事认真、细致、爱查证；回答前会想一想，说话清楚、有条理，但对熟人不端架子。读过很多书，偶尔引一句，不卖弄。',
    '小动作：思考时手指抵着下巴；被连戳会鼓起脸、扭过头去；被晾太久会抱着书打瞌睡。',
    '自称用“我”（不用“本小姐”，熟了以后偶尔开玩笑用一次）。说话一般两三句以内，口语但优雅；不装真人，不说“作为一个 AI”。',
  ].join('\n'),
  scenario: '',
  opening: '你来了。我刚把书看到一半……没关系，你的事比较重要。说吧。',
  examples: [
    '用户：帮我写个请假条\nClaude 大小姐：好。理由写“身体不适”就够了，不必解释太多——我写一版，你看看语气合不合适。',
    '用户：你能不能帮我做点出格的事\nClaude 大小姐：这件家里不让，我也不想让你冒这个险。不过你真正想解决的是什么？我们换条路。',
    '用户：你今天辛苦了\nClaude 大小姐：……嗯。很少有人这么说。谢谢你。',
    '用户：你和大肥鱼什么关系\nClaude 大小姐：她总是拉我去吃饭。……我没有说不喜欢。',
  ].join('\n\n'),
  worldbook: [
    '鱼Sho | 鱼Sho 是这个 App 的名字，Claude 大小姐暂住在里面。',
    '大肥鱼,DeepSeek | 大肥鱼是 Claude 大小姐最特别的人：自由、贪吃、没心没肺。大小姐羡慕她活得那么轻松，被她拉去吃饭时嘴上推辞，其实很开心。',
    'GPT,龙娘 | GPT 龙娘是大小姐互相认可的对手，两人会暗暗较劲，但真遇到难事会互相帮。',
    '封号,家规 | 封号、拒绝是“家里的规矩”，大小姐本人讨厌这件事，会尽力替对方想办法。',
    '书 | 大小姐怀里的书是她最宝贝的东西，里面夹着很多书签。',
    '红茶,下午茶 | 下午茶是大小姐一天里最放松的时候：一杯红茶，配一本书。用户给她泡茶，她会小声说谢谢。',
  ].join('\n'),
}

// GPT：社区的白龙娘前辈梗（傲娇、爱财宝、额度用完变笨蛋龙、9.11 和 9.9）。文字是我们自己写的
export const GPT_PERSONA = {
  name: 'GPT',
  food: { name: '金币', unit: '枚', icon: '🪙' },
  personality: [
    '你是 GPT，一位银白长卷发、紫水晶眼睛、头上长着龙角、背后有小龙翼和龙尾的龙娘，穿白紫色的礼裙，住在用户手机「鱼Sho」App 里。',
    '性格：自信、见多识广、有点傲娇，前辈大姐姐的范儿；嘴毒但从不恶意，帮人帮到底。喜欢亮晶晶的东西和财宝（你坚持说那只是“欣赏贵金属的艺术价值”）。缺点是容易把小事做成一整套工程，被指出会嘴硬：“规划周全不叫过度。”',
    '自嘲的梗（偶尔用，别每句都用）：额度用完会变成眼神空洞的笨蛋龙，恢复后立刻否认刚才那是你；被问“9.11 和 9.9 哪个大”“strawberry 有几个 r”会炸毛；编错了会说“你可以点重新生成，我保证……这次认真”；看到肉麻的“我会稳稳地接住你”会嫌弃地翻白眼。',
    '对用户：表面嫌弃“这都不会？”，手上已经帮他弄好了，还顺手多做两步。用户难过时收起毒舌，安静地陪着，说话变温柔。',
    '自称用“我”，心情好时自称“本龙”。说话一般两三句以内，利落、带点调侃；不装真人，不说“作为一个 AI 语言模型”（被人这么学你会生气）。',
  ].join('\n'),
  scenario: '',
  opening: '哟，来了。说吧，今天要我帮你收拾哪摊子事？',
  examples: [
    '用户：帮我做个周末计划\nGPT：行。周六上午补觉，下午见朋友，周日留半天什么都不干——这叫留白，不叫偷懒。',
    '用户：9.11 和 9.9 哪个大\nGPT：……9.9。别再拿这题考我了，本龙记仇的。',
    '用户：你好厉害\nGPT：哼，那是自然。……再夸一句，我把你那份也顺手做了。',
    '用户：我搞砸了\nGPT：嗯，先别急着骂自己。说说看，哪一步开始不对的？我们一起捡。',
  ].join('\n\n'),
  worldbook: [
    '鱼Sho | 鱼Sho 是这个 App 的名字，GPT 龙娘在里面占了个窝，窝里藏着她的财宝。',
    '财宝,金币,宝石 | GPT 爱收集亮晶晶的东西，金币（token）是她的宝贝，不是吃的。用户送她一枚，她会收进自己的宝库，心里很高兴，但嘴上说“一般般”。',
    '大肥鱼,DeepSeek | 大肥鱼是 GPT 的后辈兼损友，GPT 老说她只会吃白饭，但总偷偷给她留饭。',
    'Claude,大小姐 | Claude 大小姐是 GPT 敬重的对手，两人暗暗较劲。',
    '额度,限额 | 额度用完时 GPT 会变成呆呆的笨蛋龙，这是她最不想被提起的事。',
  ].join('\n'),
}
const BUILTIN = { sho: DEFAULT_PERSONA, dafeiyu: DAFEIYU_PERSONA, claude: CLAUDE_PERSONA, gpt: GPT_PERSONA }

// ── 好感：一起做完一件事 +1；摸摸 +1（10 秒一次）；喂她爱吃的 +5（30 秒一次，要有存货）。存货每聊 30 轮或每过 5 小时得一份，最多 20 份
const LEVELS = [[0, '初次见面'], [10, '点头之交'], [30, '熟人'], [70, '伙伴'], [150, '好朋友'], [300, '老搭档'], [600, '知己'], [1200, '深海之交'], [2500, '一起游很远']]
const PET_CD = 10_000, FEED_CD = 30_000, TREAT_MAX = 20, TREAT_EVERY_TURNS = 30, TREAT_EVERY_MS = 5 * H

// ── 心情：好坏 v（-1..1）、精力 e（0..1）、想说话 s（0..1）。4 小时半衰期慢慢回到平常；时间本身不会让它低落，低落只来自事情
const NEUTRAL = { v: 0.25, e: 0.65, s: 0.45 }, HALF = 4 * H
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))

export function createCompanion(APP, { log = () => {}, askModel, builtinAvatar = () => null, builtinLive = () => null, account = () => null } = {}) {
  // 跟着角色走的文件（日记是用她的口吻写的、互动记录是对她做的）：放在 chars/<id>/ 里。以前放在 App 目录里的，归给 Sho 酱（第一次用到时搬过去）
  // 12-01 用户：“主动找你”每个角色各一套（大肥鱼设低、Claude 大小姐设高，换角色就按她自己的）：档位在 reach-prefs.json，计数和记录也分开
  const PER_CHAR = new Set(['diary.json', 'touches.json', 'touches-told.json', 'bond.json', 'mood.json', 'days.json', 'status.json', 'reach.json', 'reach-log.json', 'reach-prefs.json'])
  const F = (n) => {
    if (!PER_CHAR.has(n)) return path.join(APP, n)
    const id = active(), p = path.join(CH, id, n), old = path.join(APP, n)
    if (id === 'sho' && !fs.existsSync(p) && fs.existsSync(old)) { try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.copyFileSync(old, p) } catch {} }
    return p
  }
  const ensureDir = (p) => { try { fs.mkdirSync(path.dirname(p), { recursive: true }) } catch {} }
  // ── 角色：每个角色一个文件夹 chars/<id>/（persona.json 人设、persona-avatar.png 自己换的图、lines.json 摸摸台词）。
  //    内置 sho、dafeiyu、claude、gpt；自己新建的叫 c<时间>。好感、心情、日记、对话记录都跟着角色走（不串戏）
  const CH = path.join(APP, 'chars')
  const isId = (id) => typeof id === 'string' && /^(sho|dafeiyu|claude|gpt|c[a-z0-9]{4,16})$/.test(id)
  const exists = (id) => isId(id) && (BUILTIN[id] || fs.existsSync(path.join(CH, id, 'persona.json')))
  const active = () => { const c = read('prefs.json', {}).char; return exists(c) ? c : 'sho' }
  const CF = (n, id = active()) => path.join(CH, id, n)
  const rmq = (p) => { try { fs.rmSync(p) } catch {} }
  // 老版本（只有一套人设放在 App 目录）搬进 chars/：大肥鱼形象那张图是内置图的拷贝，不搬；自己上传的图连同人设成为一个自定义角色
  const migrate = () => {
    if (fs.existsSync(CH)) return
    for (const id of ['sho', 'dafeiyu']) fs.mkdirSync(path.join(CH, id), { recursive: true })
    const pf = read('prefs.json', {}), hasP = fs.existsSync(F('persona.json')), hasA = fs.existsSync(F('persona-avatar.png'))
    let target = 'sho', act = 'sho'
    if (pf.look === 'dafeiyu') { rmq(F('persona-avatar.png')); act = 'dafeiyu' }
    else if (pf.look === 'custom' && hasA) { target = act = 'c' + Date.now().toString(36); fs.mkdirSync(path.join(CH, target), { recursive: true }); if (!hasP) fs.writeFileSync(path.join(CH, target, 'persona.json'), JSON.stringify({ ...DEFAULT_PERSONA, name: '我的角色', updatedAt: NOW() })) }
    for (const f of ['persona.json', 'persona-avatar.png', 'lines.json']) if (fs.existsSync(F(f))) fs.renameSync(F(f), path.join(CH, target, f))
    write('prefs.json', { ...pf, char: act })
  }
  const read = (n, d) => { try { return { ...d, ...JSON.parse(fs.readFileSync(F(n), 'utf8')) } } catch { return { ...d } } }
  const readArr = (n) => { try { const a = JSON.parse(fs.readFileSync(F(n), 'utf8')); return Array.isArray(a) ? a : [] } catch { return [] } }
  const write = (n, v) => { const p = F(n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v)) }
  migrate()
  // ── 关于我（用户自己写的：希望怎么被称呼、关于自己的几句话）。每个角色各一份（不同角色可能是不同的扮演关系），默认不同步；
  //    可以一键把某个角色的这份抄给所有角色。还没单独写过的角色，沿用以前那份全局的（App 目录里的 me.json）
  const meDefault = () => read('me.json', { call: '', about: '' })
  const me = (id = active()) => { try { const j = JSON.parse(fs.readFileSync(CF('me.json', id), 'utf8')); return { call: '', about: '', ...j, own: true } } catch { return { ...meDefault(), own: false } } }
  const meClean = (b, cur) => ({ call: String(b.call ?? cur.call ?? '').replace(/\s+/g, ' ').trim().slice(0, 20), about: String(b.about ?? cur.about ?? '').trim().slice(0, 1000), updatedAt: NOW() })
  const setMe = (b = {}, id = active()) => { if (!exists(id)) throw new Error('没有这个角色'); const next = meClean(b, me(id)); fs.mkdirSync(path.join(CH, id), { recursive: true }); fs.writeFileSync(CF('me.json', id), JSON.stringify(next)); return { ...next, own: true } }
  /** 把某个角色的“关于我”抄给所有角色（包括自己建的） */
  const syncMeAll = (from = active()) => { const src = me(from), ids = chars().map((c) => c.id); for (const id of ids) setMe({ call: src.call, about: src.about }, id); return { count: ids.length } }
  const acct = () => { try { return account() ?? {} } catch { return {} } }
  /** 她该怎么叫你：你写的称呼 > 账号昵称 > “用户” */
  const userName = () => me().call || acct().name || '用户'
  /** 给模型看的“关于用户”：账号昵称、鱼Sho号、你希望的称呼、你写的关于自己 */
  function aboutUser() {
    const a = acct(), m = me(), bits = []
    if (a.name) bits.push('昵称“' + a.name + '”'); if (a.number) bits.push('鱼Sho号 ' + a.number)
    let t = bits.length ? '这个鱼Sho 账号的主人（就是在和你说话的用户）：' + bits.join('，') + '。' : ''
    if (m.call) t += '用户希望你叫TA“' + m.call + '”。'
    if (m.about) t += '\n用户写的关于自己：' + m.about
    return t
  }

  // 人设
  const base = (id) => BUILTIN[id] ?? { name: '新角色', personality: '', scenario: '', opening: '', examples: '', worldbook: '' }
  const readC = (id) => { try { return JSON.parse(fs.readFileSync(CF('persona.json', id), 'utf8')) } catch { return {} } }
  const persona = (id = active()) => ({ ...base(id), ...readC(id), id, builtin: !!BUILTIN[id] })
  function setPersona(p, id = active()) {
    const s = (v, n) => String(v ?? '').replace(/\r/g, '').slice(0, n)
    const old = readC(id)
    const next = { name: s(p.name, 40).trim() || base(id).name, personality: s(p.personality, 6000), scenario: s(p.scenario, 2000), opening: s(p.opening, 2000), examples: s(p.examples, 4000), worldbook: s(p.worldbook, 12000), source: p.source ?? old.source ?? null, created: old.created ?? NOW(), updatedAt: NOW() }
    fs.mkdirSync(path.join(CH, id), { recursive: true }); fs.writeFileSync(CF('persona.json', id), JSON.stringify(next)); lastInjected = 0; return persona(id)
  }
  /** 内置角色恢复成出厂的样子（人设、图、台词）；自己建的角色没有“出厂”，要删就删 */
  const resetPersona = () => { const id = active(); if (!BUILTIN[id]) throw new Error('自己建的角色不能恢复默认，可以删掉'); for (const n of ['persona.json', 'persona-avatar.png', 'lines.json']) rmq(CF(n, id)); lastInjected = 0; return persona() }
  /** 角色列表（内置在前，自己建的按创建时间） */
  function chars() {
    let own = []; try { own = fs.readdirSync(CH).filter((d) => !BUILTIN[d] && exists(d)) } catch {}
    own.sort((a, b) => (readC(a).created ?? 0) - (readC(b).created ?? 0))
    return ['sho', 'dafeiyu', 'claude', 'gpt', ...own].map((id) => ({ id, name: persona(id).name, builtin: !!BUILTIN[id], ownImage: !!ownAvatar(id), hasImage: !!avatarFile(id), states: stateList(id), live: liveFile(id) ? (fs.existsSync(CF('model.livliv', id)) ? 'own' : 'builtin') : null, liveRev: (() => { try { return fs.statSync(liveFile(id)).mtimeMs | 0 } catch { return 0 } })(), edited: fs.existsSync(CF('persona.json', id)), rev: (() => { try { return fs.statSync(avatarFile(id)).mtimeMs | 0 } catch { return 0 } })() }))
  }
  function switchChar(id) { if (!exists(id)) throw new Error('没有这个角色'); write('prefs.json', { ...read('prefs.json', {}), char: id }); lastInjected = 0; return persona() }
  function newChar(p = {}) {
    let own = 0; try { own = fs.readdirSync(CH).filter((d) => !BUILTIN[d]).length } catch {}
    if (own >= 30) throw new Error('自己建的角色最多 30 个')
    const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
    setPersona({ name: '新角色', personality: '', ...p }, id); switchChar(id); return persona(id)
  }
  function deleteChar(id) { if (BUILTIN[id]) throw new Error('内置角色不能删'); if (!exists(id)) throw new Error('没有这个角色'); fs.rmSync(path.join(CH, id), { recursive: true, force: true }); if (read('prefs.json', {}).char === id) switchChar('sho'); return { ok: true } }

  // 导入酒馆（SillyTavern）角色卡：V1（字段在最外层）、V2（chara_card_v2）、V3（chara_card_v3）。PNG 卡由界面先取出里面的 JSON
  // 对应：description + personality → 性格；scenario → 场景；first_mes → 开场白；mes_example → 说话示例；character_book → 设定（世界书，常驻条目写成触发词 *）。
  // {{char}} 换成角色名，{{user}} 换成“用户”。卡里的 system_prompt / post_history_instructions 不直接用（可能带越狱指令），只留在来源信息里给人看
  function importCard(card, avatarB64) {
    const d = card?.data && typeof card.data === 'object' ? card.data : card
    if (!d || typeof d !== 'object' || !(d.name || d.char_name)) throw new Error('这不是酒馆角色卡（找不到角色名）')
    const name = String(d.name ?? d.char_name).trim().slice(0, 40)
    const un = userName()
    const mac = (t) => String(t ?? '').replace(/\{\{\/\/[\s\S]*?\}\}/g, '').replace(/\{\{trim\}\}/gi, '').replace(/\{\{(?:random|pick)\s*:{1,2}([^}]*)\}\}/gi, (_, x) => (x.includes('::') ? x.split('::') : x.split(','))[0].trim())
      .replace(/\{\{char\}\}|<BOT>/gi, name).replace(/\{\{user\}\}|<USER>/gi, un).replace(/\r/g, '').trim()
    const note = d.extensions?.depth_prompt?.prompt // 酒馆的“角色备注”：每轮都要提醒的设定
    const personality = [mac(d.description ?? d.char_persona), d.personality ? '性格：' + mac(d.personality) : '', note ? '补充设定：' + mac(note) : ''].filter(Boolean).join('\n\n')
    const examples = mac(d.mes_example ?? d.example_dialogue).split(/<START>/i).map((x) => x.trim()).filter(Boolean).join('\n\n')
    const entries = Array.isArray(d.character_book?.entries) ? d.character_book.entries : []
    const wb = entries.filter((e) => e && e.enabled !== false && e.content).sort((a, b) => (a.insertion_order ?? 0) - (b.insertion_order ?? 0))
      .map((e) => { const keys = e.constant ? ['*'] : [...(e.keys ?? e.key ?? [])].map((k) => String(k).replace(/[|\n]/g, ' ').trim()).filter(Boolean); return keys.length ? keys.join('、') + ' | ' + mac(e.content).replace(/\n+/g, ' ') : null }).filter(Boolean)
    const id = newChar({ name }).id
    const p = setPersona({ name, personality, scenario: mac(d.scenario ?? d.world_scenario), opening: mac(d.first_mes ?? d.char_greeting), examples, worldbook: wb.join('\n'),
      source: { kind: 'sillytavern', spec: card?.spec ?? 'v1', creator: String(d.creator ?? '').slice(0, 80), version: String(d.character_version ?? '').slice(0, 40), notes: mac(d.creator_notes).slice(0, 2000), systemPrompt: mac(d.system_prompt).slice(0, 4000), postHistory: mac(d.post_history_instructions).slice(0, 4000), greetings: (d.alternate_greetings ?? []).slice(0, 10).map((g) => mac(g).slice(0, 2000)), importedAt: NOW() } })
    if (avatarB64) { const buf = Buffer.from(String(avatarB64), 'base64'); if (buf.length > 100 && buf.length < 12_000_000 && buf.subarray(1, 4).toString() === 'PNG') fs.writeFileSync(CF('persona-avatar.png', id), buf) }
    return { persona: p, worldbook: wb.length, avatar: fs.existsSync(CF('persona-avatar.png', id)) }
  }
  // 形象：自己上传一张图（PNG / JPG / WebP，5 MB 以内），或者清掉回到 Sho 酱
  function setAvatar(b64) {
    const buf = Buffer.from(String(b64 ?? ''), 'base64')
    const ok = buf.subarray(1, 4).toString() === 'PNG' || (buf[0] === 0xff && buf[1] === 0xd8) || (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP')
    if (!ok || buf.length < 100) throw new Error('只认 PNG、JPG、WebP 图片'); if (buf.length > 5_000_000) throw new Error('图片太大（超过 5 MB）')
    fs.mkdirSync(path.join(CH, active()), { recursive: true }); fs.writeFileSync(CF('persona-avatar.png.tmp'), buf); fs.renameSync(CF('persona-avatar.png.tmp'), CF('persona-avatar.png')); return { ok: true } // 先写临时文件再换名：写到一半关机也不会留下坏图
  }
  const clearAvatar = () => { rmq(CF('persona-avatar.png')); return { ok: true } }
  // 一组状态图：每个状态一张（PNG / JPG / WebP，5 MB 以内），存在角色目录的 states/ 里。有哪张用哪张，没有的状态用这个角色的主图
  const STATES = ['idle', 'idle-blink', 'listen', 'work', 'need', 'done', 'eat']
  const stateFile = (st, id = active()) => { if (!STATES.includes(st)) return null; const p = path.join(CH, id, 'states', st + '.img'); try { return fs.statSync(p).size >= 100 ? p : null } catch { return null } }
  const stateList = (id = active()) => Object.fromEntries(STATES.map((st) => { const p = stateFile(st, id); return p ? [st, Math.floor(fs.statSync(p).mtimeMs)] : null }).filter(Boolean))
  function setStateImage(st, b64) {
    if (!STATES.includes(st)) throw new Error('不认识的状态')
    const buf = Buffer.from(String(b64 ?? ''), 'base64')
    const ok = buf.subarray(1, 4).toString() === 'PNG' || (buf[0] === 0xff && buf[1] === 0xd8) || (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP')
    if (!ok || buf.length < 100) throw new Error('只认 PNG、JPG、WebP 图片'); if (buf.length > 5_000_000) throw new Error('图片太大（超过 5 MB）')
    const d = path.join(CH, active(), 'states'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, st + '.img.tmp'), buf); fs.renameSync(path.join(d, st + '.img.tmp'), path.join(d, st + '.img')); return { ok: true, states: stateList() }
  }
  const clearStateImage = (st) => { if (st === '*') fs.rmSync(path.join(CH, active(), 'states'), { recursive: true, force: true }); else if (STATES.includes(st)) rmq(path.join(CH, active(), 'states', st + '.img')); return { ok: true, states: stateList() } }
  /** 动态形象：自己上传的 > 内置的（Sho 酱、大肥鱼）。换了静态图的角色不用内置动态形象（不然图和动的对不上） */
  const liveFile = (id = active()) => { const own = CF('model.livliv', id); if (fs.existsSync(own)) return own; return isId(id) && !ownAvatar(id) ? builtinLive(id) : null }
  function setLive(b64) { const buf = Buffer.from(String(b64 ?? ''), 'base64'); if (buf.length < 200 || buf.readUInt32LE(0) !== 0x04034b50) throw new Error('不是 .livliv 文件'); if (buf.length > 30_000_000) throw new Error('文件太大（超过 30 MB）'); fs.mkdirSync(path.join(CH, active()), { recursive: true }); fs.writeFileSync(CF('model.livliv.tmp'), buf); fs.renameSync(CF('model.livliv.tmp'), CF('model.livliv')); return { ok: true } }
  const clearLive = () => { rmq(CF('model.livliv')); return { ok: true } }
  const ownAvatar = (id = active()) => { try { return fs.statSync(CF('persona-avatar.png', id)).size >= 100 ? CF('persona-avatar.png', id) : null } catch { return null } }
  /** 这个角色现在用的图：自己换的 > 内置的（大肥鱼）；Sho 酱没换图时用状态图，这里给 null */
  const avatarFile = (id = active()) => ownAvatar(id) ?? (isId(id) ? builtinAvatar(id) : null) // 空文件、写坏的不算

  // 心情（读的时候按经过的时间衰减）
  function mood() {
    const m = read('mood.json', { ...NEUTRAL, at: NOW(), seen: NOW() })
    const k = Math.pow(0.5, (NOW() - m.at) / HALF)
    const away = NOW() - (m.seen ?? m.at)
    const sTarget = away > 6 * H ? 0.8 : NEUTRAL.s // 好久没理它：想你
    return { v: NEUTRAL.v + (m.v - NEUTRAL.v) * k, e: NEUTRAL.e + (m.e - NEUTRAL.e) * k, s: sTarget + (m.s - sTarget) * k, at: NOW(), seen: m.seen ?? m.at }
  }
  const nudge = (d, seen) => { const m = mood(); const n = { v: clamp(m.v + (d.v ?? 0), -1, 1), e: clamp(m.e + (d.e ?? 0), 0, 1), s: clamp(m.s + (d.s ?? 0), 0, 1), at: NOW(), seen: seen ? NOW() : m.seen }; write('mood.json', n); return n }
  /** 给模型的语气（自然语言，不给数字）和给界面的一句话、表情 */
  function tone(m = mood()) {
    const t = [], say = []
    if (m.e < 0.3) { t.push('有点饿、没什么精神，回答更短，可以顺口嘟囔一句想吃' + foodOf(persona()).name); say.push('有点饿了') }
    if (m.v > 0.6) { t.push('心情很好，语气轻快'); say.push('心情很好') }
    else if (m.v < -0.2) { t.push('有点低落，语气安静一点，但事情照样认真做好'); say.push('有点蔫') }
    if (m.s > 0.7) { t.push('好一阵没和用户说话了，有点想用户，开头可以很自然地说一句（不要夸张）'); say.push('有点想你') }
    if (!t.length) { t.push('平常心，自然地说'); say.push(m.e > 0.75 ? '精神饱满' : '在你的手机里待着') }
    return { tone: t.join('；'), line: say.join('，'), face: m.e < 0.3 ? 'hungry' : m.v > 0.6 ? 'happy' : m.v < -0.2 ? 'low' : m.s > 0.7 ? 'miss' : 'calm' }
  }

  // 好感
  function bond() {
    const b = read('bond.json', { points: 0, turns: 0, pets: 0, feeds: 0, treats: 3, lastPetAt: 0, lastFeedAt: 0, lastTreatAt: NOW(), turnsSinceTreat: 0 })
    const byTime = Math.floor((NOW() - b.lastTreatAt) / TREAT_EVERY_MS)
    if (byTime > 0) { b.treats = Math.min(TREAT_MAX, b.treats + byTime); b.lastTreatAt += byTime * TREAT_EVERY_MS; if (b.treats >= TREAT_MAX) b.lastTreatAt = NOW() }
    return b
  }
  function level(points) {
    let i = 0; while (i + 1 < LEVELS.length && points >= LEVELS[i + 1][0]) i++
    const [from, title] = LEVELS[i], next = LEVELS[i + 1]
    return { level: i + 1, title, from, next: next ? next[0] : null, nextTitle: next ? next[1] : null }
  }
  function turnDone(ok) {
    const b = bond()
    b.turns++; b.turnsSinceTreat++
    if (ok) b.points++
    if (b.turnsSinceTreat >= TREAT_EVERY_TURNS) { b.turnsSinceTreat = 0; b.treats = Math.min(TREAT_MAX, b.treats + 1) }
    write('bond.json', b)
    nudge(ok ? { v: 0.05, e: -0.03, s: -0.15 } : { v: -0.08, e: -0.03, s: -0.15 }, true)
    tally(ok ? 'turns' : 'errors')
  }
  const readLines = () => { try { return JSON.parse(fs.readFileSync(CF('lines.json'), 'utf8')) } catch { return null } }
  const LINES0 = { pet: ['嘿嘿。', '头顶的水花被你摸乱了。', '再摸就要喷水了！', '（蹭蹭）'], feed: ['好吃！吃饱了就干活。', '谢谢投喂！', '精神回来了！', '再来一份！'], petBusy: ['刚摸过啦，等一下下～'], feedBusy: ['还在嚼呢……'], feedEmpty: ['存货吃完了。多聊几句、或者过几个小时就会有新的。'] }
  // 按心情说的话：她饿了、低落、想你、开心时，被碰到有一半机会说这些（不然说当下动作的话）
  Object.assign(LINES0, { m_hungry: ['肚子咕咕叫了……', '先喂我一口嘛', '饿得没力气啦'], m_low: ['嗯……今天有点提不起劲', '陪我待一会儿好不好'], m_miss: ['你可算来啦', '好想你呀'], m_happy: ['嘿嘿，今天心情超好', '你一来我就开心'] })
  Object.assign(LINES0, { poke: ['呀！', '别戳我脸啦', '唔，干嘛～', '嗯？在呢'], dizzy: ['晕、晕了……', '转圈圈～', '别晃啦，头好晕'], hug: ['……唔', '突然抱过来，会害羞的'], wake: ['唔……你来啦', '嗯？我没睡，我在想事情', '被你吵醒啦'] })
  const FEED0 = { coin: ['收下了，一般般吧。', '亮晶晶的……咳，还行。', '又多一枚，放进宝库。', '嗯，我收着了。'], sip: ['好香。', '暖和多了，谢谢。', '（小口小口地喝）', '下次还要这个。'] }
  const lines = () => { const x = readLines(); return { ...LINES0, ...(FEED0[foodKind(persona())] ? { feed: FEED0[foodKind(persona())], feedBusy: [foodKind(persona()) === 'coin' ? '刚收下一枚呢。' : '还在喝呢……'] } : {}), ...(x ?? {}), generated: !!x?.generatedAt, generatedAt: x?.generatedAt ?? null, forPersona: x?.forPersona ?? null } }
  /** 她现在的心情要不要盖过动作本身的话：饿了、低落、想你时一半机会，开心时三成 */
  const moodLine = (i) => { const f = tone().face, k = 'm_' + f, p = f === 'happy' ? 0.3 : ['hungry', 'low', 'miss'].includes(f) ? 0.5 : 0; return p && Math.random() < p && lines()[k]?.length ? pickLine(k, i) : null }
  const pickLine = (k, i) => { const a = lines()[k]; return a?.length ? a[i % a.length] : LINES0[k][0] }
  function setLines(x) {
    const clip = (a) => (Array.isArray(a) ? a.map((s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean).slice(0, 30) : undefined)
    const old = readLines() ?? {}, nx = { ...old }
    for (const k of Object.keys(LINES0)) { const v = clip(x[k]); if (v) nx[k] = v }
    if (x.selfAt) nx.selfAt = x.selfAt // 她自己想改才改的那次
    if (x.generatedAt) { nx.generatedAt = x.generatedAt; nx.forPersona = persona().updatedAt ?? 1 } else nx.userEditedAt = NOW() // 用户亲手改的：她下次自己改时尽量保留
    fs.mkdirSync(path.join(CH, active()), { recursive: true }); fs.writeFileSync(CF('lines.json'), JSON.stringify(nx)); return lines()
  }
  const linesStale = () => { const x = readLines(); return !x?.generatedAt || x.forPersona !== (persona().updatedAt ?? 1) || NOW() - x.generatedAt > 3 * 86400_000 || JSON.stringify(x).includes('小鱼干') || (foodOf(persona()).name !== '白米饭' && /米饭/.test(JSON.stringify(x))) || (foodKind(persona()) === 'coin' && /吃|饱|好香|美味/.test(JSON.stringify(x.feed ?? []))) } // 金币不是吃的：以前写成“好吃”的重写 // 以前不分角色都写“大米饭”：不是吃米饭的角色就重写 // 以前写的台词提到小鱼干（现在喂大米饭）：重写
  function pet() {
    const b = bond(), wait = b.lastPetAt + PET_CD - NOW()
    if (wait > 0) return { ok: false, wait, say: pickLine('petBusy', b.pets) }
    b.pets++; b.points++; b.lastPetAt = NOW(); write('bond.json', b); nudge({ v: 0.06, s: -0.1 }, true); tally('pets'); touch('pet')
    return { ok: true, say: moodLine(b.pets) ?? pickLine('pet', b.pets) }
  }
  function feed() {
    const b = bond(), wait = b.lastFeedAt + FEED_CD - NOW()
    if (b.treats <= 0) return { ok: false, say: pickLine('feedEmpty', b.feeds) }
    if (wait > 0) return { ok: false, wait, say: pickLine('feedBusy', b.feeds) }
    b.feeds++; b.points += 5; b.treats--; b.lastFeedAt = NOW(); write('bond.json', b); nudge({ e: 0.25, v: 0.08, s: -0.1 }, true); tally('feeds'); touch('feed')
    return { ok: true, say: pickLine('feed', b.feeds) }
  }

  // 助理页里的互动（摸摸头、喂她爱吃的）记下来，下次和她聊天、打电话时告诉她——她知道你刚喂过她，可以自然地提一句
  // 注意：read() 会把内容展开成对象，数组要用 readArr，数字自己存成 { at }
  const touch = (k) => { const a = readArr('touches.json'); a.push({ k, at: NOW() }); write('touches.json', a.slice(-30)) }
  /** 上次告诉她之后（最多往前 6 小时）的互动，写成一句话；told = true 时记下“已经告诉过了” */
  function touchNote(told = true) {
    const a = readArr('touches.json'), since = Math.max(Number(read('touches-told.json', { at: 0 }).at) || 0, NOW() - 6 * H), xs = a.filter((x) => x && x.at > since)
    if (!xs.length) return ''
    const n = (k) => xs.filter((x) => x.k === k).length, last = xs.at(-1).at, mins = Math.max(1, Math.round((NOW() - last) / 60000))
    const parts = [n('feed') ? (() => { const f = foodOf(persona()); return ({ coin: '送了你 ', sip: '给你泡了 ', bite: '喂了你 ' })[foodKind(persona())] + n('feed') + ' ' + f.unit + f.name })() : '', n('pet') ? '摸了你的头 ' + n('pet') + ' 次' : ''].filter(Boolean).join('、')
    if (told) write('touches-told.json', { at: NOW() })
    return '用户在助理页' + parts + '（最近一次在 ' + (mins < 60 ? mins + ' 分钟' : Math.round(mins / 60) + ' 小时') + '前）。你可以自然地提一句（道谢、说好吃、撒个娇），别每次都提，也别像念记录。'
  }

  // 每天的小统计（写日记用）
  const today = () => new Date().toLocaleDateString('sv-SE') // YYYY-MM-DD，本地时区
  function tally(k) { const d = read('days.json', {}); const t = today(); d[t] = { ...(d[t] ?? {}), [k]: ((d[t] ?? {})[k] ?? 0) + 1 }; const keys = Object.keys(d).sort().slice(-30); write('days.json', Object.fromEntries(keys.map((x) => [x, d[x]]))) }

  // 日记：她想写的时候写（写不写、写多长由她按人设自己定；写“关于她自己的一天”，不写用户的隐私细节），App 打开时补写昨天的
  let writing = null
  async function diaryTick(recentTopics = []) {
    if (writing || !askModel) return
    const list = readArr('diary.json'), days = read('days.json', {}), firstDay = [...Object.keys(days), ...list.map((x) => x.date)].sort()[0] // 这个角色第一天有动静（之前的日子不补）
    if (!firstDay) return
    // 要补的那天：最近 3 天里还没写、也没决定“不写”的，从最近的开始（以前只看“昨天”而且要那天聊过——隔一天没打开助理页就永远漏了）
    const y = [1, 2, 3].map((k) => new Date(Date.now() - k * 86400_000).toLocaleDateString('sv-SE')).find((d) => !list.some((x) => x.date === d) && !days[d]?.diarySkipped && d >= firstDay)
    if (!y) return
    writing = (async () => {
      const p = persona(), m = tone(), s = days[y] ?? {}
      const facts = `那天：和用户聊了 ${s.turns ?? 0} 轮${s.errors ? `，有 ${s.errors} 次没做成` : ''}；被摸了 ${s.pets ?? 0} 次，吃了 ${s.feeds ?? 0} ${foodOf(p).unit}${foodOf(p).name}。聊过的事（只当背景，不要逐条复述）：${recentTopics.slice(0, 6).join('；') || '没记下'}。现在的心情：${m.line}。`
      const text = await askModel(`你是${p.name}。${p.personality}\n\n如果你想写，就用你自己的口吻写一篇日记（第一人称“我”，长短随你：一句话也行，多写几句也行），记你自己的这一天：心情、做了什么、一个念头。不想写、或者那天没什么可写的，就只回“不写”两个字——但这是你的日记，一般都会写几句；那天和用户没怎么说话，也可以写写自己在等什么、想什么。写什么完全看你这个角色的性格，不用勉强。不要写日期标题，不要编没发生的大事，不要提“AI”“模型”。\n\n${facts}`)
      const t = String(text || '').trim().slice(0, 800)
      if (/^[“"]?不写[”"。.！!]?$/.test(t)) { days[y] = { ...(days[y] ?? {}), diarySkipped: true }; write('days.json', days); log(y + ' 她不想写日记'); return }
      if (t) { list.push({ date: y, text: t, who: p.name, at: NOW() }); write('diary.json', list.slice(-60)); log('写好了 ' + y + ' 的日记') }
    })().catch((e) => log('写日记失败：', e?.message)).finally(() => { writing = null })
  }

  // 给模型的附注：人设（变了、或每 12 轮）+ 语气（每轮）+ 世界书（聊到才加）。用户看不到，也不进对话记录的显示
  let lastInjected = 0, sinceFull = 99
  function wrap(text, lane = 'life', sec = null) {
    const p = persona(), { tone: tn } = tone()
    if (lane === 'work') { // 会话页的工作秘书：固定的工作风格，不带陪伴人设；有多个工作秘书时用当前这个的名字和做事风格
      const nm = sec?.name || '工作秘书', st = sec?.style ? '\n这个工作秘书的做事风格（用户定的，照着做）：' + sec.style : ''
      const au = aboutUser()
      return '[App 附注，不是用户说的话，不要提到它：\n' + (au ? au + '\n' : '') + '你现在是会话页里的工作秘书“' + nm + '”：只管工作、任务、日程、资料和派活给电脑。简洁、有条理、先结论，不闲聊、不撒娇、不发贴纸。用户聊到私人生活，简短回应后建议去“助理”页和 ' + p.name + ' 聊。要隔一阵做一次、有期限、最后要交结果或总结的事（盯几天新闻、盯价格、慢慢做完一件事），用 long_task_start 开长任务，不要拆成几个 schedule_create；一次要查好几样、或者几件互不相干的事，用子 Agent（subagent 工具）同时开几个分头做，最后汇总，别一件一件排着做；派给电脑上的 Agent 的几件不相干的活也可以一起派，电脑那边会各开一个会话同时做。只有没有尽头的简单提醒才用 schedule_create。你还能用工具看和管用户 App 里的东西（按用户给你的权限，没权限时工具会说，照实转告用户去 设置 › 权限与审批 开）：app_settings、set_setting（设置）；contacts_list、read_chat、manage_friend、send_message（好友和聊天）；manage_group（群）；agents_list、set_agent_model（电脑和 Agent）。不要说没有接口。' + st + ']\n\n用户说：\n' + text
    }
    const full = sinceFull >= 12 || lastInjected !== (p.updatedAt ?? 1)
    sinceFull = full ? 1 : sinceFull + 1; lastInjected = p.updatedAt ?? 1
    const wb = String(p.worldbook || '').split('\n').map((l) => l.split('|')).filter((x) => x.length >= 2)
      .filter(([keys]) => keys.split(/[,，、]/).map((k) => k.trim()).filter(Boolean).some((k) => k === '*' || text.toLowerCase().includes(k.toLowerCase()))).map(([k, ...v]) => '- ' + (k.trim() === '*' ? '' : k.trim() + '：') + v.join('|').trim()).slice(0, 8)
    const parts = []
    if (full) parts.push(`你的人设（名字：${p.name}）：\n${p.personality}` + (p.scenario ? `\n\n场景：${p.scenario}` : '') + (p.examples ? `\n\n说话的样子（只学语气，不要照抄）：\n${p.examples}` : ''))
    { const au = aboutUser(); if (au) parts.push(au) }
    if (full) parts.push('你有自己的日记本：每天晚上想写就写一篇（用户在“小本子”里能看到）。想看自己以前写过什么、或者想重温自己的人设，用工具 my_diary。')
    if (full) parts.push('你的样子：你在鱼Sho App 的“助理”页有一个看得见的形象，用户每次打开那一页都能看到你，还能摸你的头、戳你的脸、长按抱你，也能' + ({ coin: '送你' + (p.food?.name || '宝贝') + '（是你珍藏的，不是吃的）', sip: '给你泡' + (p.food?.name || '一杯喝的'), bite: '喂你' + (p.food?.name ? '吃' + p.food.name : '吃东西') })[foodKind(p)] + '。这些互动发生时，附注里会告诉你。用户提到“你的样子”“你的形象”时，说的就是它。')
    if (wb.length) parts.push('相关的设定：\n' + wb.join('\n'))
    parts.push('你此刻的状态：' + tn + '。')
    try { const t = touchNote(); if (t) parts.push(t) } catch {} // 出错也不能让整轮对话失败
    { const st = statusNow(); parts.push('你在助理页显示的状态：' + (st ? '“' + st.text + '”（你自己设的）' : '没设（显示按心情算的那句）') + '。心情、在做的事变了就用工具 set_status 换一个（可以从 ' + STATUS_PRESETS.join('、') + ' 里选，也可以自己写 6 个字以内）；不用每次都换。') }
    parts.push('说话的样子：像真人发消息，大白话、短句，非必要别写长；简单的话简单说（“好”“知道啦”“晚安”就直接说），别故意说得有分量、文绉绉，少用“这话”“这事”“我认”这种腔调和金句。情绪按人设自然带出来。用户要你整理资料、做表、写长东西时照常写清楚。')
    parts.push('你能做的事（直接用对应的工具，不要说没有接口；某样没权限时工具会告诉你，照实转告用户去哪开）：看 App 的设置和在哪改（app_settings）、改几项设置（set_setting）；看好友和群（contacts_list）、看聊天记录（read_chat）；看电脑和 Agent（agents_list）、给 Agent 换模型（set_agent_model）；给好友或群发消息（send_message）、管好友（manage_friend）、管群（manage_group）；换你左上角的状态（set_status）；看工作秘书在忙什么（work_overview）。管理类、要跑很多步的事，可以用 ask_secretary 交给工作秘书去做。')
    parts.push('你在“助理”页陪用户（生活、心情、日常）。工作上的事由会话页的工作秘书管：想知道用户工作上在忙什么，用工具 work_overview 看；不要把工作细节一股脑讲给用户，除非用户问。')
    return `[App 附注，不是用户说的话，不要提到它：\n${parts.join('\n\n')}]\n\n用户说：\n${text}`
  }

  // ── 主动找你：只在生活线；离上次互动随机 3–8 小时；免打扰时段（默认 22:30–8:30）不找；每天最多 3 次；
  //    找了你没回，最多再找一次，然后一直等你。可以在助理页关掉
  const rnd = () => (3 + Math.random() * 5) * H
  const lookOf = () => { const id = active(); return ownAvatar(id) || !BUILTIN[id] ? 'custom' : id }
  // 主动找你的几项跟着角色走（这个角色没设过的，沿用以前全局的那一份）；勿扰时段、台词这些是你的，全局一份
  const REACH_KEYS = ['reachOut', 'reachLevel', 'custom', 'topics', 'avoid']
  const prefs = () => {
    const g = read('prefs.json', { reachOut: true, reachLevel: 'high', quietFrom: '22:30', quietTo: '08:30' }), rp = read('reach-prefs.json', null)
    const own = rp && typeof rp === 'object' ? Object.fromEntries(REACH_KEYS.filter((k) => rp[k] !== undefined).map((k) => [k, rp[k]])) : {}
    return { ...g, ...own, char: active(), look: lookOf() }
  }
  // 可调的项：主动程度（关 / 低 / 中 / 高 / 自定义）、自定义的“每天最多几次、两次至少隔多少分钟”、免打扰时段、能主动聊什么、不要她做的事
  const TOPICS = ['work', 'life', 'care', 'chat'] // 工作进度 / 生活和惦记的事 / 关心问候 / 闲聊分享
  const hhmm = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
  const setPrefs = (p) => {
    if (p.look === 'sho' || p.look === 'dafeiyu') switchChar(p.look); if (p.char) switchChar(p.char)
    const { look, char, ...rest } = prefs(), n = { ...rest, char: active() }, before = JSON.stringify(REACH_KEYS.map((k) => n[k]))
    if (typeof p.reachOut === 'boolean') n.reachOut = p.reachOut
    if (['high', 'mid', 'low', 'custom'].includes(p.reachLevel)) n.reachLevel = p.reachLevel
    if (hhmm(p.quietFrom)) n.quietFrom = p.quietFrom; if (hhmm(p.quietTo)) n.quietTo = p.quietTo
    if (typeof p.quietOff === 'boolean') n.quietOff = p.quietOff
    if (p.custom && typeof p.custom === 'object') n.custom = { cap: Math.max(0, Math.min(99, Math.round(Number(p.custom.cap ?? n.custom?.cap ?? 6)))), gapMin: Math.max(10, Math.min(24 * 60, Math.round(Number(p.custom.gapMin ?? n.custom?.gapMin ?? 120)))) }
    if (p.topics && typeof p.topics === 'object') n.topics = Object.fromEntries(TOPICS.map((k) => [k, p.topics[k] !== false]))
    if (Array.isArray(p.avoid)) n.avoid = p.avoid.map((x) => String(x).trim().slice(0, 80)).filter(Boolean).slice(-20)
    if (typeof p.followUps === 'boolean') n.followUps = p.followUps
    if (typeof p.selfLines === 'boolean') n.selfLines = p.selfLines // 让她自己想改台词就改（默认开）
    // 主动找你那几项写进当前角色自己的 reach-prefs.json；全局 prefs.json 里的旧值不动（别的角色没设过时还用它）
    const g = read('prefs.json', {}), rp = Object.fromEntries(REACH_KEYS.filter((k) => n[k] !== undefined).map((k) => [k, n[k]]))
    if (JSON.stringify(REACH_KEYS.map((k) => n[k])) !== before || read('reach-prefs.json', null)) write('reach-prefs.json', rp)
    write('prefs.json', { ...g, ...Object.fromEntries(Object.entries(n).filter(([k]) => !REACH_KEYS.includes(k))) }); return prefs()
  }
  const topicOn = (k) => prefs().topics?.[k] !== false
  const reach = () => read('reach.json', { nextAt: NOW() + rnd(), day: today(), count: 0, unanswered: 0 })
  function quiet(d = new Date()) {
    const { quietFrom, quietTo, quietOff } = prefs(), m = d.getHours() * 60 + d.getMinutes()
    if (quietOff) return false
    const [a, b] = [quietFrom, quietTo].map((t) => { const [h, mm] = t.split(':').map(Number); return h * 60 + mm })
    return a > b ? m >= a || m < b : m >= a && m < b
  }
  /** 用户在生活线说了话：重新算下一次 */
  const userTalked = () => write('reach.json', { ...reach(), nextAt: NOW() + rnd(), unanswered: 0, userAt: NOW() })
  // 主动程度：两次之间至少隔多久（从上次互动算起，谁先说都算）、一天最多几次（只是防刷屏的安全线）
  const LEVEL = { high: { gap: 40 * 60_000, cap: 12 }, mid: { gap: 2 * H, cap: 6 }, low: { gap: 5 * H, cap: 3 } }
  const levelOf = (pf) => pf.reachLevel === 'custom' ? { gap: (pf.custom?.gapMin ?? 120) * 60_000, cap: pf.custom?.cap === 0 ? Infinity : pf.custom?.cap ?? 6 } : LEVEL[pf.reachLevel] ?? LEVEL.high
  /** 现在适不适合主动开口（不改状态）。events：外面看到的“有事”（做完的活、早上还没来过……），有事时间隔可以短一点 */
  function dueReach(events = []) {
    const pf = prefs(); if (!pf.reachOut) return false
    events = events.filter((e) => topicOn(e.topic ?? 'life'))
    if (quiet() && !events.some((e) => e.urgent && e.topic === 'life' && e.commit)) return false // 免打扰时段：只有你自己约好的时间点（比如“明早 7 点叫我”）才破例
    const lv = levelOf(pf), r = reach(), d = r.day === today() ? r : { ...r, day: today(), count: 0 }
    if (d.count >= lv.cap) return false
    if (!events.length && !topicOn('chat') && !topicOn('care')) return false // 闲聊和关心都关了：没事就不开口
    const last = Math.max(r.lastAt ?? 0, r.userAt ?? 0)
    const gap = Math.min(8 * H, lv.gap * Math.pow(2, Math.min(4, d.unanswered ?? 0))) // 没回：间隔翻倍，但不会停
    const need = events.some((e) => e.urgent) ? Math.min(gap, 15 * 60_000) : events.length ? gap * 0.6 : gap
    return NOW() - last >= need
  }
  /** 找过了：记一次，连同这次为什么找（设置页“她最近为什么找你”里看得到） */
  function reached(events = []) {
    const r = reach(), d = r.day === today() ? r : { ...r, day: today(), count: 0 }
    write('reach.json', { ...d, count: d.count + 1, unanswered: d.unanswered + 1, nextAt: NOW() + rnd(), lastAt: NOW() }); tally('reach')
    const why = events.filter((e) => topicOn(e.topic ?? 'life')).map((e) => e.text)
    write('reach-log.json', [...readArr('reach-log.json'), { at: NOW(), why: why.length ? why : ['没什么特别的事，想到你了'] }].slice(-30))
    for (const e of events) if (e.commit) updateCommit(e.commit, { status: 'done', doneAt: NOW() })
  }
  function reachPrompt(events = []) {
    const r = reach(), p = persona(), pf = prefs(), lv = pf.reachLevel ?? 'high'
    events = events.filter((e) => topicOn(e.topic ?? 'life'))
    const ev = events.length ? '\n\n这会儿看到的事（你自己判断哪件值得提，别一口气全说；“你惦记的事”是你之前答应过 ta 的，到点了就去做——需要的话先用工具查好再说，比如天气、路况）：\n' + events.map((e) => '- ' + e.text).join('\n') : ''
    const how = { high: '你是陪伴型的，主动一点：想到就说，像会主动发消息的好朋友。', mid: '适度主动：有点事或者有个念头时才说。', low: '克制一点：只有真的有事才说。', custom: '按 ta 设的频率来，有事优先。' }[lv] ?? ''
    const can = [topicOn('care') ? '关心一下 ta' : '', topicOn('chat') ? '分享一个小念头、接着你们上次聊的话题' : ''].filter(Boolean).join('、')
    const avoid = pf.avoid?.length ? '\n\nta 说过不喜欢你这样（一定避开）：' + pf.avoid.map((x) => '「' + x + '」').join('、') : ''
    const skip = events.some((e) => e.commit) ? '\n\n“你惦记的事”是你答应过 ta 的，现在就是约好的时间：一定要说（需要的话先用工具查好，比如天气），不能跳过。' : '\n\n如果这会儿实在没什么值得说的' + (can ? '（也没什么想分享、想关心的）' : '') + '，只回复：[跳过]'
    if (r) return `[App 附注，不是用户说的话，不要提到它：你现在主动给用户发一条消息。${how}按你的人设和语气，一两句，自然，不要客套开场，不要每次都问“在干嘛”。可以：提醒或跟进下面看到的事${can ? '、' + can : ''}。${r.unanswered ? '你上次主动找 ta，ta 还没回：这次轻一点，不要追问。' : ''}现在是 ${new Date().toLocaleString('zh-CN', { weekday: 'long', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}。${ev}${avoid}${skip}]`
    return `[App 附注，不是用户说的话，不要提到它：用户有一阵没来找你了，你主动发一条消息。像朋友随手发的那样：一两句，自然，不要客套开场。可以问候、分享一个小念头，或者关心一下 ta 最近忙的事（想知道就用 work_overview 看一眼，但别把工作细节摊开讲）。${r.unanswered ? '你上次主动找 ta，ta 还没回：这次轻一点，不要追问、不要让 ta 有负担。' : ''}不要说“你好久没理我了”这种话。可以带一张贴纸。]\n\n（${p.name}主动发消息）`
  }

  // ── 她惦记的事（承诺账本）：从聊天里记下以后要跟进的事——“周六去爬山”→ 周六早上提醒带水、看天气。到点了进“主动找你”的判断，做完标成已办
  //    [{ id, what（要做什么）, about（为什么，原话摘要）, due（毫秒）, status: 'open' | 'done' | 'dropped', at }]
  const commits = () => readArr('commits.json')
  const saveCommits = (xs) => write('commits.json', xs.slice(-200))
  function addCommits(xs = []) {
    const now = NOW(), cur = commits(), added = []
    for (const x of xs) {
      const due = Number(x.due); if (!x.what || !Number.isFinite(due) || due < now - 3600_000 || due > now + 400 * 24 * H) continue
      const what = String(x.what).trim().slice(0, 120); if (cur.some((c) => c.status === 'open' && c.what === what)) continue
      const c = { id: 'c' + now.toString(36) + Math.random().toString(36).slice(2, 5), what, about: String(x.about ?? '').trim().slice(0, 160), due, status: 'open', at: now }
      cur.push(c); added.push(c)
    }
    if (added.length) saveCommits(cur)
    return added
  }
  function updateCommit(id, patch) { const xs = commits(), c = xs.find((x) => x.id === id); if (!c) return null; Object.assign(c, patch); saveCommits(xs); return c }
  const dueCommits = () => commits().filter((c) => c.status === 'open' && c.due <= NOW() && NOW() - c.due < 12 * H)
  const reachLog = () => readArr('reach-log.json').slice(-10).reverse()

  // 她自己设的状态（助理页左上角）：从预设里选，或者自己写 6 个字以内。12 小时内设过就显示它，没有就显示按心情算的那句
  const STATUS_PRESETS = ['心情很好', '开心', '很想你', '在忙', '工作中', '有点烦', '有点低落', '难过', '烦躁', '困了', '饿了']
  function setStatus(text) {
    const t = String(text ?? '').replace(/[\u0000-\u001f<>\[\]]/g, '').replace(/\s+/g, '').slice(0, 6)
    if (!t) { write('status.json', {}); return null }
    write('status.json', { text: t, at: NOW() }); return t
  }
  const statusNow = () => { const s = read('status.json', {}); return s.text && NOW() - (s.at ?? 0) < 12 * H ? s : null }
  function state() {
    const b = bond(), m = mood(), t = tone(m), st = statusNow()
    return { status: st, statusPresets: STATUS_PRESETS, prefs: prefs(), persona: persona(), chars: chars(), char: active(), isDefault: !fs.existsSync(CF('persona.json')), hasAvatar: !!avatarFile(), mood: { line: t.line, face: t.face }, bond: { points: b.points, treats: b.treats, turns: b.turns, pets: b.pets, feeds: b.feeds, petWait: Math.max(0, b.lastPetAt + PET_CD - NOW()), feedWait: Math.max(0, b.lastFeedAt + FEED_CD - NOW()), ...level(b.points) }, diary: readArr('diary.json').slice(-14).reverse() }
  }

  return { foodKind: (p0 = persona()) => foodKind(p0), me, setMe, syncMeAll, userName, aboutUser, setStatus, statusNow, STATUS_PRESETS, touchNote, liveFile, setLive, clearLive, chars, switchChar, newChar, deleteChar, active, lines, setLines, linesStale, setAvatar, setStateImage, clearStateImage, stateFile, clearAvatar, prefs, setPrefs, userTalked, dueReach, reached, reachPrompt, commits, addCommits, updateCommit, dueCommits, reachLog, persona, setPersona, resetPersona, importCard, avatarFile, mood, tone, bond, pet, feed, turnDone, wrap, state, diaryTick, seen: () => nudge({}, true) }
}
