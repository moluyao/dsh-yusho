// 出错隔离（12-03）：backend/index.js 原样导出，只把 apply 包一层——它启动时报错只记给“自检”，不让 DSH 把整个插件标成失败
export * from '../backend/index.js'
import { apply as inner } from '../backend/index.js'
export function apply(ctx, config) {
  try { return inner(ctx, config) } catch (e) {
    globalThis.__yushoDoctor?.note('后端 shoal-mobile', e)
    try { ctx.logger?.error?.('[鱼Sho] shoal-mobile 启动出错（DSH 照常用）：' + (e?.stack || e?.message || e)) } catch { console.error('[鱼Sho] shoal-mobile 启动出错', e) }
  }
}
