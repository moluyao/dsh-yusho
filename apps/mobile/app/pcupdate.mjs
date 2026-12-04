// 电脑版（Windows EXE）自己的更新（12-03）。只在电脑版加载（launcher.mjs 里动态 import），手机不用。
//   服务器：https://yusho.chat/update/pc/latest.json = { version, channel, url, sha256, size, notes, betaNumbers? }（deploy/yusho-ops/release-pc.mjs 写）
//   有比自己新的版本 → 后台下到 <数据目录>/update/yusho-pc-<版本>.exe，边下边算 SHA-256，对不上就删掉；
//   下好了界面显示“重启并更新”，外壳（YuSho.exe）只认这个目录里这个名字的文件，静默安装后自己重新打开
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const verNum = (v) => String(v ?? '').split('.').map((x) => Number(x) || 0).reduce((a, x) => a * 1000 + x, 0)

export function createPcUpdater({ dir, version, channel = 'beta', number = () => '', url = 'https://yusho.chat/update/pc/latest.json', allowHttp = false, log = () => {}, notify = () => {} }) {
  const D = path.join(dir, 'update')
  let s = { state: 'idle' } // idle 没新版 / downloading 在下 / ready 下好了 / failed 没下成
  const okUrl = (u) => /^https:\/\//.test(String(u ?? '')) || (allowHttp && /^http:\/\/127\.0\.0\.1[:/]/.test(String(u ?? '')))
  const view = () => ({ edition: 'pc', current: version, ...s, file: s.state === 'ready' ? s.file : null })
  async function download(j) {
    const name = 'yusho-pc-' + j.version + '.exe', file = path.join(D, name), part = file + '.part'
    fs.mkdirSync(D, { recursive: true })
    if (fs.existsSync(file)) {
      const h = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
      if (h === j.sha256) { s = { ...s, state: 'ready', file, done: j.size }; return }
      fs.rmSync(file, { force: true })
    }
    s = { ...s, state: 'downloading', done: 0 }
    try {
      const r = await fetch(j.url, { signal: AbortSignal.timeout(30 * 60_000) }); if (!r.ok || !r.body) throw new Error('下载失败 HTTP ' + r.status)
      const out = fs.createWriteStream(part), h = crypto.createHash('sha256'); let done = 0
      for await (const chunk of r.body) { h.update(chunk); done += chunk.length; if (!out.write(chunk)) await new Promise((ok) => out.once('drain', ok)); s.done = done }
      await new Promise((ok, no) => out.end((e) => (e ? no(e) : ok())))
      if (h.digest('hex') !== j.sha256) { fs.rmSync(part, { force: true }); throw new Error('下载的安装包校验不对，过一会儿再试') }
      fs.renameSync(part, file)
      for (const f of fs.readdirSync(D)) if (f !== name && /^yusho-pc-.*\.exe(\.part)?$/.test(f)) fs.rmSync(path.join(D, f), { force: true }) // 旧版本的安装包清掉
      s = { ...s, state: 'ready', file, done: j.size }; log('电脑版新版本下好了：' + j.version)
      notify({ kind: 'update', title: '鱼Sho 电脑版 ' + j.version + ' 下好了', body: '在 设置 › 关于鱼Sho 点“重启并更新”' })
    } catch (e) { s = { ...s, state: 'failed', error: String(e?.message ?? e) }; log('电脑版更新没下成：', s.error) }
  }
  let running = null
  async function check() {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(10000), cache: 'no-store' })
      if (!r.ok) { s = { ...s, checkedAt: Date.now() }; return view() }
      const j = await r.json(), myNo = String(number() ?? '')
      const okCh = Array.isArray(j.betaNumbers) && j.betaNumbers.length ? j.betaNumbers.includes(myNo) : j.channel === 'release' || channel === 'beta'
      const newer = /^\d+\.\d+\.\d+$/.test(String(j.version ?? '')) && verNum(j.version) > verNum(version)
      const ok = newer && okCh && okUrl(j.url) && /^[0-9a-f]{64}$/.test(String(j.sha256 ?? '')) && Number(j.size) > 0
      if (!ok) { s = { state: 'idle', checkedAt: Date.now(), latest: j.version ?? null }; return view() }
      if (s.latest !== j.version || s.state === 'idle' || s.state === 'failed') {
        s = { state: 'idle', checkedAt: Date.now(), latest: j.version, channel: j.channel ?? 'beta', notes: String(j.notes ?? '').slice(0, 2000), size: Number(j.size), sha256: j.sha256 }
        running = download(j).catch(() => {}).finally(() => { running = null })
      } else s.checkedAt = Date.now()
    } catch (e) { log('电脑版查更新没成：', e?.message); s = { ...s, checkedAt: Date.now() } }
    return view()
  }
  return { check, view, wait: () => running ?? Promise.resolve() }
}
