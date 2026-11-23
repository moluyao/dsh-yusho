# Shoal 协议扩展规范 v0（草案）

> 状态：草案，跟随阶段零、阶段一的验证代码演进。产品名未定，`shoal` 为占位命名空间。
> 底层完全沿用 Nostr，本文只定义 Nostr 之上的扩展。凡是 Nostr 已有的标准，一律直接使用。

## 1. 设计原则

1. **能用现有 NIP 就不发明**：身份、签名、私聊、群、文件、中继认证都使用现成标准。
2. **扩展只放在载荷里**：我们的结构化消息就是一段带 `"shoal"` 版本字段的 JSON 文本。它可以放在 NIP-17 私聊里，也可以放在 Marmot 群消息里。普通 Nostr 客户端会把它当作文本显示，不会因此出错。
3. **不认识的类型直接忽略**：接收方遇到不认识的 `type` 必须忽略，不能报错。这样新功能不会破坏旧客户端。
4. **安全规则在代码里**：授权、审批等规则由接收方的代码强制执行，不依赖模型自觉遵守。

## 2. 依赖的现有标准

| 用途 | 标准 |
|---|---|
| 身份与签名 | NIP-01（secp256k1 / Schnorr） |
| 一对一加密私聊 | NIP-17（kind 14 rumor），内部使用 NIP-44 加密，外层用 NIP-59 gift wrap（kind 1059） |
| 加密群 | Marmot v2（MLS over Nostr）：密钥包 kind 30443、群消息 kind 445、邀请 kind 444（放在 gift wrap 中） |
| 中继认证 | NIP-42。加密私聊（kind 1059）只有收件人本人认证后才能读取 |
| 应用数据 | NIP-78（kind 30078，可替换事件），用于授权和群登记 |

## 3. 角色

| 角色 | 说明 |
|---|---|
| **主人（owner）** | 一把主密钥代表一个人。一切授权的源头 |
| **派单方（dispatcher）** | 经主人授权、可以派活的身份，比如助理。**不能审批** |
| **执行端（runner）** | 运行在某台机器上、驱动本地 Agent 干活的身份，只听主人和主人授权的派单方 |

## 4. 消息载荷

载荷是 JSON 对象，必须包含 `"shoal": 1`（版本号）和 `"type"` 字段。传输方式有两种：
- **私聊**：作为 NIP-17 私聊（kind 14）的 `content`；
- **群**：作为 Marmot 应用消息（kind 9 rumor）的 `content`，并且必须带 `assignee` 字段，指明是派给群里哪个执行端的。

| type | 方向 | 主要字段 | 说明 |
|---|---|---|---|
| `task.create` | 主人或派单方 → 执行端 | `task_id` `agent` `instruction` `cwd?` `assignee`（群内必填） `title?` | 派单。`task_id` 由派单方生成，全局唯一 |
| `task.ack` | 执行端 → 派单方 | `task_id` `agent` `cwd` | 已接单 |
| `task.progress` | 执行端 → 派单方 | `task_id` `lines[]` | 进度，按间隔合并发送 |
| `task.need_approval` | 执行端 → **主人** | `task_id` `request_id` `action` `options[{n,id,name,kind}]` `via?` | 请求审批。**始终发给主人本人**（群内发到群里） |
| `task.waiting_approval` | 执行端 → 派单方 | `task_id` `action` | 知会派单方：正在等主人审批（仅私聊） |
| `task.approve` | **主人** → 执行端 | `task_id` `request_id` `option_id` | 审批结果。**执行端只接受主人签名的审批** |
| `task.cancel` | 主人或派单方 → 执行端 | `task_id` | 取消任务 |
| `task.result` | 执行端 → 派单方 | `task_id` `agent` `seconds` `text` `session?` `archived?` `closed?` | 完成。`session` 是执行它的会话号；`archived` 表示做完已归档（默认行为）；`closed` 表示会话随 Agent 进程结束而关闭、不能恢复（例如经 ACP 驱动的 Codex） |
| `task.failed` | 执行端 → 派单方 | `task_id` `reason` `text?` `session?` `archived?` | 失败，必须说明原因 |
| `task.question` | 执行端 → 派单方 | `task_id` `question_id` `questions[{id,question,detail?,options[],multi?}]` | Agent 停下来提问。和审批不同，提问发给**派单方**（由派单方汇进收件箱、转给主人）；一直没人回答时，执行端应在超时后让 Agent 按最稳妥的方式自行判断，不能无限期卡住 |
| `task.answer` | 主人或派单方 → 执行端 | `task_id` `question_id` `answers[{id,selected[],custom?}]` | 回答提问，Agent 原地继续。`selected` 是选中的选项原文，`custom` 是自由回答 |
| `task.query` / `task.status` | 派单方 → 执行端 / 返回 | `task_id`；`state`（running / unknown） | 查询任务现状；已完成的直接补发 `task.result` / `task.failed`（带 `resent: true`） |
| `task.continue` | 主人或派单方 → 执行端 | `task_id`（新） `of`（原任务） `instruction` | 在原任务的会话里接着做，保留上下文；执行端找不到原会话时开新会话，并在结果里带 `continued: false` |
| `session.restore` / `session.archive` | 主人或派单方 → 执行端 | `task_id` `session?` | 恢复（取消归档）或归档某个任务的会话。按 `sessions[]` 批量归档只接受主人，且只限执行端自己的工作目录、不在运行、不是聊天会话 |
| `session.state` | 执行端 → 请求方 | `task_id` `session` `archived` `error?`；批量时 `archived_sessions[]` `skipped[]` | 会话操作的结果 |
| `board.query` / `board.state` | 控制台 → 助理 / 返回 | `nonce`；`state`（进行中、收件箱、例行任务、成员、会话、近 7 天摘要） | 主控面板查询全局状态。只接受主人签名授予 `console` 角色的身份 |
| `board.action` / `board.result` | 控制台 → 助理 / 返回 | `nonce` `command`；`ok` `text` `state` | 面板操作。`command` 就是主人在私聊里会说的那句话，权限与私聊相同；审批不经过助理，面板也代替不了。每次操作记入账本 `console.action` |
| `ping` / `pong` | 任意 → 执行端 / 返回 | `nonce`；`agents[]` `busy[]` | 在线检查 |
| `plan` | 助理 → 主人 | `text` `needs_confirm` | 计划；需要确认时等主人答复 |
| `update` / `text` / `done` | 助理 → 主人 | `text` | 过程同步、普通回复、本批任务完成后的汇总 |
| `error` | 任意 | `message` `task_id?` | 错误 |

`task.need_approval` 的 `options[].id` 由执行方定义，主人回复时原样带回。例如 Codex 用的是 ACP 的 optionId，DSH 插件用的是 `allowed-once` / `rejected`。对于没有 `task_id` 的对话（例如群里 @ 某个成员），`task_id` 字段放的是会话标签，例如 `群聊-xxxxxx`。

`task.result` 可以带 `artifacts`（任务产物），每一项是：

```jsonc
{ "name": "report.md", "size": 65, "type": "text/markdown",
  "sha256": "<明文哈希>", "url": "https://<blossom>/<密文哈希>", "cipher_sha256": "<密文哈希>",
  "key": "<32 字节 hex>", "nonce": "<12 字节 hex>", "alg": "aes-256-gcm" }
```

文件先在本地用 AES-256-GCM 加密（密文末尾 16 字节是认证标签），再上传到 Blossom。上传时带 kind 24242 授权事件。密钥只放在这条消息里，而这条消息本身是端到端加密的。接收方下载后先校验密文哈希，解密后再校验明文哈希。

此外，执行端也接受纯文本指令，方便人用任意 NIP-17 客户端操作：`<agent>: 指令`、`批准 <task_id> [序号]`、`拒绝 <task_id>`、`停止 <task_id>`、`状态`。

### 4.1 群里的发言约定
- 结构化消息必须带 `assignee`，只有被指派的成员才处理。
- 自然语言消息默认由助理处理。主人以 `@<成员>` 开头时（例如 `@dsh`），表示对该成员说话：被 @ 的成员回应，助理不插话。

### 4.2 消息编号与去重
群消息发送失败重试时会重新加密，生成一个新事件，中继无法据此去重。所以结构化载荷可以带 `mid`（消息编号，发送前生成一次，所有重试共用），接收方必须按 `mid` 去重。纯文本消息没有 `mid`，建议按“发送者 + 内容”在短时间窗口内去重。

## 5. 授权：主人签名的授权事件

> 角色：`dispatcher`（派单方，例如助理）、`console`（控制台，例如 DSH 网页版里的主控面板：能查询全局状态、能代主人下达指令，不能审批）。

派单方的权限来自**主人签名、发布在中继上**的授权事件，可以远程授予，也可以远程吊销：

```jsonc
{
  "kind": 30078,                       // NIP-78，可替换：同一 d 标签只保留最新一条
  "pubkey": "<主人公钥>",
  "tags": [
    ["d", "shoal-delegation:<被授权者公钥>"],
    ["p", "<被授权者公钥>"]
  ],
  "content": "{\"role\":\"dispatcher\",\"label\":\"助理\",\"expires\":1795000000}"
  // 吊销：发布同一 d 标签的新事件，content 改为 {"revoked":true}
}
```

执行端的处理规则：
1. 启动时从中继拉取主人发布的全部 `shoal-delegation:*` 事件，并持续订阅后续更新。
2. 同一个被授权者只认最新的一条（`created_at` 最大）。
3. `revoked: true`，或者已超过 `expires`，就视为没有授权。
4. 事件必须由**主人公钥**签名，签名校验不通过就忽略。
5. 派单方只能使用 `task.create`、`task.cancel`、`ping`，**永远不能审批**。

## 6. 群登记（中继侧）

Marmot 群消息（kind 445）由一次性密钥签名，中继无法按作者判断是否放行，所以按群号放行：

```jsonc
{ "kind": 30078, "pubkey": "<白名单成员>", "tags": [["d", "shoal-group:<nostr_group_id 小写 hex>"]], "content": "" }
```

中继看到白名单成员发布的这类事件，就放行该群号（`h` 标签）的 kind 445 消息。群主建群后、发出邀请之前登记。

## 7. 安全要求（接收方必须实现）

1. 私聊收件箱只处理 kind 14 的 rumor。同样用 gift wrap 投递的 Marmot 邀请（kind 444）等，交给各自的处理器。
2. 发送者身份：私聊以 seal 的签名为准（rumor 的 pubkey 必须与 seal 的签名者一致）；群消息以 MLS 认证的发送者凭证为准。
3. 执行端：工作目录必须在白名单内；Agent 申请的权限一律转给主人审批；审批有超时，超时即取消。
4. 执行端和助理只接受主人发出的入群邀请。
5. 负责规划的模型（助理的大脑）只能只读运行，不能修改助理自己的人设、规则和记忆。

## 8. 待定

- 和 A2A v1.0 的 Task、Artifact 字段一一对齐
- 状态（在线、忙碌、勿扰等）：在 NIP-38 的基础上扩展
- 授权的细粒度范围（scopes），比如只能派给某个 Agent、只能用某个目录
