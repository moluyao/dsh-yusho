// 换版本前的数据备份（12-03）：电脑版（run.mjs）和插件版（plugin/lib/host.mjs）共用。
// 每次启动记下“这次是哪个鱼Sho、哪个 DSH”（versions.json）；和上次不一样（升级、降级都算），先把数据复制一份再启动，
// 这样新版本万一把数据升级坏了，还能拿备份恢复。只留最近 KEEP 份。
//
// 用法：backupOnVersionChange({ stateFile, dest, sources: [{ name, dir, skip }], versions: { app, dsh }, log })
//   sources：要备份的目录。skip 是相对这个目录的第一层名字（大文件、缓存、安装包不备份）；目录联接 / 链接一律不跟进去
//   返回 null（没换版本、第一次运行）或 { dir, bytes }
import fs from 'node:fs'
import path from 'node:path'

const KEEP = 3
const MAX_BYTES = 2 * 1024 ** 3 // 数据超过 2 GB 就不备份了（只记一笔），免得每次升级卡很久、占满磁盘

// 复制一个目录：跳过链接 / 目录联接（电脑版 dsh-home/node_modules 是指向安装目录的联接），返回复制的字节数
function copyTree(src, dst, skipTop = []) {
  let bytes = 0
  const walk = (a, b, top) => {
    let list; try { list = fs.readdirSync(a, { withFileTypes: true }) } catch { return }
    fs.mkdirSync(b, { recursive: true })
    for (const e of list) {
      if (top && skipTop.includes(e.name)) continue
      const pa = path.join(a, e.name), pb = path.join(b, e.name)
      let st; try { st = fs.lstatSync(pa) } catch { continue }
      if (st.isSymbolicLink()) continue
      if (st.isDirectory()) walk(pa, pb, false)
      else if (st.isFile()) { try { fs.copyFileSync(pa, pb); bytes += st.size } catch {} }
    }
  }
  walk(src, dst, true)
  return bytes
}

// 先估一下大小（同样的跳过规则），超了就不备份
function sizeOf(dir, skipTop = []) {
  let n = 0
  const walk = (a, top) => {
    let list; try { list = fs.readdirSync(a, { withFileTypes: true }) } catch { return }
    for (const e of list) {
      if (top && skipTop.includes(e.name)) continue
      const p = path.join(a, e.name); let st; try { st = fs.lstatSync(p) } catch { continue }
      if (st.isSymbolicLink()) continue
      if (st.isDirectory()) walk(p, false); else n += st.size
      if (n > MAX_BYTES) return
    }
  }
  walk(dir, true)
  return n
}

const stamp = () => { const d = new Date(), p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}` }
const safe = (s) => String(s ?? '无').replace(/[^\w.一-鿿-]+/g, '_').slice(0, 40)

export function backupOnVersionChange({ stateFile, dest, sources, versions, log = () => {} }) {
  let last = null
  try { last = JSON.parse(fs.readFileSync(stateFile, 'utf8')) } catch {}
  const now = { app: versions.app ?? null, dsh: versions.dsh ?? null }
  const save = () => { try { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify({ ...now, at: new Date().toISOString() }, null, 2)) } catch (e) { log('记不下版本：' + e.message) } }
  // 没有记录：真是第一次装（数据几乎是空的）就只记下来；已经有数据了 = 从还不会记版本的旧版本升上来，照样先备份
  if (!last) {
    const have = sources.filter((s) => s.dir && fs.existsSync(s.dir)).reduce((n, s) => n + sizeOf(s.dir, s.skip), 0)
    if (have < 64 * 1024) { save(); return null }
    last = { app: '更早的版本', dsh: '未知' }
  }
  if (last.app === now.app && last.dsh === now.dsh) return null
  const what = [last.app !== now.app ? `鱼Sho ${last.app} → ${now.app}` : '', last.dsh !== now.dsh ? `DSH ${last.dsh} → ${now.dsh}` : ''].filter(Boolean).join('，')
  const live = sources.filter((s) => s.dir && fs.existsSync(s.dir))
  const total = live.reduce((n, s) => n + sizeOf(s.dir, s.skip), 0)
  if (total > MAX_BYTES) { log(`换了版本（${what}），数据超过 2 GB，这次没备份`); save(); return null }
  const dir = path.join(dest, `${stamp()}-鱼Sho${safe(last.app)}-DSH${safe(last.dsh)}`)
  let bytes = 0
  try {
    for (const s of live) bytes += copyTree(s.dir, path.join(dir, s.name), s.skip)
    fs.writeFileSync(path.join(dir, '说明.txt'), [
      `这是换版本前自动做的数据备份（${what}）。`,
      `备份时间：${new Date().toLocaleString('zh-CN')}`,
      '',
      '新版本用着正常就不用管它，只留最近 3 份，旧的会自动删掉。',
      '要恢复：先完全退出鱼Sho（托盘图标右键 › 退出，或者停掉 DSH），',
      ...live.map((s) => `  把这里的 ${s.name} 文件夹里的东西复制回 ${s.dir}`),
      '再装回旧版本、重新打开。拿不准的话，可以让 DSH 里的 AI 照这份说明帮你做。',
      '',
      'This is an automatic backup taken before a version change. To restore, quit YuSho first,',
      'copy each folder here back to where it came from (listed above), then reinstall the old version.',
    ].join('\r\n'))
  } catch (e) { log('备份没做完：' + e.message); try { fs.rmSync(dir, { recursive: true, force: true }) } catch {} ; save(); return null }
  // 只留最近 KEEP 份（目录名以时间开头，按名字排就是按时间排）
  try {
    const all = fs.readdirSync(dest, { withFileTypes: true }).filter((e) => e.isDirectory() && /^\d{8}-\d{6}-/.test(e.name)).map((e) => e.name).sort()
    for (const old of all.slice(0, Math.max(0, all.length - KEEP))) fs.rmSync(path.join(dest, old), { recursive: true, force: true })
  } catch {}
  save()
  log(`换了版本（${what}），旧数据已备份到 ${dir}（${(bytes / 1048576).toFixed(1)} MB）`)
  return { dir, bytes, what }
}

// 读某个包的版本：从 start 往上找名叫 name 的 package.json（DSH 自己的命令行包 @deepseek-ai/dsh 用它）
export function findPkgVersion(name, starts) {
  for (const s of starts) {
    if (!s) continue
    let d = path.resolve(s)
    for (let i = 0; i < 12; i++) {
      for (const p of [path.join(d, 'package.json'), path.join(d, 'node_modules', ...name.split('/'), 'package.json')]) {
        try { const j = JSON.parse(fs.readFileSync(p, 'utf8')); if (j.name === name && j.version) return j.version } catch {}
      }
      const up = path.dirname(d); if (up === d) break; d = up
    }
  }
  return null
}
