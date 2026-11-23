// 电脑上试启动器：从本机凭证文件读 MiMo 密钥进内存（不打印），再在同一进程里加载 launcher
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const cred = fs.readFileSync(path.join(os.homedir(), '.dsh/.credentials.yaml'), 'utf8')
const k = (cred.match(/^\s+MIMO_API_KEY:\s*['"]?([^'"\s]+)/m) || [])[1]
if (k) process.env.MIMO_API_KEY = k
if (!process.env.DSH_ROOT) throw new Error('先把 DSH_ROOT 设成 DSH 的安装目录')
process.env.SHOAL_APP_DIR ??= path.resolve('data-pc')
await import('./launcher.mjs')
