// 把 Node 跑在 App 进程里：Java 调 startNode(args)，这里转成 node::Start(argc, argv)。
// Node 的 stdout/stderr 接到 logcat（标签 shoal-node），方便在电脑上用 adb logcat 看。
#include <jni.h>
#include <string>
#include <vector>
#include <cstdlib>
#include <cstring>
#include <pthread.h>
#include <unistd.h>
#include <android/log.h>
#include "node.h"

static int pfd[2];
static void *pump(void *) {
    char buf[2048]; ssize_t n;
    while ((n = read(pfd[0], buf, sizeof buf - 1)) > 0) {
        if (buf[n - 1] == '\n') n--;
        buf[n] = 0;
        __android_log_write(ANDROID_LOG_INFO, "shoal-node", buf);
    }
    return nullptr;
}
static void redirect_stdio() {
    setvbuf(stdout, nullptr, _IOLBF, 0);
    setvbuf(stderr, nullptr, _IONBF, 0);
    pipe(pfd);
    dup2(pfd[1], 1);
    dup2(pfd[1], 2);
    pthread_t t;
    if (pthread_create(&t, nullptr, pump, nullptr) == 0) pthread_detach(t);
}

extern "C" JNIEXPORT void JNICALL
Java_chat_yusho_kernel_MainActivity_setEnv(JNIEnv *env, jclass, jstring k, jstring v) {
    const char *ks = env->GetStringUTFChars(k, nullptr), *vs = env->GetStringUTFChars(v, nullptr);
    setenv(ks, vs, 1);
    env->ReleaseStringUTFChars(k, ks); env->ReleaseStringUTFChars(v, vs);
}

extern "C" JNIEXPORT jint JNICALL
Java_chat_yusho_kernel_MainActivity_startNode(JNIEnv *env, jclass, jobjectArray arguments) {
    jsize argc = env->GetArrayLength(arguments);
    std::vector<std::string> args;
    size_t total = 0;
    for (int i = 0; i < argc; i++) {
        auto s = (jstring) env->GetObjectArrayElement(arguments, i);
        const char *c = env->GetStringUTFChars(s, nullptr);
        args.emplace_back(c); total += strlen(c) + 1;
        env->ReleaseStringUTFChars(s, c);
    }
    // Node 要求 argv 在一块连续内存里
    char *buf = (char *) calloc(total, 1);
    std::vector<char *> argv(argc);
    char *p = buf;
    for (int i = 0; i < argc; i++) { memcpy(p, args[i].c_str(), args[i].size()); argv[i] = p; p += args[i].size() + 1; }
    redirect_stdio();
    return node::Start(argc, argv.data());
}
