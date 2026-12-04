# 参与贡献

[项目首页](README.md)

谢谢你愿意帮忙。鱼Sho 现在还是一个人维护的项目，下面是让合作顺利的几条约定。

## 提问题、提建议

请到 [Issues](https://github.com/moluyao/dsh-yusho/issues) 新建：

- **出了问题**：写清用的是哪个端（安卓 / 电脑版 / 网页版 / DSH 插件 / 连接器）和版本、手机或电脑的系统版本、怎么一步步触发、看到了什么、你期望的是什么。界面问题附截图或录屏，**先遮掉昵称、鱼Sho号、聊天内容**。
- **想要新功能**：写你想做的事和使用场景，而不只是“加一个按钮”。
- App 里 设置 › 日志与诊断 能生成诊断报告。报告里有鱼Sho号和设备信息，**不要贴到公开 Issue 里**；需要时我们会私下要。

安全问题请看 [SECURITY.md](SECURITY.md)，不要公开提交。

## 提交代码

欢迎 Pull Request。较大的改动（协议、数据格式、权限和审批行为、加密）请先开 Issue 说明问题和方案，避免白做。

- **一个 PR 只解决一个问题**，不要夹带无关的重命名、格式化、目录调整。
- **写清楚**：原来的行为、为什么要改、改后的行为、你实际跑过哪些检查（没跑的写“未运行”和原因）、界面改动的前后截图。
- **中英文一起改**：界面文字在 `apps/mobile/app/yusho-ui/src/`，英文在 `i18n-en.json`；新加的中文要有对应的英文，不要写拆不开的拼接句。
- **不要手改生成的文件**：`yusho-ui/lib/client.js`、`yusho-pc/lib/client.js` 由 `build.mjs` 生成；`stage/` 由 `stage.mjs` 生成。
- **手机内核新加了被直接 import 的 `.mjs` 文件**，要同时加进 `apps/mobile/app/stage.mjs` 的文件清单，否则手机上内核会起不来。
- **不能拖垮 DSH**：DSH 插件版里的代码出错时不能往 DSH 外面抛，要在鱼Sho 自己的范围里接住。
- **第三方代码和素材**：写明来源、版本和许可证，并在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 里登记；确认许可和 AGPL-3.0 兼容。
- **提交前检查差异**：不要带上密钥、个人配置、真实聊天、设备序列号、构建产物和 `node_modules`。

### 常用检查

```bash
# 连接器
(cd connector && npm ci && npm test)

# 手机界面能不能拼出来（会检查语法）
node apps/mobile/app/yusho-ui/build.mjs

# 手机内核包能不能拼出来（要先 bash tools/bootstrap.sh）
(cd apps/mobile/app && node stage.mjs)

# 安卓包
bash apps/mobile/android/build.sh
```

涉及安卓后台、Linux、远程直连、更新安装的改动，请写明测试的安卓版本、架构和设备；模拟器的结果不能代替真机。

## 授权

你提交的贡献按本仓库的许可证发布：`connector/` 为 MIT，其余为 [AGPL-3.0](LICENSE)。用 AI 辅助写的改动也需要你自己读懂、验证，并愿意维护。
