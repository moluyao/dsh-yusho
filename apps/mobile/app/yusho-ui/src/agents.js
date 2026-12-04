// 电脑上 Agent 的头像：设计稿 design/ip/成员/ 里画好的（Codex、Claude Code、DSH、默认），随内核带，按名字认，不认识的用“默认”
// 注意：这几张是参考 B 站画师 ZipZipPipe 的二创形象出的图，授权前只在内部测试用（见 design/IP设定.md“成员头像：方案 B”）
const AGENT_NAME = { codex: 'Codex', claude: 'Claude Code', dsh: 'DSH' }
const agentKey = (n) => { const x = String(n || '').toLowerCase(); return x.includes('codex') ? 'codex' : x.includes('claude') ? 'claude' : x.includes('dsh') || x.includes('deepseek') ? 'dsh' : 'default' }
/** 会话列表、对话页标题：改过名字就只用你起的；没改过是“Codex · 这台电脑” */
const agentTitle = (n, computer) => store.net?.aliases?.['agent:' + agentKey(n)]?.name || (AGENT_NAME[agentKey(n)] || String(n || 'Agent')) + (computer ? ' · ' + computer : '')
const agentName = (n) => store.net?.aliases?.['agent:' + agentKey(n)]?.name || AGENT_NAME[agentKey(n)] || String(n || 'Agent')
const AGI = {}, agiWait = {}
function agentImg(key, size) {
  const k = key + '-' + size
  if (AGI[k] || agiWait[k]) return AGI[k]
  agiWait[k] = fetch(new URL('api/yusho', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'GET', path: '/api/asset/agents/' + k + '.webp' }) })
    .then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) { AGI[k] = URL.createObjectURL(new Blob([b], { type: 'image/webp' })); setStore({}) } }).catch(() => {})
  return null
}
const AgentAv = ({ name, size = 40 }) => { useStore(); const al = store.net?.aliases?.['agent:' + agentKey(name)]; const url = al?.avatar ? blobUrl('/api/alias-avatar?key=agent:' + agentKey(name), al.avatar) : agentImg(agentKey(name), size > 48 ? 192 : 96); return url ? h('img', { className: 'agentav', width: size, height: size, alt: '', src: url }) : h('span', { className: 'agentav ph', style: { width: size, height: size } }) }
