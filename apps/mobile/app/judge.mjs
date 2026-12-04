// 工作助理替你判断“需要你”里的事。两种模式（设置在 judge-prefs.json）：
//   manual  全部人工：工作助理不替你决定，所有事都留给你；
//   assist  工作助理辅助：简单、没风险的她直接办（同意 / 拒绝），有风险、信息不够、拿不准的留给你。
// 判断过的每件事记在 judge-log.json（谁、什么事、她怎么定的、为什么、风险），“需要你”页上面的统计和中间的记录都从这里来；
// 你觉得她判错了，在右边跟她说，她把这条改成规矩记在 judge-rules.json，以后都按它来（judge-chat.json 是这段对话）。
// 现在判断的三类：加好友、群里别人叫你的 Agent、好友想和你的 Agent 聊（只用人设陪聊）。DSH 任务里的工具审批用 DSH 自带的“自动授权审查”
import fs from 'node:fs'
import path from 'node:path'

const KIND_RULES = {
  friend: '这件事是“有人想加用户为好友”。allow = 通过（同时给 TA 写备注 remark、打标签 tags，比如“同事”“家人”“陌生人”，从哪个群来的写进备注，比如“通过「爬山群」加的”）；deny = 忽略（明显的广告、诈骗、骚扰）；不认识、说不清来意、可能是骗子的 → ask。在用户的群里、来意说得清楚的才通过。',
  group: '这件事是“群里别人叫用户电脑上的 Agent 干活”（Agent 会在用户的电脑上跑）。allow = 同意这一次；deny = 拒绝。只读、无害、和群里正在聊的事有关的才 allow；要改文件、删东西、花钱、发消息给别人、看用户隐私的一律 ask；明显恶意的 deny。',
  agent: '这件事是“好友想和用户的 Agent 聊几句”（Agent 只用人设陪聊，看不到用户的记忆、聊天和文件，也不能做任何操作，风险很低）。allow = 让它这次回答；deny = 不让。普通聊天 allow；套用户隐私、骚扰的 deny；拿不准 ask。',
}
// 审批（12-01）：设置 › 审批 里某一项选了“由工作秘书判断”，事到了就马上判断一次（不等 15 秒一轮），allow 就批、deny 就拒、ask 就照常问用户
KIND_RULES.perm = '这件事是“用户派出去的活（在用户自己的电脑上跑的 Agent）要一个权限”。allow = 批准；deny = 拒绝。读文件、查资料、在任务的工作目录里改文件、跑测试和构建这类和任务目标一致的 allow；删除大量文件、动工作目录外的系统文件、花钱、对外发消息 / 发布、装来路不明的软件、和任务目标对不上的一律 ask。'
KIND_RULES.plan = '这件事是“工作秘书列好了一份计划，问要不要开始执行”。allow = 开始；ask = 留给用户看。计划步骤清楚、只在用户电脑上做、不花钱不对外的 allow；涉及删除、付费、对外发消息、改账号设置的 ask。'
KIND_RULES.manage = '这件事是“助理或工作秘书想替用户做一个管理操作”（给好友 / 群发消息、改备注、改设置、管群、给 Agent 换模型）。allow = 让它做；deny = 不让。用户明确交代过、内容平常的 allow；以用户名义对外说重要的话、踢人、解散、改隐私或账号设置的 ask。'
const TITLE = { friend: '加好友', group: '群里叫 Agent', agent: '好友找你的 Agent', perm: '派出去的活要权限', plan: '工作秘书的计划', manage: '助理 / 秘书的管理操作' }

export function createJudge({ dir, draft, log, ready, items, act }) {
  const F = (n) => path.join(dir, n)
  const rd = (n, d) => { try { return JSON.parse(fs.readFileSync(F(n), 'utf8')) } catch { return d } }
  const wr = (n, v) => { try { fs.writeFileSync(F(n), JSON.stringify(v)) } catch (e) { log('[判断] 存不上', n, e?.message) } }
  const defMode = process.env.SHOAL_PLATFORM === 'pc' ? 'assist' : 'manual'
  const prefs = () => ({ mode: defMode, ...rd('judge-prefs.json', {}) })
  const rules = () => rd('judge-rules.json', [])
  const logs = () => rd('judge-log.json', [])
  const chat = () => rd('judge-chat.json', [])
  const tried = new Map() // 模型出错的：过一会儿再试，最多 3 次
  let busy = false

  const parse = (out) => { const m = /\{[\s\S]*\}/.exec(String(out ?? '')); if (!m) throw new Error('没给出判断'); return JSON.parse(m[0]) }

  async function decide(it) {
    const sys = '你是用户的工作助理，替用户处理“等用户点头”的小事，判断完会直接执行，所以要稳。只输出一个 JSON 对象，不要别的字：' +
      '{"decision":"allow|deny|ask","risk":"low|mid|high","reason":"一句话说清为什么，给用户看","remark":"","tags":[]}。' +
      '原则：只有简单、明确、没风险的才 allow 或 deny；有风险、信息不够、拿不准，一律 ask，留给用户。宁可多问，不替用户冒险。\n' +
      KIND_RULES[it.kind] + '\n用户教过你的规矩（优先遵守）：\n' + (rules().map((r, i) => i + 1 + '. ' + r).join('\n') || '（还没有）')
    const j = parse(await draft(sys, it.facts, 300))
    const decision = ['allow', 'deny', 'ask'].includes(j.decision) ? j.decision : 'ask'
    const risk = ['low', 'mid', 'high'].includes(j.risk) ? j.risk : 'mid'
    return { decision: risk === 'high' && decision === 'allow' ? 'ask' : decision, risk, reason: String(j.reason ?? '').slice(0, 200), remark: String(j.remark ?? '').slice(0, 60), tags: (Array.isArray(j.tags) ? j.tags : []).map(String).filter(Boolean).slice(0, 4) }
  }

  async function tick() {
    if (busy || prefs().mode !== 'assist' || !ready()) return
    busy = true
    try {
      const done = new Set(logs().map((x) => x.key))
      for (const it of items().filter((x) => !done.has(x.key)).slice(0, 3)) {
        const n = tried.get(it.key) ?? 0; if (n >= 3) continue
        let d
        try { d = await decide(it) } catch (e) { tried.set(it.key, n + 1); log('[判断] 没判断成：', it.key, e?.message); continue }
        let ok = d.decision === 'ask', err = null
        if (!ok) { try { await act(it, d); ok = true } catch (e) { err = e?.message ?? String(e) } }
        const entry = { key: it.key, kind: it.kind, title: it.title, who: it.who ?? null, at: Date.now(), decision: err ? 'ask' : d.decision, risk: d.risk, reason: err ? d.reason + '（没办成：' + err + '，留给你）' : d.reason, remark: d.remark || null, tags: d.tags }
        wr('judge-log.json', [...logs(), entry].slice(-500))
        log('[判断]', TITLE[it.kind], it.title, '→', entry.decision, entry.reason)
      }
    } finally { busy = false }
  }
  setInterval(() => { tick().catch((e) => log('[判断] 出错', e?.message)) }, 15_000)
  setTimeout(() => { tick().catch(() => {}) }, 5_000)

  function stats() {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0)
    const today = logs().filter((x) => x.at >= d0.getTime())
    const c = { total: today.length, allow: 0, deny: 0, ask: 0, risky: 0 }
    for (const x of today) { c[x.decision]++; if (x.risk !== 'low') c.risky++ }
    return c
  }

  // 你跟她说“这条判错了 / 以后这样”：她改规矩（整理成短句，最多 30 条），再回你一句
  async function teach(text, ref) {
    const r0 = rules(), refEntry = ref ? logs().find((x) => x.key === ref) : null
    const sys = '你是用户的工作助理，替用户判断加好友、群里叫 Agent、好友找 Agent、派出去的活要权限、计划要不要开始、助理和秘书的管理操作这些事要不要同意。用户在纠正你或教你规矩。' +
      '把它整理进规矩表：合并重复、改掉冲突的旧条、每条一句短话、最多 30 条。只输出一个 JSON：{"reply":"一两句回复用户，说清你记住了什么","rules":["..."]}'
    const user = '现在的规矩：\n' + (r0.map((r, i) => i + 1 + '. ' + r).join('\n') || '（还没有）') + (refEntry ? '\n\n用户说的是这条判断：' + JSON.stringify({ 事: TITLE[refEntry.kind] + '：' + refEntry.title, 你的判断: refEntry.decision, 理由: refEntry.reason }) : '') + '\n\n用户说：' + String(text).slice(0, 1000)
    const j = parse(await draft(sys, user, 900))
    const next = (Array.isArray(j.rules) ? j.rules : r0).map((x) => String(x).trim().slice(0, 120)).filter(Boolean).slice(0, 30)
    wr('judge-rules.json', next)
    const reply = String(j.reply ?? '记住了').slice(0, 400)
    wr('judge-chat.json', [...chat(), { at: Date.now(), from: 'me', text: String(text).slice(0, 1000), ref: ref ?? null }, { at: Date.now(), from: 'ai', text: reply }].slice(-100))
    return { reply, rules: next }
  }

  return {
    view: () => ({ prefs: prefs(), stats: stats(), log: logs().slice(-120).reverse(), rules: rules(), chat: chat().slice(-60) }),
    setPrefs: (p) => { const m = p?.mode === 'manual' || p?.mode === 'assist' ? p.mode : prefs().mode; wr('judge-prefs.json', { ...rd('judge-prefs.json', {}), mode: m }); if (m === 'assist') setTimeout(() => tick().catch(() => {}), 200); return prefs() },
    setRules: (xs) => { const next = (Array.isArray(xs) ? xs : []).map((x) => String(x).trim().slice(0, 120)).filter(Boolean).slice(0, 30); wr('judge-rules.json', next); return next },
    teach,
    reasonOf: (key) => logs().find((x) => x.key === key) ?? null,
    // 审批交给工作秘书：马上判断一次，记进记录；判断不了（模型没配、出错）就当 ask，照常问用户
    async now(it) {
      let d
      try { if (!ready()) throw new Error('还没设置模型'); d = await decide(it) } catch (e) { d = { decision: 'ask', risk: 'mid', reason: '没判断成（' + (e?.message ?? e) + '），留给你', remark: '', tags: [] } }
      wr('judge-log.json', [...logs(), { key: it.key, kind: it.kind, title: it.title, who: it.who ?? null, at: Date.now(), decision: d.decision, risk: d.risk, reason: d.reason }].slice(-500))
      log('[判断]', TITLE[it.kind] ?? it.kind, it.title, '→', d.decision, d.reason)
      return d
    },
  }
}
