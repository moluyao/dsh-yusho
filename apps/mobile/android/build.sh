#!/bin/bash
# 打包鱼Sho 安卓内测版：bash build.sh   产物：spike/dsh-mobile/android/鱼Sho-<版本>-内测版.apk（版本取 build.gradle 的 versionName）
set -e
here=$(cd "$(dirname "$0")" && pwd); P=$here/project; A=$P/app/src/main
# 工具链目录：ANDROID_TOOLS 环境变量 > 维护者本机 > 仓库里的 .tools/android（setup-tools.sh 装到同一处）
T=${ANDROID_TOOLS:-$([ -d /d/A-Claude-1/android-tools ] && echo /d/A-Claude-1/android-tools || echo $here/../../../.tools/android)}
winpath() { command -v cygpath >/dev/null && cygpath -m "$1" || echo "$1"; }
export JAVA_HOME=$T/jdk; export ANDROID_HOME=$T/sdk; export PATH=$JAVA_HOME/bin:$PATH
log() { echo "[$(date +%H:%M:%S)] $*"; }

log "1. Node 24 库和头文件"
ABIS=${ABIS:-arm64-v8a}
rm -rf $A/jniLibs; for a in ${ABIS//,/ }; do mkdir -p $A/jniLibs/$a; cp $T/nodejs-mobile/bin/$a/libnode.so $A/jniLibs/$a/; cp "$here/tools/proot/$a/"*.so $A/jniLibs/$a/; done
# 打洞直连（node-datachannel）的原生库：安卓只允许从 App 的原生库目录加载 .so，所以放进 jniLibs（只有 arm64 有预编译包；模拟器 x86_64 没有，内核会自动退回只走局域网）
NDC=$here/../../dsh-pc/vendor/ndc/node-datachannel-android-arm64-0.33.7.tgz; [ -f $NDC ] || NDC=$here/../../../vendor/ndc/node-datachannel-android-arm64-0.33.7.tgz
STRIP=$(ls -d $T/sdk/ndk/27.2.12479018/toolchains/llvm/prebuilt/*/bin 2>/dev/null | head -1)/llvm-strip; [ -f $STRIP ] || STRIP=$STRIP.exe
if [[ ",$ABIS," == *",arm64-v8a,"* && -f $NDC ]]; then t=$(mktemp -d); tar -xzf $NDC -C $t; $STRIP --strip-unneeded -o $A/jniLibs/arm64-v8a/libnode_datachannel.so $t/package/node_datachannel.node; rm -rf $t; log "   打洞直连原生库已放进 jniLibs"; fi
mkdir -p $A/cpp/include
rm -rf $A/cpp/include/node && cp -r $T/nodejs-mobile/include/node $A/cpp/include/node

PY=$(for p in python3 python; do $p -c 1 >/dev/null 2>&1 && { echo $p; break; }; done); [ -n "$PY" ] || { echo "要 Python 3"; exit 1; }
log "2. 内核包：启动器 + 精简的 DSH（spike/dsh-mobile/app/stage）"
mkdir -p $A/assets
( cd $here/../app && node stage.mjs )
rm -f $A/assets/kernel.zip
$PY -c "
import zipfile, os, sys
src = sys.argv[1]; out = sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for root, dirs, files in os.walk(src):
        for f in files:
            if f in ('run-pc.mjs',): continue
            p = os.path.join(root, f); z.write(p, os.path.relpath(p, src).replace(os.sep, '/'))
print('kernel.zip', round(os.path.getsize(out) / 1048576, 1), 'MB')
" "$here/../app/stage" "$A/assets/kernel.zip"

log "3. 图标"
mkdir -p $A/res/mipmap
# 第三版图标（design/ip/图标-v3）：旧安卓用整张；安卓 8+ 用 res/mipmap-anydpi-v26/ic_launcher.xml 拼背景、前景、单色三层
cp $here/../../../design/ip/图标-v3/ic_launcher_legacy.webp $A/res/mipmap/ic_launcher.webp
mkdir -p $A/res/drawable-nodpi; for l in bg fg mono; do cp $here/../../../design/ip/图标-v3/ic_launcher_$l.png $A/res/drawable-nodpi/ic_launcher_$l.png; done

log "4. Gradle"
G=$T/gradle-8.10.2
if [ ! -d $G ]; then curl -sSL -o $T/dl/gradle.zip https://services.gradle.org/distributions/gradle-8.10.2-bin.zip && unzip -q $T/dl/gradle.zip -d $T; fi
echo "sdk.dir=$(winpath $ANDROID_HOME)" > $P/local.properties
VER=$(sed -n "s/.*versionName '\([0-9.]*\).*/\1/p" $P/app/build.gradle) # 版本号取 build.gradle 里的 versionName
# 版本只写号（0.0.3），内测 / 正式单独标：CHANNEL=beta（默认）或 release；写进安装包，设置 › 关于 里显示
CHANNEL=${CHANNEL:-beta}; mkdir -p $P/app/src/main/assets; printf '%s' "$CHANNEL" > $P/app/src/main/assets/channel.txt
CH_NAME=$([ "$CHANNEL" = release ] && echo 正式 || echo 内测)
OUT="$here/鱼Sho-${VER}-${CH_NAME}${SUFFIX}.apk"
# 每次从头打包：Gradle 增量打包会复用旧 APK，替换大文件后留下空洞，包会白白大十几 MB
rm -rf $P/app/build/outputs/apk $P/app/build/intermediates/apk
cd $P && $G/bin/gradle --no-daemon -q assembleDebug -Pabis=$ABIS
cp $P/app/build/outputs/apk/debug/app-debug.apk "$OUT"
log "好了：$(du -h "$OUT" | cut -f1)  $OUT"
