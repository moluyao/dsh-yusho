# 鱼Sho 连接器（yusho-connect）

让你电脑上**已经登录**的 Codex、Claude Code、DSH 出现在手机的鱼Sho 里：像好友一样直接和它们说话、派活，进度、要你批准的操作、结果和改动的文件都回到手机上。

- **端到端加密**：消息走 Nostr 中继（NIP-17），文件加密后才上传，服务器只看到密文。
- **只听你的**：只接受扫码配对过的手机；配对时你要在电脑上亲自核对手机的指纹。
- **只在工作目录里干活**：默认 `~/YushoWork`；Agent 要做超出权限的事，会先在手机上问你。
- **不碰账号**：只驱动这台电脑上你自己登录好的 CLI（经 [ACP](https://agentclientprotocol.com)），不保存、不转发任何密钥。

## 装法

### 最省事：让你的 Agent 帮你装

对电脑上的 Claude Code 或 Codex 说：

> 按 yusho.chat/connect.md 的步骤，帮我把这台电脑连上鱼Sho

它会装好连接器、在浏览器里打开连接页面。你用手机扫页面上的二维码，在页面上核对指纹、确认就行。不用碰终端。

同样的说明也是一个技能：[`skill/connect-yusho`](skill/connect-yusho/SKILL.md)。放进 Claude Code / Codex 的技能目录（或在鱼Sho 的技能清单里装）后，说“帮我连上鱼Sho”就行。

### 用 DSH 网页版

```
dsh plugin --profile web add yusho-connect
```

重启 DSH 网页版，侧栏出现“🐟 鱼Sho”，点开就是连接页面。

### 自己装

```
npm install -g yusho-connect
yusho-connect
```

在中国大陆装得慢，加 `--registry=https://registry.npmmirror.com`。`yusho-connect` 在后台启动连接器，并在浏览器里打开连接页面，二维码、核对指纹、连着的手机、换手机恢复、开机自动运行都在页面上。

| 命令 | 作用 |
|---|---|
| `yusho-connect` | 启动并打开页面（已经在跑就只打开页面） |
| `yusho-connect status [--json]` | 看状态 |
| `yusho-connect stop` | 停止 |
| `yusho-connect autostart on` / `off` | 开 / 关开机自动运行（当前用户，不要管理员权限） |
| `yusho-connect pair` | 再连一部手机 |

Codex 的适配器带着一整份 Codex（几百 MB），不放进安装包：第一次让 Codex 干活时自动下载，之后就快了。

## 手机这边

鱼Sho → 圈子 → 右上角“+”→ 接入电脑上的 Agent → 扫一扫。连上后，这台电脑的 Agent 出现在联系人和会话里。

## 配置

第一次运行会在 `~/.yusho-connect/`（可用环境变量 `YUSHO_HOME` 改）生成：

| 文件 | 内容 |
|---|---|
| `identity.json` | 这台电脑的身份（私钥，只在本机，权限 600） |
| `config.json` | 名字、工作目录 `workDir`、中继 `relay`；`agents` 不写就自动检测 |
| `devices.json` | 配对过的手机 |
| `device-backups/` | 手机的身份备份（换手机时用） |
| `service.json` | 后台服务的端口和页面口令（每次启动换） |
| `logs/` | 后台服务和每件活的日志 |

同一台电脑上，DSH 插件和后台服务只会有一个在线（同一个身份收两遍消息，活会做两遍）。

连接页面只开在 127.0.0.1，只认本机地址，链接里带一次性口令，进来后换成只限本站的 Cookie。

## 工作原理

1. 第一次运行，连接器生成身份，并在号码服务领一个鱼Sho号。领了号，中继才放行发给它的加密消息，文件服务器也才收它上传的文件。
2. 配对：
   - 连接器在中继上发一条 5 分钟后过期的“配对邀请”，按连接码的哈希查找，里面只有名字和公钥。
   - 手机扫二维码（`yusho:pair?c=<码>&k=<电脑公钥>`），只认这台电脑发的邀请，再发加密的配对请求。
   - 你在电脑上核对指纹、确认后，这部手机就是主人。
3. 派活：
   - 手机发 `task.create`，连接器用 ACP 启动对应的 Agent。
   - 过程中回 `task.ack` / `task.progress` / `task.need_approval`，最后回 `task.result`。
   - 改动的文件用 AES-256-GCM 加密上传，钥匙只在给手机的加密消息里。

## 许可

MIT。随带的 `lib/dsh-acp.mjs` 是本项目写的 DSH ACP 适配器。依赖见 `package.json`。
