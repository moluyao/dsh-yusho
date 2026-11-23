---
name: app-icon
description: 给鱼Sho 的小应用画图标（一个小的 SVG）。做小应用、改小应用、用户说“换个图标”时先读这个技能，再把画好的 SVG 填进 make_mini_app 的 icon_svg。
---

# 给小应用画图标

小应用的图标显示在“小应用”列表和“会话”页左上角（置顶时），实际大小 34–40 像素。要一眼认出是干什么的，和鱼Sho 的整体风格统一。

## 规格（必须遵守）

- 一个完整的 `<svg>`，`viewBox="0 0 64 64"`，不写 width / height。
- 只用这些元素：`svg g path circle ellipse rect line polyline polygon linearGradient radialGradient stop defs`。不要 `text`、`image`、`script`、`style`、`foreignObject`、`use`、任何 `on…` 属性、任何外部链接。
- 不超过 4 KB。路径简单，少用节点。
- **底板**：满版圆角方块 `<rect width="64" height="64" rx="16" …/>`，填一个柔和的底色（见下面的色板），可以用很淡的上下渐变。
- **主体**：一个居中的图形，占画面 55%–65%（大约 x/y 在 12–52 之间），表达这个应用最核心的东西：学日语可以是一张带“あ”形状的卡片轮廓（用 path 画，不用 text）或富士山；番茄钟是番茄；记账是钱包或硬币。只画一个主体，最多加一个小点缀（星星、对勾、小气泡）。
- **风格**：Q 版、圆润、厚实，像贴纸。线条端点圆头（`stroke-linecap="round" stroke-linejoin="round"`），描边 3–4。可以有一块高光（白色、透明度 0.35 的小椭圆）。不写实，不要细碎纹理，不要文字。

## 色板

鱼Sho 主色是 DeepSeek 蓝。底色从下面选一个和主题相配的浅色，主体用对应的深色，再用主蓝或白做点缀：

| 用途 | 底色 | 主体 |
|---|---|---|
| 学习、语言 | #E8EEFF | #3A58EE |
| 时间、效率 | #FFEDE6 | #E8553D |
| 钱、记账 | #E6F6EE | #1F9D63 |
| 健康、运动 | #E6F5F8 | #1C8EA6 |
| 生活、心情 | #FFF4DD | #E39B12 |
| 游戏、娱乐 | #F1EAFF | #7B4FE0 |

## 例子：番茄钟

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#FFEDE6"/><circle cx="32" cy="36" r="17" fill="#E8553D"/><path d="M32 19c-3-4-8-5-11-3 4 1 6 3 7 6M32 19c3-4 8-5 11-3-4 1-6 3-7 6M32 19v-6" fill="none" stroke="#1F9D63" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="25" cy="30" rx="4" ry="2.6" fill="#fff" opacity=".35"/></svg>
```

画完自己检查一遍：主体居中、没有文字、没有禁止的元素、颜色来自色板。然后把整段 SVG 原样填进 `make_mini_app` 的 `icon_svg`（同时也填一个 emoji 到 `icon`，SVG 不能用时显示它）。
