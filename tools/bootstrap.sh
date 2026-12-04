#!/bin/bash
# 从源码构建前的准备：装好拼内核要用的 DSH 和几个 npm 依赖。在仓库根目录运行：bash tools/bootstrap.sh
# 装到哪：.deps/dsh（DSH 本体）、connector/node_modules、apps/mobile/app/yusho-ui/node_modules。都在仓库里，删掉就没了。
# 安卓工具链（JDK、SDK、NDK、nodejs-mobile）另外用 apps/mobile/android/setup-tools.sh 装。
set -e
root=$(cd "$(dirname "$0")/.." && pwd); cd "$root"
DSH_VERSION=${DSH_VERSION:-0.2.2-rc.1}   # 手机内核测过的 DSH 版本；换版本前先看 apps/mobile/app/stage.mjs 里的补丁还对不对得上
log() { echo "[$(date +%H:%M:%S)] $*"; }

log "1. DSH $DSH_VERSION → .deps/dsh"
mkdir -p .deps/dsh
[ -f .deps/dsh/package.json ] || echo '{"private":true}' > .deps/dsh/package.json
npm i --prefix .deps/dsh --no-audit --no-fund "@deepseek-ai/dsh@$DSH_VERSION"

log "2. 连接器的依赖（内核借用其中的 nostr-tools、qrcode）"
(cd connector && npm ci --no-audit --no-fund)

log "3. 手机界面的打包工具（esbuild）"
(cd apps/mobile/app/yusho-ui && npm ci --no-audit --no-fund)

log "好了。下一步：bash apps/mobile/android/setup-tools.sh（第一次）→ bash apps/mobile/android/build.sh"
