// 追踪版启动：记下这次真正加载过的每个模块（import 和 require 都记），给 stage.mjs 用
// 用法：node trace-run.mjs，等跑完一次任务后 curl http://127.0.0.1:8765/api/trace
import { registerHooks } from 'node:module'
import fs from 'node:fs'
const seen = new Set()
registerHooks({ resolve(spec, ctx, next) { const r = next(spec, ctx); if (r?.url) seen.add(r.url); return r } })
globalThis.__shoalDumpTrace = () => { fs.writeFileSync(new URL('./' + (process.env.SHOAL_TRACE_NAME || 'loaded2') + '.txt', import.meta.url), [...seen].sort().join('\n')); return seen.size }
await import('./run-pc.mjs')
