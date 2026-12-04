/**
 * dsh-web-login — browser half.
 *
 * Contributes one lazy tab to the Settings -> Plugins section. It talks to the
 * host half over plain same-origin fetch against the plugin's own
 * `/_web-login/api/*` routes rather than the harness Remote layer, so it needs
 * nothing but the seeded `react` module and works before any codegen step.
 *
 * This file is the module-system's closure-factory artifact shape (not ESM):
 * the host half reads it from disk and serves it at /plugins/dsh-web-login/client.js.
 */
window.__ModuleLoader__.load({
  id: '@local/yusho-web-login',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const { useState, useEffect, useCallback } = React

    const S = {
      root: { display: 'flex', flexDirection: 'column', gap: '18px', fontSize: '13px', lineHeight: 1.6, maxWidth: '780px' },
      section: { border: '1px solid rgba(128,128,128,0.28)', borderRadius: '10px', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '10px' },
      danger: { border: '1px solid rgba(239,68,68,0.45)', borderRadius: '10px', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '10px' },
      h: { margin: 0, fontSize: '14px', fontWeight: 600 },
      h4: { margin: '4px 0 0', fontSize: '13px', fontWeight: 600 },
      row: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
      stack: { display: 'flex', flexDirection: 'column', gap: '8px' },
      grid: { display: 'grid', gridTemplateColumns: '84px 1fr', alignItems: 'center', gap: '10px 12px' },
      input: { padding: '6px 9px', border: '1px solid rgba(128,128,128,0.4)', borderRadius: '7px', background: 'transparent', color: 'inherit', font: 'inherit', minWidth: '190px' },
      btn: { padding: '6px 13px', border: '1px solid transparent', borderRadius: '7px', background: '#4f46e5', color: '#fff', font: 'inherit', fontWeight: 600, cursor: 'pointer' },
      red: { padding: '6px 13px', border: '1px solid transparent', borderRadius: '7px', background: '#dc2626', color: '#fff', font: 'inherit', fontWeight: 600, cursor: 'pointer' },
      ghost: { padding: '5px 11px', border: '1px solid rgba(128,128,128,0.45)', borderRadius: '7px', background: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer' },
      on: { padding: '5px 11px', border: '1px solid #4f46e5', borderRadius: '7px', background: 'rgba(79,70,229,0.16)', color: 'inherit', font: 'inherit', cursor: 'pointer', fontWeight: 600 },
      err: { margin: 0, padding: '9px 11px', borderRadius: '8px', background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.4)' },
      ok: { margin: 0, padding: '9px 11px', borderRadius: '8px', background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.4)' },
      warn: { margin: 0, padding: '9px 11px', borderRadius: '8px', background: 'rgba(250,204,21,0.12)', border: '1px solid rgba(250,204,21,0.4)' },
      muted: { margin: 0, opacity: 0.68, fontSize: '12px' },
      chip: { width: '34px', height: '34px', borderRadius: '9px', background: 'rgba(255,255,255,0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
      code: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '12px' },
      bar: { height: '6px', borderRadius: '3px', background: 'rgba(128,128,128,0.25)', overflow: 'hidden', width: '260px' },
      table: { width: '100%', borderCollapse: 'collapse', fontSize: '12px' },
      td: { padding: '4px 8px 4px 0', borderBottom: '1px solid rgba(128,128,128,0.15)', verticalAlign: 'top' },
    }

    const h = React.createElement

    /** Call one host-half JSON endpoint and unwrap its `value`. */
    async function callApi(path, options) {
      const { method = 'GET', body, contentType = 'application/json' } = options ?? {}
      const response = await fetch(`/_web-login/api/${path}`, {
        method,
        credentials: 'same-origin',
        ...(body === undefined ? {} : { headers: { 'content-type': contentType }, body }),
      })
      const text = await response.text()
      let parsed
      try {
        parsed = JSON.parse(text)
      } catch {
        throw new Error(`HTTP ${response.status}`)
      }
      if (!response.ok || parsed.ok === false) throw new Error(parsed.error ?? parsed.message ?? `HTTP ${response.status}`)
      return parsed.value
    }

    /** Upload with progress (fetch cannot report upload progress). */
    function uploadFile(path, file, onProgress) {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('POST', `/_web-login/api/${path}`)
        xhr.withCredentials = true
        xhr.setRequestHeader('content-type', file.type || 'application/octet-stream')
        xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total) }
        xhr.onerror = () => reject(new Error('网络错误：上传中断'))
        xhr.onload = () => {
          let parsed
          try { parsed = JSON.parse(xhr.responseText) } catch { reject(new Error(`HTTP ${xhr.status}`)); return }
          if (xhr.status >= 400 || parsed.ok === false) reject(new Error(parsed.error ?? `HTTP ${xhr.status}`))
          else resolve(parsed.value)
        }
        xhr.send(file)
      })
    }

    function formatRemaining(remainingMs) {
      if (remainingMs === null) return '永久'
      const minutes = Math.ceil(remainingMs / 60000)
      if (minutes < 60) return `${minutes} 分钟`
      const hours = Math.ceil(minutes / 60)
      return hours < 48 ? `${hours} 小时` : `${Math.ceil(hours / 24)} 天`
    }

    const formatTime = (at) => new Date(at).toLocaleString('zh-CN', { hour12: false })
    const formatMB = (bytes) => `${(bytes / 1024 / 1024).toFixed(bytes < 1024 * 1024 ? 2 : 1)} MB`

    const EVENT_LABELS = {
      banned: '自动封禁',
      unban: '手动解封',
      'password-changed': '修改密码',
      'password-reset': '重置密码',
      settings: '修改设置',
      upload: '上传/删除媒体',
      'revoke-all': '注销所有会话',
    }

    const KIND_ACCEPT = {
      png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif',
      svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm',
    }
    const acceptFor = (kinds) => kinds.map((kind) => KIND_ACCEPT[kind]).filter(Boolean).join(',')

    function Choice(props) {
      return h('button', {
        type: 'button',
        style: props.active ? S.on : S.ghost,
        disabled: props.disabled,
        title: props.title,
        onClick: props.onClick,
      }, props.label)
    }

    function Progress({ value }) {
      return h('div', { style: S.row },
        h('div', { style: S.bar }, h('div', { style: { width: `${Math.round(value * 100)}%`, height: '100%', background: '#4f46e5', transition: 'width .2s' } })),
        h('span', { style: S.muted }, `${Math.round(value * 100)}%`),
      )
    }

    function LoginSecurityTab() {
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [flash, setFlash] = useState(null)
      const [busy, setBusy] = useState(false)
      const [progress, setProgress] = useState(null)

      const [bgMode, setBgMode] = useState('preset')
      const [presetId, setPresetId] = useState('aurora')
      const [animationId, setAnimationId] = useState('constellation')
      const [color, setColor] = useState('#4f46e5')
      const [url, setUrl] = useState('')
      const [videoUrl, setVideoUrl] = useState('')

      const [look, setLook] = useState(null)

      const [logoMode, setLogoMode] = useState('yusho')
      const [logoUrl, setLogoUrl] = useState('')

      const [banEnabled, setBanEnabled] = useState(true)
      const [threshold, setThreshold] = useState(5)
      const [duration, setDuration] = useState('15m')

      const [pwCurrent, setPwCurrent] = useState('')
      const [pwNext, setPwNext] = useState('')
      const [pwConfirm, setPwConfirm] = useState('')
      const [confirmReset, setConfirmReset] = useState(false)
      const [resetResult, setResetResult] = useState(null)
      const [confirmRevoke, setConfirmRevoke] = useState(false)
      const [revoked, setRevoked] = useState(false)

      const adopt = useCallback((value) => {
        setData(value)
        setBanEnabled(value.ban.enabled)
        setThreshold(value.ban.threshold)
        setDuration(value.ban.duration)
        const background = value.background
        setBgMode(background.mode)
        if (background.mode === 'preset') setPresetId(background.value)
        if (background.mode === 'animation') setAnimationId(background.value)
        if (background.mode === 'color') setColor(background.value)
        if (background.mode === 'url') setUrl(background.value)
        if (background.mode === 'video' && background.value.startsWith('https://')) setVideoUrl(background.value)
        setLook(value.appearance)
        setLogoMode(value.logo.mode)
        if (value.logo.mode === 'url') setLogoUrl(value.logo.value)
      }, [])

      const load = useCallback(async () => {
        setBusy(true)
        setError(null)
        try {
          adopt(await callApi('settings'))
        } catch (caught) {
          setError(String(caught && caught.message ? caught.message : caught))
        } finally {
          setBusy(false)
        }
      }, [adopt])

      useEffect(() => { void load() }, [load])

      const run = useCallback(async (label, task) => {
        setBusy(true)
        setError(null)
        setFlash(null)
        try {
          await task()
          if (label) setFlash(label)
        } catch (caught) {
          setError(String(caught && caught.message ? caught.message : caught))
        } finally {
          setBusy(false)
          setProgress(null)
        }
      }, [])

      const post = (path, payload) => callApi(path, { method: 'POST', body: JSON.stringify(payload) })

      const saveBackground = () => run('背景已保存', async () => {
        const value = bgMode === 'preset' ? presetId
          : bgMode === 'animation' ? animationId
            : bgMode === 'color' ? color
              : bgMode === 'url' ? url.trim()
                : bgMode === 'video' ? (videoUrl.trim() !== '' ? videoUrl.trim() : '/_web-login/video')
                  : '/_web-login/bg'
        await post('settings', { background: { mode: bgMode, value } })
        await load()
      })

      const upload = (slot, label) => (event) => {
        const input = event.target
        const file = input.files && input.files[0]
        if (!file) return
        const limit = data.limits[slot]
        if (file.size > limit.maxBytes) {
          setError(`文件 ${formatMB(file.size)}，超过上限 ${formatMB(limit.maxBytes)}`)
          input.value = ''
          return
        }
        void run(label, async () => {
          setProgress(0)
          await uploadFile(`${slot}/upload`, file, setProgress)
          if (slot === 'video') setVideoUrl('')
          await load()
        }).then(() => { input.value = '' })
      }

      const removeVideo = () => run('已删除上传的视频', async () => {
        await post('video/remove', {})
        await load()
      })

      const saveLook = () => run('外观已保存', async () => {
        await post('settings', { appearance: look })
        await load()
      })

      const saveLogo = () => run('Logo 已保存', async () => {
        await post('settings', { logo: { mode: logoMode, value: logoMode === 'url' ? logoUrl.trim() : logoMode === 'image' ? '/_web-login/logo' : '' } })
        await load()
      })

      const saveBan = () => run('封禁策略已保存', async () => {
        await post('settings', { ban: { enabled: banEnabled, threshold, duration } })
        await load()
      })

      const savePassword = () => run('密码已更新', async () => {
        if (pwNext !== pwConfirm) throw new Error('两次输入的新密码不一致')
        await post('password', { currentPassword: pwCurrent, newPassword: pwNext })
        setPwCurrent('')
        setPwNext('')
        setPwConfirm('')
        await load()
      })

      const doReset = () => run(null, async () => {
        const value = await post('password/reset', {})
        setResetResult(value.password)
        setConfirmReset(false)
        await load()
      })

      const doRevoke = () => run(null, async () => {
        await post('sessions/revoke-all', { confirm: 'REVOKE' })
        setRevoked(true)
        setConfirmRevoke(false)
      })

      const unban = (ip) => run(`已解封 ${ip}`, async () => {
        await post('bans/unban', { ip })
        await load()
      })

      const openPreview = (animation) => {
        window.open(`/_web-login/preview${animation ? `?animation=${encodeURIComponent(animation)}` : ''}`, '_blank', 'noopener')
      }

      if (revoked) {
        return h('div', { style: S.root },
          h('p', { style: S.warn }, '会话密钥已轮换，dsh web 正在重启（约 15–30 秒）。所有设备（包括当前这个）都已退出，请稍后刷新页面并用密码重新登录。'),
          h('div', { style: S.row }, h('button', { type: 'button', style: S.btn, onClick: () => location.reload() }, '刷新页面')),
        )
      }

      if (data === null || look === null) {
        return h('div', { style: S.root },
          error === null ? h('p', { style: S.muted }, '正在加载…')
            : h('p', { style: S.err }, `加载失败：${error}`),
          error === null ? null : h('div', { style: S.row }, h('button', { type: 'button', style: S.btn, onClick: load }, '重试')),
        )
      }

      const opts = data.options
      const setField = (field) => (value) => setLook({ ...look, [field]: value })
      const notices = []
      if (error !== null) notices.push(h('p', { key: 'e', style: S.err }, error))
      if (flash !== null) notices.push(h('p', { key: 'f', style: S.ok }, flash))
      if (progress !== null) notices.push(h(Progress, { key: 'p', value: progress }))
      else if (busy) notices.push(h('p', { key: 'b', style: S.muted }, '处理中…'))

      const uploads = data.uploads
      const currentAnimation = opts.animations.find((entry) => entry.id === animationId) ?? opts.animations[0]

      return h('div', { style: S.root },
        notices,

        // --- background -------------------------------------------------------
        h('section', { style: S.section },
          h('h3', { style: S.h }, '登录页背景'),
          h('div', { style: S.row },
            h(Choice, { label: '预设渐变', active: bgMode === 'preset', disabled: busy, onClick: () => setBgMode('preset') }),
            h(Choice, { label: '动画', active: bgMode === 'animation', disabled: busy, onClick: () => setBgMode('animation') }),
            h(Choice, { label: '视频', active: bgMode === 'video', disabled: busy, onClick: () => setBgMode('video') }),
            h(Choice, { label: '上传图片 / 动图', active: bgMode === 'image', disabled: busy, onClick: () => setBgMode('image') }),
            h(Choice, { label: '图片链接', active: bgMode === 'url', disabled: busy, onClick: () => setBgMode('url') }),
            h(Choice, { label: '纯色', active: bgMode === 'color', disabled: busy, onClick: () => setBgMode('color') }),
          ),

          bgMode === 'preset'
            ? h('div', { style: S.row }, opts.presets.map((preset) => h('button', {
              key: preset.id,
              type: 'button',
              title: preset.label,
              disabled: busy,
              onClick: () => setPresetId(preset.id),
              style: {
                width: '64px', height: '40px', borderRadius: '8px', cursor: 'pointer', backgroundImage: preset.value,
                border: presetId === preset.id ? '2px solid #4f46e5' : '1px solid rgba(128,128,128,0.4)',
                color: '#fff', fontSize: '11px', textShadow: '0 1px 2px rgba(0,0,0,.6)',
              },
            }, preset.label)))
            : null,

          bgMode === 'animation'
            ? h('div', { style: S.stack },
              h('div', { style: S.row }, opts.animations.map((entry) => h(Choice, {
                key: entry.id, label: entry.label, title: entry.hint, active: animationId === entry.id, disabled: busy, onClick: () => setAnimationId(entry.id),
              }))),
              h('p', { style: S.muted }, `${currentAnimation.hint}。由登录页本地绘制，不加载外部资源；系统开启「减少动态效果」时自动静止，标签页不可见时暂停。`),
              h('div', { style: S.row },
                opts.animations.map((entry) => h('button', { key: entry.id, type: 'button', style: S.ghost, onClick: () => openPreview(entry.id) }, `试看「${entry.label}」`)),
              ),
            )
            : null,

          bgMode === 'video'
            ? h('div', { style: S.stack },
              h('p', { style: S.muted }, `上传 MP4（H.264）或 WebM，最大 ${formatMB(data.limits.video.maxBytes)}。视频会静音循环播放；建议 1080p、10–30 秒、码率 4Mbps 以内，体积越小首屏越快。`),
              h('input', { type: 'file', accept: acceptFor(data.limits.video.kinds), disabled: busy, onChange: upload('video', '视频已上传并设为背景') }),
              uploads.video.present
                ? h('div', { style: S.stack },
                  h('video', { src: uploads.video.url, muted: true, loop: true, autoPlay: true, playsInline: true, style: { width: '300px', maxHeight: '170px', borderRadius: '8px', border: '1px solid rgba(128,128,128,0.4)', objectFit: 'cover', background: '#000' } }),
                  h('div', { style: S.row },
                    h('span', { style: S.muted }, `已上传：${uploads.video.ext.toUpperCase()}，${formatMB(uploads.video.bytes)}`),
                    h('button', { type: 'button', style: S.ghost, disabled: busy, onClick: removeVideo }, '删除视频'),
                  ))
                : h('p', { style: S.muted }, '尚未上传视频。'),
              h('label', { style: S.muted }, '或使用 https 视频链接（填写后优先于上传的视频）'),
              h('input', { style: { ...S.input, width: '100%' }, value: videoUrl, disabled: busy, placeholder: 'https://example.com/background.mp4', onChange: (event) => setVideoUrl(event.target.value) }),
            )
            : null,

          bgMode === 'image'
            ? h('div', { style: S.stack },
              h('p', { style: S.muted }, `支持 PNG / JPEG / WebP / AVIF，以及会动的 GIF、动态 WebP、APNG 和 SVG 动画（SMIL/CSS），最大 ${formatMB(data.limits.background.maxBytes)}。`),
              h('input', { type: 'file', accept: acceptFor(data.limits.background.kinds), disabled: busy, onChange: upload('background', '背景图片已上传并启用') }),
              uploads.background.present
                ? h('img', { src: uploads.background.url, alt: '当前登录页背景', style: { maxWidth: '300px', maxHeight: '150px', borderRadius: '8px', border: '1px solid rgba(128,128,128,0.4)', objectFit: 'cover' } })
                : h('p', { style: S.muted }, '尚未上传图片。'),
            )
            : null,

          bgMode === 'url'
            ? h('input', { style: { ...S.input, width: '100%' }, value: url, disabled: busy, placeholder: 'https://example.com/background.jpg', onChange: (event) => setUrl(event.target.value) })
            : null,

          bgMode === 'color'
            ? h('div', { style: S.row },
              h('input', { type: 'color', value: color, disabled: busy, onChange: (event) => setColor(event.target.value) }),
              h('input', { style: S.input, value: color, disabled: busy, placeholder: '#rrggbb', onChange: (event) => setColor(event.target.value) }),
            )
            : null,

          h('div', { style: S.row },
            h('button', { type: 'button', style: S.btn, disabled: busy, onClick: saveBackground }, '保存背景'),
            h('button', { type: 'button', style: S.ghost, onClick: () => openPreview() }, '预览登录页'),
          ),
        ),

        // --- appearance ------------------------------------------------------
        h('section', { style: S.section },
          h('h3', { style: S.h }, '登录卡片样式与动画'),
          h('div', { style: S.grid },
            h('span', { style: S.muted }, '卡片样式'),
            h('div', { style: S.row }, opts.cards.map((entry) => h(Choice, { key: entry.id, label: entry.label, active: look.card === entry.id, disabled: busy, onClick: () => setField('card')(entry.id) }))),
            h('span', { style: S.muted }, '位置'),
            h('div', { style: S.row }, opts.layouts.map((entry) => h(Choice, { key: entry.id, label: entry.label, active: look.layout === entry.id, disabled: busy, onClick: () => setField('layout')(entry.id) }))),
            h('span', { style: S.muted }, '入场动画'),
            h('div', { style: S.row }, opts.intros.map((entry) => h(Choice, { key: entry.id, label: entry.label, active: look.intro === entry.id, disabled: busy, onClick: () => setField('intro')(entry.id) }))),
            h('span', { style: S.muted }, '主题色'),
            h('div', { style: S.row },
              h('input', { type: 'color', value: look.accent, disabled: busy, onChange: (event) => setField('accent')(event.target.value) }),
              ['#6366f1', '#0ea5e9', '#22d3ee', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#a855f7'].map((swatch) => h('button', {
                key: swatch, type: 'button', title: swatch, disabled: busy, onClick: () => setField('accent')(swatch),
                style: { width: '20px', height: '20px', borderRadius: '50%', background: swatch, cursor: 'pointer', border: look.accent === swatch ? '2px solid #fff' : '1px solid rgba(128,128,128,0.5)', boxShadow: look.accent === swatch ? '0 0 0 2px #4f46e5' : 'none' },
              })),
            ),
            h('span', { style: S.muted }, `暗化遮罩 ${look.overlay}%`),
            h('input', { type: 'range', min: 0, max: 85, step: 5, value: look.overlay, disabled: busy, onChange: (event) => setField('overlay')(Number(event.target.value)), style: { width: '260px' } }),
            h('span', { style: S.muted }, `背景模糊 ${look.blur}px`),
            h('input', { type: 'range', min: 0, max: 24, step: 1, value: look.blur, disabled: busy, onChange: (event) => setField('blur')(Number(event.target.value)), style: { width: '260px' } }),
            h('span', { style: S.muted }, '标题'),
            h('input', { style: S.input, value: look.title, maxLength: 40, disabled: busy, onChange: (event) => setField('title')(event.target.value) }),
            h('span', { style: S.muted }, '副标题'),
            h('input', { style: { ...S.input, width: '100%' }, value: look.subtitle, maxLength: 80, disabled: busy, onChange: (event) => setField('subtitle')(event.target.value) }),
          ),
          h('p', { style: S.muted }, '登录页另带：密码显示/隐藏、大写锁定提示、输错时卡片抖动、登录成功的过渡动画。'),
          h('div', { style: S.row },
            h('button', { type: 'button', style: S.btn, disabled: busy, onClick: saveLook }, '保存样式'),
            h('button', { type: 'button', style: S.ghost, onClick: () => openPreview() }, '预览登录页'),
          ),
        ),

        // --- logo -----------------------------------------------------------
        h('section', { style: S.section },
          h('h3', { style: S.h }, '登录页 Logo'),
          h('div', { style: S.row },
            h(Choice, { label: '鱼Sho 图标（Sho 酱）', active: logoMode === 'yusho', disabled: busy, onClick: () => setLogoMode('yusho') }),
            h(Choice, { label: 'DeepSeek 鲸鱼标', active: logoMode === 'brand', disabled: busy, onClick: () => setLogoMode('brand') }),
            h(Choice, { label: '锁形图标', active: logoMode === 'lock', disabled: busy, onClick: () => setLogoMode('lock') }),
            h(Choice, { label: '上传图片', active: logoMode === 'image', disabled: busy, onClick: () => setLogoMode('image') }),
            h(Choice, { label: '图片链接', active: logoMode === 'url', disabled: busy, onClick: () => setLogoMode('url') }),
            h(Choice, { label: '不显示', active: logoMode === 'none', disabled: busy, onClick: () => setLogoMode('none') }),
          ),
          logoMode === 'url'
            ? h('input', { style: { ...S.input, width: '100%' }, value: logoUrl, disabled: busy, placeholder: 'https://example.com/logo.svg', onChange: (event) => setLogoUrl(event.target.value) })
            : null,
          logoMode === 'image'
            ? h('div', { style: S.stack },
              h('p', { style: S.muted }, `PNG / JPEG / WebP / GIF / AVIF / SVG，最大 ${formatMB(data.limits.logo.maxBytes)}。`),
              h('input', { type: 'file', accept: acceptFor(data.limits.logo.kinds), disabled: busy, onChange: upload('logo', 'Logo 已上传并启用') }),
            )
            : null,
          h('div', { style: S.row },
            h('span', { style: S.muted }, '预览'),
            h('span', { style: S.chip },
              logoMode === 'brand'
                ? h('img', { src: '/favicon.svg', alt: '官方鲸鱼标', style: { width: '22px', height: '22px', display: 'block' } })
                : logoMode === 'lock'
                  ? h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: '#111', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' },
                    h('rect', { x: 3, y: 11, width: 18, height: 11, rx: 2 }), h('path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }))
                  : logoMode === 'url' && logoUrl !== ''
                    ? h('img', { src: logoUrl, alt: '自定义 logo', style: { width: '22px', height: '22px', objectFit: 'contain', display: 'block' } })
                    : logoMode === 'image' && uploads.logo.present
                      ? h('img', { src: uploads.logo.url, alt: '上传的 logo', style: { width: '30px', height: '30px', objectFit: 'cover', display: 'block' } })
                      : h('span', { style: { fontSize: '12px', color: '#666' } }, '无'),
            ),
          ),
          logoMode === 'image' && uploads.logo.present
            ? null
            : h('div', { style: S.row }, h('button', { type: 'button', style: S.btn, disabled: busy || (logoMode === 'image' && !uploads.logo.present), onClick: saveLogo }, '保存 Logo')),
        ),

        // --- password -------------------------------------------------------
        h('section', { style: S.section },
          h('h3', { style: S.h }, '修改密码'),
          h('p', { style: S.muted },
            data.password.stored
              ? '当前密码以 scrypt 哈希保存在服务端。'
              : '当前仍在用启动配置里的初始密码；修改一次后即改为哈希存储。'),
          data.password.stored && data.password.fallbackConfigured
            ? h('p', { style: S.muted }, '提示：cordis.patch.yml 里仍留着明文的启动兜底密码。哈希已生效，它只在 state.json 丢失时才会用到，可以考虑删掉。')
            : null,
          h('div', { style: S.stack },
            h('input', { style: S.input, type: 'password', value: pwCurrent, disabled: busy, placeholder: '原密码', autoComplete: 'current-password', onChange: (event) => setPwCurrent(event.target.value) }),
            h('input', { style: S.input, type: 'password', value: pwNext, disabled: busy, placeholder: `新密码（至少 ${data.password.minLength} 位）`, autoComplete: 'new-password', onChange: (event) => setPwNext(event.target.value) }),
            h('input', { style: S.input, type: 'password', value: pwConfirm, disabled: busy, placeholder: '确认新密码', autoComplete: 'new-password', onChange: (event) => setPwConfirm(event.target.value) }),
          ),
          h('p', { style: S.muted }, '这个页面暴露在公网上，建议用 14 位以上的随机密码（密码管理器生成）。'),
          h('div', { style: S.row },
            h('button', { type: 'button', style: S.btn, disabled: busy || pwCurrent === '' || pwNext === '', onClick: savePassword }, '更新密码'),
          ),
          h('h4', { style: S.h4 }, '忘记密码'),
          h('p', { style: S.muted }, '在已登录的会话里，把密码重置为一个随机生成的 16 位新密码。新密码只显示这一次，请立即保存或改成你自己的。'),
          resetResult !== null
            ? h('div', { style: S.ok },
              h('div', null, '新密码（只显示一次）：'),
              h('div', { style: { ...S.code, fontSize: '16px', margin: '6px 0', userSelect: 'all' } }, resetResult),
              h('div', { style: S.row },
                h('button', { type: 'button', style: S.ghost, onClick: () => { void navigator.clipboard?.writeText(resetResult) } }, '复制'),
                h('button', { type: 'button', style: S.ghost, onClick: () => setResetResult(null) }, '我已保存'),
              ))
            : confirmReset
              ? h('div', { style: S.row },
                h('span', { style: S.muted }, '确认重置？旧密码将立即失效。'),
                h('button', { type: 'button', style: S.red, disabled: busy, onClick: doReset }, '确认重置'),
                h('button', { type: 'button', style: S.ghost, disabled: busy, onClick: () => setConfirmReset(false) }, '取消'),
              )
              : h('div', { style: S.row }, h('button', { type: 'button', style: S.ghost, disabled: busy, onClick: () => setConfirmReset(true) }, '重置为随机密码')),
        ),

        // --- protection -----------------------------------------------------
        h('section', { style: S.section },
          h('h3', { style: S.h }, '防暴力破解'),
          h('p', { style: S.muted },
            `始终生效：每个地址每分钟最多尝试 ${data.protection.perIpPerMinute} 次；所有「从未登录成功过的地址」合计每分钟最多 ${data.protection.unknownPerMinute} 次（30 天内登录成功过的地址不受这条限制）；每输错一次，下一次回应的延迟翻倍（最长 5 秒）。IPv6 按 /64 网段计数。`),
          h('label', { style: { ...S.row, cursor: 'pointer' } },
            h('input', { type: 'checkbox', checked: banEnabled, disabled: busy, onChange: (event) => setBanEnabled(event.target.checked) }),
            '同一地址累计输错达到阈值后自动封禁',
          ),
          h('div', { style: S.row },
            h('span', { style: S.muted }, '失败次数'),
            opts.thresholds.map((value) => h(Choice, { key: value, label: `${value} 次`, active: threshold === value, disabled: busy || !banEnabled, onClick: () => setThreshold(value) })),
          ),
          h('div', { style: S.row },
            h('span', { style: S.muted }, '封禁时长'),
            opts.durations.map((entry) => h(Choice, { key: entry.id, label: entry.label, active: duration === entry.id, disabled: busy || !banEnabled, onClick: () => setDuration(entry.id) })),
          ),
          h('div', { style: S.row }, h('button', { type: 'button', style: S.btn, disabled: busy, onClick: saveBan }, '保存封禁策略')),
        ),

        // --- audit ----------------------------------------------------------
        h('section', { style: S.section },
          h('h3', { style: S.h }, '安全记录'),
          h('h4', { style: S.h4 }, '最近成功登录'),
          data.logins.length === 0
            ? h('p', { style: S.muted }, '暂无记录。')
            : h('table', { style: S.table }, h('tbody', null, data.logins.slice(0, 12).map((entry, i) => h('tr', { key: `${entry.at}-${i}` },
              h('td', { style: { ...S.td, whiteSpace: 'nowrap' } }, formatTime(entry.at)),
              h('td', { style: { ...S.td, ...S.code, whiteSpace: 'nowrap' } }, entry.ip, entry.ip === data.you ? ' (你)' : ''),
              h('td', { style: { ...S.td, opacity: 0.7 } }, entry.agent),
            )))),
          h('h4', { style: S.h4 }, '安全事件'),
          data.events.length === 0
            ? h('p', { style: S.muted }, '暂无记录。')
            : h('table', { style: S.table }, h('tbody', null, data.events.slice(0, 15).map((entry, i) => h('tr', { key: `${entry.at}-${i}` },
              h('td', { style: { ...S.td, whiteSpace: 'nowrap' } }, formatTime(entry.at)),
              h('td', { style: { ...S.td, whiteSpace: 'nowrap' } }, EVENT_LABELS[entry.kind] ?? entry.kind),
              h('td', { style: { ...S.td, ...S.code, whiteSpace: 'nowrap' } }, entry.ip),
              h('td', { style: { ...S.td, opacity: 0.7 } }, entry.detail),
            )))),
          h('h4', { style: S.h4 }, `当前封禁（${data.bans.length}）`),
          data.bans.length === 0
            ? h('p', { style: S.muted }, '暂无封禁。')
            : h('div', { style: S.stack }, data.bans.slice(0, 30).map((ban) => h('div', { key: ban.ip, style: S.row },
              h('span', { style: S.code }, ban.ip),
              h('span', { style: S.muted }, ban.permanent ? '永久封禁' : `剩余 ${formatRemaining(ban.remainingMs)}`),
              h('button', { type: 'button', style: S.ghost, disabled: busy, onClick: () => unban(ban.ip) }, '解封'),
            ))),
          h('h4', { style: S.h4 }, `待触发的失败计数（${data.attempts.length}）`),
          data.attempts.length === 0
            ? h('p', { style: S.muted }, '暂无失败记录。')
            : h('div', { style: S.stack }, data.attempts.slice(0, 30).map((attempt) => h('div', { key: attempt.ip, style: S.row },
              h('span', { style: S.code }, attempt.ip),
              h('span', { style: S.muted }, `已失败 ${attempt.count} 次 / 阈值 ${data.ban.threshold} 次`),
            ))),
          h('div', { style: S.row }, h('button', { type: 'button', style: S.ghost, disabled: busy, onClick: load }, '刷新')),
        ),

        // --- sessions -------------------------------------------------------
        h('section', { style: S.danger },
          h('h3', { style: S.h }, '注销所有会话'),
          h('p', { style: S.muted }, '怀疑登录 Cookie 泄露、或在别人电脑上登录过时使用：轮换会话签名密钥，所有已登录的浏览器（包括你现在这个）立即失效。dsh web 会自动重启一次（约 15–30 秒），正在运行的 AI 会话会被中断。修改密码不会让已登录的设备下线，需要配合这个操作。'),
          confirmRevoke
            ? h('div', { style: S.row },
              h('span', { style: S.muted }, '确认注销所有会话并重启？'),
              h('button', { type: 'button', style: S.red, disabled: busy, onClick: doRevoke }, '确认注销并重启'),
              h('button', { type: 'button', style: S.ghost, disabled: busy, onClick: () => setConfirmRevoke(false) }, '取消'),
            )
            : h('div', { style: S.row }, h('button', { type: 'button', style: S.ghost, disabled: busy, onClick: () => setConfirmRevoke(true) }, '注销所有会话…')),
        ),
      )
    }

    const inject = ['slots']

    /**
     * Contribute the tab to Settings -> Plugins.
     * @param {object} ctx - the client plugin context.
     */
    function apply(ctx) {
      ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
        name: 'settings.plugins.tab',
        id: 'web-login',
        order: 20,
        label: '登录与安全',
      }, LoginSecurityTab))
    }

    exports.LoginSecurityTab = LoginSecurityTab
    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
