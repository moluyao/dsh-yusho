/**
 * 鱼Sho 服务器版 / 电脑版的网页启动参数：替换 DSH 自己的 web-startup（@deepseek-ai/dsh-web-app/startup）。
 * DSH 的那一个从命令行读 --host / --port / --public-url / --trusted-host / --tls-cert / --tls-key；
 * 鱼Sho 的内核是在进程里起 DSH 的，命令行解析会被 SDK 那一行抢先（不认这些参数就报错），所以这几个值改从环境变量来
 * （yusho 命令把自己的参数换成这些变量），提供的服务名和内容跟 DSH 的一模一样（webStartup）：
 *   YUSHO_WEB_HOST        监听地址（不接受 0.0.0.0 这种通配地址，和 DSH 一样）
 *   SHOAL_WEB_PORT        端口
 *   YUSHO_WEB_PUBLIC_URL  对外公告的地址（放在反向代理后面时）
 *   YUSHO_WEB_TRUSTED     浏览器用来访问的域名，多个用逗号分开
 *   YUSHO_WEB_TLS_CERT / YUSHO_WEB_TLS_KEY   自己提供 HTTPS（两个都要给）
 */
export const name = 'shoal-web-startup'

const WILDCARD = new Set(['0.0.0.0', '::', '[::]', '0', ''])
export function apply(ctx) {
  const env = process.env
  const host = env.YUSHO_WEB_HOST?.trim()
  if (host !== undefined && host !== '' && WILDCARD.has(host)) throw new Error('YUSHO_WEB_HOST=' + host + ' 是通配地址：会把能跑命令的界面暴露给整个网络。请写一个具体的网卡地址')
  const port = env.SHOAL_WEB_PORT ? Number(env.SHOAL_WEB_PORT) : undefined
  if (port !== undefined && !(Number.isInteger(port) && port > 0 && port < 65536)) throw new Error('端口不对：' + env.SHOAL_WEB_PORT)
  const cert = env.YUSHO_WEB_TLS_CERT?.trim(), key = env.YUSHO_WEB_TLS_KEY?.trim()
  if (!!cert !== !!key) throw new Error('--tls-cert 和 --tls-key 要一起给')
  const pub = env.YUSHO_WEB_PUBLIC_URL?.trim()
  if (pub) { let u; try { u = new URL(pub) } catch { throw new Error('--public-url 不是一个地址：' + pub) } if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('--public-url 要用 http:// 或 https://') }
  ctx.provide('webStartup', {
    openBrowser: false,
    ...(host ? { host } : {}),
    ...(port !== undefined ? { port } : {}),
    ...(pub ? { publicUrl: pub.endsWith('/') ? pub : pub + '/' } : {}),
    ...(cert && key ? { tls: { certFile: cert, keyFile: key } } : {}),
    trustedHosts: (env.YUSHO_WEB_TRUSTED ?? '').split(',').map((x) => x.trim()).filter(Boolean),
  })
}
