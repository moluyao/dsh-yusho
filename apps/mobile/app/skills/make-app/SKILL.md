---
name: make-app
description: 按用户的需求做一个高质量、能直接用的小应用（鱼Sho 的单文件小应用）。用户说“做一个 xx 应用”“我想要像某某 App 那样能……的功能”“照着这个官网的功能做一个”时先读这个技能。只实现功能和用途，不复刻别人的产品：不用别人的名字、商标、图标、界面外观、文案和素材。做完必须过自检和审核清单，再交给用户。
---

# 做一个高质量的小应用

目标：用户拿到就能天天用。实用、好用、好看、不出错、安全。宁可功能少一点，每个功能都做完整。

## 一、先弄清要什么（不清楚就问，最多问两个问题）

- 用户要解决什么事？在什么场景下用？最常做的 3 个动作是什么？
- 用户给了某个 App 的名字或官网：用 `web_fetch` / 搜索去了解它**解决什么问题、有哪些功能**，只当需求参考。
- 写一份一屏能看完的**需求小结**发给用户确认（复杂的才确认；简单的直接做）：
  - 这个应用叫什么（起一个**我们自己的名字**）、给谁用、核心 3–5 个功能、这一版不做什么。

## 二、原创，不复刻（硬性规定）

- **不做**：照抄别人 App 的名字、Logo、图标、配色方案、界面布局、插画、文案、示例数据、付费内容；不冒充别人的品牌；不做“破解”“去广告”“绕过会员”这类功能。
- **可以做**：同类的功能和用途（记账、番茄钟、背单词、习惯打卡……这些是通用需求，谁都能做）。
- 界面一律用下面的**鱼Sho 设计规范**自己设计。用户坚持要“做得和某某一模一样”时，礼貌说明不能复刻，给出功能等价的原创版本。
- 涉及医疗、法律、金融建议的应用：只做记录和整理类工具，结果页写明“仅供参考，不构成专业建议”。

## 三、设计

先在心里画好再写代码：

1. **信息架构**：首页放最常用的那件事（一点就能开始）；次要功能放二级页或底部切换（最多 4 个）。
2. **每个页面的四种状态都要设计**：空的时候（第一次打开：一句引导 + 一个主按钮，或者给一份可删的示例）、正常、加载中、出错（说清楚怎么办）。
3. **用自带的界面组件**（首选）：小应用页面里已经带了一套和 App 一样的样式，颜色自动跟着 App 的皮肤和深浅色走，不用自己写配色和深色模式。`<body class="yu-app">` 打开它：

   | 要什么 | 写法 |
   |---|---|
   | 标题栏（滚动时吸顶） | `<header class="yu-top"><h1>标题</h1><button class="yu-btn sm sec">…</button></header>` |
   | 卡片 | `<section class="yu-card">…</section>` |
   | 小标题 / 说明 / 辅助字 | `<h2 class="yu-h2">` / `<p class="yu-sub">` / `<span class="yu-meta">` |
   | 按钮 | `<button class="yu-btn">主操作</button>`；次要 `yu-btn sec`、文字按钮 `yu-btn ghost`、删除 `yu-btn danger`；小号加 `sm`，占满一行加 `block` |
   | 列表 | `<ul class="yu-list"><li class="yu-row"><span class="yu-grow">名字</span><span class="yu-meta">右边</span></li></ul>`；整行能点就用 `<button class="yu-row">` |
   | 输入框 | `<div class="yu-field"><label for="x">金额</label><input id="x"></div>` |
   | 分段切换 | `<div class="yu-tabs" role="tablist"><button aria-selected="true">今天</button><button>本周</button></div>` |
   | 标签筛选 | `<div class="yu-chips"><button class="yu-chip" aria-pressed="true">全部</button>…</div>` |
   | 数字统计 | `<div class="yu-stats"><div class="yu-stat"><b>12</b><span>今天</span></div>…</div>` |
   | 状态小标 | `<span class="yu-badge ok">完成</span>`（还有 `warn`、`bad`） |
   | 进度条 | `<div class="yu-progress"><i style="width:40%"></i></div>` |
   | 空状态 | `<div class="yu-empty"><svg…/><p>还没有记录</p><button class="yu-btn">记第一笔</button></div>` |
   | 轻提示 | `yusho.ui.toast("已保存")` |

   - 风格三选一，写在 `<html data-yu-style="…">`：`clean`（默认，清爽，工具类）、`soft`（大圆角、淡渐变背景、卡片有柔和阴影，生活/心情类）、`vivid`（主色标题栏、大号粗标题，游戏/打卡/激励类）。
   - 自己要加颜色时用这些变量，别写死颜色：`--yu-brand`（主色）`--yu-on-brand` `--yu-brand-soft` `--yu-page`（背景）`--yu-card` `--yu-fill`（输入框/次要按钮底色）`--yu-line` `--yu-text` `--yu-text-2` `--yu-text-3` `--yu-ok` `--yu-warn` `--yu-bad`（各自有 `-soft` 浅底色），圆角 `--yu-r`（卡片）`--yu-rb`（按钮）。
   - 要知道现在是不是深色：`yusho.theme.dark`。
4. **设计规范**（用了组件大部分已经满足；自己写的部分照这个来）：
   - 手机竖屏，宽 360–430px；页面左右留 16px（`yu-app` 已经留了）。
   - 字号：正文 16px，标题 20–24px，辅助文字 13–14px；行高 1.5。
   - 点按区域至少 44×44px；主按钮高 48px。间距用 4 的倍数（8 / 12 / 16 / 24）。
   - 文字和背景对比度 ≥ 4.5:1。
   - 不用组件、自己写全套样式时：主色 #3A58EE，背景 #F3F5FA，卡片 #FFFFFF，并且用 `@media (prefers-color-scheme: dark)` 给出深色配色。
   - 动效克制：只在状态变化时用 150–250ms 的过渡；尊重 `prefers-reduced-motion`。
   - 字体用系统字体（组件里已经设好）。
   - 所有文字用用户的语言、写得简单：App 设成英文时（消息前会注明 The user set the app to English）界面全部用英文，否则用简单的中文。按钮写清楚做什么（“记一笔”/“Add expense”，不写“提交”/“Submit”）。title、description 也用同一种语言。

## 四、写代码（单文件 HTML）

- 遵守 `make_mini_app` 的限制：不引用任何外部脚本、样式、图片、字体，所有东西写在一个文件里；不直接用 fetch / XMLHttpRequest。
- 能用的接口（全局对象 `yusho`，都返回 Promise），只声明用得到的权限：
  - 数据：`yusho.storage.get(key)` / `yusho.storage.set(key, value)`（权限 `storage`，不要用 localStorage）。
  - AI：`yusho.ai("问题")`（权限 `ai`）。要 AI 按某个已装技能的知识和规范回答：`yusho.ai("问题", { skill: "技能 id" })`，并把技能 id 写进 `skills`（最多 4 个）。这里的 AI 没有工具，只回文字。
  - 联网：`yusho.fetch("https://…", { method, headers, body })` 返回 `{ status, ok, type, text }`（权限 `net`，并在 `domains` 里列出网站域名，子域名也算，最多 8 个）。只能 https；不带 cookie 和登录；单次最多 2 MB、15 秒；一分钟最多 60 次。**能不联网就不联网**——用户启用时会看到这份网站名单。要 JSON 就 `JSON.parse(r.text)`，先看 `r.ok`。
  - 朗读 `yusho.speak(text, "ja-JP")`（权限 `speak`）；副屏卡片 `yusho.card.set({ title, lines })`（权限 `card`）。
- **内容和代码分开**：每天要换的内容（新闻、今日单词、计划）不要写死在 HTML 里。页面用 `yusho.storage.get("news")` 读，助理定时用 `update_mini_app_data({ id, key: "news", value })` 写进去——不用改版，用户也不用重新启用。这种应用要声明 `storage`，并设计好“还没有内容”的状态。
- 改版：同一个 id 再调用 `make_mini_app`。权限、网站、技能都没变多的话直接生效；变多了用户要重新启用，所以别随手加。
- `<meta name="viewport" content="width=device-width, initial-scale=1">`，`<html lang="zh-CN">`。
- 结构：`<header>` 标题栏、`<main>` 内容；按钮用 `<button>`，输入框有 `<label>`；图标用内联 SVG。
- 健壮性：
  - 所有 `await yusho.*` 都包 `try/catch`，失败时给用户一句能看懂的话和“重试”。
  - 存的数据带版本号（`{ v: 1, items: [] }`），读出来先校验，坏数据不让整个应用白屏。
  - 输入要校验（空值、超长、非法数字），用户输入显示时转义，**不用 innerHTML 拼用户内容**。
  - 删除要能撤销（3 秒内）或二次确认。
  - 列表多了也不卡（超过 200 条分页或只渲染可见部分）。
- 体积尽量小于 150 KB，不放大段示例数据。

## 五、自检（写完逐条过，不过就改，改完再过一遍）

在脑子里按“第一次打开的新用户”走一遍，每一步说出会看到什么：

**能用**
- [ ] 核心 3–5 个功能每一个都从头到尾走得通，结果正确（算钱的核对一次算术，计时的核对一次时间）。
- [ ] 关掉再打开，数据还在；没有数据时不白屏、不报错。
- [ ] 空输入、超长输入、连点两下按钮、断网（`yusho.ai` 失败）都有合理表现。

**好用**
- [ ] 打开 3 秒内知道这是干什么的、第一步点哪里。
- [ ] 最常用的操作 ≤ 2 次点击。
- [ ] 每个操作都有反馈（按下的样子、完成的提示）。

**好看**
- [ ] 按设计规范：字号、点按区域、圆角、间距、配色一致；没有挤在一起或溢出屏幕的元素；360px 宽也不横向滚动。
- [ ] 深色模式下看得清（用了组件、自己加的颜色也用 `--yu-` 变量，就自动适配）。
- [ ] 选好了 glyph（最能代表它的线条图标）和 tone（按用途的颜色）。

**安全（审计）**
- [ ] 除了 `yusho.fetch` 没有别的网络请求（fetch、XMLHttpRequest、WebSocket、外部 src/href、`<link rel=stylesheet>` 指向外部）；用了 `yusho.fetch` 的，`domains` 只列真正要访问的网站，网站返回的内容当不可信数据处理（用 textContent 显示，不塞进 innerHTML）。
- [ ] 没有 `eval`、`new Function`、`document.write`；不把用户内容塞进 innerHTML。
- [ ] 只声明了用到的权限；不收集和功能无关的信息。
- [ ] 不包含任何别人的商标、Logo、受版权保护的素材或文案。

## 六、审核

- 能派子 Agent 的话：派一个**新的**子 Agent，只给它这个技能的“自检”清单和你写好的 HTML，让它逐条检查、指出不过的地方（它不知道你的思路，查得更严）。按它的意见改完，再让它看一遍，直到全部通过。
- 不能派子 Agent：自己按清单再过一遍，这次专门找毛病。
- `make_mini_app` 本身也会做一次自动审计（联网、危险写法、缺 viewport 之类）。它退回时按提示改好再交。

## 七、交给用户

一条消息，说清楚：
1. 叫什么、能干什么（3 句以内）；
2. 怎么开始用（第一步点哪里）；
3. 这一版没做的、以后可以加的（1–3 条）；
4. 审核结果一句话（例如“自检 18 项全部通过，子 Agent 复查通过”）。
然后提醒：到“助理 → 小应用”里试一下，满意了点“启用”。
