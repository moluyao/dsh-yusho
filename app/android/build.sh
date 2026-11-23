#!/bin/bash
# 打包“鱼Sho 内核测试”APK：bash build.sh   产物：spike/dsh-mobile/android/鱼Sho-内核测试.apk
set -e
here=$(cd "$(dirname "$0")" && pwd); P=$here/project; A=$P/app/src/main
T=${ANDROID_TOOLS:?先把 ANDROID_TOOLS 设成放 sdk、ndk、nodejs-mobile 的目录}
export JAVA_HOME=$T/jdk; export ANDROID_HOME=$T/sdk; export PATH=$JAVA_HOME/bin:$PATH
log() { echo "[$(date +%H:%M:%S)] $*"; }

log "1. Node 24 库和头文件"
ABIS=${ABIS:-arm64-v8a}
rm -rf $A/jniLibs; for a in ${ABIS//,/ }; do mkdir -p $A/jniLibs/$a; cp $T/nodejs-mobile/bin/$a/libnode.so $A/jniLibs/$a/; done
mkdir -p $A/cpp/include
rm -rf $A/cpp/include/node && cp -r $T/nodejs-mobile/include/node $A/cpp/include/node

log "2. 内核包：启动器 + 精简的 DSH（spike/dsh-mobile/app/stage）"
mkdir -p $A/assets
( cd $here/../app && node stage.mjs )
rm -f $A/assets/kernel.zip
python -c "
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
cp -u $here/../../../design/ip/sho-图标-256.webp $A/res/mipmap/ic_launcher.webp

log "4. Gradle"
G=$T/gradle-8.10.2
if [ ! -d $G ]; then curl -sSL -o $T/dl/gradle.zip https://services.gradle.org/distributions/gradle-8.10.2-bin.zip && unzip -q $T/dl/gradle.zip -d $T; fi
echo "sdk.dir=$(cygpath -m $ANDROID_HOME)" > $P/local.properties
OUT="$here/鱼Sho-内核测试${SUFFIX}.apk"
# 每次从头打包：Gradle 增量打包会复用旧 APK，替换大文件后留下空洞，包会白白大十几 MB
rm -rf $P/app/build/outputs/apk $P/app/build/intermediates/apk
cd $P && $G/bin/gradle --no-daemon -q assembleDebug -Pabis=$ABIS
cp $P/app/build/outputs/apk/debug/app-debug.apk "$OUT"
log "好了：$(du -h "$OUT" | cut -f1)  $OUT"
