#!/bin/bash
# 安卓打包工具链：JDK 17、安卓 SDK / NDK / CMake、Gradle 用的 SDK 路径、nodejs-mobile（安卓上的 Node 24）。
# 免安装、不改系统：全部装在一个文件夹里，删掉它就没了。
#   位置：ANDROID_TOOLS 环境变量 > 维护者本机 D:/A-Claude-1/android-tools > 仓库里的 .tools/android
# 支持 Windows（Git Bash）和 Linux x64。需要 curl、unzip；下载 nodejs-mobile 要 gh（GitHub CLI，已登录）。
set -e
here=$(cd "$(dirname "$0")" && pwd)
T=${ANDROID_TOOLS:-$([ -d /d/A-Claude-1/android-tools ] && echo /d/A-Claude-1/android-tools || echo $here/../../../.tools/android)}
mkdir -p $T/dl; T=$(cd $T && pwd); cd $T/dl
log() { echo "[$(date +%H:%M:%S)] $*"; }
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) OS=win ;; Linux) OS=linux ;; *) echo "目前只支持 Windows（Git Bash）和 Linux"; exit 1 ;; esac
if [ $OS = win ]; then JDK_URL=https://aka.ms/download-jdk/microsoft-jdk-17-windows-x64.zip; CLT=commandlinetools-win; else JDK_URL=https://aka.ms/download-jdk/microsoft-jdk-17-linux-x64.tar.gz; CLT=commandlinetools-linux; fi

if [ ! -d $T/jdk ]; then
  log "下载 JDK 17"; mkdir -p $T/jdk-tmp
  if [ $OS = win ]; then curl -sSL -o jdk.zip $JDK_URL && unzip -q jdk.zip -d $T/jdk-tmp; else curl -sSL -o jdk.tgz $JDK_URL && tar -xzf jdk.tgz -C $T/jdk-tmp; fi
  mv $T/jdk-tmp/* $T/jdk && rmdir $T/jdk-tmp; log "JDK 好了"
fi
export JAVA_HOME=$T/jdk; export PATH=$JAVA_HOME/bin:$PATH
if [ ! -d $T/sdk/cmdline-tools/latest ]; then
  log "下载安卓命令行工具"; curl -sSL -o clt.zip https://dl.google.com/android/repository/${CLT}-13114758_latest.zip || curl -sSL -o clt.zip https://dl.google.com/android/repository/${CLT}-11076708_latest.zip
  mkdir -p $T/sdk/cmdline-tools && unzip -q clt.zip -d $T/sdk/cmdline-tools && mv $T/sdk/cmdline-tools/cmdline-tools $T/sdk/cmdline-tools/latest; log "命令行工具好了"
fi
sm() { if [ $OS = win ]; then cmd //c "$(cygpath -w $T/sdk/cmdline-tools/latest/bin/sdkmanager.bat)" --sdk_root="$(cygpath -w $T/sdk)" "$@"; else $T/sdk/cmdline-tools/latest/bin/sdkmanager --sdk_root=$T/sdk "$@"; fi; }
log "接受许可（安卓 SDK 的许可条款，运行即表示你接受）"; yes | sm --licenses > /dev/null 2>&1 || true
log "装 platform-tools、platforms;android-35、build-tools;35.0.0、ndk、cmake"
sm "platform-tools" "platforms;android-35" "build-tools;35.0.0" "ndk;27.2.12479018" "cmake;3.22.1" 2>&1 | tail -3
log "下载 nodejs-mobile 24.22.1（安卓）"
[ -f nm.zip ] || gh release download v24.22.1-0 -R fogtape/nodejs-mobile -p 'nodejs-mobile-android-24.22.1-0.zip' -O nm.zip
mkdir -p $T/nodejs-mobile && unzip -oq nm.zip -d $T/nodejs-mobile
log "全部好了：$T"; ls $T/sdk $T/nodejs-mobile
