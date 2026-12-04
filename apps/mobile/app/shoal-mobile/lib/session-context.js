/**
 * 鱼Sho：每件任务的“工作秘书”和“交给谁”，作为 DSH 的运行时上下文交给模型（不往对话里插文字）。
 *
 * 用的是 DSH 自己的 agent/pre-step 钩子（和 @deepseek-ai/dsh-time-context 同一种做法）：每一步进模型之前，
 * 在这一批消息后面加一条来源是 yusho-session-context 的上下文。只在设置变了时加（打开、关掉、换了交给谁），没变不重复发。
 * 设置存在鱼Sho 内核里（电脑版界面上的开关、“交给谁”），内核把读取函数挂在 globalThis.__yushoSessionCtx(sid) 上：
 * 返回要交给模型的一段话，或者 null（这件任务没设过）。
 */
import { randomUUID } from 'node:crypto'
// 不从 @deepseek-ai/dsh-llm 引 createUserMessage：插件版装在用户 DSH 的配置目录里，那里解析不到 DSH 的内部包。
// 照它的写法自己建一条（带唯一 id、冻结）
const createUserMessage = (input) => Object.freeze(structuredClone({ ...input, role: 'user', id: randomUUID() }))

export const name = 'yusho-session-context'
export const inject = ['agents']

export function apply(ctx) {
  const sent = new Map() // sid → 上次交给模型的那段话（进程重启后忘掉，会再交一次，和 DSH 自己恢复会话时一样）
  ctx.on('agent/pre-step', async ({ agent, signal }, next) => {
    const decision = await next()
    if (decision.kind === 'reject' || signal?.aborted) return decision
    const read = globalThis.__yushoSessionCtx
    if (typeof read !== 'function') return decision
    const sid = String(agent?.id ?? '')
    let text = null
    try { text = read(sid) } catch { return decision }
    if (!text || sent.get(sid) === text) return decision
    sent.set(sid, text)
    return {
      ...decision,
      messages: [...decision.messages, createUserMessage({ content: [{ type: 'text', text }], source: { kind: name, form: 'snapshot', sections: [{ name, text }] } })],
    }
  }, { prepend: true })
}
