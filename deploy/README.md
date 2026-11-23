# 部署：Nostr 中继（strfry）

## 当前部署（2026-11-15）

| 项 | 值 |
|---|---|
| 服务器 | 47.76.157.19（阿里云香港，Ubuntu 24.04，2 核 / 3.4G / 剩余约 69G） |
| 中继地址 | **`wss://jj.moluyao.com/relay`**（复用现有域名和证书，2026-11-16 起）；strfry 只监听本机 `127.0.0.1:7777`，**外网只能经 wss 访问** |
| 程序 | strfry，从源码编译，`/usr/local/bin/strfry`，源码在 `/opt/strfry` |
| 配置 | `/etc/strfry/strfry.conf` |
| 数据 | `/var/lib/strfry/db/` |
| 服务 | `systemctl status strfry`（开机自启，以 `strfry` 系统用户运行） |
| 防火墙 | strfry 只监听本机，ufw 中的 7777 规则已删除；对外只开放 nginx 的 443 端口 |
| 部署登录 | 本机 `~/.ssh/shoal_ed25519`（服务器 `authorized_keys` 中注释为 `shoal-deploy` 的那一行） |

## 域名入口（wss）

域名 `jj.moluyao.com` 原本整站反代到服务器上的 DSH 网页版（3080 端口）。这次只多加了一个路径：
- **配置位置**：宝塔站点的扩展配置文件 `/www/server/panel/vhost/nginx/extension/jj.moluyao.com/shoal-relay.conf`，在里面加了 `location = /relay`，WebSocket 反代到 `127.0.0.1:7777`。主配置文件没动，宝塔重新生成站点配置时也不会覆盖它。
- **撤销方法**：删除这个文件，然后执行 `nginx -s reload`。
- **strfry 相应修改**：
  - `serviceUrl` 改为 `wss://jj.moluyao.com/relay`，NIP-42 认证要求客户端连接的地址和这里完全一致；
  - `realIpHeader` 改为 `x-real-ip`，日志里记录的是真实的客户端 IP；
  - 修改前的配置备份为 `/etc/strfry/strfry.conf.bak-ws`。

**旧地址已关闭（2026-11-16）**：
- 已有的加密群通过 `node src/owner-group.mjs --set-relays wss://jj.moluyao.com/relay` 把群的中继地址迁到了新地址。群管理员提交一次 MLS commit，各成员会自动同步。
- strfry 改为只监听 `127.0.0.1`，同时删掉了 ufw 里放行 7777 端口的规则。实测：旧地址已经连不上，新地址正常。
- 阿里云安全组里 7777 端口的放行规则现在已经用不到了，可以删掉（删不删都不影响，因为服务本身只监听本机）。

## 文件服务（Blossom）

| 项 | 值 |
|---|---|
| 地址 | `https://jj.moluyao.com/blossom/`，宝塔扩展配置为 `shoal-blossom.conf`，单个文件上限 110 MB |
| 程序 | 自己写的最小 Blossom 服务（`deploy/blossom/server.mjs`，约 200 行），部署在 `/opt/shoal-blossom`，只监听 `127.0.0.1:7778` |
| 服务 | `systemctl status shoal-blossom`：开机自启，以独立的 `shoal-blossom` 用户运行，只能写 `/var/lib/shoal-blossom` |
| 上传权限 | 必须带 kind 24242 授权事件，并且公钥在中继白名单 `/etc/strfry/allowed_pubkeys.txt` 里，和中继共用这份白名单 |
| 下载 | 按哈希公开下载，文件内容都是客户端加密过的密文 |
| 保留期 | 30 天，过期自动清理（环境变量 `RETENTION_DAYS`） |

为什么自己写：服务器上没有 Docker、Rust、Go，现成的服务端都依赖它们，或者依赖需要原生编译的 sqlite。这个最小实现覆盖了 BUD-01/02 的核心接口：按哈希 GET/HEAD、PUT /upload、DELETE、GET /list，任何 Blossom 客户端都能用。

撤销：`systemctl disable --now shoal-blossom`，删除 `shoal-blossom.conf`，再执行 `nginx -s reload`。

## 安全策略

1. **写入白名单**（`/etc/strfry/write-policy.py`）：只接受两类事件：
   - 由白名单公钥签名的事件；
   - 发给白名单公钥的加密私聊（kind 1059，看 `p` 标签）。

   白名单在 `/etc/strfry/allowed_pubkeys.txt`，每行一个 hex 公钥，修改后即时生效，不用重启。陌生密钥的写入会被拒绝，返回 `blocked: not on allowlist`（已实测）。
2. **加密群消息需要先登记群**：Marmot 群消息（kind 445）由一次性密钥签名，所以按群号放行。白名单成员发布 kind 30078 事件，`d` 标签为 `shoal-group:<群号hex>`，插件会把群号记入 `/var/lib/strfry/allowed_groups.txt`，之后该群的消息即可写入。主人端建群时会自动登记。
3. **读取加密私聊需要 NIP-42 认证**：这是 strfry 的默认配置，`restrictedReadKinds = "4, 1059"`、`restrictReadToInvolvedPubkey = true`。只有收件人本人能拉取发给自己的密文，别人连密文都拿不到。认证需要 `serviceUrl` 与客户端连接的地址一致，当前为 `wss://jj.moluyao.com/relay`。

## 常用操作

查看最近的日志：

```bash
ssh -i ~/.ssh/shoal_ed25519 root@47.76.157.19 "journalctl -u strfry -n 50 --no-pager"
```

加一个允许写入的公钥（hex 格式）：

```bash
ssh -i ~/.ssh/shoal_ed25519 root@47.76.157.19 "echo <hex公钥> >> /etc/strfry/allowed_pubkeys.txt"
```

统计已存的事件数：

```bash
ssh -i ~/.ssh/shoal_ed25519 root@47.76.157.19 "strfry --config=/etc/strfry/strfry.conf scan '{}' | wc -l"
```

## 重新部署 / 部署到新服务器

```bash
scp -i ~/.ssh/shoal_ed25519 deploy/setup-relay.sh deploy/write-policy.py root@<IP>:/tmp/shoal/
```

```bash
ssh -i ~/.ssh/shoal_ed25519 root@<IP> "bash /tmp/shoal/setup-relay.sh <允许的hex公钥...>"
```

脚本还需要两个环境变量：
- `SERVICE_URL`：要写进配置的对外地址，例如 `wss://relay.example.com`；不设置时用 `ws://<公网IP>:7777`。
- `ufw`：脚本不会自动放行端口，需要手动执行 `ufw allow 7777/tcp`。

## 待办

- [ ] **改掉服务器密码**（它曾出现在聊天记录里），之后可以考虑关闭 SSH 密码登录，只允许密钥登录
- [x] 域名入口 `wss://jj.moluyao.com/relay`（2026-11-16）
- [x] 把现有群的中继地址迁移到新域名，并关闭 7777 端口
- [ ] 设置事件保留期，以及定期备份 `/var/lib/strfry/db/`
- [ ] 推送网关（手机离线唤醒）
- [ ] 另外：服务器上的 MySQL 3306 监听在所有地址上，确认安全组没有对公网开放

## 原型预览（2026-11-18）

| 项 | 值 |
|---|---|
| 地址 | `https://jj.moluyao.com/p-627c6a13d37c/`（随机路径，不公开） |
| 访问 | HTTP Basic 认证，用户名 `shoal`，密码只在本机 `.tmp-deploy/pass`（不进仓库） |
| 文件 | 服务器 `/www/wwwroot/shoal-proto/p-627c6a13d37c/`，只有静态文件：原型、样式、图标、字体 |
| 配置 | 宝塔扩展配置 `/www/server/panel/vhost/nginx/extension/jj.moluyao.com/shoal-proto.conf`，主配置没动 |
| 更新 | 本机重新打包 `.tmp-deploy/site.tgz` 后执行：`scp` 上传到 `/tmp/shoal-proto/`，再运行 `bash /tmp/shoal-proto/install.sh <slug> <密码>` |
| 撤销 | 删除 `shoal-proto.conf` 和 `/www/wwwroot/shoal-proto`，然后 `nginx -s reload` |
| 当前版本 | 2026-11-19 更新为原型 v8（助理标签、派活悬浮按钮、任务详情与接力、转给…） |
