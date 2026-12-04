# 第三方声明（Third-Party Notices）

本文件列出鱼Sho 仓库里带的、或者构建时下载并打进安装包的第三方代码、素材和运行时组件。本项目自己的许可见 [LICENSE](LICENSE)（AGPL-3.0；`connector/` 为 MIT）；品牌和角色形象见 [ASSETS.md](ASSETS.md)。

各 npm 依赖的直接和传递依赖以对应的 `package-lock.json` 为准，这里不逐个重复。

## 一、仓库里带的

| 组件 | 版本 | 位置 | 许可 | 用途 |
|---|---|---|---|---|
| [PRoot](https://github.com/termux/proot)（Termux 分支） | 由 [build-proot-android](https://github.com/green-green-avk/build-proot-android) 编译 | `apps/mobile/android/tools/proot/*/libproot.so`、`libprootloader*.so` | GPL-2.0-or-later | 手机里的 Linux（免 Root） |
| [talloc](https://talloc.samba.org/) | 同上 | `apps/mobile/android/tools/proot/*/libtalloc.so` | LGPL-3.0-or-later | PRoot 的依赖 |
| [libandroid-shmem](https://github.com/termux/libandroid-shmem) | 同上 | `apps/mobile/android/tools/proot/*/libandroid-shmem.so` | BSD-3-Clause | PRoot 的依赖 |
| [Alpine Linux minirootfs](https://alpinelinux.org/downloads/) | 3.24.4（aarch64、x86_64） | `apps/mobile/app/assets/linux/alpine-*.tar.gz` | 各软件包各自的许可（主要为 MIT、GPL-2.0；BusyBox GPL-2.0，musl MIT，apk-tools GPL-2.0） | 手机里 Linux 的根文件系统 |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | Android AAR | `apps/mobile/android/project/app/libs/sherpa-onnx.aar` | Apache-2.0 | 离线朗读、离线听写 |
| [Kotlin 标准库](https://github.com/JetBrains/kotlin) | 1.9.20 | `apps/mobile/android/project/app/libs/kotlin-stdlib-1.9.20.jar` | Apache-2.0 | sherpa-onnx 的依赖 |
| [node-datachannel](https://github.com/murat-dogan/node-datachannel) | 0.33.7 | `vendor/ndc/` | MPL-2.0 | 远程直连（WebRTC）。安卓 arm64 包在上游预编译包上补了对 `libnode.so` 的依赖，其余原样 |
| [detect-libc](https://github.com/lovell/detect-libc) | 2.0.4 | `vendor/ndc/` | Apache-2.0 | node-datachannel 的依赖 |
| [jsQR](https://github.com/cozmo/jsQR) | 1.4.0 | `apps/mobile/app/assets/lib/jsqr.js` | Apache-2.0 | 扫码 |
| [LivLiv Player](https://livliv.ai) | — | `apps/mobile/app/assets/livliv/` | Apache-2.0（见同目录 `LICENSE`、`NOTICE`） | 播放会动的角色形象（`.livliv` 文件） |
| [Inter](https://github.com/rsms/inter) | — | `design/fonts/inter/` | SIL OFL 1.1 | 界面字体 |
| [Noto Sans SC](https://github.com/notofonts/noto-cjk) | — | `design/fonts/noto/` | SIL OFL 1.1 | 界面字体 |
| 站酷快乐体 | — | 只用在 `design/logo/` 的 Logo 图形里 | SIL OFL 1.1 | Logo 标题 |

PRoot、talloc 是 GPL / LGPL 软件：它们的源码可以从上面的链接取得；如需我们使用的确切版本的源码，请开 Issue 联系。

## 二、构建时下载、打进安装包的

| 组件 | 版本 | 从哪来 | 许可 |
|---|---|---|---|
| [DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness) | 手机 0.2.2-rc.1；电脑版、网页版、插件 0.2.3 | npm `@deepseek-ai/dsh`（`tools/bootstrap.sh`） | MIT |
| [nodejs-mobile](https://github.com/nodejs-mobile/nodejs-mobile) | 24.22.1（[fogtape/nodejs-mobile](https://github.com/fogtape/nodejs-mobile) 的构建） | `apps/mobile/android/setup-tools.sh` | MIT，以及 Node.js 自带的第三方许可 |
| [nostr-tools](https://github.com/nbd-wtf/nostr-tools) 及其依赖 @noble/*、@scure/* | 2.26.1 | npm | Unlicense；@noble、@scure 为 MIT |
| [qrcode](https://github.com/soldair/node-qrcode) 及 dijkstrajs、pngjs | 1.5.4 | npm | MIT |
| [esbuild](https://github.com/evanw/esbuild) | 0.25 | npm（只在构建时用） | MIT |
| 电脑版的 Node.js 运行时 | 24 | nodejs.org | MIT，以及 Node.js 自带的第三方许可 |
| Microsoft Edge WebView2 | 系统自带 / 安装时下载 | Microsoft | Microsoft 软件许可条款 |

## 三、服务端用到的

| 组件 | 许可 | 位置 |
|---|---|---|
| [strfry](https://github.com/hoytech/strfry) | GPL-3.0 | `server/relay/setup-relay.sh` 在服务器上下载并编译；本仓库不带它的代码 |
| [Blossom](https://github.com/hzrd149/blossom) 协议 | Unlicense | `server/files/` 按协议自己实现 |
| [coturn](https://github.com/coturn/coturn) | BSD-3-Clause | 远程直连连不上时的中转；本仓库不带它的代码 |

## 四、协议

鱼Sho 的消息、身份和文件建立在 [Nostr NIPs](https://github.com/nostr-protocol/nips)（NIP-01、NIP-05、NIP-17、NIP-44、NIP-59、NIP-78、NIP-98 等）和 Blossom（BUD）之上。
