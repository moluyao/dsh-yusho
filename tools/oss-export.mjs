// 把要开源的部分按白名单拷到 GitHub 仓库的工作目录（默认 D:/A-Claude-1/yusho-oss/old-dsh-yusho，即 moluyao/dsh-yusho）。
// 只拷源码和构建要用的东西；测试数据、日志、安装包、构建产物、node_modules、内部方案文档一律不带。
// 公开范围（12-03 用户定）：手机 App、电脑版 / 网页版 / DSH 插件、连接器、中继、鱼Sho号服务、语音服务、设计素材、角色模型（写清授权）。
// 不公开：内容审核（deploy/yusho-mod）、官网（deploy/site）、发版推送统计备份等运维脚本（deploy/yusho-ops、deploy/README.md）、内部方案文档（docs/）。
// 仓库结构和本机目录的对应（深度保持一致，构建脚本里的相对路径两边都能用）：
//   spike/dsh-mobile → apps/mobile    spike/dsh-pc → apps/desktop    其余同名
// 用法：node tools/oss-export.mjs [目标目录]   —— 会先清掉目标目录里除 .git 和仓库自己写的文档（见 KEEP）以外的东西
import fs from 'node:fs'
import path from 'node:path'

const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..')
const DST = path.resolve(process.argv[2] || 'D:/A-Claude-1/yusho-oss/old-dsh-yusho')
// 目标目录里这些是开源仓库自己写的（README、协议、说明、配图），导出时不动
const KEEP = new Set(['.git', '.github', '.gitignore', '.gitattributes', 'README.md', 'README.en.md', 'LICENSE', 'ASSETS.md', 'SECURITY.md', 'SECURITY.en.md', 'CONTRIBUTING.md', 'CONTRIBUTING.en.md', 'THIRD_PARTY_NOTICES.md', 'ADDITIONAL-TERMS.md', 'docs'])

const SKIP_DIR = new Set(['node_modules', '.gradle', 'build', '.cxx', '.idea', 'traces', 'data-mem', 'data-nokey', 'data-pc', 'data-stage', 'stage', 'out', 'dist', '.git'])
const SKIP_FILE = (n) => /\.(apk|aab|log|bak|tmp|exe|jks|keystore|pem|key|p12|pfx)$|\.bak[-.]|^local\.properties$|^\.env|\.tmp\.mjs$|^(ask|q)[\w-]*\.json$|^last-events\.json$|^loaded[\w-]*\.txt$/i.test(n)

// [源, 目标, 只要这些（相对源的路径前缀或正则，可省）, 再排除这些（可省）]
const MAP = [
  // 手机 App：安卓壳（Java、原生启动代码、资源、构建脚本、预编译库）
  ['spike/dsh-mobile/android', 'apps/mobile/android', [/^build\.sh$/, /^setup-tools\.sh$/, /^tools\/proot\//, /^project\//],
    [/^project\/app\/src\/main\/jniLibs\//, /^project\/app\/src\/main\/assets\//, /^project\/app\/src\/main\/cpp\/include\/node\//, /^project\/app\/src\/main\/res\/(mipmap|drawable-nodpi)\/ic_launcher/]],
  // 手机 App：内核（Node）、界面、DSH 插件、技能、素材
  ['spike/dsh-mobile/app', 'apps/mobile/app',
    [/^[^/]+\.mjs$/, /^[^/]+\.patch\.yml$/, /^index\.html$/, /^stage-packages\.json$/, /^yusho-ui\/(src\/|lib\/index\.js$|build\.mjs$|package(-lock)?\.json$)/, /^shoal-mobile\//, /^skills\//, /^assets\//],
    [/^(analyze|show|trace-|run-pc|ed11|livliv-pack)/]],
  ['spike/dsh-mobile/run.mjs', 'apps/mobile/dev/run.mjs'],
  // 电脑版（Windows EXE）、网页版（服务器版，npm）、DSH 插件
  ['spike/dsh-pc', 'apps/desktop', [/^README\.md$/, /^pc\.patch\.yml$/, /^run\.mjs$/, /^deploy\.mjs$/, /^backup\.mjs$/, /^plugin\//, /^server\//, /^web-login\//, /^pack\//, /^yusho-pc\//],
    [/^server\/deploy-demo\.sh$/, /^pack\/publish\.mjs$/, /^yusho-pc\/lib\/client\.js$/]],
  // 打洞直连用的 node-datachannel（MPL-2.0）：安卓包是在上游预编译包上补了 libnode.so 依赖，其余原样
  ['spike/dsh-pc/vendor/ndc', 'vendor/ndc', [/^node-datachannel-0\.33\.7\.tgz$/, /^node-datachannel-android-arm64-0\.33\.7\.tgz$/, /^detect-libc-2\.0\.4\.tgz$/]],
  // 连接器（npm：@yusho/dsh-yusho-connect，MIT）
  ['connector', 'connector', null, [/^test\/out/, /\.tgz$/]],
  // 服务端：中继、文件服务、鱼Sho号服务、语音服务
  ['deploy/setup-relay.sh', 'server/relay/setup-relay.sh'],
  ['deploy/write-policy.py', 'server/relay/write-policy.py'],
  ['deploy/blossom', 'server/files'],
  ['deploy/yusho-id', 'server/yusho-id'],
  ['deploy/yusho-tts', 'server/yusho-tts'],
  // 设计：字体、图标、Logo、形象、设计令牌
  ['design', 'design', [/^fonts\//, /^ip\//, /^logo\//, /^tokens\.css$/, /^components\.css$/, /^icons\.js$/, /^sho\.(js|css)$/, /^mascot\.(js|css)$/, /^app-icon\.svg$/, /^build-(icon|glyphs)\.mjs$/],
    [/\.html$/, /预览\.png$/, /gpt-v\d/]],
  // 构建准备脚本
  ['tools/bootstrap.sh', 'tools/bootstrap.sh'],
  ['tools/ndc-add-libnode.py', 'tools/ndc-add-libnode.py'], // 安卓打洞库加 libnode 依赖（原地改，不用 patchelf）
  ['tools/oss-export.mjs', 'tools/oss-export.mjs'],
  // 协议草案
  ['docs/spec/shoal-protocol-v0.md', 'docs/spec/shoal-protocol-v0.md'],
]
// 我们自己的包统一写 AGPL-3.0（连接器保持 MIT：它单独发在 npm 上，给别的项目接入用）
const LICENSE_FIX = /^apps\/.*package\.json$/

const match = (rel, list) => list.some((r) => (typeof r === 'string' ? rel.startsWith(r) : r.test(rel)))
let files = 0, bytes = 0
function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true })
  const rel = path.relative(DST, to).split(path.sep).join('/')
  if (LICENSE_FIX.test(rel)) { const j = JSON.parse(fs.readFileSync(from, 'utf8')); if (j.license) j.license = 'AGPL-3.0-only'; fs.writeFileSync(to, JSON.stringify(j, null, 2) + '\n') }
  else fs.copyFileSync(from, to)
  files++; bytes += fs.statSync(to).size
}
function walk(dir, base, fn) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name), rel = path.relative(base, p).split(path.sep).join('/')
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name)) walk(p, base, fn) } else if (!SKIP_FILE(e.name)) fn(p, rel)
  }
}

for (const e of fs.readdirSync(DST)) if (!KEEP.has(e)) fs.rmSync(path.join(DST, e), { recursive: true, force: true })
fs.rmSync(path.join(DST, 'docs/spec'), { recursive: true, force: true })

for (const [s, d, only, not] of MAP) {
  const from = path.join(SRC, s)
  if (!fs.existsSync(from)) { console.warn('没有', s); continue }
  if (fs.statSync(from).isFile()) { copy(from, path.join(DST, d)); continue }
  walk(from, from, (p, rel) => { if ((!only || match(rel, only)) && !(not && match(rel, not))) copy(p, path.join(DST, d, rel)) })
}
console.log(`导出 ${files} 个文件，${(bytes / 1048576).toFixed(1)} MB → ${DST}`)
