// 记忆：助理想记住关于你的事（喜好、习惯、常用的说法、重要的人和日子），先列出来问你，你点“记住”才算数。
//   记住的会附在每一轮的话前面（两边的助理都能用）；你可以在“助理 → 记忆”里看、删。
// 存在 App 目录的 memory.json：{ items: [{ id, text, at, from, status: 'pending' | 'kept' }] }
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'

const MAX_KEPT = 80, MAX_PENDING = 20

export function createMemory({ dir }) {
  const file = path.join(dir, 'memory.json')
  let items = []; try { items = JSON.parse(fs.readFileSync(file, 'utf8')).items ?? [] } catch {}
  const save = () => fs.writeFileSync(file, JSON.stringify({ items }))
  const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim()

  /** 助理提议记住几条：和已有的重复的跳过；返回真正新加的条数 */
  function propose(texts, from = 'work') {
    const have = new Set(items.map((x) => norm(x.text)))
    const add = (texts ?? []).map(norm).filter((t) => t && t.length <= 200 && !have.has(t)).slice(0, 5)
    for (const text of add) items.push({ id: 'm' + Date.now().toString(36) + randomBytes(2).toString('hex'), text, at: Date.now(), from, status: 'pending' })
    // 等确认的太多了：最早的先丢掉（没确认的不算数）
    const pend = items.filter((x) => x.status === 'pending')
    if (pend.length > MAX_PENDING) { const drop = new Set(pend.slice(0, pend.length - MAX_PENDING).map((x) => x.id)); items = items.filter((x) => !drop.has(x.id)) }
    save(); return add.length
  }
  function answer(ids, keep) {
    const set = new Set(ids)
    if (keep) for (const x of items) { if (set.has(x.id) && x.status === 'pending') { x.status = 'kept'; x.keptAt = Date.now() } }
    else items = items.filter((x) => !(set.has(x.id) && x.status === 'pending'))
    const kept = items.filter((x) => x.status === 'kept')
    if (kept.length > MAX_KEPT) { const drop = new Set(kept.slice(0, kept.length - MAX_KEPT).map((x) => x.id)); items = items.filter((x) => !drop.has(x.id)) }
    save()
  }
  function remove(id) { items = items.filter((x) => x.id !== id); save() }
  // ── 发生过的事（每天一条小结）：每天第一次打开时，把前一天两边的对话压成几句话。最近几天的小结附在每一轮前面，
  //    隔几天再聊、换了话题、会话被压缩过，她也接得上。存在 episodes.json：[{ date, text, at }]，最多留 60 天
  const efile = path.join(dir, 'episodes.json')
  let episodes = []; try { episodes = JSON.parse(fs.readFileSync(efile, 'utf8')) } catch {}
  const saveEp = () => fs.writeFileSync(efile, JSON.stringify(episodes.slice(-60)))
  const hasEpisode = (date) => episodes.some((e) => e.date === date)
  function addEpisode(date, text) { if (!text || hasEpisode(date)) return; episodes.push({ date, text: norm(text).slice(0, 400), at: Date.now() }); episodes.sort((a, b) => a.date.localeCompare(b.date)); saveEp() }
  const recentEpisodes = (n = 3) => episodes.slice(-n)
  /** 附在用户的话前面：记住的事 + 最近几天发生过的事（都没有就空） */
  function note() {
    const kept = items.filter((x) => x.status === 'kept'), ep = recentEpisodes(3)
    return (kept.length ? '[App 附注，不是用户说的话：你记得的关于用户的事（用户本人确认过的），用得上就自然地用，不要逐条复述：\n' + kept.map((x) => '- ' + x.text).join('\n') + ']\n\n' : '')
      + (ep.length ? '[App 附注，不是用户说的话：最近几天和用户之间发生过的事（你自己的记录，接话时用得上就用，不要复述）：\n' + ep.map((e) => '- ' + e.date + '：' + e.text).join('\n') + ']\n\n' : '')
  }
  const keptTexts = () => items.filter((x) => x.status !== 'gone').map((x) => x.text)
  const view = () => ({ pending: items.filter((x) => x.status === 'pending'), kept: items.filter((x) => x.status === 'kept').slice().reverse(), episodes: episodes.slice(-14).reverse() })
  function removeEpisode(date) { episodes = episodes.filter((e) => e.date !== date); saveEp() }
  return { propose, answer, remove, note, view, hasEpisode, addEpisode, removeEpisode, keptTexts }
}
