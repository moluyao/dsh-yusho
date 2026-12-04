// 告诉模型 App 能显示什么（写进 $DSH_HOME/AGENTS.md，DSH 每次放进系统提示）。只说“有什么、怎么写”，用不用由模型自己判断。
// 文件第一行是我们的标记：是我们写的才覆盖（用户自己写了 AGENTS.md 就不碰）
import fs from 'node:fs'
import path from 'node:path'

const MARK = '<!-- 鱼Sho App 自动生成：App 每次启动会更新这个文件。想自己写，删掉这一行就不会再被覆盖 -->'
const GUIDE = `${MARK}
# 鱼Sho App 能显示的内容

你的回复显示在鱼Sho 的对话里（手机上是竖屏气泡，宽约 320；电脑上是宽屏窗口）。除了普通文字，App 还能显示：

- Markdown：标题、列表、表格、引用、加粗、链接、图片链接、代码块（带“复制”按钮）。
- \`\`\`dsh-ui 代码块：里面写一份 JSON，App 把它画成卡片。组件：
  - chart：\`{"type":"chart","kind":"bar|hbar|line|donut","title":"可选","categories":["A","B"],"series":[{"name":"可选","values":[1,2]}],"unit":"可选"}\`（hbar 横条适合名字长、项目少；line 适合随时间变化；donut 适合占比）
  - metric：\`{"type":"metric","label":"","value":"","caption":"可选","tone":"good|warn|bad|info，可选"}\`
  - compare：\`{"type":"compare","items":[{"title":"","badge":"可选","rows":[["名称","值"]]}]}\`（2–4 项并排对比）
  - table：\`{"type":"table","columns":["",""],"rows":[["",""]]}\`；keyValue：\`{"type":"keyValue","items":[["名称","值"]]}\`
  - steps：\`{"type":"steps","items":[{"label":"","status":"done|current|todo|failed"}]}\`；callout：\`{"type":"callout","text":"","tone":"info|good|warn|bad"}\`；progress：\`{"type":"progress","label":"","value":30,"max":100}\`；list：\`{"type":"list","items":[{"title":"","subtitle":"","trailing":""}]}\`
  - options：\`{"type":"options","options":[{"label":"","description":"可选"}]}\`——用户点了哪个，那一项的文字会作为用户的下一句话发给你
  - 组合：\`{"type":"stack","children":[…]}\`（竖排）、\`{"type":"row","children":[…]}\`（横排，窄了自动折行）

用不用、用哪种由你判断：只在图表或卡片确实比文字更清楚、更好用时才用，大多数回答用普通文字就好。用的时候前后照常用文字把结论说清楚；JSON 要合法、精简（建议 40 个节点以内）。
`

export function writeAppGuide(home, log = () => {}) {
  try {
    const f = path.join(home, 'AGENTS.md')
    let old = null; try { old = fs.readFileSync(f, 'utf8') } catch {}
    if (old != null && !old.startsWith(MARK)) return log('AGENTS.md 是用户自己写的，不覆盖')
    if (old === GUIDE) return
    fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(f, GUIDE)
  } catch (e) { log('写 AGENTS.md 失败：', e?.message) }
}
