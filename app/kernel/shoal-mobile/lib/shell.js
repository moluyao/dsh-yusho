/**
 * 手机上的“shell”占位：DSH 的审批 / 权限预设等插件依赖 ctx.shell，但手机上不能开子进程执行命令。
 * 这里提供一个不执行任何命令的 shell：有人要跑命令时，明确告诉它“手机上不能执行，交给电脑”。
 * 这样完整 DSH 底座里依赖 shell 的插件都能正常加载，只是“跑命令”这件事改由电脑上的 Agent 做。
 */
import { ShellExecutor } from '@deepseek-ai/dsh-shell'

export const name = 'shoal-mobile-shell'

export default class PhoneShell extends ShellExecutor {
  constructor(ctx) { super(ctx) }
  /** 手机上没有可执行命令的沙盒，按只读对待 */
  get sandboxMode() { return 'read-only' }
  resolve(request) { return request }
  async execute() {
    throw new Error('手机上不能执行命令行命令。需要跑命令、改项目、跑测试时，用 dispatch_to_computer 交给用户电脑上的 Agent。')
  }
}
