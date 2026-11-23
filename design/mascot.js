// 【已废弃 2026-11-20，App 已改用 design/sho.js】鱼群的形象与 App 图标（原创矢量）。只给旧品牌页 design/品牌.html 用。
// 构思：一条鱼带着一群鱼——你的助理带着你的 Agent、朋友和朋友的 Agent。
// 造型（v3，按两轮严格评审修改）：
//   - 一条连续的泪滴形身体：头是一个整圆（圆心 80,48，半径 34），向后收成尾柄（最窄 14），尾巴从同一个形里切出缺口，尾尖圆角收住；
//   - 独有识别点：背鳍是一面“领航旗”——从头顶后方升起、向后飘的小三角旗，旗尖离开背部；剪影、图标里都看得见；
//   - 性格集中在三处：大而靠前的眼睛、一道微微上扬的嘴线、略微上扬的头；
//   - 材质：背深、腹浅两段平涂，腹部分界从眼下斜着收向尾柄；深色背景下加细亮边（身体、尾巴、背鳍分段，各跟各的动）。
// 用法：
//   SHOAL.mascot({ state })  彩色形象；state: idle | listen | work | need | done
//   SHOAL.mark()             单色剪影（≤44 像素：头像、通知），currentColor
//   SHOAL.icon({ size })     App 图标
;(function () {
  // 完整剪影（身体 + 尾巴是一条闭合路径），用于剪影、图标
  const SIL = 'M114 48C114 66.8 98.8 82 80 82C62 82 46 70 34 55C29 61 21 69 13.5 74.5C10.5 76.7 7.2 74.4 8.4 71C11.6 62.4 16.6 54.8 22 48C16.6 41.2 11.6 33.6 8.4 25C7.2 21.6 10.5 19.3 13.5 21.5C21 27 29 35 34 41C46 26 62 14 80 14C98.8 14 114 29.2 114 48Z'
  // 动画用：身体（到尾柄为止）和尾巴分开，尾巴伸进身体里 10 个单位、用同一个渐变，摆动时看不出接缝
  const BODY = 'M114 48C114 66.8 98.8 82 80 82C62 82 46 70 34 55L34 41C46 26 62 14 80 14C98.8 14 114 29.2 114 48Z'
  const TAIL = 'M44 44L34 41C29 35 21 27 13.5 21.5C10.5 19.3 7.2 21.6 8.4 25C11.6 33.6 16.6 41.2 22 48C16.6 54.8 11.6 62.4 8.4 71C7.2 74.4 10.5 76.7 13.5 74.5C21 69 29 61 34 55L44 52Z'
  // 腹部：分界线从眼下斜着收向尾柄，微微下凹，最宽处约 12，不和身体下沿平行
  const BELLY = 'M111 62C102 68.6 89 72 75 72C62 72 50.4 66 39.4 58.6L30 100L130 100Z'
  // 领航旗（背鳍）
  const FIN_TOP = 'M76 15C75 10 72 7.4 67 6.8C60 6 54 9.6 44 7.6L47 10.4L44 13.2C52 14.6 58 15.6 66 18Z'
  const FIN_TOP_LINE = 'M76 15C75 10 72 7.4 67 6.8C60 6 54 9.6 44 7.6L47 10.4L44 13.2C52 14.6 58 15.6 66 18'
  const FIN_SIDE = 'M73 57C68 59 64.4 63 63.4 68C68.6 68.2 72.6 64.2 73 57Z'
  const MOUTH = 'M102.6 56.6Q105.6 58.8 108.6 57'
  const MOUTH_FLAT = 'M103 57.6L108.4 57.6'
  const EYE = { cx: 94, cy: 40, r: 9 }
  // 亮边分段（深色背景用）：身体不含尾柄那条竖线；尾巴的亮边放进尾巴里一起摆
  const RIM_BODY = 'M34 55C46 70 62 82 80 82C98.8 82 114 66.8 114 48C114 29.2 98.8 14 80 14C62 14 46 26 34 41'
  const RIM_TAIL = 'M34 41C29 35 21 27 13.5 21.5C10.5 19.3 7.2 21.6 8.4 25C11.6 33.6 16.6 41.2 22 48C16.6 54.8 11.6 62.4 8.4 71C7.2 74.4 10.5 76.7 13.5 74.5C21 69 29 61 34 55'
  const C = { back: '#2B9184', side: '#1F776C', belly: '#5DB8A8', fin: '#17695F', flag: '#24857A', eye: '#0B1E1B', rim: '#5CC2B1' }

  function defs() {
    if (document.getElementById('shoal-defs')) return
    document.body.insertAdjacentHTML('afterbegin', `<svg id="shoal-defs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
      <linearGradient id="sh-body" gradientUnits="userSpaceOnUse" x1="0" y1="14" x2="0" y2="82"><stop offset="0" stop-color="${C.back}"/><stop offset="1" stop-color="${C.side}"/></linearGradient>
      <clipPath id="sh-clip"><path d="${BODY}"/></clipPath>
      <clipPath id="sh-icon-clip"><path d="${SIL}"/></clipPath>
      <filter id="sh-soft" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation=".6"/></filter>
      <mask id="sh-eye-cut" maskUnits="userSpaceOnUse" x="-10" y="-10" width="150" height="120"><rect x="-10" y="-10" width="150" height="120" fill="#fff"/><circle cx="${EYE.cx}" cy="${EYE.cy}" r="11" fill="#000"/></mask>
      <linearGradient id="sh-icon-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1F8C7E"/><stop offset="1" stop-color="#0D5048"/></linearGradient>
      <radialGradient id="sh-icon-light" cx=".72" cy=".2" r=".8"><stop offset="0" stop-color="#8FE3D3" stop-opacity=".22"/><stop offset="1" stop-color="#8FE3D3" stop-opacity="0"/></radialGradient>
    </defs></svg>`)
  }

  function mascot({ state = 'idle', label } = {}) {
    const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'
    const rim = (d) => `<path class="m-rim" d="${d}" fill="none" stroke="${C.rim}" stroke-width="1.2" stroke-linecap="round" stroke-opacity="0"/>`
    return `<svg class="shoal-m s-${state}" viewBox="-6 -10 140 116" ${a11y}>
      <g class="m-pose"><g class="m-swim">
        <g class="m-tail"><path d="${TAIL}" fill="url(#sh-body)"/>${rim(RIM_TAIL)}</g>
        <g class="m-fin-top"><path d="${FIN_TOP}" fill="${C.flag}"/>${rim(FIN_TOP_LINE)}</g>
        <g class="m-body">
          <path d="${BODY}" fill="url(#sh-body)"/>
          <g clip-path="url(#sh-clip)"><path d="${BELLY}" fill="${C.belly}" filter="url(#sh-soft)"/></g>
          ${rim(RIM_BODY)}
          <path class="m-fin-side" d="${FIN_SIDE}" fill="${C.fin}"/>
          <path class="m-mouth" d="${MOUTH}" fill="none" stroke="${C.eye}" stroke-width="2.2" stroke-linecap="round"/>
          <path class="m-mouth-flat" d="${MOUTH_FLAT}" fill="none" stroke="${C.eye}" stroke-width="2.2" stroke-linecap="round"/>
          <g class="m-eye"><circle cx="${EYE.cx}" cy="${EYE.cy}" r="${EYE.r}" fill="${C.eye}"/><g class="m-glint"><circle cx="${EYE.cx + 2.8}" cy="${EYE.cy - 3}" r="3.1" fill="#fff"/><circle cx="${EYE.cx - 3}" cy="${EYE.cy + 3.3}" r="1.3" fill="#fff" fill-opacity=".8"/></g></g>
        </g>
      </g>
      <g class="m-fx" fill="none" stroke="${C.side}" stroke-linecap="round">
        <path class="m-wave w1" d="M121 38Q125 48 121 58" stroke-width="2.6"/>
        <path class="m-wave w2" d="M127 32Q133 48 127 64" stroke-width="2.6"/>
        <circle class="m-bub b1" cx="117" cy="44" r="2.8" stroke-width="2"/>
        <circle class="m-bub b2" cx="122" cy="36" r="2" stroke-width="1.8"/>
        <path class="m-splash" d="M44 92Q62 86 80 92Q98 86 116 92" stroke-width="2.4"/>
      </g></g>
    </svg>`
  }

  // 单色剪影（实心）：一个连续的形加领航旗，眼睛挖空
  function mark(cls = '') {
    return `<svg class="shoal-mark ${cls}" viewBox="6 4 110 80" aria-hidden="true"><g mask="url(#sh-eye-cut)" fill="currentColor"><path d="${SIL}"/><path d="${FIN_TOP}"/></g></svg>`
  }

  // iOS 图标的连续曲率圆角：超椭圆 |x|^n + |y|^n = 1，n≈5
  function squircle(s, n = 5) {
    const pts = [], h = s / 2
    for (let i = 0; i < 360; i += 2) {
      const t = (i * Math.PI) / 180, c = Math.cos(t), si = Math.sin(t)
      pts.push(`${(h + h * Math.sign(c) * Math.abs(c) ** (2 / n)).toFixed(1)} ${(h + h * Math.sign(si) * Math.abs(si) ** (2 / n)).toFixed(1)}`)
    }
    return 'M' + pts.join('L') + 'Z'
  }
  const SQ = squircle(1024)

  // App 图标：领头鱼在右侧视觉中心，头上扬 10°；两条同色同大的小鱼沿它的前进轴线对称排在尾巴后方，组成 V 字队形，和它留出约半个小鱼身长的间距。只有领头鱼举着领航旗（比身体暗一级、离开背部 1.5 个单位）
  function icon({ size = 120, cls = '' } = {}) {
    const fish = (cx, cy, s, fill, lead) => `<g transform="translate(${cx} ${cy}) rotate(-10) scale(${s}) translate(-61 -48)"><path d="${SIL}" fill="${fill}"/>${lead ? `<path d="${FIN_TOP}" fill="#BFE8DE" transform="translate(0 -1.5)"/>` : ''}${lead ? `<path d="${BELLY}" fill="#D6F1EA" clip-path="url(#sh-icon-clip)"/><path d="${MOUTH}" fill="none" stroke="#0B3A34" stroke-width="2.4" stroke-linecap="round"/><circle cx="${EYE.cx}" cy="${EYE.cy}" r="${EYE.r}" fill="#0B3A34"/><circle cx="${EYE.cx + 2.8}" cy="${EYE.cy - 3}" r="3" fill="#fff"/>` : ''}</g>`
    return `<svg class="shoal-icon ${cls}" width="${size}" height="${size}" viewBox="0 0 1024 1024" role="img" aria-label="鱼群 App 图标">
      <path d="${SQ}" fill="url(#sh-icon-bg)"/>
      <path d="${SQ}" fill="url(#sh-icon-light)"/>
      ${fish(214, 388, 1.5, '#8FD3C4', false)}
      ${fish(266, 684, 1.5, '#8FD3C4', false)}
      ${fish(614, 470, 4.6, '#F3FBF8', true)}
    </svg>`
  }

  window.SHOAL = { defs, mascot, mark, icon, squircle, PATHS: { SIL, BODY, TAIL, FIN_TOP, FIN_TOP_LINE, FIN_SIDE, EYE } }
  if (document.body) defs(); else document.addEventListener('DOMContentLoaded', defs)
})()
