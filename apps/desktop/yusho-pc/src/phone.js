// ── 我的手机（12-03 用户：“电脑端还是要单独建一个入口，不然不太明显”）
//    会话列表里一行“我的手机”，像微信的“文件传输助手”：点开是这台电脑和手机之间传过的文件，按时间从上到下；
//    底下一块：把文件拖进来 / 点“选文件”，就发到手机（手机收到后自己来拿，放进它的 文件 › 来自电脑）。
//    为什么放在“会话”里而不是设置里：传文件是“和自己的手机说一句话”的动作，频繁、要一眼找得到；设置里只留开关和说明（设置 › 这台电脑 › 直连传文件）。
//    只在鱼Sho 电脑版（外壳）里有：网页拿不到文件的真实路径，拖进来的文件要外壳给路径；插件版跑在别人的 DSH 里，没有这个入口。
const DK_FILES_SUBS = new Set() // 外壳回来的 { type:'files', to, paths, dirs }
const dkBytes = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB')
const DK_ROUTE = { lan: '局域网直连', p2p: '远程直连', relay: '经服务器中转' }
const dkFileIcon = (name) => (/\.(jpe?g|png|gif|webp|heic|bmp|svg|mp4|mov|mkv|avi|webm)$/i.test(name) ? 'image' : /\.(zip|rar|7z|tar|gz|tgz|apk|exe|msi)$/i.test(name) ? 'archive' : 'file-text')
let DK_PF = null // 最近一次 /api/pc/files（列表那一行用它显示最后一个文件）
const DK_PF_SUBS = new Set()
let dkPfTimer = null, dkPfFast = 0
function dkPfLoad() { return api('GET', '/api/pc/files').then((j) => { DK_PF = j; DK_PF_SUBS.forEach((f) => f(j)) }).catch(() => {}) }
// 页面开着时 1.5 秒刷一次（看进度），只有列表那一行时 8 秒一次
function useDkPhoneFiles(fast, on = true) {
  const [d, setD] = useState(DK_PF)
  useEffect(() => {
    if (!on) return
    DK_PF_SUBS.add(setD); if (fast) dkPfFast++
    const tick = () => { clearTimeout(dkPfTimer); dkPfLoad().finally(() => { if (DK_PF_SUBS.size) dkPfTimer = setTimeout(tick, dkPfFast ? 1500 : 8000) }) }
    tick()
    return () => { DK_PF_SUBS.delete(setD); if (fast) dkPfFast-- }
  }, [fast, on])
  return d
}
const dkPhoneOn = () => PC_SHELL && !PC_HOSTED && !!DK_CONN?.on
// 会话列表里的那一行
function dkPhoneRow(d) {
  const last = d?.list?.[0]
  return { sel: { kind: 'files' }, t: 'files', at: last?.at ?? 0, av: h('span', { className: 'dk-phav' }, I('smartphone')), title: tr('我的手机'),
    sub: last ? (last.dir === 'push' ? tr('已发给手机') : tr('手机发来')) + dkC() + last.name : d?.phones?.length ? tr('拖文件进来，直接发到手机') : tr('手机扫码连上这台电脑后，就能互传文件') }
}
function dkPhoneMenu() {
  return [{ label: '发文件给手机', icon: 'send', go: () => pcShellSend({ type: 'pick-files', to: 'phone' }) },
    DK_PF?.saveDir ? { label: '打开收件文件夹', icon: 'folder', go: () => pcShellSend({ type: 'reveal', path: DK_PF.saveDir }) } : null,
    '-', dkPinItem({ kind: 'files' })]
}
function DkPhoneHead() {
  const d = useDkPhoneFiles(false), ph = (d?.phones ?? []).map((p) => p.label).filter(Boolean)
  return h(DkHead, { av: h('span', { className: 'dk-phav sm' }, I('smartphone')), title: tr('我的手机'),
    sub: ph.length ? ph.join(dkL()) + tr(' · 直连传，不经过服务器') : tr('还没有手机连着这台电脑'),
    right: d?.saveDir ? h(DkBtn, { kind: 'ghost', sm: true, icon: 'folder', onClick: () => pcShellSend({ type: 'reveal', path: d.saveDir }) }, '打开收件文件夹') : null })
}
function dkXfState(x, pct) {
  if (x.dir === 'push') return x.state === 'done' ? tr('手机收到了') : x.state === 'sending' ? tr('手机在拿 · ') + pct + '%' : tr('等手机来拿（手机上的鱼Sho 要开着）')
  return x.state === 'done' ? tr('已收到') : x.state === 'receiving' ? tr('在收 · ') + pct + '%' : tr('等手机发过来')
}
function DkPhonePage() {
  const d = useDkPhoneFiles(true), [over, setOver] = useState(false), [busy, setBusy] = useState(false), live = useRef(d), end = useRef(null)
  live.current = d
  const send = async (paths, dirs) => {
    if (dirs) pcToast(tr('文件夹发不了：先压缩成一个文件再发'), true)
    if (!paths?.length) return
    if (!live.current?.phones?.length) return pcToast(tr('还没有手机连着这台电脑：先在手机上扫码连上'), true)
    setBusy(true)
    try { const r = await api('POST', '/api/pc/push', { paths }); pcToast(tr('发出去了，手机在拿：') + (r.sent ?? []).map((x) => x.name).join(dkL())); dkPfLoad() } catch (e) { pcToast(e.message, true) }
    setBusy(false)
  }
  useEffect(() => { const f = (m) => { if (m.to === 'phone') send(m.paths, m.dirs) }; DK_FILES_SUBS.add(f); return () => DK_FILES_SUBS.delete(f) }, [])
  const items = (d?.list ?? []).slice().reverse()
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [items.length])
  const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files')
  const drop = {
    onDragOver: (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!over) setOver(true) },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) },
    onDrop: (e) => { if (!hasFiles(e)) return; e.preventDefault(); setOver(false); try { window.chrome.webview.postMessageWithAdditionalObjects({ type: 'files-drop', to: 'phone' }, e.dataTransfer.files) } catch { pcToast(tr('这个窗口拖不进来，点“选文件”'), true) } },
  }
  const card = (x) => {
    const pct = x.size ? Math.min(100, Math.round((x.done / x.size) * 100)) : 100, active = x.state === 'sending' || x.state === 'receiving', out = x.dir === 'push'
    return h('div', { key: x.id, className: 'dk-xf ' + (out ? 'out' : 'in') },
      h('div', { className: 'dk-xf-card' + (x.state === 'done' ? ' done' : '') },
        h('span', { className: 'dk-xf-ic' }, I(dkFileIcon(x.name))),
        h('span', { className: 'dk-xf-txt' }, h('b', { title: x.name }, x.name), h('small', null, dkBytes(x.size) + ' · ' + dkXfState(x, pct) + (x.route && x.state === 'done' ? ' · ' + tr(DK_ROUTE[x.route] ?? '') : ''))),
        x.path ? h(DkIb, { icon: 'folder', tip: '在文件夹里显示', onClick: () => pcShellSend({ type: 'reveal', path: x.path }) }) : null,
        active ? h('i', { className: 'dk-xf-bar', style: { width: pct + '%' } }) : null),
      h('small', { className: 'dk-xf-meta' }, (out ? tr('已发给手机') : tr('手机发来')) + ' · ' + dkTime(x.at)))
  }
  return h('div', { className: 'dk-phone' + (over ? ' over' : ''), ...drop },
    h('div', { className: 'dk-phone-list' }, items.length ? items.map(card)
      : h('div', { className: 'dk-phone-empty' }, h('span', { className: 'dk-phav lg' }, I('smartphone')), h('h3', null, tr('电脑和手机互传文件')),
        h('p', null, tr('电脑 → 手机：把文件拖到下面，或者点“选文件”。')), h('p', null, tr('手机 → 电脑：在手机上打开 文件 › 发给电脑。')),
        h('p', { className: 'dim' }, tr('同一个 Wi-Fi 时走局域网，最快；不在一起时自动远程直连，都不经过服务器。几个 GB 也行，断了接着传。'))),
      h('div', { ref: end })),
    h('div', { className: 'dk-phone-drop' },
      I('arrow-up'), h('span', null, h('b', null, tr('把文件拖到这里，发给手机')), h('small', null, d?.phones?.length ? tr('一次最多 20 个，单个最大 20 GB；手机收到后放进 文件 › 来自电脑') : tr('还没有手机连着这台电脑'))),
      h(DkBtn, { kind: 'pri', icon: 'plus', disabled: busy, onClick: () => pcShellSend({ type: 'pick-files', to: 'phone' }) }, busy ? '在发…' : '选文件')),
    over ? h('div', { className: 'dk-phone-over' }, I('smartphone'), h('b', null, tr('松手，发给手机'))) : null)
}
