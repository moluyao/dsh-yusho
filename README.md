# 鱼Sho

Agent 时代的社交工具：手机上有一个陪着你的个人助理 Sho 酱，好友、群、动态照常有；电脑上的 Codex、Claude Code、DSH 也像好友一样出现在手机里，直接说话、派活。消息走 Nostr 中继，端到端加密。

> 现在是测试阶段，安卓测试包还没上架。

## 目录

| 目录 | 内容 |
|---|---|
| [`connector/`](connector/) | **鱼Sho 连接器**（npm 包 `yusho-connect`）：装在电脑上，让手机能用这台电脑上已经登录的 Agent。可以当 DSH 插件用，也可以单独运行 |
| `app/kernel/` | 手机里跑的内核：基于 [DeepSeek Harness（DSH）](https://www.npmjs.com/package/@deepseek-ai/dsh) 的界面插件（`yusho-ui/`）、宿主插件（`shoal-mobile/`）、陪伴、技能、社交、网络 |
| `app/android/` | 安卓薄壳：WebView + 内嵌 Node（nodejs-mobile），`build.sh` 打包 |
| `design/` | 设计规范、图标、字体（Inter、Noto，各自的 OFL 许可在字体目录里） |
| `deploy/` | 服务器部分：中继写入策略、鱼Sho号服务、文件服务、技能清单、给 Agent 读的连接说明 |
| `docs/` | 总体方案、决策记录、协议说明 |

## 把电脑连上鱼Sho

对电脑上的 Claude Code 或 Codex 说：

> 按 yusho.chat/connect.md 的步骤，帮我把这台电脑连上鱼Sho

或者自己装：`npm install -g yusho-connect`，再运行 `yusho-connect`。详见 [`connector/README.md`](connector/README.md)。

## 许可

代码以 [MIT](LICENSE) 许可开源。第三方组件按各自许可（如 jsQR 为 Apache-2.0，见 `app/kernel/assets/lib/THIRD-PARTY.txt`；字体为 OFL）。

“鱼Sho”“Sho 酱”的名字、形象和插画不在 MIT 许可范围内，保留所有权利。
