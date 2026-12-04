<p align="center">
  <b>简体中文</b> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-zh-dark.webp">
    <img src="docs/assets/hero-zh-light.webp" alt="鱼Sho：Agent 时代的聊天 App。手机上的四位助理，加上你电脑上的 Codex、Claude Code、DSH" width="100%">
  </picture>
</p>

<p align="center">
  Agent 时代的聊天 App：手机上有陪着你的助理，朋友和群照常聊，电脑上的 Codex、Claude Code、DeepSeek Harness 也像好友一样出现在手机里，直接派活。<br>
  消息端到端加密，服务器只转发看不懂的密文。
</p>

<p align="center">
  <a href="https://yusho.chat/download/android/"><img alt="Android 8+" src="https://img.shields.io/badge/Android-8%2B-3A58EE?style=flat-square&logo=android&logoColor=white&labelColor=1B2350"></a>
  <a href="https://yusho.chat/download/pc/"><img alt="Windows 10 / 11" src="https://img.shields.io/badge/Windows-10%20%2F%2011-3A58EE?style=flat-square&labelColor=1B2350"></a>
  <a href="https://www.npmjs.com/package/@yusho/dsh-yusho-connect"><img alt="连接器 npm" src="https://img.shields.io/npm/v/@yusho/dsh-yusho-connect?style=flat-square&label=%E8%BF%9E%E6%8E%A5%E5%99%A8&color=3A58EE&labelColor=1B2350"></a>
  <a href="LICENSE"><img alt="许可证 AGPL-3.0" src="https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF%E8%AF%81-AGPL--3.0-3A58EE?style=flat-square&labelColor=1B2350"></a>
  <a href="https://yusho.chat/"><img alt="官网 yusho.chat" src="https://img.shields.io/badge/%E5%AE%98%E7%BD%91-yusho.chat-3A58EE?style=flat-square&labelColor=1B2350"></a>
</p>

<br>

<a id="download"></a>
<h3 align="center">下载鱼Sho</h3>

<p align="center">
  <a href="https://yusho.chat/download/"><img alt="到官网下载页" src="https://img.shields.io/badge/yusho.chat-%E5%AE%98%E7%BD%91%E4%B8%8B%E8%BD%BD-3A58EE?style=for-the-badge&labelColor=1B2350"></a>
</p>

| 你要在哪用 | 装什么 | 要求 |
|---|---|---|
| 安卓手机 | [鱼Sho 安卓 App](https://yusho.chat/download/android/)（官网直接下载 APK，电脑上打开下载页可以扫码） | Android 8.0 及以上 |
| Windows 电脑 | [鱼Sho 电脑版](https://yusho.chat/download/pc/)（安装包，会自动更新） | Windows 10 / 11，64 位 |
| 自己的服务器 | [鱼Sho 网页版](https://yusho.chat/download/web/)（npm 包，用浏览器打开） | Linux、macOS 或 Windows，Node.js 24.11+ |
| 已经在用 DSH | [DSH 插件](https://yusho.chat/download/dsh-plugin/)（DSH 左栏多一个“鱼Sho”） | DeepSeek Harness 0.2.3+（网页版） |
| 只想让手机用上电脑里的 Agent | [鱼Sho 连接器](https://yusho.chat/download/connector/)（`npm i -g @yusho/dsh-yusho-connect`） | Windows、macOS、Linux，Node.js 22+ |
| iPhone | 还在计划中 | — |

<p align="center"><sub>安装包只放在 yusho.chat。别处转发的安装包我们没法保证没被改过。</sub></p>

<br>

<h3 align="center">四位助理，各有各的脾气</h3>

<p align="center">Sho 酱、大肥鱼、Claude 大小姐、GPT。每位有自己的人设、心情、亲密度和日记，换角色不串戏。</p>

<p align="center">
  <img src="docs/assets/characters-zh.webp" width="100%" alt="四位助理：Sho 酱、大肥鱼、Claude 大小姐、GPT">
</p>

<p align="center">
  <img src="docs/assets/f-assistant-zh.webp" width="100%" alt="助理页、她的小本子和日记、主动找你的设置、打电话">
</p>

- **在她身上互动**：助理页铺满整屏，她会动、会看着你的手指。摸头、戳脸、长按抱抱都直接在她身上做；每位有自己爱吃的：Sho 酱吃小鱼、大肥鱼吃米饭、大小姐喝红茶、GPT 收金币。
- **记得你、主动找你**：你提过的安排她会记下，到点来跟进；主动的程度每位角色可以单独调。
- **每天写日记**：每晚一篇，漏了的会补上；问她“你日记里写了什么”，她会翻给你看。
- **关于我**：告诉每位角色你希望她怎么叫你、你是做什么的，也能一键同步给所有角色。
- **打电话**：说完停一下她就接着说，不用点按钮；填上阿里百炼的密钥能开“实时语音”，你一开口她就停下来听。电话里也能让她把事交给工作秘书。

<br>

<h3 align="center">把活交给电脑上的 Agent</h3>

<p align="center">工作秘书把你的话拆成计划，派给你电脑上的 Codex、Claude Code、DSH。进度、审批、交回的文件都回到手机。</p>

<p align="center">
  <img src="docs/assets/f-dispatch-zh.webp" width="100%" alt="任务列表、任务详情里的接力过程、想记住的事由你确认">
</p>

- **几件活同时做**；同一个对话里接着说，会接着同一个会话做。
- **权限分三档**：每次问我、让秘书判断、自动批准。改文件、跑命令前会先问你（选了“每次问我”时）。
- **不白耗额度**：电脑 90 秒没接单会标出来，重新上线自动补做；卡住 10 分钟没动静会自动停。
- 电脑上可以装开源的[鱼Sho 连接器](connector/)，也可以直接用鱼Sho 电脑版、网页版或 DSH 插件，它们自带接单。

<br>

<h3 align="center">人和 Agent 在同一个对话里</h3>

<p align="center">好友、群、兴趣圈、动态都在。群里可以带上你的助理和电脑上的 Agent，谁能叫它由你定；工作秘书还能帮忙管群。</p>

<p align="center">
  <img src="docs/assets/f-chat-zh.webp" width="100%" alt="会话列表、群聊里的 Agent、兴趣圈">
</p>

<br>

<h3 align="center">手机和电脑直连传文件</h3>

<p align="center">同一个 Wi-Fi 下直接传；不在一个网络时（比如手机用 4G、电脑在家）会远程直连，文件同样不经过服务器。电脑也能主动发给手机。</p>

<p align="center">
  <img src="docs/assets/f-files-zh.webp" width="100%" alt="这部手机和电脑、Agent 交回的文件、分享来的小应用">
</p>

<br>

<h3 align="center">模型、声音，都由你选</h3>

<p align="center">模型有 DeepSeek、小米 MiMo、阶跃、通义千问、豆包、Kimi、智谱等预设，也能用自己的链接，或者直接登录 DeepSeek 账号用账号余额。声音有几百种免费在线音色，也能接 DeepSeek、MiniMax、豆包、百炼，还能下载离线朗读和听写。</p>

<p align="center">
  <img src="docs/assets/f-models-zh.webp" width="100%" alt="模型设置；消耗统计、语音识别和声音；权限与审批">
</p>

<br>

<h3 align="center">电脑、浏览器、DSH 里都能用</h3>

<p align="center">电脑版是装在 Windows 上的完整鱼Sho；网页版装在你自己的服务器上，用浏览器打开；DSH 插件让 DSH 左栏多一个“鱼Sho”。三者都自带完整的 DSH，也都能接手机派来的活。</p>

<p align="center">
  <img src="docs/assets/f-desktop-zh.webp" width="100%" alt="鱼Sho 电脑版：会话、任务、我的手机">
</p>

<br>

## 可以做什么

鱼Sho 的手机 App 里跑着一个完整的 [DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness) 引擎，助理就是在它上面做的：能用工具、跑命令（App 里自带一个小 Linux）、装技能和插件。聊天、好友、群走 [Nostr](https://nostr.com/) 协议，端到端加密。

- **助理**：四位内置角色，也能导入酒馆角色卡；记忆、日记、主动找你、打电话、实时语音。
- **工作秘书**：把话拆成计划，派给电脑上的 Codex、Claude Code、DSH；审批三档；子 Agent 并行查资料。
- **聊天与社交**：好友、群、兴趣圈、动态；群号、群二维码；扫码加好友、扫码登录电脑。
- **直连传文件**：局域网直传，不在一个网络时用 WebRTC 远程直连，连不上才走限速的中转。
- **手机里的 Linux**：内置 Alpine Linux（PRoot，免 Root），助理能在手机上跑命令、处理文件。
- **小应用与技能**：让助理做小应用、做主题皮肤；自带十几个常用技能，也能装更多。
- **模型与声音**：多家模型预设、自定义链接、DeepSeek 账号登录、消耗统计；在线、云端、离线三类声音和听写（离线用 [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)）。
- **加密与找回**：消息、群、派活、文件都在手机上加密后再发；换手机用鱼Sho号加恢复密码找回。

## 它是怎么工作的

<p align="center">
  <img src="docs/assets/architecture-zh.svg" width="100%" alt="鱼Sho 架构：手机 App（WebView 界面 + Node 内核 + DSH）、电脑上的连接器或电脑版、Nostr 中继、文件服务、鱼Sho号服务">
</p>

- **手机 App**（`apps/mobile/`）：安卓外壳是一个 WebView 加内嵌的 Node 24（[nodejs-mobile](https://github.com/nodejs-mobile/nodejs-mobile)）。Node 里跑鱼Sho 的内核（`launcher.mjs` 和一组模块）和精简过的 DSH；界面是一个 DSH 前端插件（`yusho-ui/`），所以手机、电脑、网页、DSH 插件共用同一套界面代码。
- **身份**：每台设备第一次打开时生成一把 Nostr 密钥（secp256k1）。鱼Sho号只是“号码 → 公钥”的对照，由[鱼Sho号服务](server/yusho-id/)发放，服务器拿不到私钥。
- **消息**：一对一私聊用 [NIP-17](https://github.com/nostr-protocol/nips/blob/master/17.md)（内层 NIP-44 加密，外层 NIP-59 封装），群消息给每个成员各发一份同样加密的副本。派活、进度、审批是放在私聊里的结构化 JSON，见[协议草案](docs/spec/shoal-protocol-v0.md)。
- **中继**：[strfry](https://github.com/hoytech/strfry) 加一个写入策略插件（`server/relay/write-policy.py`），只收领过号的人相关的事件。
- **文件**：先在手机上用 AES-256-GCM 加密，再传到 [Blossom](https://github.com/hzrd149/blossom) 文件服务；解密的钥匙只在加密消息里。
- **找回**：恢复密码在手机上经 argon2id 变成钥匙，把身份加密后交给服务器保存；服务器只有密文和核对值的哈希。

## 数据与权限

- **模型请求**发给你配置的模型提供方，按你在那里的账户计费；鱼Sho 不经手。登录 DeepSeek 账号时，登录凭据只存在手机上。
- **聊天、群、派活、文件**都先在你的设备上加密再发出，服务器只转发和存放密文。
- **匿名使用统计**：每天最多一次匿名打卡（当天和当月的随机编号、版本号），只用来算有多少人在用，不带任何聊天内容。可以在 设置 › 勿扰与隐私 关闭，关了什么都不发。
- **公开内容**：昵称、个性签名、公开动态、兴趣圈名片会经过内容审核，违规的会被换成星号或不显示。
- **手机权限**：通知（收消息、新版本）、麦克风（打电话、语音输入）、相机（扫码），都在第一次用到时再问；发图、传文件用系统的选择器，只读你选中的那几个。另外还有：前台服务和忽略电池优化（后台待命收消息，可以在设置里关掉通知栏那一条）、安装应用（App 内更新，装之前系统会再问你）。

## 风险提示与免责声明

鱼Sho 是独立开发的开源项目，与 DeepSeek、Anthropic、OpenAI 没有关联，也不代表它们。使用前请了解：

- **AI 会出错**：回答、代码和操作都可能出错，也可能被网页、消息或文件里的恶意指令误导。重要结果请自己核对；医疗、法律、投资等高风险决定不要只靠 AI。
- **工具会产生真实影响**：派给电脑的活会在你电脑上改文件、跑命令；手机里的 Linux 也能执行命令。选“自动批准”会减少保护；审批和拦截不能保证消除所有风险。重要数据请先备份，只连你信任的电脑。
- **第三方服务与费用**：模型、声音等服务按各自的条款运行和计费。在手机上运行不等于模型离线，模型请求仍会离开设备。
- **无担保**：在适用法律允许的范围内，本软件按“现状”提供，不保证准确、持续可用或适合特定用途；见 [LICENSE](LICENSE) 第 15–17 条。本声明不排除或限制依法不能排除或限制的责任。

## 常见问题

<details>
<summary><b>和 DeepSeek 官方是什么关系？</b></summary>
<br>

没有关系。鱼Sho 是独立开发的开源项目，基于开源的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（MIT）。“大肥鱼”是网友给 DeepSeek 起的昵称，App 里的大肥鱼形象是社区二创风格的角色，不是 DeepSeek 的官方形象。

</details>

<details>
<summary><b>要付费吗？</b></summary>
<br>

鱼Sho 不设付费墙。模型用你自己在平台上开的密钥，或者登录 DeepSeek 账号用账号余额，按那家平台的价格计费；设置 › 消耗统计 里能看每天用了多少。免费的在线声音直接能用。

</details>

<details>
<summary><b>服务器能看到我的聊天吗？</b></summary>
<br>

看不到。私聊、群、派活、文件都在你的设备上加密后再发，服务器只转发密文。服务器知道的是：哪个公钥领了哪个鱼Sho号、加密消息发给了哪个公钥（中继要靠这个投递）、公开的昵称和动态。

</details>

<details>
<summary><b>换手机怎么办？</b></summary>
<br>

在 设置 › 身份与找回 里设一个恢复密码。新手机上选“我有鱼Sho号，换了新手机”，输入鱼Sho号和恢复密码就能取回身份。忘了鱼Sho号的话，可以用绑定过的 DeepSeek 账号查回来。聊天记录在旧手机上，需要自己导出备份。

</details>

<details>
<summary><b>电脑上要装什么？</b></summary>
<br>

三选一：只想让手机用上电脑里已经登录的 Codex、Claude Code、DSH，装[连接器](connector/)就够了；想在电脑上也用完整的鱼Sho，装电脑版（Windows）或网页版；已经在用 DSH 网页版，装 DSH 插件。后三者自带接单，不用另装连接器。

</details>

<details>
<summary><b>有 iOS 版吗？</b></summary>
<br>

在计划中，还没有开始做。

</details>

<details>
<summary><b>开源吗？可以拿去改吗？</b></summary>
<br>

开源，代码就在这个仓库，以 [AGPL-3.0](LICENSE) 发布；[连接器](connector/)单独用 MIT。鱼Sho 的名称、图标和 Sho 酱形象，以及另外三位角色的形象，不在开源授权范围内，见 [ASSETS.md](ASSETS.md)。再发布时的要求见[授权范围与再发布](#授权范围与再发布)。

</details>

## 从源码构建

### 安卓 App

在 **Windows（Git Bash）** 或 **Linux x64** 上构建。需要 Git、Bash、curl、unzip、Python 3、Node.js 24、[GitHub CLI](https://cli.github.com/)（已登录，用来下载 nodejs-mobile）。

```bash
git clone https://github.com/moluyao/dsh-yusho.git
cd dsh-yusho

bash tools/bootstrap.sh                 # 装 DSH（npm）、连接器依赖、界面打包工具 → .deps/、node_modules/
bash apps/mobile/android/setup-tools.sh # 第一次：JDK 17、安卓 SDK / NDK、nodejs-mobile → .tools/android/
bash apps/mobile/android/build.sh       # 打包
```

产物在 `apps/mobile/android/鱼Sho-<版本>-内测.apk`。常用环境变量：

| 变量 | 说明 |
|---|---|
| `ABIS` | 打哪些架构，默认 `arm64-v8a`（常见手机）；模拟器用 `x86_64`，两个都要写 `arm64-v8a,x86_64` |
| `CHANNEL` | `beta`（默认）或 `release`，写进安装包，在 设置 › 关于 里显示 |
| `DSH_MODULES` | 用你自己装好的 DSH（指向它的 `node_modules`） |
| `ANDROID_TOOLS` | 工具链装在哪，默认仓库里的 `.tools/android` |

安装包用安卓的调试证书签名。你自己打的包和官网的包证书不同，不能直接覆盖安装；请装在测试设备上，不要为了覆盖安装卸掉正在用的鱼Sho（卸载会清空聊天记录）。

`apps/mobile/app/stage.mjs` 决定把 DSH 的哪些包打进 App：维护者用 `traces/` 里的加载记录算出清单，存在 `stage-packages.json`；从 GitHub 拿的源码直接用这份清单。

### 电脑版、网页版、DSH 插件

见 [apps/desktop/README.md](apps/desktop/README.md)（开发和调试）、[apps/desktop/pack/README.md](apps/desktop/pack/README.md)（Windows 安装包）、[apps/desktop/server/README.md](apps/desktop/server/README.md)（网页版 npm 包）、[apps/desktop/plugin/README.md](apps/desktop/plugin/README.md)（DSH 插件）。电脑版的安装程序是 C# 写的 WebView2 外壳，需要 Windows 和 .NET SDK。

打包脚本的目录用环境变量指定，不设时用维护者本机的默认路径：

| 变量 | 说明 |
|---|---|
| `YUSHO_PC_ROOT` | 部署和测试目录：DSH、鱼Sho 内核和插件、数据都放在这里（`deploy.mjs`、`run.mjs`、各个打包脚本都读它） |
| `YUSHO_PC_BUILD` | 打包输出目录：安装包、插件包、网页版 npm 包都放在这里 |

自己打电脑版安装包前，先把 NuGet 上的 [Microsoft.Web.WebView2](https://www.nuget.org/packages/Microsoft.Web.WebView2) 包解压到 `$YUSHO_PC_BUILD/sdk/x`，外壳编译要用它。

### 连接器

```bash
cd connector && npm ci && npm test
```

## 自己搭服务器

鱼Sho 的服务端都是小程序，可以自己搭一套：

| 部分 | 位置 | 说明 |
|---|---|---|
| 中继 | [`server/relay/`](server/relay/) | `setup-relay.sh` 在 Debian / Ubuntu 上编译安装 strfry，装上写入策略和 systemd 服务 |
| 文件服务 | [`server/files/`](server/files/) | Blossom 文件服务，只收加密后的文件 |
| 鱼Sho号服务 | [`server/yusho-id/`](server/yusho-id/) | 发号、NIP-05 查询、恢复密码的密文存放；接口和规则见它的 README |
| 语音服务 | [`server/yusho-tts/`](server/yusho-tts/) | 免费在线声音的转发 |

客户端默认连 `relay.yusho.chat`、`files.yusho.chat`、`yusho.chat`。连接器在它的 `config.json` 里改 `relay`（见 [connector/README.md](connector/README.md)）；手机 App 的地址写在 `apps/mobile/app/net.mjs` 和 `launcher.mjs` 开头，自建时改那里再打包。

内容审核服务和官网不在这个仓库里。中继的写入策略在找不到审核结果文件时，不做审核过滤。

## 目录

| 路径 | 内容 |
|---|---|
| `apps/mobile/android/` | 安卓外壳：Java、启动 Node 的 C++、资源、构建脚本；`tools/proot/` 是预编译的 PRoot |
| `apps/mobile/app/` | 手机内核：`launcher.mjs`（启动和接口）、`net.mjs`（身份、中继、派活）、`social.mjs`（好友、群、动态）、`companion.mjs`（助理）、`stage.mjs`（拼内核包）等 |
| `apps/mobile/app/yusho-ui/` | 界面（DSH 前端插件），手机、电脑、网页、插件共用 |
| `apps/mobile/app/shoal-mobile/` | 手机上的 DSH 工具插件：派活、查好友、发消息、日记等工具 |
| `apps/mobile/app/skills/` | 随 App 带的技能 |
| `apps/mobile/app/assets/` | 角色形象、Sho 酱状态图、Agent 图标、Alpine Linux 根文件系统、LivLiv 播放器 |
| `apps/desktop/` | 电脑版（`yusho-pc/` 界面、`pack/` Windows 外壳和安装包）、网页版（`server/`）、DSH 插件（`plugin/`）、登录页（`web-login/`） |
| `connector/` | 鱼Sho 连接器（npm `@yusho/dsh-yusho-connect`） |
| `server/` | 中继写入策略、文件服务、鱼Sho号服务、语音服务 |
| `design/` | 字体、图标、Logo、Sho 酱形象、设计令牌 |
| `vendor/ndc/` | 远程直连用的 node-datachannel 预编译包 |
| `docs/` | 协议草案、本页的图 |
| `tools/` | 构建准备脚本、开源导出脚本 |

## 参与贡献

问题反馈和功能建议请提交到 [Issues](https://github.com/moluyao/dsh-yusho/issues)。代码和文档贡献请先看 [CONTRIBUTING.md](CONTRIBUTING.md)。

安全问题请按 [SECURITY.md](SECURITY.md) 私密报告，不要在公开 Issue 里贴漏洞细节或密钥。

## 授权范围与再发布

代码以 [AGPL-3.0](LICENSE) 开源，欢迎学习和二次开发。

**自己用**：随便用，不用告诉我们，也不用标注什么。

**给很多人用，或者做成你自己的版本**：这时有两条要遵守。

1. **遵守 AGPL-3.0**：把修改版发布出去，或者做成网络服务给别人用，都要按 AGPL-3.0 公开你改过的全部源码。
2. **标明出自鱼Sho**：在 App 的“关于”页（或者别的显示版权和许可的地方）写明是基于鱼Sho 做的，并给出 <https://github.com/moluyao/dsh-yusho> 或 <https://yusho.chat>。这一条是按 AGPL-3.0 第 7 条附加的署名条款，和许可证一样有约束力，原文见 [ADDITIONAL-TERMS.md](ADDITIONAL-TERMS.md)。

另外有两点：

- **名称和形象不能拿去用**：鱼Sho 的名称、图标、Sho 酱和另外三位角色的形象不在 AGPL-3.0 授权范围内。修改版要换成自己的名称和素材，也不能把这些形象拿去商用，见 [ASSETS.md](ASSETS.md)。
- **希望先打个招呼**：要基于鱼Sho 发布衍生产品前，希望你先在 [Issues](https://github.com/moluyao/dsh-yusho/issues) 说一下打算做什么。这是请求，不是许可条件。

**许可说明**：AGPL-3.0 本身允许在遵守条款的前提下修改、再发布和商用；上面的署名要求是 AGPL-3.0 第 7 条允许附加的条款，没有超出它的范围。

## 许可证与致谢

本项目采用 [AGPL-3.0](LICENSE)；[`connector/`](connector/) 采用 MIT。第三方代码和素材以各自的声明为准，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)：鱼Sho 的助理和电脑版就跑在它上面。
- [Nostr](https://github.com/nostr-protocol/nips)、[nostr-tools](https://github.com/nbd-wtf/nostr-tools)、[strfry](https://github.com/hoytech/strfry)、[Blossom](https://github.com/hzrd149/blossom)：消息和文件的底层。
- [nodejs-mobile](https://github.com/nodejs-mobile/nodejs-mobile)、[PRoot](https://github.com/termux/proot)、[Alpine Linux](https://alpinelinux.org/)：让 Node 和 Linux 跑在手机上。
- [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)：离线朗读和听写。
- [node-datachannel](https://github.com/murat-dogan/node-datachannel)：远程直连。
- [LivLiv](https://livliv.ai)：会动的角色形象播放器。
- 角色形象的来源和署名见 [ASSETS.md](ASSETS.md)。

<br>

<p align="center"><sub>鱼Sho 是独立开发的开源项目，与 DeepSeek、Anthropic、OpenAI 没有关联，也不代表它们。DeepSeek、Claude、Codex、GPT 等名称和标识归各自的所有者所有。</sub></p>
