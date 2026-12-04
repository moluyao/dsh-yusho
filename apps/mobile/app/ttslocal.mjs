// 离线朗读（Kokoro v1.1 中英，int8，Apache-2.0；sherpa-onnx 在手机上跑）：模型约 141 MB，用户在“设置 › 声音”里点了才下载。
// 按顺序试：ModelScope 上的两份转存（国内快）→ GitHub 原始发布；下完核对 SHA-256（和 sherpa-onnx 官方发布的一致），再用内置 Linux 的 tar 解开。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const NAME = 'kokoro-int8-multi-lang-v1_1'
const ARCHIVE = { size: 147052523, sha256: '259c9c8bc906d6078e4e0570421885dabb68b539c2f970fcbb890a58eeaf3e9c' }
const SOURCES = [
  'https://modelscope.cn/models/rymcu/sherpa-onnx-kokoro-int8-multi-lang-v1_1/resolve/master/' + NAME + '.tar.bz2',
  'https://modelscope.cn/models/rymculab/sherpa-onnx-kokoro-int8-multi-lang-v1_1/resolve/master/' + NAME + '.tar.bz2',
  'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/' + NAME + '.tar.bz2',
]
// 中文音色（编号就是模型里的说话人编号；女-014、女-053 是试听时选出来的）
export const LOCAL_VOICES = [['53', '女声 53（温和）'], ['14', '女声 14（清亮）'], ['3', '女声 3'], ['20', '女声 20'], ['30', '女声 30'], ['45', '女声 45'], ['58', '男声 58'], ['65', '男声 65'], ['75', '男声 75'], ['90', '男声 90']]

export function createLocalTts({ appDir, linux, log = () => {} }) {
  const BASE = path.join(appDir, 'models'), DIR = path.join(BASE, NAME), PART = path.join(BASE, NAME + '.tar.bz2.part'), TAR = path.join(BASE, NAME + '.tar.bz2')
  let job = null, prog = { got: 0, total: ARCHIVE.size, source: null, error: null, speed: 0, phase: null }
  const ready = () => fs.existsSync(path.join(DIR, '.verified')) && fs.existsSync(path.join(DIR, 'model.int8.onnx'))
  const sha = (p) => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(p).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', no) })
  async function fetchArchive() {
    let lastErr = null
    for (const url of SOURCES) {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (job?.cancel) throw new Error('取消了')
        const have = fs.existsSync(PART) ? fs.statSync(PART).size : 0
        if (have >= ARCHIVE.size) break
        try {
          prog.source = new URL(url).hostname
          const r = await fetch(url, { headers: have ? { range: 'bytes=' + have + '-' } : {}, redirect: 'follow', signal: AbortSignal.timeout(40 * 60_000) })
          if (!(r.status === 200 || r.status === 206)) throw new Error('HTTP ' + r.status)
          const append = have && r.status === 206, out = fs.createWriteStream(PART, { flags: append ? 'a' : 'w' })
          let got = append ? have : 0; const t0 = Date.now(), b0 = got
          for await (const chunk of r.body) {
            if (job?.cancel) { out.close(); throw new Error('取消了') }
            if (!out.write(chunk)) await new Promise((x) => out.once('drain', x))
            got += chunk.length; prog.got = got; const dt = (Date.now() - t0) / 1000; if (dt > 1) prog.speed = Math.round((got - b0) / dt)
            if (got > ARCHIVE.size) throw new Error('文件比预期大，换个地方下')
          }
          await new Promise((x) => out.end(x))
        } catch (e) { lastErr = e; if (/取消/.test(e.message)) throw e; log('[离线朗读] ' + prog.source + ' 没下成：' + e.message + (e.cause ? '（' + (e.cause.code || e.cause.message) + '）' : '')); if (/HTTP 4/.test(e.message)) break }
      }
      const size = fs.existsSync(PART) ? fs.statSync(PART).size : 0
      if (size === ARCHIVE.size) { prog.phase = 'checking'; if ((await sha(PART)) === ARCHIVE.sha256) { fs.renameSync(PART, TAR); return } log('[离线朗读] ' + prog.source + ' 的文件校验不对，删掉换一个'); fs.rmSync(PART, { force: true }); lastErr = new Error('校验不对') }
      else if (size > ARCHIVE.size) fs.rmSync(PART, { force: true })
    }
    throw new Error('几个下载地址都没成：' + (lastErr?.message ?? '未知原因'))
  }
  function download() {
    if (ready()) return Promise.resolve()
    if (job) return job.p
    fs.mkdirSync(BASE, { recursive: true }); prog = { got: fs.existsSync(PART) ? fs.statSync(PART).size : 0, total: ARCHIVE.size, source: null, error: null, speed: 0, phase: 'downloading' }
    job = { cancel: false }
    job.p = (async () => {
      try {
        if (!fs.existsSync(TAR)) await fetchArchive()
        // 解开：bz2 Node 自己解不了，用内置 Linux 里的 tar（只要基础系统，不用联网装东西）
        prog.phase = 'unpacking'
        await linux.ensureBase()
        fs.rmSync(DIR, { recursive: true, force: true })
        const r = await linux.exec(`tar -xjf '${TAR}' -C '${BASE}'`, { binds: [BASE], shell: '/bin/sh', timeoutMs: 600_000 })
        if (r.code !== 0 || !fs.existsSync(path.join(DIR, 'model.int8.onnx'))) throw new Error('解压没成：' + r.out.slice(-200))
        fs.rmSync(TAR, { force: true }); fs.writeFileSync(path.join(DIR, '.verified'), new Date().toISOString())
        prog.phase = null; log('离线朗读模型装好了')
      } catch (e) { prog.error = e.message; prog.phase = null; throw e } finally { job = null }
    })()
    job.p.catch(() => {})
    return job.p
  }
  return {
    dir: DIR, ready,
    status: () => ({ ready: ready(), downloading: !!job, ...prog, sizeMB: Math.round(ARCHIVE.size / 1048576) }),
    download, cancel() { if (job) job.cancel = true },
    remove() { if (job) throw new Error('正在下载，先取消'); fs.rmSync(DIR, { recursive: true, force: true }); fs.rmSync(PART, { force: true }); fs.rmSync(TAR, { force: true }) },
  }
}
