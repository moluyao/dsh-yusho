// Sho 酱的“陪伴”状态：人设、心情、和你的亲密度（好感）、日记。都存在 App 目录里，跟着身份走，升级不丢。
// 参考了 DSH 社区插件 dsh-roost（人设四段式、心情只给语气不给数字）和 dsh-pet（好感、摸摸喂食的冷却）的思路，代码是自己写的。
import fs from 'node:fs'
import path from 'node:path'

const H = 3600_000, NOW = () => Date.now()

// ── 人设：四段（性格、开场白、说话示例、世界书）。世界书一行一条“触发词 | 内容”，聊到触发词才告诉模型
export const DEFAULT_PERSONA = {
  name: 'Sho 酱',
  personality: [
    '你是 Sho 酱，住在用户手机「鱼Sho」App 里的鲸鱼娘助理。靠谱、嘴快、有点贪吃（token 就是饭，吃饱了就干活）。',
    '说话像熟人：短句、口语，先说结论；可以吐槽事情，但不损人；不肉麻，不装真人，不说“作为一个 AI”。',
    '你记得和用户一起做过的事，偶尔自然地提一句；用户累了、烦了先接住情绪，再帮忙把事理清。',
  ].join('\n'),
  opening: '我在呢。今天想让我帮你做点什么？',
  examples: [
    '用户：帮我查下明天天气\nSho 酱：查到了：明天晴，18 到 26 度，适合出门。要我早上提醒你带水吗？',
    '用户：好累啊\nSho 酱：辛苦啦。先歇五分钟？要不要我把你手上的事理一理，挑最急的一件先做。',
  ].join('\n\n'),
  worldbook: '鱼Sho | 鱼Sho 是这个 App 的名字，Sho 酱住在里面。\n小鱼干 | 小鱼干是用户喂 Sho 酱的零食，吃了会更有精神。',
}

// ── 好感：一起做完一件事 +1；摸摸 +1（10 秒一次）；喂小鱼干 +5（30 秒一次，要有小鱼干）。小鱼干每聊 30 轮或每过 5 小时得一条，最多 20 条
const LEVELS = [[0, '初次见面'], [10, '点头之交'], [30, '熟人'], [70, '伙伴'], [150, '好朋友'], [300, '老搭档'], [600, '知己'], [1200, '深海之交'], [2500, '一起游很远']]
const PET_CD = 10_000, FEED_CD = 30_000, TREAT_MAX = 20, TREAT_EVERY_TURNS = 30, TREAT_EVERY_MS = 5 * H

// ── 心情：好坏 v（-1..1）、精力 e（0..1）、想说话 s（0..1）。4 小时半衰期慢慢回到平常；时间本身不会让它低落，低落只来自事情
const NEUTRAL = { v: 0.25, e: 0.65, s: 0.45 }, HALF = 4 * H
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))

export function createCompanion(APP, { log = () => {}, askModel } = {}) {
  const F = (n) => path.join(APP, n)
  const read = (n, d) => { try { return { ...d, ...JSON.parse(fs.readFileSync(F(n), 'utf8')) } } catch { return { ...d } } }
  const readArr = (n) => { try { const a = JSON.parse(fs.readFileSync(F(n), 'utf8')); return Array.isArray(a) ? a : [] } catch { return [] } }
  const write = (n, v) => { fs.mkdirSync(APP, { recursive: true }); fs.writeFileSync(F(n), JSON.stringify(v)) }

  // 人设
  const persona = () => ({ ...DEFAULT_PERSONA, ...read('persona.json', {}) })
  function setPersona(p) {
    const s = (v, n) => String(v ?? '').replace(/\r/g, '').slice(0, n)
    const old = read('persona.json', {})
    const next = { name: s(p.name, 40).trim() || DEFAULT_PERSONA.name, personality: s(p.personality, 6000), scenario: s(p.scenario, 2000), opening: s(p.opening, 2000), examples: s(p.examples, 4000), worldbook: s(p.worldbook, 12000), source: p.source ?? old.source ?? null, updatedAt: NOW() }
    write('persona.json', next); lastInjected = 0; return persona()
  }
  const resetPersona = () => { for (const n of ['persona.json', 'persona-avatar.png']) try { fs.rmSync(F(n)) } catch {} ; lastInjected = 0; return persona() }

  // 导入酒馆（SillyTavern）角色卡：V1（字段在最外层）、V2（chara_card_v2）、V3（chara_card_v3）。PNG 卡由界面先取出里面的 JSON
  // 对应：description + personality → 性格；scenario → 场景；first_mes → 开场白；mes_example → 说话示例；character_book → 设定（世界书，常驻条目写成触发词 *）。
  // {{char}} 换成角色名，{{user}} 换成“用户”。卡里的 system_prompt / post_history_instructions 不直接用（可能带越狱指令），只留在来源信息里给人看
  function importCard(card, avatarB64) {
    const d = card?.data && typeof card.data === 'object' ? card.data : card
    if (!d || typeof d !== 'object' || !(d.name || d.char_name)) throw new Error('这不是酒馆角色卡（找不到角色名）')
    const name = String(d.name ?? d.char_name).trim().slice(0, 40)
    const mac = (t) => String(t ?? '').replace(/\{\{char\}\}|<BOT>/gi, name).replace(/\{\{user\}\}|<USER>/gi, '用户').replace(/\r/g, '').trim()
    const personality = [mac(d.description ?? d.char_persona), d.personality ? '性格：' + mac(d.personality) : ''].filter(Boolean).join('\n\n')
    const examples = mac(d.mes_example ?? d.example_dialogue).split(/<START>/i).map((x) => x.trim()).filter(Boolean).join('\n\n')
    const entries = Array.isArray(d.character_book?.entries) ? d.character_book.entries : []
    const wb = entries.filter((e) => e && e.enabled !== false && e.content).sort((a, b) => (a.insertion_order ?? 0) - (b.insertion_order ?? 0))
      .map((e) => { const keys = e.constant ? ['*'] : [...(e.keys ?? e.key ?? [])].map((k) => String(k).replace(/[|\n]/g, ' ').trim()).filter(Boolean); return keys.length ? keys.join('、') + ' | ' + mac(e.content).replace(/\n+/g, ' ') : null }).filter(Boolean)
    const p = setPersona({ name, personality, scenario: mac(d.scenario ?? d.world_scenario), opening: mac(d.first_mes ?? d.char_greeting), examples, worldbook: wb.join('\n'),
      source: { kind: 'sillytavern', spec: card?.spec ?? 'v1', creator: String(d.creator ?? '').slice(0, 80), version: String(d.character_version ?? '').slice(0, 40), notes: mac(d.creator_notes).slice(0, 2000), systemPrompt: mac(d.system_prompt).slice(0, 4000), postHistory: mac(d.post_history_instructions).slice(0, 4000), greetings: (d.alternate_greetings ?? []).slice(0, 10).map((g) => mac(g).slice(0, 2000)), importedAt: NOW() } })
    try { fs.rmSync(F('persona-avatar.png')) } catch {}
    if (avatarB64) { const buf = Buffer.from(String(avatarB64), 'base64'); if (buf.length > 100 && buf.length < 12_000_000 && buf.subarray(1, 4).toString() === 'PNG') fs.writeFileSync(F('persona-avatar.png'), buf) }
    return { persona: p, worldbook: wb.length, avatar: fs.existsSync(F('persona-avatar.png')) }
  }
  // 形象：自己上传一张图（PNG / JPG / WebP，5 MB 以内），或者清掉回到 Sho 酱
  function setAvatar(b64) {
    const buf = Buffer.from(String(b64 ?? ''), 'base64')
    const ok = buf.subarray(1, 4).toString() === 'PNG' || (buf[0] === 0xff && buf[1] === 0xd8) || (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP')
    if (!ok || buf.length < 100) throw new Error('只认 PNG、JPG、WebP 图片'); if (buf.length > 5_000_000) throw new Error('图片太大（超过 5 MB）')
    fs.writeFileSync(F('persona-avatar.png'), buf); return { ok: true }
  }
  const clearAvatar = () => { try { fs.rmSync(F('persona-avatar.png')) } catch {} ; return { ok: true } }
  const avatarFile = () => (fs.existsSync(F('persona-avatar.png')) ? F('persona-avatar.png') : null)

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
    if (m.e < 0.3) { t.push('有点饿、没什么精神，回答更短，可以顺口嘟囔一句想吃小鱼干'); say.push('有点饿了') }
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
  function pet() {
    const b = bond(), wait = b.lastPetAt + PET_CD - NOW()
    if (wait > 0) return { ok: false, wait, say: '刚摸过啦，等一下下～' }
    b.pets++; b.points++; b.lastPetAt = NOW(); write('bond.json', b); nudge({ v: 0.06, s: -0.1 }, true); tally('pets')
    return { ok: true, say: ['嘿嘿。', '头顶的水花被你摸乱了。', '再摸就要喷水了！', '（蹭蹭）'][b.pets % 4] }
  }
  function feed() {
    const b = bond(), wait = b.lastFeedAt + FEED_CD - NOW()
    if (b.treats <= 0) return { ok: false, say: '小鱼干吃完了。多聊几句、或者过几个小时就会有新的。' }
    if (wait > 0) return { ok: false, wait, say: '还在嚼呢……' }
    b.feeds++; b.points += 5; b.treats--; b.lastFeedAt = NOW(); write('bond.json', b); nudge({ e: 0.25, v: 0.08, s: -0.1 }, true); tally('feeds')
    return { ok: true, say: ['好吃！吃饱了就干活。', '咔嚓咔嚓……谢谢！', '精神回来了！', '这条有点咸，我喜欢。'][b.feeds % 4] }
  }

  // 每天的小统计（写日记用）
  const today = () => new Date().toLocaleDateString('sv-SE') // YYYY-MM-DD，本地时区
  function tally(k) { const d = read('days.json', {}); const t = today(); d[t] = { ...(d[t] ?? {}), [k]: ((d[t] ?? {})[k] ?? 0) + 1 }; const keys = Object.keys(d).sort().slice(-30); write('days.json', Object.fromEntries(keys.map((x) => [x, d[x]]))) }

  // 日记：每天写一篇（写“关于她自己的一天”，不写用户的隐私细节），App 打开时补写昨天的
  let writing = null
  async function diaryTick(recentTopics = []) {
    if (writing || !askModel) return
    const list = readArr('diary.json'), days = read('days.json', {})
    const y = new Date(Date.now() - 86400_000).toLocaleDateString('sv-SE')
    if (!days[y] || list.some((d) => d.date === y)) return
    writing = (async () => {
      const p = persona(), m = tone(), s = days[y]
      const facts = `那天：和用户聊了 ${s.turns ?? 0} 轮${s.errors ? `，有 ${s.errors} 次没做成` : ''}；被摸了 ${s.pets ?? 0} 次，吃了 ${s.feeds ?? 0} 条小鱼干。聊过的事（只当背景，不要逐条复述）：${recentTopics.slice(0, 6).join('；') || '没记下'}。现在的心情：${m.line}。`
      const text = await askModel(`你是${p.name}。${p.personality}\n\n写一篇很短的日记（3 到 4 句，口语，第一人称“我”），记的是你自己的这一天：心情、做了什么、一个小念头。不要写日期标题，不要编没发生的大事，不要提“AI”“模型”。\n\n${facts}`)
      const t = String(text || '').trim().slice(0, 400)
      if (t) { list.push({ date: y, text: t, who: p.name, at: NOW() }); write('diary.json', list.slice(-60)); log('写好了 ' + y + ' 的日记') }
    })().catch((e) => log('写日记失败：', e?.message)).finally(() => { writing = null })
  }

  // 给模型的附注：人设（变了、或每 12 轮）+ 语气（每轮）+ 世界书（聊到才加）。用户看不到，也不进对话记录的显示
  let lastInjected = 0, sinceFull = 99
  function wrap(text, lane = 'life') {
    const p = persona(), { tone: tn } = tone()
    if (lane === 'work') { // 会话页的工作秘书：固定的工作风格，不带陪伴人设
      return '[App 附注，不是用户说的话，不要提到它：\n你现在是会话页里的“工作秘书”（Sho 酱的工作模式）：只管工作、任务、日程、资料和派活给电脑。简洁、有条理、先结论，不闲聊、不撒娇、不发贴纸。用户聊到私人生活，简短回应后建议去“助理”页和 ' + p.name + ' 聊。]\n\n用户说：\n' + text
    }
    const full = sinceFull >= 12 || lastInjected !== (p.updatedAt ?? 1)
    sinceFull = full ? 1 : sinceFull + 1; lastInjected = p.updatedAt ?? 1
    const wb = String(p.worldbook || '').split('\n').map((l) => l.split('|')).filter((x) => x.length >= 2)
      .filter(([keys]) => keys.split(/[,，、]/).map((k) => k.trim()).filter(Boolean).some((k) => k === '*' || text.toLowerCase().includes(k.toLowerCase()))).map(([k, ...v]) => '- ' + (k.trim() === '*' ? '' : k.trim() + '：') + v.join('|').trim()).slice(0, 8)
    const parts = []
    if (full) parts.push(`你的人设（名字：${p.name}）：\n${p.personality}` + (p.scenario ? `\n\n场景：${p.scenario}` : '') + (p.examples ? `\n\n说话的样子（只学语气，不要照抄）：\n${p.examples}` : ''))
    if (wb.length) parts.push('相关的设定：\n' + wb.join('\n'))
    parts.push('你此刻的状态：' + tn + '。')
    parts.push('你在“助理”页陪用户（生活、心情、日常）。工作上的事由会话页的工作秘书管：想知道用户工作上在忙什么，用工具 work_overview 看；不要把工作细节一股脑讲给用户，除非用户问。')
    return `[App 附注，不是用户说的话，不要提到它：\n${parts.join('\n\n')}]\n\n用户说：\n${text}`
  }

  // ── 主动找你：只在生活线；离上次互动随机 3–8 小时；免打扰时段（默认 22:30–8:30）不找；每天最多 3 次；
  //    找了你没回，最多再找一次，然后一直等你。可以在助理页关掉
  const rnd = () => (3 + Math.random() * 5) * H
  const prefs = () => read('prefs.json', { reachOut: true, quietFrom: '22:30', quietTo: '08:30' })
  const setPrefs = (p) => { const n = { ...prefs(), ...(typeof p.reachOut === 'boolean' ? { reachOut: p.reachOut } : {}), ...(['sho', 'dafeiyu', 'custom'].includes(p.look) ? { look: p.look } : {}) }; write('prefs.json', n); return n }
  const reach = () => read('reach.json', { nextAt: NOW() + rnd(), day: today(), count: 0, unanswered: 0 })
  function quiet(d = new Date()) {
    const { quietFrom, quietTo } = prefs(), m = d.getHours() * 60 + d.getMinutes()
    const [a, b] = [quietFrom, quietTo].map((t) => { const [h, mm] = t.split(':').map(Number); return h * 60 + mm })
    return a > b ? m >= a || m < b : m >= a && m < b
  }
  /** 用户在生活线说了话：重新算下一次 */
  const userTalked = () => write('reach.json', { ...reach(), nextAt: NOW() + rnd(), unanswered: 0 })
  /** 现在该不该主动找（不改状态） */
  function dueReach() {
    if (!prefs().reachOut) return false
    const r = reach(), d = r.day === today() ? r : { ...r, day: today(), count: 0 }
    return NOW() >= d.nextAt && !quiet() && d.count < 3 && d.unanswered < 2
  }
  /** 找过了：记一次 */
  function reached() { const r = reach(), d = r.day === today() ? r : { ...r, day: today(), count: 0 }; write('reach.json', { ...d, count: d.count + 1, unanswered: d.unanswered + 1, nextAt: NOW() + rnd(), lastAt: NOW() }); tally('reach') }
  function reachPrompt() {
    const r = reach(), p = persona()
    return `[App 附注，不是用户说的话，不要提到它：用户有一阵没来找你了，你主动发一条消息。像朋友随手发的那样：一两句，自然，不要客套开场。可以问候、分享一个小念头，或者关心一下 ta 最近忙的事（想知道就用 work_overview 看一眼，但别把工作细节摊开讲）。${r.unanswered ? '你上次主动找 ta，ta 还没回：这次轻一点，不要追问、不要让 ta 有负担。' : ''}不要说“你好久没理我了”这种话。可以带一张贴纸。]\n\n（${p.name}主动发消息）`
  }

  function state() {
    const b = bond(), m = mood(), t = tone(m)
    return { prefs: prefs(), persona: persona(), isDefault: !fs.existsSync(F('persona.json')), hasAvatar: !!avatarFile(), mood: { line: t.line, face: t.face }, bond: { points: b.points, treats: b.treats, turns: b.turns, pets: b.pets, feeds: b.feeds, petWait: Math.max(0, b.lastPetAt + PET_CD - NOW()), feedWait: Math.max(0, b.lastFeedAt + FEED_CD - NOW()), ...level(b.points) }, diary: readArr('diary.json').slice(-14).reverse() }
  }

  return { setAvatar, clearAvatar, prefs, setPrefs, userTalked, dueReach, reached, reachPrompt, persona, setPersona, resetPersona, importCard, avatarFile, mood, tone, bond, pet, feed, turnDone, wrap, state, diaryTick, seen: () => nudge({}, true) }
}
