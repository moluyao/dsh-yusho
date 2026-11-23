# 鱼Sho号服务（yusho-id）

给每个身份（Nostr 公钥）发一个纯数字的“鱼Sho号”，对外按 NIP-05 提供“号码 → 公钥”查询。依据 `docs/决策-身份号备份与群.md` 第 1 节。

服务器只管“号码 → 公钥”这张表：看不到消息，拿不到私钥。

## 接口

| 接口 | 说明 |
|---|---|
| `POST https://yusho.chat/api/id/claim` | 领号。要 NIP-98 授权头：用自己的身份签 kind 27235，`u` 是这个地址、`method` 是 POST、60 秒内有效。同一公钥永远拿到同一个号 |
| `GET https://yusho.chat/.well-known/nostr.json?name=<号码>` | NIP-05 查询，允许跨域。必须带号码，不提供整表（防止一次拉走所有用户） |
| `PUT https://yusho.chat/api/id/recovery` | 设 / 改恢复密码（NIP-98 授权）。存：加密后的身份、argon2id 参数和盐、核对值的哈希 |
| `PUT https://yusho.chat/api/id/state` | 存“连着的电脑”等状态（NIP-98 授权）。手机用自己的身份钥匙加密给自己（NIP-44），这里只有密文 |
| `GET https://yusho.chat/api/id/recovery/params?number=` | 找回第 1 步：取 argon2id 参数和盐。每 IP 每小时 60 次 |
| `POST https://yusho.chat/api/id/recovery/open` | 找回第 2 步：交核对值，对上才给加密的身份和状态。同一个号连错 5 次锁 15 分钟；每 IP 每小时 30 次 |

## 规则

- **号码**：6 位起，随机发（顺序发会被挨个试出全部用户、还能看出注册先后）；6 位用到七成再开 7 位，最长 15 位。
- **预留不发**：同一数字重复（111111）、顺子（123456、654321）、两三位重复（121212、123123）、带 888 / 666 / 520 / 1314 / 000 的。
- **防滥用**：每个 IP 每小时最多领 10 个新号；同一公钥再领不算。
- **中继联动**：领过号的公钥写进 `/var/lib/yusho-id/pubkeys.txt`。中继的写入策略（`deploy/write-policy.py` 第 4 条）据此放行“发给他们的加密私聊”，领了号的手机就能收消息，不用再加白名单。他们自己签名的其他事件不因此放行。

## 部署（2026-11-22 已部署）

- 代码：`/opt/yusho-id`（`server.mjs` + `nostr-tools`），系统用户 `yusho-id`。
- 数据：`/var/lib/yusho-id/ids.json`（整表，600，只有服务自己读）、`pubkeys.txt`（644，给中继读）。
- 服务：`/etc/systemd/system/yusho-id.service`，只听 `127.0.0.1:8790`。
- nginx：`/www/server/panel/vhost/nginx/extension/yusho.chat/yusho-id.conf`，把上面两个地址转给服务（宝塔站点 yusho.chat 自动 include 这个目录）。
- 中继写入策略：`/etc/strfry/write-policy.py`，改之前的备份在同目录 `write-policy.py.bak-<时间>`。

更新代码：本地改 `server.mjs` → 打包上传到 `/opt/yusho-id` → `systemctl restart yusho-id`。

## 恢复密码怎么保护

- 手机用恢复密码经 argon2id（64 MB 内存、3 轮）派生 64 字节：前 32 字节用 AES-256-GCM 加密身份钥匙，后 32 字节是核对值。服务器只存加密后的身份、盐、核对值的 SHA-256。没有密码谁都解不开，我们自己也解不开。
- 找回时服务器只在核对值对上时才给加密的身份，所以拿到号码的人只能在线猜，而且每个号连错 5 次锁 15 分钟。
- 设密码时手机端拦掉：少于 8 位、常见密码、全是同一个字符、含自己的鱼Sho号。
- **注意**：锁定计数在内存里，服务重启会清零；整表被偷走的话，攻击者可以离线慢慢试（每试一次都要 argon2id 的代价），所以密码要够长。

## 还没做

- 昵称、搜人、加好友。
- 号码不能改，以后要不要允许“注销后回收”。
