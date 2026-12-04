# 鱼Sho 电脑版打包（Windows）

```
node spike/dsh-pc/pack/pack.mjs           # 拼出能直接运行的目录：D:/A-Claude-1/yusho-pc-build/YuSho/（双击 YuSho.exe）
node spike/dsh-pc/pack/pack.mjs --setup   # 再做安装包：D:/A-Claude-1/yusho-pc-build/鱼Sho-电脑版-<版本>-安装.exe
```

版本号在 `YuSho.cs` 的 `Info.Version / Info.Shown`。

## 组成

| 东西 | 是什么 |
|---|---|
| `YuSho.exe` | 外壳（C# + WebView2，用 .NET Framework 4.8 自带的 csc 编译，C# 5 语法）：窗口、托盘、开机启动、桌面通知、单实例、卸载 |
| `Microsoft.Web.WebView2.*.dll`、`WebView2Loader.dll` | WebView2 SDK（NuGet `Microsoft.Web.WebView2` 1.0.2903.40，解在 `yusho-pc-build/sdk/x`）。运行库 Win11 自带；没有时外壳提示去下载 |
| `runtime/node.exe` | 自带的 Node（打包时用的那个 node） |
| `app/` | DSH 网页版 + 鱼Sho 内核 + 电脑版界面插件，从测试目录 `D:/A-Claude-1/dsh-pc` 拿（打包前先 build + deploy） |
| `icon.ico`、`splash.webp` | 从 `design/ip/鱼Sho-图标-1024.png` 生成 |

不放进去的：Codex / Claude Code 子 Agent 自带的程序（586 MB；用户自己装了 Codex / Claude Code 才用得上，手机派活用的也是本机装的）、LibreOffice 本机版（DSH 退回 WASM 版）、source map、第三方包的 .md。

## 运行时

- 用户数据：`%APPDATA%\YuSho`（`data` 身份和聊天、`dsh-home` DSH 的任务记录、`logs` 内核和外壳日志、`webview` 界面缓存、`shell.json` 外壳设置、`window.txt` 窗口位置）。测试时用环境变量 `YUSHO_DATA_DIR` 指到别处。
- `dsh-home\node_modules` 是指向安装目录 `app\node_modules` 的目录联接：DSH 从 profile 目录往上找插件包（`@local/…`）。`run.mjs` 在正式版（`YUSHO_RELEASE`）里每次启动检查、指错了重建。
- 端口：内核 8777、网页 8791、工具页 8778，被占用就换随机端口；内核口令每次启动随机生成，外壳带着它取一次性的网页地址。
- 内核和它开的所有进程放在一个 Windows 作业里：外壳退出（哪怕被强关）一起结束。
- 正式版不读测试目录的 `secrets.env`，也不读 `~/.dsh` 的凭证；不按手机的 `latest.json` 提示更新。
- 界面 ↔ 外壳：`window.chrome.webview.postMessage`。界面发 `hello / prefs / notify / unread`，外壳回 `shell / notify-click`（`yusho-pc/src/kit.js` 开头、`pc.js` 的 `usePcShellFeed`、`settings.js` 的后台运行页）。

## 安装包

`Setup.cs` 编出的小程序后面接 zip（整个 YuSho 目录）和 16 字节尾巴（长度 + `YUSHOPAK`）。装到 `%LOCALAPPDATA%\Programs\YuSho`（不要管理员），开始菜单 / 桌面快捷方式，登记到“设置 › 应用”。更新：关掉正在跑的、换掉 `app` 和 `runtime`，数据不动。卸载：`YuSho.exe --uninstall`（问要不要连数据一起删）。

自动化测试用的命令行：`/S` 静默、`/D=目录`、`/NORUN`、`/NODESKTOP`、`/NOAUTOSTART`。

## 测试时的小工具

- 带调试口开：`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9555`，再用 `D:/A-Claude-1/tmp-pcwf/cdp.mjs "<js>"` 在界面里跑 JS。
- 截窗口：`D:/A-Claude-1/tmp-pcwf/shot.ps1 -out x.png`（PrintWindow，DPI 感知）。
- 模拟点 X：`D:/A-Claude-1/tmp-pcwf/xclose.ps1`（`CloseMainWindow` 在 WinForms 里算“任务管理器关闭”，会真的退出，不能拿来测“留在托盘”）。
