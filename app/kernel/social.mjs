// 鱼Sho 手机版：人和人。昵称、按鱼Sho号加好友、和好友加密聊天。
// 消息走 net.mjs 的同一条 NIP-17 加密私聊：
//   聊天 = 普通的 NIP-17 文本（别的 Nostr 软件也能和你聊）；
//   加好友 = 结构化消息 {shoal:1, type:'friend.request' | 'friend.accept', name, number, note?}；
//   昵称 = 公开的个人资料（kind 0，带 nip05 = 号码@yusho.chat）。
//   动态（圈子）= 结构化消息 {type:'moment.post' | 'moment.delete' | 'moment.like' | 'moment.comment'}：发一条动态就给每个好友各发一份加密私信，
//     服务器只看到密文；点赞、评论只发给动态的作者（像朋友圈：你看得到自己点的赞、写的评论，作者看得到全部）
//   群聊 = {type:'group.invite' | 'group.update' | 'group.msg' | 'group.leave', gid}：每条群消息给每个成员各发一份加密私信。
//     只有好友能把你拉进群（防骚扰）；只收群成员发来的消息；成员名单只认群主改
// 防骚扰：只有好友的消息进聊天；不是好友的人发来的（加好友或直接说话）都只进“想加你的人”，你点了“通过”才是好友。
import fs from 'node:fs'
import path from 'node:path'

const MAX_TEXT = 4000

export function createSocial({ media, dir, me, idService, sendText, sendJson, query, publishSigned, notify, changed, log }) {
  const F = (n) => path.join(dir, n)
  const chatDir = F('chats'); fs.mkdirSync(chatDir, { recursive: true })
  const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return d } }
  let st = readJ(F('social.json'), { name: '', published: 0, friends: [], requests: [], outgoing: [] })
  const save = () => fs.writeFileSync(F('social.json'), JSON.stringify(st))
  const chatFile = (pk) => path.join(chatDir, pk.replace(/[^0-9a-f]/g, '') + '.json')
  const readChat = (pk) => readJ(chatFile(pk), [])
  const appendChat = (pk, msg) => { const a = [...readChat(pk), msg].slice(-500); fs.writeFileSync(chatFile(pk), JSON.stringify(a)); return a }
  const friend = (pk) => st.friends.find((f) => f.pk === pk)
  const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n)
  const cleanML = (s, n) => String(s ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n) // 动态可以换行

  // ── 图片：发的时候先存一份到本地 media/，收到的在后台下载解密存进去；界面按哈希取
  const mediaDir = F('media'); fs.mkdirSync(mediaDir, { recursive: true })
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }
  const mediaPath = (sha, type) => path.join(mediaDir, sha + '.' + (EXT[type] ?? 'bin'))
  const imgInfo = (r) => ({ sha: r.sha256, type: r.type, w: r.w, h: r.h })
  async function sendImage(b64, type) {
    if (!media) throw new Error('这一版不能发图片')
    const buf = Buffer.from(String(b64 ?? ''), 'base64'); if (buf.length < 100) throw new Error('图片是空的')
    if (buf.length > 8_000_000) throw new Error('图片太大（超过 8 MB）')
    const t = EXT[type] ? type : 'image/jpeg', ref = await media.upload(buf, { name: 'image.' + EXT[t], type: t })
    fs.writeFileSync(mediaPath(ref.sha256, t), buf)
    return ref
  }
  function fetchImage(ref) {
    if (!media || !media.ok(ref)) return null
    const p = mediaPath(ref.sha256, ref.type); if (fs.existsSync(p)) return imgInfo(ref)
    media.fetch(ref).then((buf) => { fs.writeFileSync(p, buf); changed() }).catch((e) => log('图片没下载下来：', e?.message))
    return imgInfo(ref)
  }
  function mediaFile(sha) { if (!/^[0-9a-f]{64}$/.test(String(sha))) return null; for (const [t, e] of Object.entries(EXT)) { const p = path.join(mediaDir, sha + '.' + e); if (fs.existsSync(p)) return { path: p, type: t } } return null }

  // ── 动态
  let mo = readJ(F('moments.json'), { items: [], unread: 0 })
  const saveMo = () => fs.writeFileSync(F('moments.json'), JSON.stringify({ ...mo, items: mo.items.slice(-300) }))
  const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
  // ── 群聊
  let gs = readJ(F('groups.json'), { groups: [] })
  const saveG = () => fs.writeFileSync(F('groups.json'), JSON.stringify(gs))
  const group = (gid) => gs.groups.find((g) => g.gid === gid)
  const gFile = (gid) => path.join(chatDir, 'g-' + gid.replace(/[^0-9a-f]/g, '') + '.json')
  const readG = (gid) => readJ(gFile(gid), [])
  const appendG = (gid, msg) => { const a = [...readG(gid), msg].slice(-500); fs.writeFileSync(gFile(gid), JSON.stringify(a)) }
  const members = (list) => (Array.isArray(list) ? list : []).filter((x) => x && /^[0-9a-f]{64}$/.test(String(x.pk ?? ''))).slice(0, 50).map((x) => ({ pk: x.pk, name: clean(x.name, 32), number: /^\d{6,15}$/.test(String(x.number ?? '')) ? String(x.number) : null }))
  const meEntry = () => ({ pk: me.pk, name: st.name, number: me.number() })
  const sendAll = (g, obj) => Promise.allSettled(g.members.filter((x) => x.pk !== me.pk).map((x) => sendJson(x.pk, { ...obj, gid: g.gid })))
  function onGroup(from, m, at) {
    const gid = String(m.gid ?? ''); if (!/^[0-9a-f]{8,32}$/.test(gid)) return
    let g = group(gid)
    if (m.type === 'group.invite') {
      if (!friend(from)) return // 只有好友能拉你进群
      const ms = members(m.members); if (!ms.some((x) => x.pk === me.pk)) return
      if (!g) { g = { gid, name: clean(m.name, 32) || '群聊', owner: from, members: ms, unread: 0, last: null, joined: Date.now() }; gs.groups.push(g) } else { g.members = ms; g.name = clean(m.name, 32) || g.name }
      saveG(); changed()
      const f = friend(from); notify({ kind: 'chat', gid, title: (f.remark || f.name || '好友') + ' 拉你进了群「' + g.name + '」', body: g.members.length + ' 个人' })
      return
    }
    if (!g || !g.members.some((x) => x.pk === from)) return // 不是这个群的成员：不收
    if (m.type === 'group.update') { if (from !== g.owner) return; const ms = members(m.members); if (!ms.some((x) => x.pk === me.pk)) { gs.groups = gs.groups.filter((x) => x !== g); saveG(); changed(); return } g.members = ms; g.name = clean(m.name, 32) || g.name; saveG(); changed(); return }
    if (m.type === 'group.leave') { g.members = g.members.filter((x) => x.pk !== from); appendG(gid, { id: rid(), from: 'system', text: nameIn(g, from) + ' 退出了群聊', at }); saveG(); changed(); return }
    if (m.type === 'group.msg') {
      const img = m.img ? fetchImage(m.img) : null, text = img ? '[图片]' : clean(m.text, MAX_TEXT); if (!text) return
      appendG(gid, { id: String(m.mid ?? rid()).slice(0, 32), from, text, ...(img ? { img } : {}), at }); g.unread = (g.unread ?? 0) + 1; g.last = { text, at, from: nameIn(g, from) }; saveG(); changed()
      notify({ kind: 'chat', gid, title: g.name, body: (nameIn(g, from) + '：' + text).slice(0, 160) })
    }
  }
  function nameIn(g, pk) { if (pk === me.pk) return st.name || '我'; const f = friend(pk); return f?.remark || f?.name || g.members.find((x) => x.pk === pk)?.name || '群成员' }

  function onMoment(from, m, at) {
    const f = friend(from); if (!f) return // 只收好友的
    const id = String(m.id ?? '').slice(0, 32); if (!/^[0-9a-f]{8,32}$/.test(id)) return
    const post = mo.items.find((x) => x.id === id)
    if (m.type === 'moment.post') { if (post) return; const text = cleanML(m.text, 1000), img = m.img ? fetchImage(m.img) : null; if (!text && !img) return; mo.items.push({ id, author: from, text, img, at, likes: [], comments: [] }); mo.unread++; saveMo(); changed(); return }
    if (m.type === 'moment.delete') { if (post && post.author === from) { mo.items = mo.items.filter((x) => x !== post); saveMo(); changed() } return }
    // 点赞、评论：只认发给我自己的动态
    if (!post || post.author !== 'me') return
    if (m.type === 'moment.like') { post.likes = post.likes.filter((p) => p !== from); if (m.on !== false) post.likes.push(from); mo.unread++; saveMo(); changed(); return }
    if (m.type === 'moment.comment') {
      const text = clean(m.text, 300); if (!text) return
      post.comments.push({ id: String(m.cid ?? rid()).slice(0, 32), from, text, at }); mo.unread++; saveMo(); changed()
      notify({ kind: 'chat', open: { to: 'circle' }, title: (f.remark || f.name || '好友') + ' 评论了你的动态', body: text.slice(0, 120) })
    }
  }

  // ── 收到“人”发来的消息（不是连着的电脑）
  function onMessage(from, m, rumor) {
    const at = (rumor?.created_at ?? Math.floor(Date.now() / 1000)) * 1000
    if (String(m.type ?? '').startsWith('moment.')) return onMoment(from, m, at)
    if (String(m.type ?? '').startsWith('group.')) return onGroup(from, m, at)
    const name = clean(m.name, 32), number = /^\d{6,15}$/.test(String(m.number ?? '')) ? String(m.number) : null
    const f = friend(from)
    if (m.type === 'friend.accept') {
      // 只认我们发过申请的人；对方通过了，就成为好友
      const o = st.outgoing.find((x) => x.pk === from)
      if (!o && !f) return
      if (!f) st.friends.push({ pk: from, name: name || o?.name || '', number: number ?? o?.number ?? null, added: Date.now(), unread: 0 })
      st.outgoing = st.outgoing.filter((x) => x.pk !== from); save(); changed()
      notify({ kind: 'friend', title: `${name || '对方'} 通过了你的好友申请`, body: '现在可以聊天了' })
      return
    }
    if (m.type === 'friend.request') {
      if (f) { sendJson(from, { type: 'friend.accept', name: st.name, number: me.number() }).catch(() => {}); return } // 已经是好友：再回一次通过
      // 我们也向对方发过申请：双方都想加，直接成为好友
      if (st.outgoing.some((x) => x.pk === from)) { acceptRequest(from, { name, number }); return }
      upsertRequest(from, { name, number, text: clean(m.note, 200), at }); return
    }
    if (m.type === 'image') {
      if (!f) return
      const img = fetchImage(m.img); if (!img) return
      appendChat(from, { id: rumor?.id, from: 'them', text: '[图片]', img, at }); f.unread = (f.unread ?? 0) + 1; f.last = { text: '[图片]', at, from: 'them' }; save(); changed()
      notify({ kind: 'chat', peer: from, title: f.remark || f.name || f.number || '好友', body: '[图片]' }); return
    }
    if (m.type === 'text') {
      const text = clean(m.text, MAX_TEXT); if (!text) return
      if (f) {
        appendChat(from, { id: rumor?.id, from: 'them', text, at })
        f.unread = (f.unread ?? 0) + 1; f.last = { text, at, from: 'them' }; save(); changed()
        notify({ kind: 'chat', peer: from, title: f.name || f.number || '好友', body: text.slice(0, 160) })
      } else upsertRequest(from, { name: '', number: null, text: text.slice(0, 200), at }) // 陌生人直接说话：不进聊天，只当作申请
    }
  }
  function upsertRequest(pk, r) {
    const old = st.requests.find((x) => x.pk === pk)
    if (old) Object.assign(old, { ...Object.fromEntries(Object.entries(r).filter(([, v]) => v)), at: r.at })
    else { st.requests.push({ pk, ...r }); if (st.requests.length > 50) st.requests.shift() }
    save(); changed()
    notify({ kind: 'friend', title: `${r.name || (r.number ? '鱼Sho号 ' + r.number : '有人')} 想加你为好友`, body: r.text || '打开 App 看看要不要通过' })
  }
  function acceptRequest(pk, extra = {}) {
    const r = st.requests.find((x) => x.pk === pk) ?? {}
    if (!friend(pk)) st.friends.push({ pk, name: extra.name || r.name || '', number: extra.number ?? r.number ?? null, added: Date.now(), unread: 0 })
    st.requests = st.requests.filter((x) => x.pk !== pk); st.outgoing = st.outgoing.filter((x) => x.pk !== pk); save(); changed()
    sendJson(pk, { type: 'friend.accept', name: st.name, number: me.number() }).catch((e) => log('通过好友的消息没发出去', e?.message))
  }

  // ── 查号：号码 → 公钥（号码服务，NIP-05）→ 昵称（中继上的个人资料）
  async function lookup(number) {
    number = String(number ?? '').replace(/\D/g, '')
    if (!/^\d{6,15}$/.test(number)) throw new Error('鱼Sho号是 6 到 15 位数字')
    const j = await (await fetch(`${idService}/.well-known/nostr.json?name=${number}`, { signal: AbortSignal.timeout(10000) })).json()
    const pk = j?.names?.[number]
    if (!pk) throw new Error('没有这个鱼Sho号')
    let name = ''
    try { const evs = await query([{ kinds: [0], authors: [pk], limit: 1 }], 5000); const ev = evs.sort((a, b) => b.created_at - a.created_at)[0]; if (ev) name = clean(JSON.parse(ev.content).name, 32) } catch {}
    return { pk, number, name, self: pk === me.pk, friend: !!friend(pk), pending: st.outgoing.some((x) => x.pk === pk) }
  }

  return {
    onMessage,
    lookup,
    view: () => ({ name: st.name, friends: st.friends.map(({ pk, name, number, unread, last, added, remark }) => ({ pk, name, number, remark: remark ?? '', unread: unread ?? 0, last: last ?? null, added })).sort((a, b) => (b.last?.at ?? b.added) - (a.last?.at ?? a.added)), requests: [...st.requests].reverse(), outgoing: st.outgoing, momentsUnread: mo.unread,
      groups: gs.groups.map((g) => ({ gid: g.gid, name: g.name, count: g.members.length, unread: g.unread ?? 0, last: g.last, owner: g.owner === me.pk, joined: g.joined })).sort((a, b) => (b.last?.at ?? b.joined) - (a.last?.at ?? a.joined)) }),
    // ── 群聊
    async createGroup(name, pks) {
      const picked = [...new Set(pks ?? [])].map(friend).filter(Boolean)
      if (picked.length < 2) throw new Error('至少选两个好友')
      const g = { gid: rid(), name: clean(name, 32) || [st.name || '我', ...picked.map((f) => f.remark || f.name)].slice(0, 3).join('、'), owner: me.pk, members: [meEntry(), ...picked.map((f) => ({ pk: f.pk, name: f.name, number: f.number }))], unread: 0, last: null, joined: Date.now() }
      gs.groups.push(g); saveG(); changed()
      appendG(g.gid, { id: rid(), from: 'system', text: '你创建了群聊，拉了 ' + picked.map((f) => f.remark || f.name || f.number).join('、'), at: Date.now() })
      await sendAll(g, { type: 'group.invite', name: g.name, members: g.members })
      return { gid: g.gid }
    },
    groupChat(gid) { const g = group(gid); if (!g) throw new Error('没有这个群'); if (g.unread) { g.unread = 0; saveG(); changed() } return { group: { gid, name: g.name, owner: g.owner === me.pk, members: g.members.map((x) => ({ pk: x.pk, name: nameIn(g, x.pk), me: x.pk === me.pk, friend: !!friend(x.pk) })) }, messages: readG(gid).slice(-200).map((x) => ({ ...x, mine: x.from === 'me', who: x.from === 'system' ? null : x.from === 'me' ? '我' : nameIn(g, x.from) })) } },
    async sendGroup(gid, text, image, imageType) {
      const g = group(gid); if (!g) throw new Error('没有这个群')
      const ref = image ? await sendImage(image, imageType) : null
      text = ref ? '[图片]' : clean(text, MAX_TEXT); if (!text) throw new Error('没有内容')
      const mid = rid(), msg = { id: mid, from: 'me', text, ...(ref ? { img: imgInfo(ref) } : {}), at: Date.now() }
      appendG(gid, msg); g.last = { text, at: msg.at, from: '我' }; saveG(); changed()
      await sendAll(g, { type: 'group.msg', text, mid, ...(ref ? { img: ref } : {}) })
      return msg
    },
    async addToGroup(gid, pks) {
      const g = group(gid); if (!g) throw new Error('没有这个群'); if (g.owner !== me.pk) throw new Error('只有群主能拉人')
      const add = [...new Set(pks ?? [])].map(friend).filter((f) => f && !g.members.some((x) => x.pk === f.pk))
      if (!add.length) throw new Error('没有可以拉的好友')
      g.members.push(...add.map((f) => ({ pk: f.pk, name: f.name, number: f.number }))); saveG(); changed()
      appendG(gid, { id: rid(), from: 'system', text: '你拉了 ' + add.map((f) => f.remark || f.name || f.number).join('、') + ' 进群', at: Date.now() })
      await sendAll(g, { type: 'group.invite', name: g.name, members: g.members })
      return { ok: true }
    },
    async leaveGroup(gid) {
      const g = group(gid); if (!g) throw new Error('没有这个群')
      await sendAll(g, { type: 'group.leave' })
      gs.groups = gs.groups.filter((x) => x !== g); saveG(); changed(); return { ok: true }
    },
    /** 改昵称：存本地，再发一份公开的个人资料（别人查你的号能看到） */
    async setName(name) {
      name = clean(name, 32); if (!name) throw new Error('昵称不能是空的')
      st.name = name; save(); changed()
      if (!me.number()) throw new Error('还没领到鱼Sho号，昵称先存在手机上，领到后会自动发出去')
      await publishSigned({ kind: 0, created_at: Math.floor(Date.now() / 1000), tags: [], content: JSON.stringify({ name, nip05: `${me.number()}@${new URL(idService).hostname}` }) })
      st.published = Date.now(); save(); return { name }
    },
    /** 有昵称但还没发出去（比如当时还没号）：联网后补发 */
    async publishIfNeeded() { if (st.name && !st.published && me.number()) { try { await this.setName(st.name) } catch {} } },
    async addFriend(number, note) {
      const t = await lookup(number)
      if (t.self) throw new Error('这是你自己的号')
      if (t.friend) throw new Error('已经是好友了')
      await sendJson(t.pk, { type: 'friend.request', name: st.name, number: me.number(), note: clean(note, 200) })
      st.outgoing = [...st.outgoing.filter((x) => x.pk !== t.pk), { pk: t.pk, name: t.name, number: t.number, at: Date.now() }]; save(); changed()
      return t
    },
    acceptRequest: (pk) => acceptRequest(pk),
    ignoreRequest(pk) { st.requests = st.requests.filter((x) => x.pk !== pk); save(); changed() },
    // ── 动态
    moments() {
      const who = (pk) => (pk === 'me' ? { me: true, name: st.name || '我' } : (() => { const f = friend(pk); return { pk, name: f ? f.remark || f.name || '鱼Sho号 ' + f.number : '已不是好友' } })())
      return { unread: mo.unread, items: [...mo.items].sort((a, b) => b.at - a.at).map((x) => ({ id: x.id, author: who(x.author), mine: x.author === 'me', text: x.text, img: x.img ?? null, at: x.at, likes: x.likes.map((p) => who(p).name), liked: x.likes.includes('me'), comments: x.comments.map((c) => ({ ...c, from: who(c.from) })) })) }
    },
    seenMoments() { if (mo.unread) { mo.unread = 0; saveMo(); changed() } },
    async postMoment(text, image, imageType) {
      text = cleanML(text, 1000); if (!text && !image) throw new Error('写点什么再发')
      const ref = image ? await sendImage(image, imageType) : null
      const id = rid(), at = Date.now()
      mo.items.push({ id, author: 'me', text, img: ref ? imgInfo(ref) : null, at, likes: [], comments: [] }); saveMo(); changed()
      const r = await Promise.allSettled(st.friends.map((f) => sendJson(f.pk, { type: 'moment.post', id, text, name: st.name, ...(ref ? { img: ref } : {}) })))
      return { id, sent: r.filter((x) => x.status === 'fulfilled').length, friends: st.friends.length }
    },
    async deleteMoment(id) {
      const p = mo.items.find((x) => x.id === id && x.author === 'me'); if (!p) throw new Error('只能删自己的动态')
      mo.items = mo.items.filter((x) => x !== p); saveMo(); changed()
      await Promise.allSettled(st.friends.map((f) => sendJson(f.pk, { type: 'moment.delete', id })))
      return { ok: true }
    },
    async likeMoment(id, on) {
      const p = mo.items.find((x) => x.id === id); if (!p) throw new Error('这条动态不见了')
      p.likes = p.likes.filter((x) => x !== 'me'); if (on) p.likes.push('me'); saveMo(); changed()
      if (p.author !== 'me') await sendJson(p.author, { type: 'moment.like', id, on: !!on })
      return { ok: true }
    },
    async commentMoment(id, text) {
      const p = mo.items.find((x) => x.id === id); if (!p) throw new Error('这条动态不见了')
      text = clean(text, 300); if (!text) throw new Error('写点什么再发')
      const cid = rid(); p.comments.push({ id: cid, from: 'me', text, at: Date.now() }); saveMo(); changed()
      if (p.author !== 'me') await sendJson(p.author, { type: 'moment.comment', id, cid, text })
      return { ok: true }
    },
    /** 备注：只存在自己手机上，对方看不到 */
    setRemark(pk, remark) { const f = friend(pk); if (!f) throw new Error('不是好友'); f.remark = clean(remark, 32); save(); changed(); return { remark: f.remark } },
    removeFriend(pk) { st.friends = st.friends.filter((x) => x.pk !== pk); save(); changed() },
    chat(pk) { const f = friend(pk); if (!f) throw new Error('不是好友'); if (f.unread) { f.unread = 0; save(); changed() } return { friend: { pk, name: f.name, number: f.number }, messages: readChat(pk).slice(-200) } },
    async sendChatImage(pk, image, type) {
      const f = friend(pk); if (!f) throw new Error('不是好友，不能发')
      const ref = await sendImage(image, type); await sendJson(pk, { type: 'image', img: ref })
      const msg = { id: rid(), from: 'me', text: '[图片]', img: imgInfo(ref), at: Date.now() }
      appendChat(pk, msg); f.last = { text: '[图片]', at: msg.at, from: 'me' }; save(); changed(); return msg
    },
    mediaFile,
    async sendChat(pk, text) {
      const f = friend(pk); if (!f) throw new Error('不是好友，不能发')
      text = clean(text, MAX_TEXT); if (!text) throw new Error('没有内容')
      const ev = await sendText(pk, text)
      const msg = { id: ev?.id ?? null, from: 'me', text, at: Date.now() }
      appendChat(pk, msg); f.last = { text, at: msg.at, from: 'me' }; save(); changed()
      return msg
    },
  }
}
