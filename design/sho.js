// 鱼Sho 的形象：Sho 酱（鲸鱼娘）。替换原来的青绿色“领航鱼”（design/mascot.js 只留给旧的品牌页）。
// 素材：design/ip/状态/（2026-11-21 第二版：不带白描边、单张高清、待机有闭眼帧）。由同目录的 导出.html 从原图裁出。
//   idle 挥手 · listen 手扶耳麦在听 · work 抱着交接卡往前跑 · need 转过来看你、头上一个问号水花 · done 跳起来比耶、喷出大水花 · eat 吃饭
// 待机会眨眼：在睁眼图上叠一层闭眼图，只露出眼睛那一块（闭眼图里少了挥手的小线条，整张换会闪），由 sho.css 控制节奏
// 用法：SHOAL.mascot({ state, label })
;(function () {
  const base = new URL('.', document.currentScript.src).href
  const dir = base + 'ip/状态/'
  const IMG = { idle: [740, 1212], listen: [513, 924], work: [598, 921], need: [513, 924], done: [579, 924], eat: [527, 924] } // 都是单张高清图（2026-11-21 第二批）
  const EYES = [200, 390, 400, 145] // 闭眼层在 idle 图上露出的范围：x, y, w, h（眼睛和眉毛）
  let n = 0
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  function mascot({ state = 'idle', label } = {}) {
    if (!IMG[state]) state = 'idle'
    const [w, h] = IMG[state]
    const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'
    let blink = ''
    if (state === 'idle') {
      const id = `sho-e${++n}`, [x, y, bw, bh] = EYES // 每个实例一个 id，同一页面有两个也不重复
      blink = `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${bw}" height="${bh}"/></clipPath><image class="m-blink" clip-path="url(#${id})" href="${dir}sho-idle-blink.webp" width="${w}" height="${h}"/>`
    }
    return `<svg class="shoal-m sho s-${state}" viewBox="0 0 ${w} ${h}" ${a11y}><g class="m-pose"><image href="${dir}sho-${state}.webp" width="${w}" height="${h}"/>${blink}</g></svg>`
  }
  window.SHOAL = Object.assign(window.SHOAL ?? {}, { mascot, head: base + 'ip/sho-头像-192.webp', face: base + 'ip/sho-小脸-96.webp' })
})()
