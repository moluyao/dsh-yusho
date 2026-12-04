// 离线语音识别（SenseVoice，sherpa-onnx）：模型约 230 MB，用户在设置里点了才下载，不打进安装包。
// 原始文件在国外（HuggingFace），国内慢甚至下不了，所以按顺序试：ModelScope 上的几份转存（国内快）→ hf-mirror → HuggingFace。
// 每个文件下完都核对 SHA-256（和 HuggingFace 上官方文件的一致），转存被改过也用不进来。支持断点续传。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const FILES = [
  { name: 'tokens.txt', size: 315894, sha256: 'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc' },
  { name: 'model.int8.onnx', size: 239233841, sha256: 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51' },
]
const SOURCES = [
  (f) => 'https://modelscope.cn/models/pengzhendong/sherpa-onnx-sense-voice-zh-en-ja-ko-yue/resolve/master/' + f,
  (f) => 'https://modelscope.cn/models/chriscrs/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17/resolve/master/' + f,
  (f) => 'https://modelscope.cn/models/mariolux/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/master/' + f,
  (f) => 'https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main/' + f,
  (f) => 'https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main/' + f,
]
const TOTAL = FILES.reduce((a, f) => a + f.size, 0)

export function createAsr({ appDir, log = () => {} }) {
  const DIR = path.join(appDir, 'models', 'sensevoice'), CFG = path.join(appDir, 'asr.json')
  let job = null, prog = { got: 0, total: TOTAL, source: null, error: null, speed: 0 }
  const cfg = () => { try { return JSON.parse(fs.readFileSync(CFG, 'utf8')) } catch { return {} } }
  const ok = () => FILES.every((f) => { try { return fs.statSync(path.join(DIR, f.name)).size === f.size } catch { return false } }) && fs.existsSync(path.join(DIR, '.verified'))
  const sha = (p) => new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(p).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej) })
  async function fetchOne(f, done) {
    const dst = path.join(DIR, f.name), part = dst + '.part'
    let lastErr = null
    for (const src of SOURCES) {
      const url = src(f.name)
      for (let attempt = 0; attempt < 3; attempt++) {
        if (job?.cancel) throw new Error('取消了')
        const have = fs.existsSync(part) ? fs.statSync(part).size : 0
        if (have >= f.size) break
        try {
          prog.source = new URL(url).hostname
          const r = await fetch(url, { headers: have ? { range: 'bytes=' + have + '-' } : {}, redirect: 'follow', signal: AbortSignal.timeout(30 * 60_000) })
          if (!(r.status === 200 || r.status === 206)) throw new Error('HTTP ' + r.status)
          const append = have && r.status === 206
          const out = fs.createWriteStream(part, { flags: append ? 'a' : 'w' })
          let got = append ? have : 0, t0 = Date.now(), b0 = got
          for await (const chunk of r.body) {
            if (job?.cancel) { out.close(); throw new Error('取消了') }
            if (!out.write(chunk)) await new Promise((x) => out.once('drain', x))
            got += chunk.length; prog.got = done + got
            const dt = (Date.now() - t0) / 1000; if (dt > 1) prog.speed = Math.round((got - b0) / dt)
            if (got > f.size) throw new Error('文件比预期大，换个地方下')
          }
          await new Promise((x) => out.end(x))
        } catch (e) { lastErr = e; if (/取消/.test(e.message)) throw e; log('[识别模型] ' + prog.source + ' 没下成：' + e.message + (e.cause ? '（' + (e.cause.code || e.cause.message) + '）' : '')); if (/HTTP 4/.test(e.message)) break }
      }
      const size = fs.existsSync(part) ? fs.statSync(part).size : 0
      if (size === f.size) {
        if ((await sha(part)) === f.sha256) { fs.renameSync(part, dst); return }
        log('[识别模型] ' + prog.source + ' 的 ' + f.name + ' 校验不对，删掉换一个'); fs.rmSync(part, { force: true }); lastErr = new Error('校验不对')
      } else if (size > f.size) fs.rmSync(part, { force: true })
    }
    throw new Error('几个下载地址都没成：' + (lastErr?.message ?? '未知原因'))
  }
  function download() {
    if (ok()) return Promise.resolve()
    if (job) return job.p
    fs.mkdirSync(DIR, { recursive: true }); prog = { got: 0, total: TOTAL, source: null, error: null, speed: 0 }
    job = { cancel: false }
    job.p = (async () => {
      try { let done = 0; for (const f of FILES) { const dst = path.join(DIR, f.name); if (!(fs.existsSync(dst) && fs.statSync(dst).size === f.size)) await fetchOne(f, done); done += f.size; prog.got = done }
        fs.writeFileSync(path.join(DIR, '.verified'), new Date().toISOString()); fs.writeFileSync(CFG, JSON.stringify({ ...cfg(), on: true })) }
      catch (e) { prog.error = e.message; throw e }
      finally { job = null }
    })()
    job.p.catch(() => {})
    return job.p
  }
  return {
    dir: DIR,
    status: () => ({ ready: ok(), on: ok() && cfg().on !== false, downloading: !!job, ...prog, sizeMB: Math.round(TOTAL / 1048576) }),
    download, cancel() { if (job) job.cancel = true },
    setOn(v) { fs.writeFileSync(CFG, JSON.stringify({ ...cfg(), on: !!v })) },
    remove() { if (job) throw new Error('正在下载，先取消'); fs.rmSync(DIR, { recursive: true, force: true }); fs.writeFileSync(CFG, JSON.stringify({ ...cfg(), on: false })) },
  }
}
