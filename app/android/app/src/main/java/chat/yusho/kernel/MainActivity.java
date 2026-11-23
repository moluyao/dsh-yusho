package chat.yusho.kernel;

import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * 鱼Sho 手机内核测试：
 * 1. 第一次打开，把打包进来的内核（kernel.zip：启动器 + 精简的 DSH 包）解到 App 私有目录；
 * 2. 在 App 进程里起 Node 24（只能起一次），跑 launcher.mjs；
 * 3. 等本机 127.0.0.1:8765 能连上，用网页视图打开它的聊天页。
 */
public class MainActivity extends Activity {
    static { System.loadLibrary("c++_shared"); System.loadLibrary("node"); System.loadLibrary("shoalnode"); }
    static native void setEnv(String k, String v);
    static native int startNode(String[] args);

    private static final String TAG = "shoal";
    private static final int PORT = 8765;
    private static boolean nodeStarted = false, uiLoggedIn = false;
    static volatile boolean visible = false; // 在前台时后台服务不弹通知（页面上已经看得到）
    private static long t0;
    private WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // 小应用点喇叭后，界面要等内核拿到声音才播，那时已经不算“刚点过”
        web.setWebViewClient(new WebViewClient() {
            // 页面保存了模型设置后跳到 shoal://restart：DSH 只在启动时读模型设置，Node 在一个进程里又只能起一次，所以整个 App 重启
            @Override public boolean shouldOverrideUrlLoading(WebView v, android.webkit.WebResourceRequest r) {
                if ("shoal".equals(r.getUrl().getScheme())) { String host = r.getUrl().getHost(); if ("ready".equals(host)) hideSplash(); else if ("notif-settings".equals(host)) openNotifSettings(); else if ("share".equals(host)) handleShare(r.getUrl()); else if ("speak".equals(host)) speak(r.getUrl()); else restartApp(); return true; }
                return false;
            }
        });
        web.setWebChromeClient(new android.webkit.WebChromeClient() { // 允许页面弹出系统对话框（alert / confirm）
            // 页面里的“选文件”（比如导入酒馆角色卡）：网页视图默认什么也不做，要交给系统的文件选择器
            // 视频还没出画面时，网页视图默认画一个灰底播放图标（还会被拉伸）：换成透明的
            @Override public android.graphics.Bitmap getDefaultVideoPoster() { return android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888); }
            // 页面要用相机（扫电脑上连接器的二维码）：只放行相机，先要系统的相机权限，用户同意了再给页面
            @Override public void onPermissionRequest(android.webkit.PermissionRequest req) {
                ui.post(() -> {
                    if (!java.util.Arrays.asList(req.getResources()).contains(android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE)) { req.deny(); return; }
                    if (checkSelfPermission(android.Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED) req.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    else { pendingCam = req; requestPermissions(new String[]{android.Manifest.permission.CAMERA}, CAMERA_REQ); }
                });
            }
            @Override public boolean onShowFileChooser(WebView v, android.webkit.ValueCallback<android.net.Uri[]> cb, FileChooserParams params) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try { startActivityForResult(params.createIntent(), PICK_FILE); return true; }
                catch (Exception e) { fileCb = null; toast("打不开文件选择器：" + e.getMessage()); return false; }
            }
        });
        // 开屏：自己的一层盖在网页上面，直到我们的界面画出来（界面跳 shoal://ready）才淡出。
        // 这样看不到 DSH 网页外壳自己的加载转圈，内核启动、解包时的提示也写在这一层上。以后的开屏动画也放在这里
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.addView(web);
        splash = buildSplash();
        root.addView(splash);
        setContentView(root);
        // 安卓 13 起，发通知要用户同意（不同意也能用，只是在后台收不到提醒）
        if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
        status("Sho 酱正在醒来…");
        if (!nodeStarted) { nodeStarted = true; t0 = System.currentTimeMillis(); new Thread(this::prepareAndStart, "shoal-prepare").start(); }
        new Thread(this::waitForKernel, "shoal-wait").start();
        takeOpen(getIntent());
    }

    private android.view.View splash; private android.widget.TextView splashText; private boolean uiReady = false;
    private android.view.View buildSplash() {
        android.widget.LinearLayout l = new android.widget.LinearLayout(this);
        l.setOrientation(android.widget.LinearLayout.VERTICAL);
        l.setGravity(android.view.Gravity.CENTER);
        l.setBackground(new android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0xFFF3F6FF, 0xFFE3EAFF}));
        l.setClickable(true); // 盖着的时候点不到下面的网页
        android.widget.ImageView img = new android.widget.ImageView(this);
        img.setImageResource(R.drawable.splash_sho);
        int px = (int) (220 * getResources().getDisplayMetrics().density);
        l.addView(img, new android.widget.LinearLayout.LayoutParams(px, px));
        android.widget.TextView name = new android.widget.TextView(this);
        name.setText("鱼Sho"); name.setTextSize(26); name.setTextColor(0xFF141A33); name.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        name.setGravity(android.view.Gravity.CENTER);
        l.addView(name);
        splashText = new android.widget.TextView(this);
        splashText.setTextSize(14); splashText.setTextColor(0xFF5A6385); splashText.setGravity(android.view.Gravity.CENTER);
        int pad = (int) (32 * getResources().getDisplayMetrics().density);
        splashText.setPadding(pad, pad / 3, pad, 0);
        l.addView(splashText);
        // 轻轻上下浮动（尊重系统的“移除动画”设置）
        float scale = android.provider.Settings.Global.getFloat(getContentResolver(), android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f);
        if (scale > 0) { android.animation.ObjectAnimator a = android.animation.ObjectAnimator.ofFloat(img, "translationY", 0f, -10f * getResources().getDisplayMetrics().density); a.setDuration(1400); a.setRepeatMode(android.animation.ValueAnimator.REVERSE); a.setRepeatCount(android.animation.ValueAnimator.INFINITE); a.start(); }
        return l;
    }
    // 点通知进来：界面好了就让它跳到对应的页面（window.__yuOpen），还没好就等开屏揭开时再跳
    private String pendingOpen;
    private void takeOpen(android.content.Intent it) { if (it == null) return; String o = it.getStringExtra("open"); if (o == null) return; it.removeExtra("open"); pendingOpen = o; if (uiReady) flushOpen(); }
    private void flushOpen() {
        final String o = pendingOpen; if (o == null) return; pendingOpen = null;
        ui.post(() -> web.evaluateJavascript("window.__yuOpen&&window.__yuOpen(" + org.json.JSONObject.quote(o) + ")", null));
    }
    @Override protected void onNewIntent(android.content.Intent it) { super.onNewIntent(it); setIntent(it); takeOpen(it); }

    private void hideSplash() {
        if (uiReady) return; uiReady = true;
        flushOpen();
        ui.post(() -> splash.animate().alpha(0f).setDuration(220).withEndAction(() -> splash.setVisibility(android.view.View.GONE)).start());
    }
    private void showSplash(String text) {
        ui.post(() -> { uiReady = false; splashText.setText(text); splash.animate().cancel(); splash.setAlpha(1f); splash.setVisibility(android.view.View.VISIBLE); });
    }

    private void status(String text) {
        showSplash(text);
        String html = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><body style='font:16px system-ui;padding:40px 24px;color:#141A33;background:#EEF2FF'>"
                + "<h2 style='margin:0 0 8px'>鱼Sho · 手机内核测试</h2><p style='color:#5A6385'>" + text + "</p></body>";
        ui.post(() -> web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null));
    }

    private void prepareAndStart() {
        try {
            File kernel = new File(getFilesDir(), "kernel");
            File stamp = new File(kernel, ".version");
            String ver = String.valueOf(getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime);
            if (!stamp.exists() || !ver.equals(new String(java.nio.file.Files.readAllBytes(stamp.toPath()), StandardCharsets.UTF_8))) {
                File manifest = new File(kernel, ".manifest");
                status(manifest.exists() ? "刚更新完，马上就好…" : stamp.exists() ? "刚更新完，这次打开要多等十几秒…" : "第一次打开，正在准备，大约十几秒…");
                if (!manifest.exists()) {
                    // 第一次（或者从没有清单的旧版本升级）：整个解开。DSH 的家目录（会话记录、提醒、技能）在内核目录里，先挪开再放回
                    File home = new File(kernel, "dsh-home"), keep = new File(getFilesDir(), "dsh-home-keep");
                    deleteRecursive(keep);
                    boolean kept = home.exists() && home.renameTo(keep);
                    deleteRecursive(kernel);
                    syncKernel(kernel, manifest);
                    if (kept && !keep.renameTo(home)) Log.e(TAG, "放回 DSH 家目录失败");
                } else syncKernel(kernel, manifest); // 以后的更新：只换变了的文件（一般只有几个），几乎不用等
                try (FileOutputStream o = new FileOutputStream(stamp)) { o.write(ver.getBytes(StandardCharsets.UTF_8)); }
                Log.i(TAG, "解包用时 " + (System.currentTimeMillis() - t0) + "ms");
            }
            status("Sho 酱正在醒来…");
            File data = new File(getFilesDir(), "data"); data.mkdirs();
            setEnv("SHOAL_APP_DIR", data.getAbsolutePath());
            setEnv("DSH_ROOT", kernel.getAbsolutePath());
            setEnv("SHOAL_PORT", String.valueOf(PORT));
            setEnv("SHOAL_LOCAL_SECRET", SECRET);
            try { android.content.pm.PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0); setEnv("SHOAL_APP_VERSION", pi.versionName + "（" + new java.text.SimpleDateFormat("MM-dd HH:mm", java.util.Locale.ROOT).format(new java.util.Date(pi.lastUpdateTime)) + " 装的）"); } catch (Exception ignored) { }
            setEnv("HOME", getFilesDir().getAbsolutePath());
            setEnv("TMPDIR", getCacheDir().getAbsolutePath());
            setEnv("SHOAL_DEVICE", (android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL).trim()); // 连电脑时，电脑上显示“谁想连上”
            String launcher = new File(kernel, "launcher.mjs").getAbsolutePath();
            // node::Start 会一直占着这个线程；给大一点的栈
            new Thread(null, () -> {
                int code = startNode(new String[]{"node", "--expose-internals", launcher});   // DSH 要用 Node 的内部模块；手机上没有对应的原生插件
                Log.e(TAG, "Node 退出了：" + code);
                status("出了点问题，Sho 酱没能醒来。请关掉 App 再打开；还不行就告诉我们（代码 " + code + "）。");
            }, "shoal-node", 64L * 1024 * 1024).start();
        } catch (Exception e) {
            Log.e(TAG, "准备内核失败", e);
            status("准备时出了点问题，请关掉 App 再打开；还不行就告诉我们。（" + e.getClass().getSimpleName() + "）");
        }
    }

    /** 外壳调内核本机接口（8765）时带的密钥：每次进程启动随机生成，只在这个进程里；手机上别的 App 拿不到，调不了 */
    static final String SECRET = java.util.UUID.randomUUID().toString() + java.util.UUID.randomUUID().toString();
    static String localGet(String path, int readTimeout) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL("http://127.0.0.1:" + PORT + path).openConnection();
        c.setConnectTimeout(800); c.setReadTimeout(readTimeout);
        c.setRequestProperty("x-shoal-secret", SECRET);
        try (InputStream in = c.getInputStream()) {
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
            return new String(o.toByteArray(), StandardCharsets.UTF_8);
        } finally { c.disconnect(); }
    }

    /** 等内核起来，再拿界面地址（DSH 网页宿主，带一次性登录口令；网页视图登录后靠 cookie）打开 */
    private void waitForKernel() {
        for (int i = 0; i < 600; i++) {
            try {
                localGet("/api/status", 1000);
                String url = new org.json.JSONObject(localGet("/api/ui-url", 1000)).optString("url", "");
                if (!url.isEmpty() && !"null".equals(url)) {
                    Log.i(TAG, "内核就绪，从启动 App 算起 " + (System.currentTimeMillis() - t0) + "ms");
                    // 登录口令只能用一次：这个进程里第一次带口令登录，之后（界面重建，比如点通知回来）靠 cookie，不再带口令
                    final String open = uiLoggedIn ? url.replaceAll("\\?token=.*$", "") : url;
                    uiLoggedIn = true;
                    ui.post(() -> { web.loadUrl(open); ui.postDelayed(this::hideSplash, 15000); });
                    return;
                }
            } catch (Exception ignored) { }
            try { Thread.sleep(500); } catch (InterruptedException e) { return; }
        }
        status("等了很久还没准备好。请关掉 App 再打开；还不行就告诉我们。");
    }

    /**
     * 按清单同步内核：清单里记着每个文件的 CRC 和大小，和新包一样、文件也还在的就跳过，只写变了的、删掉新包里没有的。
     * 用 ZipFile 随机读（先把包从 assets 拷到缓存），跳过的文件连解压都不用
     */
    private void syncKernel(File dir, File manifest) throws Exception {
        long t = System.currentTimeMillis();
        java.util.Map<String, String> old = new java.util.HashMap<>(), now = new java.util.LinkedHashMap<>();
        if (manifest.exists()) for (String l : new String(java.nio.file.Files.readAllBytes(manifest.toPath()), StandardCharsets.UTF_8).split("\n")) { int i = l.indexOf('\t'); if (i > 0) old.put(l.substring(0, i), l.substring(i + 1)); }
        File zip = new File(getCacheDir(), "kernel.zip");
        try (InputStream in = getAssets().open("kernel.zip"); FileOutputStream o = new FileOutputStream(zip)) { byte[] b = new byte[1 << 16]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); }
        int wrote = 0, kept = 0, removed = 0;
        byte[] buf = new byte[1 << 16];
        dir.mkdirs();
        String root = dir.getCanonicalPath();
        try (java.util.zip.ZipFile zf = new java.util.zip.ZipFile(zip)) {
            java.util.Enumeration<? extends ZipEntry> es = zf.entries();
            while (es.hasMoreElements()) {
                ZipEntry e = es.nextElement(); if (e.isDirectory()) continue;
                File f = new File(dir, e.getName());
                if (!f.getCanonicalPath().startsWith(root + File.separator)) throw new SecurityException("zip 路径越界：" + e.getName());
                String key = Long.toHexString(e.getCrc()) + ":" + e.getSize();
                now.put(e.getName(), key);
                if (key.equals(old.get(e.getName())) && f.isFile() && f.length() == e.getSize()) { kept++; continue; }
                f.getParentFile().mkdirs();
                try (InputStream in = zf.getInputStream(e); FileOutputStream o = new FileOutputStream(f)) { int n; while ((n = in.read(buf)) > 0) o.write(buf, 0, n); }
                wrote++;
            }
        }
        for (String name : old.keySet()) if (!now.containsKey(name)) { if (new File(dir, name).delete()) removed++; }
        StringBuilder sb = new StringBuilder(); for (java.util.Map.Entry<String, String> x : now.entrySet()) sb.append(x.getKey()).append('\t').append(x.getValue()).append('\n');
        try (FileOutputStream o = new FileOutputStream(manifest)) { o.write(sb.toString().getBytes(StandardCharsets.UTF_8)); }
        zip.delete();
        Log.i(TAG, "同步内核：写了 " + wrote + " 个，没变 " + kept + " 个，删了 " + removed + " 个，用时 " + (System.currentTimeMillis() - t) + "ms");
    }

    private void unzip(String asset, File dir) throws Exception {
        byte[] buf = new byte[1 << 16];
        try (InputStream in = getAssets().open(asset); ZipInputStream z = new ZipInputStream(new BufferedInputStream(in, 1 << 16))) {
            ZipEntry e;
            while ((e = z.getNextEntry()) != null) {
                File f = new File(dir, e.getName());
                if (!f.getCanonicalPath().startsWith(dir.getCanonicalPath())) throw new SecurityException("zip 路径越界：" + e.getName());
                if (e.isDirectory()) { f.mkdirs(); continue; }
                f.getParentFile().mkdirs();
                try (FileOutputStream o = new FileOutputStream(f)) { int n; while ((n = z.read(buf)) > 0) o.write(buf, 0, n); }
            }
        }
    }

    private static void deleteRecursive(File f) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteRecursive(k);
        f.delete();
    }

    /** 文件类型：分享、另存时告诉系统 */
    static String mimeOf(String name) {
        String n = name == null ? "" : name.toLowerCase(java.util.Locale.ROOT);
        String ext = n.contains(".") ? n.substring(n.lastIndexOf('.') + 1) : "";
        String m = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        if (m != null) return m;
        return ext.equals("md") ? "text/markdown" : ext.isEmpty() ? "application/octet-stream" : "text/plain";
    }

    /** shoal://share?mode=share|save&p=<App 工作目录里的相对路径>：分享给别的 App，或存到手机的“下载/鱼Sho”。只认工作目录里的文件 */
    private void handleShare(android.net.Uri u) {
        String rel = u.getQueryParameter("p"), mode = u.getQueryParameter("mode");
        new Thread(() -> {
            try {
                File ws = new File(getFilesDir(), "data/workspace"), f = new File(ws, rel == null ? "" : rel);
                if (!f.getCanonicalPath().startsWith(ws.getCanonicalPath() + File.separator) || !f.isFile()) throw new Exception("没有这个文件");
                String mime = mimeOf(f.getName());
                if ("save".equals(mode)) {
                    // 安卓 10 起用系统的“下载”合集写入，不需要存储权限
                    if (android.os.Build.VERSION.SDK_INT < 29) throw new Exception("这部手机的系统太旧（要安卓 10 以上），先用“分享”");
                    android.content.ContentValues v = new android.content.ContentValues();
                    v.put(android.provider.MediaStore.Downloads.DISPLAY_NAME, f.getName());
                    v.put(android.provider.MediaStore.Downloads.MIME_TYPE, mime);
                    v.put(android.provider.MediaStore.Downloads.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/鱼Sho");
                    android.net.Uri out = getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (out == null) throw new Exception("系统没给写入位置");
                    try (InputStream in = new java.io.FileInputStream(f); java.io.OutputStream o = getContentResolver().openOutputStream(out)) { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); }
                    toast("已存到：下载/鱼Sho/" + f.getName());
                } else {
                    // 分享：先拷一份到 cache/share/（只这份对外），再交给系统的分享面板；别的 App 只拿到这一份的临时只读授权
                    File dir = new File(getCacheDir(), "share"); dir.mkdirs();
                    File[] old = dir.listFiles(); if (old != null) for (File x : old) x.delete();
                    File c = new File(dir, f.getName());
                    java.nio.file.Files.copy(f.toPath(), c.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                    android.content.Intent send = new android.content.Intent(android.content.Intent.ACTION_SEND).setType(mime)
                            .putExtra(android.content.Intent.EXTRA_STREAM, ShareProvider.uriFor(c)).addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    ui.post(() -> startActivity(android.content.Intent.createChooser(send, "分享 " + f.getName())));
                }
            } catch (Exception e) { Log.w(TAG, "分享 / 另存失败", e); toast("没成：" + e.getMessage()); }
        }, "shoal-share").start();
    }
    /** 打开系统里这个 App 的通知设置（设置页“通知”） */
    private void openNotifSettings() {
        try { startActivity(new android.content.Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName())); }
        catch (Exception e) { toast("打不开通知设置：" + e.getMessage()); }
    }
    private void toast(String s) { ui.post(() -> android.widget.Toast.makeText(this, s, android.widget.Toast.LENGTH_LONG).show()); }

    /** 交给单独进程里的 RestartActivity：它等这个进程结束，再重新打开 App（新进程里 Node 重新启动，读到新的模型设置） */
    private void restartApp() {
        status("设置好了，Sho 酱马上回来…");
        startActivity(new android.content.Intent(this, RestartActivity.class).putExtra("pid", android.os.Process.myPid()));
        ui.postDelayed(() -> { finishAffinity(); Runtime.getRuntime().exit(0); }, 200);
    }

    // 后台待命在 App 处在前台时开（打开、回到 App 都试一次；服务里会一直等到内核起来）
    @Override protected void onResume() { super.onResume(); visible = true; getSystemService(android.app.NotificationManager.class).cancelAll(); KernelService.start(this); }
    @Override protected void onPause() { visible = false; super.onPause(); }

    // 返回键交给界面：界面自己管页面栈（window.__yuBack 退一层返回 true）；界面说退无可退、或界面还没加载，就交给系统（回桌面）
    @Override public void onBackPressed() {
        web.evaluateJavascript("(function(){try{return !!(window.__yuBack&&window.__yuBack())}catch(e){return false}})()", (v) -> { if (!"true".equals(v)) moveTaskToBack(true); });
    }

    /** shoal://speak?lang=ja-JP&text=…：小应用要朗读（网页视图没有语音合成），用手机的系统语音引擎（小米是“系统语音引擎”）读出来 */
    private android.speech.tts.TextToSpeech tts; private boolean ttsReady = false; private String[] ttsPending;
    private void speak(android.net.Uri u) {
        String text = u.getQueryParameter("text"), lang = u.getQueryParameter("lang");
        if (text == null || text.trim().isEmpty()) return;
        if (tts == null) {
            ttsPending = new String[]{text, lang};
            tts = new android.speech.tts.TextToSpeech(this, (st) -> {
                ttsReady = st == android.speech.tts.TextToSpeech.SUCCESS;
                if (!ttsReady) { toast("这部手机没有可用的语音引擎（设置 → 无障碍 → 文字转语音 里看看）"); tts = null; return; }
                tts.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
                    @Override public void onStart(String id) { }
                    @Override public void onDone(String id) { }
                    @Override public void onError(String id) { toast("系统语音引擎没读出来（可能缺这种语言的语音包）"); }
                    @Override public void onError(String id, int code) { toast("系统语音引擎没读出来（错误 " + code + "，可能缺这种语言的语音包）"); }
                });
                if (ttsPending != null) { String[] p = ttsPending; ttsPending = null; say(p[0], p[1]); }
            });
        } else if (!ttsReady) ttsPending = new String[]{text, lang};
        else say(text, lang);
    }
    private void say(String text, String lang) {
        if (lang != null && !lang.isEmpty()) {
            int r = tts.setLanguage(java.util.Locale.forLanguageTag(lang));
            if (r == android.speech.tts.TextToSpeech.LANG_MISSING_DATA || r == android.speech.tts.TextToSpeech.LANG_NOT_SUPPORTED) { toast("系统语音引擎不支持这种语言（" + lang + "），可以在 设置 → 文字转语音 里装语音包"); return; }
        }
        tts.speak(text, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "yu-" + System.nanoTime());
    }
    private static final int PICK_FILE = 7, CAMERA_REQ = 8;
    private android.webkit.PermissionRequest pendingCam;
    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code == CAMERA_REQ && pendingCam != null) {
            if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) pendingCam.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else pendingCam.deny();
            pendingCam = null;
        }
    }
    private android.webkit.ValueCallback<android.net.Uri[]> fileCb;
    @Override protected void onActivityResult(int req, int code, android.content.Intent data) {
        if (req == PICK_FILE && fileCb != null) { fileCb.onReceiveValue(android.webkit.WebChromeClient.FileChooserParams.parseResult(code, data)); fileCb = null; return; }
        super.onActivityResult(req, code, data);
    }
    @Override protected void onDestroy() { if (tts != null) { tts.shutdown(); tts = null; } super.onDestroy(); }
}
