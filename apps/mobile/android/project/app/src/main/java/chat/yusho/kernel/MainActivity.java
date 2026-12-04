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
 * 鱼Sho（安卓）：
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
        installCrashLog();
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // 小应用点喇叭后，界面要等内核拿到声音才播，那时已经不算“刚点过”
        web.setWebViewClient(new WebViewClient() {
            // 页面保存了模型设置后跳到 shoal://restart：DSH 只在启动时读模型设置，Node 在一个进程里又只能起一次，所以整个 App 重启
            @Override public boolean shouldOverrideUrlLoading(WebView v, android.webkit.WebResourceRequest r) {
                if ("shoal".equals(r.getUrl().getScheme())) { String host = r.getUrl().getHost(); if ("ready".equals(host)) hideSplash(); else if ("bars".equals(host)) webBars(r.getUrl()); else if ("notif-settings".equals(host)) openNotifSettings(); else if ("bg-status".equals(host)) bgStatus(); else if ("standby-settings".equals(host)) openStandbySettings(); else if ("battery-settings".equals(host)) openBatterySettings(); else if ("autostart-settings".equals(host)) openAutostart(); else if ("open-url".equals(host)) openUrl(r.getUrl().getQueryParameter("u")); else if ("install-update".equals(host)) installUpdate(r.getUrl().getQueryParameter("u"), r.getUrl().getQueryParameter("sha")); else if ("share".equals(host)) handleShare(r.getUrl()); else if ("speak".equals(host)) speak(r.getUrl()); else if ("speak-stop".equals(host)) { if (tts != null) tts.stop(); if (localTts != null) localTts.stop(); stopAudio(); } else if ("play-audio".equals(host)) playAudio(r.getUrl().getQueryParameter("p")); else if ("stop-audio".equals(host)) stopAudio(); else if ("app-settings".equals(host)) openAppSettings(r.getUrl().getQueryParameter("pkg")); else if ("save-image".equals(host)) saveImage(r.getUrl()); else if (host != null && host.startsWith("stt-")) stt(host, r.getUrl()); else restartApp(); return true; }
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
                    // 实时语音通话要麦克风：先要系统的录音权限，用户同意了再给页面（只放行麦克风，不连带别的）
                    if (java.util.Arrays.asList(req.getResources()).contains(android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                        if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED) req.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                        else { pendingMic = req; requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, WEBMIC_REQ); }
                        return;
                    }
                    if (!java.util.Arrays.asList(req.getResources()).contains(android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE)) { req.deny(); return; }
                    if (checkSelfPermission(android.Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED) req.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    else { pendingCam = req; requestPermissions(new String[]{android.Manifest.permission.CAMERA}, CAMERA_REQ); }
                });
            }
            @Override public boolean onShowFileChooser(WebView v, android.webkit.ValueCallback<android.net.Uri[]> cb, FileChooserParams params) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try {
                    boolean multi = params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE, img = true;
                    String[] acc = params.getAcceptTypes(); boolean vid = false; if (acc == null || acc.length == 0) img = false; else for (String a : acc) { if (a != null && a.startsWith("video/")) { vid = true; continue; } if (a == null || !a.startsWith("image/")) { img = false; break; } } // 只要照片、视频：用系统相册选择器
                    android.content.Intent it;
                    if (img && android.os.Build.VERSION.SDK_INT >= 33) { it = new android.content.Intent("android.provider.action.PICK_IMAGES"); if (multi) it.putExtra("android.provider.extra.PICK_IMAGES_MAX", 9); boolean gifOnly = acc.length == 1 && "image/gif".equals(acc[0]); if (gifOnly) it.setType("image/gif"); else if (!vid) it.setType("image/*"); }
                    else if (img) { it = new android.content.Intent(android.content.Intent.ACTION_GET_CONTENT); it.addCategory(android.content.Intent.CATEGORY_OPENABLE); it.setType("*/*"); it.putExtra(android.content.Intent.EXTRA_MIME_TYPES, acc); if (multi) it.putExtra(android.content.Intent.EXTRA_ALLOW_MULTIPLE, true); } // 安卓 13 以前没有系统相册选择器：照片、视频一起挑（createIntent 只认第一种类型）
                    else { it = params.createIntent(); if (multi) it.putExtra(android.content.Intent.EXTRA_ALLOW_MULTIPLE, true); }
                    startActivityForResult(it, PICK_FILE); return true;
                }
                catch (Exception e) { fileCb = null; toast("打不开文件选择器：" + e.getMessage()); return false; }
            }
        });
        // 开屏：自己的一层盖在网页上面，直到我们的界面画出来（界面跳 shoal://ready）才淡出。
        // 这样看不到 DSH 网页外壳自己的加载转圈，内核启动、解包时的提示也写在这一层上。以后的开屏动画也放在这里
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.addView(web); web.setVisibility(android.view.View.INVISIBLE); // 开屏时网页整个藏起来：有的系统上网页视图会透到开屏上面
        splash = buildSplash();
        root.addView(splash);
        setContentView(root); rootView = root; barsDark(true);
        // 高刷新率：很多手机默认只给普通 App 60 帧。这里向系统要屏幕支持的最高刷新率（同分辨率里最高的，比如 120Hz），网页视图跟着画；省电模式下系统会自己降
        if (android.os.Build.VERSION.SDK_INT >= 30) try {
            android.view.Display disp = getDisplay(); android.view.Display.Mode cur = disp.getMode(), best = cur;
            for (android.view.Display.Mode m : disp.getSupportedModes()) if (m.getPhysicalWidth() == cur.getPhysicalWidth() && m.getPhysicalHeight() == cur.getPhysicalHeight() && m.getRefreshRate() > best.getRefreshRate()) best = m;
            android.view.WindowManager.LayoutParams lp = getWindow().getAttributes(); lp.preferredDisplayModeId = best.getModeId(); getWindow().setAttributes(lp);
            Log.i(TAG, "刷新率：" + cur.getRefreshRate() + " → " + best.getRefreshRate());
        } catch (Exception e) { Log.w(TAG, "设不了刷新率", e); }
        // 输入法挡住输入框：安卓 15（targetSdk 35）强制全屏铺满，系统不再替我们把页面缩短，旧手机上的 adjustResize 在新手机上不起作用。
        // 自己按系统栏和输入法的高度留边：输入法弹出时底边让出它的高度，网页可视区变矮，输入框就落在输入法上面。旧系统仍走 adjustResize
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            // 状态栏、导航栏那一条用页面同色的浅蓝，图标改成深色（默认白字在浅底上几乎看不见）
            root.setOnApplyWindowInsetsListener((v, ins) -> {
                android.graphics.Insets bars = ins.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
                android.graphics.Insets ime = ins.getInsets(android.view.WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
                return android.view.WindowInsets.CONSUMED;
            });
        }
        // 安卓 13 起，发通知要用户同意（不同意也能用，只是在后台收不到提醒）
        if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
        status("Sho 酱正在醒来…");
        if (!nodeStarted) { nodeStarted = true; t0 = System.currentTimeMillis(); new Thread(this::prepareAndStart, "shoal-prepare").start(); }
        new Thread(this::waitForKernel, "shoal-wait").start();
        takeOpen(getIntent());
    }

    private android.view.View splash; private android.widget.TextView splashText; private boolean uiReady = false;
    // ── 开屏（原生画，一打开就有，不等网页）——和官网一样的“深海”：深蓝底，上方几道从水面照下来的光慢慢晃，
    //    Sho 从下面浮上来（淡入 + 上移），身后一团柔光，几颗气泡往上飘；白色大字“鱼Sho”和一句话依次浮现；
    //    界面好了以后整层淡出，状态栏跟着从深色换回浅色。手机关了动画时全部静止
    static final class DeepSea extends android.view.View {
        private final android.graphics.Paint p = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
        private final float[][] bubbles = new float[9][];
        private final boolean motion; private final long t0 = System.nanoTime(); private float cy = 0.4f;
        DeepSea(android.content.Context c, boolean motion) {
            super(c); this.motion = motion; java.util.Random rnd = new java.util.Random(11);
            for (int i = 0; i < bubbles.length; i++) bubbles[i] = new float[]{ 0.08f + rnd.nextFloat() * 0.84f, 2.5f + rnd.nextFloat() * 4.5f, 0.03f + rnd.nextFloat() * 0.035f, rnd.nextFloat() };
        }
        void setCenterY(float f) { cy = f; }
        @Override protected void onDraw(android.graphics.Canvas c) {
            float w = getWidth(), h = getHeight(), d = getResources().getDisplayMetrics().density, t = motion ? (System.nanoTime() - t0) / 1e9f : 2f;
            // 底：上浅下深的海
            p.setShader(new android.graphics.LinearGradient(0, 0, 0, h, new int[]{ 0xFF1C3C9E, 0xFF0B1D5C, 0xFF050B24 }, new float[]{ 0f, 0.45f, 1f }, android.graphics.Shader.TileMode.CLAMP));
            c.drawRect(0, 0, w, h, p);
            // 从水面斜照下来的几道光，慢慢左右晃
            for (int k = 0; k < 4; k++) {
                float sway = (float) Math.sin(t * 0.35f + k * 1.7f) * 0.06f * w, x0 = w * (0.12f + k * 0.26f) + sway, bw = w * (0.10f + 0.04f * (k % 2));
                int a = (int) (26 + 14 * Math.sin(t * 0.6f + k));
                p.setShader(new android.graphics.LinearGradient(0, 0, 0, h * 0.75f, android.graphics.Color.argb(a, 170, 215, 255), 0x00AAD7FF, android.graphics.Shader.TileMode.CLAMP));
                android.graphics.Path ray = new android.graphics.Path();
                ray.moveTo(x0, 0); ray.lineTo(x0 + bw, 0); ray.lineTo(x0 + bw * 2.6f + w * 0.12f, h * 0.75f); ray.lineTo(x0 + w * 0.12f, h * 0.75f); ray.close();
                c.drawPath(ray, p);
            }
            // Sho 身后一团柔光，轻轻呼吸
            float gx = w / 2, gy = h * cy, gr = w * (0.46f + 0.02f * (float) Math.sin(t * 1.2f));
            p.setShader(new android.graphics.RadialGradient(gx, gy, gr, new int[]{ 0x6658C8FF, 0x223D64FF, 0x003D64FF }, new float[]{ 0f, 0.55f, 1f }, android.graphics.Shader.TileMode.CLAMP));
            c.drawCircle(gx, gy, gr, p);
            p.setShader(null);
            // 气泡：小、淡、带一点高光
            for (float[] b : bubbles) {
                float prog = motion ? ((b[3] + t * b[2]) % 1f) : b[3];
                float bx = b[0] * w + (float) Math.sin((t + b[3] * 9) * 1.3f) * 6 * d, by = h * (1.02f - prog * 1.05f), r = b[1] * d;
                int a = (int) (150 * Math.sin(Math.PI * prog));
                p.setStyle(android.graphics.Paint.Style.STROKE); p.setStrokeWidth(1.2f * d); p.setColor(android.graphics.Color.argb(a / 2, 190, 225, 255)); c.drawCircle(bx, by, r, p);
                p.setStyle(android.graphics.Paint.Style.FILL); p.setColor(android.graphics.Color.argb(a, 255, 255, 255)); c.drawCircle(bx - r * 0.35f, by - r * 0.35f, r * 0.25f, p);
            }
            if (motion && isShown()) postInvalidateOnAnimation();
        }
    }
    /** 状态栏、导航栏图标：开屏是深海（白图标），进了 App 是浅色（深图标） */
    // 网页告诉我们状态栏、导航栏该是什么颜色（跟页面顶上、底下的颜色一样，就看不出接缝）：shoal://bars?c=状态栏色&n=导航栏色&d=1（深色底，用白图标）&nd=1
    private int[] webBar = null; // { 状态栏色, 导航栏色, 状态栏深?, 导航栏深? }
    private void webBars(android.net.Uri u) {
        try {
            int c = android.graphics.Color.parseColor(u.getQueryParameter("c")), n = android.graphics.Color.parseColor(u.getQueryParameter("n") != null ? u.getQueryParameter("n") : u.getQueryParameter("c"));
            webBar = new int[]{ c, n, "1".equals(u.getQueryParameter("d")) ? 1 : 0, "1".equals(u.getQueryParameter("nd")) ? 1 : 0 };
            if (uiReady) applyWebBars();
            screenRadius();
        } catch (Exception ignored) {}
    }
    // 屏幕圆角（安卓 12+ 系统给的数）告诉网页：底栏、浮层的圆角和屏幕圆角同心（--screen-r，单位 px = dp）
    private void screenRadius() {
        try {
            if (android.os.Build.VERSION.SDK_INT < 31 || web == null) return;
            android.view.WindowInsets wi = getWindow().getDecorView().getRootWindowInsets(); if (wi == null) return;
            android.view.RoundedCorner rc = wi.getRoundedCorner(android.view.RoundedCorner.POSITION_BOTTOM_LEFT); if (rc == null || rc.getRadius() <= 0) return;
            int dp = Math.round(rc.getRadius() / getResources().getDisplayMetrics().density);
            web.evaluateJavascript("document.documentElement.style.setProperty('--screen-r','" + dp + "px')", null);
        } catch (Throwable ignored) {}
    }
    private void applyWebBars() {
        if (webBar == null) return;
        try {
            if (android.os.Build.VERSION.SDK_INT < 35) { getWindow().setStatusBarColor(webBar[0]); getWindow().setNavigationBarColor(webBar[1]); }
            else if (rootView != null) { final int top = webBar[0], bot = webBar[1]; rootView.setBackground(new android.graphics.drawable.Drawable() { // 安卓 15 起两条系统栏是透明的，底色就是根视图：上半截是状态栏色，下半截是导航栏色
                final android.graphics.Paint pt = new android.graphics.Paint();
                @Override public void draw(android.graphics.Canvas cv) { android.graphics.Rect r = getBounds(); pt.setColor(top); cv.drawRect(r.left, r.top, r.right, r.centerY(), pt); pt.setColor(bot); cv.drawRect(r.left, r.centerY(), r.right, r.bottom, pt); }
                @Override public void setAlpha(int al) {} @Override public void setColorFilter(android.graphics.ColorFilter cf) {} @Override public int getOpacity() { return android.graphics.PixelFormat.OPAQUE; } }); }
            int sb = android.os.Build.VERSION.SDK_INT >= 30 ? android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS : 0, nb = android.os.Build.VERSION.SDK_INT >= 30 ? android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS : 0;
            if (android.os.Build.VERSION.SDK_INT >= 30) { android.view.WindowInsetsController wic = getWindow().getInsetsController(); if (wic != null) wic.setSystemBarsAppearance((webBar[2] == 1 ? 0 : sb) | (webBar[3] == 1 ? 0 : nb), sb | nb); }
            else { android.view.View dv = getWindow().getDecorView(); int fl = dv.getSystemUiVisibility(); fl = webBar[2] == 1 ? (fl & ~android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR) : (fl | android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR); dv.setSystemUiVisibility(fl); }
        } catch (Exception ignored) {}
    }
    private void barsDark(boolean dark) {
        if (!dark && webBar != null) { applyWebBars(); return; } // 进了 App：用网页给的颜色
        try {
            int sea = dark ? 0xFF1C3C9E : 0xFFF4F7FF, nav = dark ? 0xFF050B24 : 0xFFD3DFFF;
            if (android.os.Build.VERSION.SDK_INT < 35) { getWindow().setStatusBarColor(sea); getWindow().setNavigationBarColor(nav); }
            android.view.View dv = getWindow().getDecorView();
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.view.WindowInsetsController wic = getWindow().getInsetsController(); int both = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                if (wic != null) wic.setSystemBarsAppearance(dark ? 0 : both, both);
            } else {
                int f = dv.getSystemUiVisibility(); f = dark ? (f & ~android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR) : (f | android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR); dv.setSystemUiVisibility(f);
            }
            if (rootView != null && android.os.Build.VERSION.SDK_INT >= 35) rootView.setBackgroundColor(dark ? 0xFF0B1D5C : 0xFFE9EEFF);
        } catch (Exception ignored) {}
    }
    private android.view.View rootView;
    private android.view.View buildSplash() {
        float d = getResources().getDisplayMetrics().density;
        boolean motion = android.provider.Settings.Global.getFloat(getContentResolver(), android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0;
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.setClickable(true); // 盖着的时候点不到下面的网页
        DeepSea sea = new DeepSea(this, motion);
        root.addView(sea, new android.widget.FrameLayout.LayoutParams(-1, -1));
        android.widget.LinearLayout l = new android.widget.LinearLayout(this);
        l.setOrientation(android.widget.LinearLayout.VERTICAL);
        l.setGravity(android.view.Gravity.CENTER_HORIZONTAL);
        root.addView(l, new android.widget.FrameLayout.LayoutParams(-1, -2, android.view.Gravity.CENTER));
        android.widget.ImageView img = new android.widget.ImageView(this);
        img.setImageResource(R.drawable.splash_sho);
        int px = (int) (250 * d);
        l.addView(img, new android.widget.LinearLayout.LayoutParams(px, px));
        android.widget.TextView name = new android.widget.TextView(this);
        name.setText("鱼Sho"); name.setTextSize(36); name.setTextColor(0xFFFFFFFF);
        name.setTypeface(android.graphics.Typeface.create("sans-serif-black", android.graphics.Typeface.BOLD)); name.setLetterSpacing(0.01f); name.setGravity(android.view.Gravity.CENTER);
        name.setShadowLayer(18 * d, 0, 0, 0x6658C8FF);
        l.addView(name);
        android.widget.TextView tag = new android.widget.TextView(this);
        tag.setText("你、你的 Agent、你的人，在同一个对话里"); tag.setTextSize(14.5f); tag.setTextColor(0xFFB6C6F2); tag.setGravity(android.view.Gravity.CENTER);
        tag.setPadding(0, (int) (8 * d), 0, 0);
        l.addView(tag);
        splashText = new android.widget.TextView(this);
        splashText.setTextSize(13f); splashText.setTextColor(0xFFA9BAE8); splashText.setGravity(android.view.Gravity.CENTER);
        int pad = (int) (32 * d);
        splashText.setPadding(pad, (int) (36 * d), pad, 0);
        l.addView(splashText);
        l.addOnLayoutChangeListener((v, a, b, c2, e, f, g, hh, i) -> { if (root.getHeight() > 0) sea.setCenterY((l.getTop() + img.getTop() + img.getHeight() * 0.45f) / root.getHeight()); });
        if (motion) {
            img.setAlpha(0f); img.setTranslationY(48 * d); img.setScaleX(0.94f); img.setScaleY(0.94f);
            img.animate().alpha(1f).translationY(0f).scaleX(1f).scaleY(1f).setStartDelay(60).setDuration(900).setInterpolator(new android.view.animation.DecelerateInterpolator(2.2f)).withEndAction(() -> {
                android.animation.ObjectAnimator bob = android.animation.ObjectAnimator.ofFloat(img, "translationY", 0f, -8f * d);
                bob.setDuration(2200); bob.setRepeatMode(android.animation.ValueAnimator.REVERSE); bob.setRepeatCount(android.animation.ValueAnimator.INFINITE);
                bob.setInterpolator(new android.view.animation.AccelerateDecelerateInterpolator()); bob.start();
            }).start();
            for (android.view.View v : new android.view.View[]{ name, tag, splashText }) { v.setAlpha(0f); v.setTranslationY(16 * d); }
            name.animate().alpha(1f).translationY(0f).setStartDelay(420).setDuration(620).setInterpolator(new android.view.animation.DecelerateInterpolator(2f)).start();
            tag.animate().alpha(1f).translationY(0f).setStartDelay(600).setDuration(620).setInterpolator(new android.view.animation.DecelerateInterpolator(2f)).start();
            splashText.animate().alpha(1f).translationY(0f).setStartDelay(800).setDuration(500).start();
        }
        return root;
    }
    // 点通知进来：界面好了就让它跳到对应的页面（window.__yuOpen），还没好就等开屏揭开时再跳
    private String pendingOpen;
    private void takeOpen(android.content.Intent it) { if (it == null) return; int nid = it.getIntExtra("nid", -1); if (nid >= 0) { try { getSystemService(android.app.NotificationManager.class).cancel(nid); } catch (Exception ignore) {} it.removeExtra("nid"); } String o = it.getStringExtra("open");
        android.net.Uri d = it.getData(); // yusho://add?n=号码（官网落地页拉起）：只认数字，转成网页认得的 { to: 'addfriend', number }
        if (o == null && d != null && "yusho".equals(d.getScheme()) && "add".equals(d.getHost())) { String n = d.getQueryParameter("n"); if (n != null && n.matches("\\d{4,10}")) o = "{\"to\":\"addfriend\",\"number\":\"" + n + "\"}"; it.setData(null); }
        // yusho://group?g=群号&o=群主公钥（官网群名片拉起）：只认十六进制
        if (o == null && d != null && "yusho".equals(d.getScheme()) && "group".equals(d.getHost())) { String g = d.getQueryParameter("g"), ow = d.getQueryParameter("o"); if (g != null && ow != null && g.matches("[0-9a-f]{16,32}") && ow.matches("[0-9a-f]{64}")) o = "{\"to\":\"groupjoin\",\"gid\":\"" + g + "\",\"owner\":\"" + ow + "\"}"; it.setData(null); }
        if (o == null) return; it.removeExtra("open"); pendingOpen = o; if (uiReady) flushOpen(); }
    private void flushOpen() {
        final String o = pendingOpen; if (o == null) return; pendingOpen = null;
        ui.post(() -> web.evaluateJavascript("window.__yuOpen&&window.__yuOpen(" + org.json.JSONObject.quote(o) + ")", null));
    }
    @Override protected void onNewIntent(android.content.Intent it) { super.onNewIntent(it); setIntent(it); takeOpen(it); }

    /** 消息、回答里的链接：只认 http / https，交给系统浏览器打开（不在 App 里跳走） */
    private void openUrl(String u) {
        if (u == null || !(u.startsWith("http://") || u.startsWith("https://"))) return;
        try { startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(u)).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception e) { toast("没有能打开链接的浏览器"); }
    }
    private void hideSplash() {
        if (uiReady) return; uiReady = true;
        flushOpen();
        ui.post(() -> { barsDark(false); web.setVisibility(android.view.View.VISIBLE); splash.animate().alpha(0f).setDuration(380).setInterpolator(new android.view.animation.AccelerateInterpolator(1.2f)).withEndAction(() -> splash.setVisibility(android.view.View.GONE)).start(); });
    }
    private void showSplash(String text) {
        ui.post(() -> { uiReady = false; barsDark(true); splashText.setText(text); splash.animate().cancel(); splash.setAlpha(1f); splash.setVisibility(android.view.View.VISIBLE); web.setVisibility(android.view.View.INVISIBLE); });
    }

    private void status(String text) {
        showSplash(text);
        String html = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><body style='font:16px system-ui;padding:40px 24px;color:#141A33;background:#EEF2FF'>"
                + "<h2 style='margin:0 0 8px'>鱼Sho</h2><p style='color:#5A6385'>" + text + "</p></body>";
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
            try { android.content.pm.PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0); setEnv("SHOAL_APP_VERSION", pi.versionName); String ch = "beta"; try (java.io.InputStream in = getAssets().open("channel.txt")) { byte[] b = new byte[16]; int n = in.read(b); if (n > 0) ch = new String(b, 0, n, StandardCharsets.UTF_8).trim(); } catch (Exception ignored) {} setEnv("SHOAL_APP_CHANNEL", ch); } catch (Exception ignored) { }
            setEnv("HOME", getFilesDir().getAbsolutePath());
            setEnv("TMPDIR", getCacheDir().getAbsolutePath());
            setEnv("SHOAL_NATIVE_DIR", getApplicationInfo().nativeLibraryDir);
            setEnv("SHOAL_ANDROID", android.os.Build.VERSION.RELEASE + "（API " + android.os.Build.VERSION.SDK_INT + "）");
            try { if (android.os.Build.VERSION.SDK_INT >= 26) { android.content.pm.PackageInfo wv = WebView.getCurrentWebViewPackage(); if (wv != null) setEnv("SHOAL_WEBVIEW", wv.packageName + " " + wv.versionName); } } catch (Exception ignored) { } // 内置 Linux：proot 当作库文件装在这里（安卓 10 起只有这里的文件能执行）
            setEnv("SHOAL_DEVICE", (android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL).trim()); // 连电脑时，电脑上显示“谁想连上”
            String launcher = new File(kernel, "launcher.mjs").getAbsolutePath();
            // node::Start 会一直占着这个线程；给大一点的栈
            new Thread(null, () -> {
                int code = startNode(new String[]{"node", "--expose-internals", launcher});   // DSH 要用 Node 的内部模块；手机上没有对应的原生插件
                Log.e(TAG, "Node 退出了：" + code); writeCrash("内核（Node）退出了，退出码 " + code, null);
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
                    if ("open".equals(mode)) { // 用手机上别的 App 打开（PPT、PDF 这类鱼Sho 里只能看个大概的）
                        android.content.Intent view = new android.content.Intent(android.content.Intent.ACTION_VIEW).setDataAndType(ShareProvider.uriFor(c), mime).addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        ui.post(() -> { try { startActivity(android.content.Intent.createChooser(view, "用哪个 App 打开 " + f.getName())); } catch (Exception e) { toast("手机上没有能打开它的 App"); } });
                        return;
                    }
                    android.content.Intent send = new android.content.Intent(android.content.Intent.ACTION_SEND).setType(mime)
                            .putExtra(android.content.Intent.EXTRA_STREAM, ShareProvider.uriFor(c)).addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    ui.post(() -> startActivity(android.content.Intent.createChooser(send, "分享 " + f.getName())));
                }
            } catch (Exception e) { Log.w(TAG, "分享 / 另存失败", e); toast("没成：" + e.getMessage()); }
        }, "shoal-share").start();
    }
    /** 打开系统里这个 App 的通知设置（设置页“通知”） */
    // 打开某个应用的“应用信息”页（权限在里面）。pkg 为空 = 鱼Sho 自己；语音识别服务缺麦克风权限时是那个服务的包名
    /** App 内更新：只认我们自己服务器上的安装包；下载到缓存，核对 SHA-256，再交给系统安装器（用户点“安装”）。
     *  进度通过 window.__yuUpdate({ type: 'progress' | 'done' | 'error' | 'need-permission', pct, msg }) 告诉界面 */
    private volatile boolean updating = false;
    private void updateEvent(String type, int pct, String msg) {
        final String js = "window.__yuUpdate&&window.__yuUpdate(" + new org.json.JSONObject(java.util.Map.of("type", type, "pct", pct, "msg", msg == null ? "" : msg)) + ")";
        ui.post(() -> web.evaluateJavascript(js, null));
    }
    private static String sha256Of(java.io.File f) {
        try (InputStream in = new java.io.FileInputStream(f)) { java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256"); byte[] buf = new byte[65536]; int n; while ((n = in.read(buf)) > 0) md.update(buf, 0, n); StringBuilder hex = new StringBuilder(); for (byte x : md.digest()) hex.append(String.format("%02x", x)); return hex.toString(); } catch (Exception e) { return ""; }
    }
    private void launchInstaller(java.io.File out) {
        if (android.os.Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            updateEvent("need-permission", 100, "要先允许鱼Sho 安装应用：打开后把开关打开，回来再点一次“安装”");
            try { startActivity(new android.content.Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, android.net.Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) {}
            return;
        }
        try { startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW).setDataAndType(ShareProvider.uriFor(out), "application/vnd.android.package-archive").addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION | android.content.Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (Exception e) { updateEvent("error", 0, "打不开系统安装器：" + e.getMessage()); }
    }
    private void installUpdate(String url, String sha) {
        if (url == null || sha == null || !sha.matches("[0-9a-f]{64}")) { updateEvent("error", 0, "更新信息不完整"); return; }
        android.net.Uri u = android.net.Uri.parse(url);
        if (!"https".equals(u.getScheme()) || !("yusho.chat".equals(u.getHost()) || "files.yusho.chat".equals(u.getHost()))) { updateEvent("error", 0, "只从鱼Sho 自己的服务器下载"); return; }
        if (updating) return; updating = true;
        new Thread(() -> {
            java.io.File dir = new java.io.File(getCacheDir(), "share"); dir.mkdirs();
            java.io.File out = new java.io.File(dir, "yusho-update.apk");
            try {
                // 已经下好、校验也对（比如刚才去打开了“允许安装”回来再点）：直接装，不再下一遍
                if (out.isFile() && sha.equals(sha256Of(out))) { updateEvent("done", 100, null); ui.post(() -> launchInstaller(out)); return; }
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000); c.setReadTimeout(30000);
                long total = c.getContentLengthLong(), got = 0; int last = -1;
                java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
                try (InputStream in = c.getInputStream(); java.io.FileOutputStream fo = new java.io.FileOutputStream(out)) {
                    byte[] buf = new byte[65536]; int n;
                    while ((n = in.read(buf)) > 0) { fo.write(buf, 0, n); md.update(buf, 0, n); got += n; int pct = total > 0 ? (int) (got * 100 / total) : 0; if (pct != last && pct % 2 == 0) { last = pct; updateEvent("progress", pct, null); } }
                } finally { c.disconnect(); }
                StringBuilder hex = new StringBuilder(); for (byte x : md.digest()) hex.append(String.format("%02x", x));
                if (!hex.toString().equals(sha)) { out.delete(); updateEvent("error", 0, "安装包校验不对，没装。可能下载不完整，再试一次"); return; }
                updateEvent("done", 100, null);
                ui.post(() -> launchInstaller(out));
            } catch (Exception e) { out.delete(); updateEvent("error", 0, "下载没成：" + e.getMessage()); }
            finally { updating = false; }
        }, "yusho-update").start();
    }
    private void openAppSettings(String pkg) {
        String p = pkg != null && pkg.matches("[A-Za-z0-9_.]{3,120}") ? pkg : getPackageName();
        try { startActivity(new android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + p)).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (Exception e) { toast("打不开设置：" + e.getMessage()); }
    }
    // 存图到相册（图片 › 鱼Sho）。p 是 文件 里的相对路径。安卓 10 起不用存储权限；更老的手机改成分享，让用户自己存
    private void saveImage(android.net.Uri u) {
        String rel = u.getQueryParameter("p"), name = u.getQueryParameter("name");
        new Thread(() -> {
            try {
                File ws = new File(getFilesDir(), "data/workspace"), f = new File(ws, rel == null ? "" : rel);
                if (!f.getCanonicalPath().startsWith(ws.getCanonicalPath() + File.separator) || !f.isFile()) throw new Exception("没有这个文件");
                if (android.os.Build.VERSION.SDK_INT < 29) { ui.post(() -> handleShare(android.net.Uri.parse("shoal://share?mode=send&p=" + android.net.Uri.encode(rel)))); return; }
                String fn = name != null && name.matches("[^/\\\\:*?\"<>|]{1,80}") ? name : f.getName();
                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, fn);
                v.put(android.provider.MediaStore.Images.Media.MIME_TYPE, mimeOf(fn));
                v.put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, android.os.Environment.DIRECTORY_PICTURES + "/鱼Sho");
                v.put(android.provider.MediaStore.Images.Media.IS_PENDING, 1);
                android.content.ContentResolver cr = getContentResolver();
                android.net.Uri out = cr.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (out == null) throw new Exception("相册不让写");
                try (java.io.OutputStream os = cr.openOutputStream(out); java.io.InputStream is = new java.io.FileInputStream(f)) { byte[] b = new byte[65536]; int k; while ((k = is.read(b)) > 0) os.write(b, 0, k); }
                v.clear(); v.put(android.provider.MediaStore.Images.Media.IS_PENDING, 0); cr.update(out, v, null, null);
                toast("存到相册了（图片 › 鱼Sho）");
            } catch (Exception e) { toast("没存成：" + e.getMessage()); }
        }).start();
    }
    // 放一段内核存好的声音（在线朗读的 mp3）：网页播放器被拦时用。放完 / 出错告诉网页：window.__yuAudio({type})
    private android.media.MediaPlayer mp;
    private void audioEvent(String type) { final String js = "window.__yuAudio&&window.__yuAudio({type:'" + type + "'})"; ui.post(() -> web.evaluateJavascript(js, null)); }
    private void stopAudio() { if (mp != null) { try { mp.stop(); } catch (Exception ignored) { } mp.release(); mp = null; } }
    private void playAudio(String rel) {
        ui.post(() -> {
            try {
                File ws = new File(getFilesDir(), "data/workspace"), f = new File(ws, rel == null ? "" : rel);
                if (!f.getCanonicalPath().startsWith(ws.getCanonicalPath() + File.separator) || !f.isFile()) throw new Exception("没有这段声音");
                stopAudio();
                mp = new android.media.MediaPlayer();
                mp.setAudioAttributes(new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_MEDIA).setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build());
                mp.setDataSource(f.getAbsolutePath());
                mp.setOnCompletionListener((x) -> { stopAudio(); audioEvent("end"); });
                mp.setOnErrorListener((x, a, b) -> { stopAudio(); audioEvent("error"); return true; });
                mp.prepare(); mp.start(); audioEvent("start");
            } catch (Exception e) { Log.w(TAG, "放声音失败", e); stopAudio(); audioEvent("error"); }
        });
    }
    // ── 闪退记录：没接住的异常、内核退出，写到 files/data/crash/（设置 › 日志与诊断 里能看、能让 AI 分析、用户点了才上报）
    private void installCrashLog() {
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> { try { writeCrash("闪退：线程 " + t.getName(), e); } catch (Throwable ignored) { } if (prev != null) prev.uncaughtException(t, e); });
    }
    private void writeCrash(String what, Throwable e) {
        try {
            File d = new File(getFilesDir(), "data/crash"); d.mkdirs();
            StringBuilder sb = new StringBuilder(); sb.append(what).append("\n");
            try { sb.append("App ").append(getPackageManager().getPackageInfo(getPackageName(), 0).versionName); } catch (Exception ignored) { }
            sb.append(" · ").append(android.os.Build.MANUFACTURER).append(" ").append(android.os.Build.MODEL).append(" · Android ").append(android.os.Build.VERSION.RELEASE).append("\n");
            if (e != null) { java.io.StringWriter w = new java.io.StringWriter(); e.printStackTrace(new java.io.PrintWriter(w)); sb.append(w.toString()); }
            try (FileOutputStream o = new FileOutputStream(new File(d, System.currentTimeMillis() + ".txt"))) { o.write(sb.toString().getBytes(StandardCharsets.UTF_8)); }
            File[] all = d.listFiles(); if (all != null && all.length > 20) { java.util.Arrays.sort(all); for (int i = 0; i < all.length - 20; i++) all[i].delete(); }
        } catch (Exception ignored) { }
    }
    private void openNotifSettings() {
        try { startActivity(new android.content.Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName())); }
        catch (Exception e) { toast("打不开通知设置：" + e.getMessage()); }
    }
    // ── 后台收消息：查状态（品牌、是否已不受电池优化限制、通知开没开），回给网页 window.__yuBg
    private void bgStatus() {
        try {
            android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
            boolean ignoring = android.os.Build.VERSION.SDK_INT >= 23 && pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
            android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE); boolean notif = android.os.Build.VERSION.SDK_INT < 24 || (nm != null && nm.areNotificationsEnabled());
            boolean standby = true; if (android.os.Build.VERSION.SDK_INT >= 26 && nm != null) { android.app.NotificationChannel ch = nm.getNotificationChannel(KernelService.CH_IDLE); standby = ch == null || ch.getImportance() != android.app.NotificationManager.IMPORTANCE_NONE; }
            org.json.JSONObject o = new org.json.JSONObject().put("standby", standby).put("brand", android.os.Build.MANUFACTURER).put("model", android.os.Build.MODEL).put("sdk", android.os.Build.VERSION.SDK_INT).put("battery", ignoring).put("notif", notif);
            final String js = "window.__yuBg&&window.__yuBg(" + o + ")"; ui.post(() -> web.evaluateJavascript(js, null));
        } catch (Exception e) { Log.e(TAG, "查后台状态失败", e); }
    }
    // 只开关通知栏里“鱼Sho 在后台待命”这一条：打开这个通知类别的系统设置（App 自己不能藏前台服务的通知；关掉这一类别后服务照常在后台，别的通知不受影响）
    private void openStandbySettings() {
        try { if (android.os.Build.VERSION.SDK_INT >= 26) { startActivity(new android.content.Intent(android.provider.Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()).putExtra(android.provider.Settings.EXTRA_CHANNEL_ID, KernelService.CH_IDLE)); return; } } catch (Exception ignored) { }
        openNotifSettings();
    }
    // 请求“不受电池优化限制”：系统弹一个是 / 否；不支持就打开电池优化列表
    private void openBatterySettings() {
        try { startActivity(new android.content.Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, android.net.Uri.parse("package:" + getPackageName()))); return; } catch (Exception ignored) { }
        try { startActivity(new android.content.Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception e) { openAppSettings(null); }
    }
    // 各家手机的“自启动 / 后台运行”管理页（地址各家不一样，挨个试，都不行就打开 App 详情）
    private void openAutostart() {
        String[][] cands = {
            {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
            {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
            {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"},
            {"com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
            {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
            {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
            {"com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity"},
            {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
            {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"},
            {"com.meizu.safe", "com.meizu.safe.permission.SmartBGActivity"},
            {"com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"},
        };
        for (String[] c : cands) {
            try { android.content.Intent i = new android.content.Intent().setComponent(new android.content.ComponentName(c[0], c[1])).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK); if (i.resolveActivity(getPackageManager()) != null) { startActivity(i); return; } } catch (Exception ignored) { }
        }
        openAppSettings(null);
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
        // 带了离线说话人编号、离线模型也下好了：用手机上的离线声音（Kokoro），不用系统语音
        String sid = u.getQueryParameter("sid");
        if (sid != null && sid.matches("\\d{1,3}") && LocalTts.ready(new File(getFilesDir(), "data"))) { if (tts != null) tts.stop(); stopAudio(); if (localTts == null) localTts = new LocalTts(new File(getFilesDir(), "data")); localTts.speak(text, Integer.parseInt(sid), () -> audioEvent("end")); return; }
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
    private static final int PICK_FILE = 7, CAMERA_REQ = 8, WEBMIC_REQ = 10;
    private android.webkit.PermissionRequest pendingCam, pendingMic;
    // ── 语音识别：网页视图自己不会听写，用手机的系统语音识别（SpeechRecognizer）。
    //    shoal://stt-start?lang=zh-CN 开始听（边听边回传文字）；stt-stop 说完了；stt-cancel 不要了（上滑取消）。
    //    结果用 window.__yuStt({type:'ready'|'partial'|'final'|'level'|'end'|'error', text, level, code}) 交回网页。
    //    手机没有可用的识别服务时回 error unavailable，界面提示改用输入法自带的语音输入
    private android.speech.SpeechRecognizer recog; private LocalAsr localAsr; private LocalTts localTts; private String sttLang = "zh-CN"; private static final int MIC_REQ = 9;
    private void sttSend(String type, String text, float level, int code) {
        try { org.json.JSONObject o = new org.json.JSONObject(); o.put("type", type); if (text != null) o.put("text", text); o.put("level", level); o.put("code", code);
            final String js = "window.__yuStt&&window.__yuStt(" + o.toString() + ")"; ui.post(() -> web.evaluateJavascript(js, null)); } catch (Exception ignored) { }
    }
    private void stt(String host, android.net.Uri u) {
        ui.post(() -> {
            if ("stt-start".equals(host)) {
                String l = u.getQueryParameter("lang"); if (l != null && l.matches("[a-zA-Z-]{2,12}")) sttLang = l;
                if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) { requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, MIC_REQ); return; }
                // 下载了离线模型、也打开了：用离线识别（SenseVoice）；不然用手机自带的识别
                if (LocalAsr.enabled(new File(getFilesDir(), "data"))) { if (localAsr != null) localAsr.cancel(); localAsr = new LocalAsr(new File(getFilesDir(), "data"), this::sttSend, "1".equals(u.getQueryParameter("auto"))); localAsr.start(); }
                else sttStart();
            } else if ("stt-stop".equals(host)) { if (localAsr != null) { localAsr.stop(); localAsr = null; } else if (recog != null) recog.stopListening(); }
            else { if (localAsr != null) { localAsr.cancel(); localAsr = null; } if (recog != null) { recog.cancel(); recog.destroy(); recog = null; } sttSend("end", null, 0, 0); }
        });
    }
    private void sttStart() {
        if (!android.speech.SpeechRecognizer.isRecognitionAvailable(this)) { sttSend("error", null, 0, -1); return; }
        if (recog != null) { recog.cancel(); recog.destroy(); }
        recog = android.speech.SpeechRecognizer.createSpeechRecognizer(this);
        recog.setRecognitionListener(new android.speech.RecognitionListener() {
            public void onReadyForSpeech(android.os.Bundle b) { sttSend("ready", null, 0, 0); }
            public void onBeginningOfSpeech() { }
            public void onRmsChanged(float db) { sttSend("level", null, db, 0); }
            public void onBufferReceived(byte[] b) { }
            public void onEndOfSpeech() { }
            public void onError(int e) { String svc = null; if (e == 9) { try { String c = android.provider.Settings.Secure.getString(getContentResolver(), "voice_recognition_service"); if (c != null && c.contains("/")) svc = c.substring(0, c.indexOf('/')); } catch (Exception ignored) { } } sttSend("error", svc, 0, e); if (recog != null) { recog.destroy(); recog = null; } }
            public void onResults(android.os.Bundle b) { java.util.ArrayList<String> r = b.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION); sttSend("final", r != null && !r.isEmpty() ? r.get(0) : "", 0, 0); if (recog != null) { recog.destroy(); recog = null; } }
            public void onPartialResults(android.os.Bundle b) { java.util.ArrayList<String> r = b.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION); if (r != null && !r.isEmpty()) sttSend("partial", r.get(0), 0, 0); }
            public void onEvent(int t, android.os.Bundle b) { }
        });
        android.content.Intent it = new android.content.Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        it.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        it.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, sttLang);
        it.putExtra(android.speech.RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        it.putExtra(android.speech.RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 700L);
        recog.startListening(it);
    }
    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code == MIC_REQ) { sttSend("error", null, 0, results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED ? -3 : -2); return; } // 刚允许麦克风：手指早松开了，不自动开始听，让用户再按一次
        if (code == WEBMIC_REQ && pendingMic != null) {
            if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) pendingMic.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else pendingMic.deny();
            pendingMic = null;
        }
        if (code == CAMERA_REQ && pendingCam != null) {
            if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) pendingCam.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else pendingCam.deny();
            pendingCam = null;
        }
    }
    private android.webkit.ValueCallback<android.net.Uri[]> fileCb;
    @Override protected void onActivityResult(int req, int code, android.content.Intent data) {
        if (req == PICK_FILE && fileCb != null) {
            android.net.Uri[] got = null;
            if (code == RESULT_OK && data != null) {
                android.content.ClipData cd = data.getClipData();
                if (cd != null && cd.getItemCount() > 0) { int k = Math.min(cd.getItemCount(), 9); got = new android.net.Uri[k]; for (int i = 0; i < k; i++) got[i] = cd.getItemAt(i).getUri(); }
                else if (data.getData() != null) got = new android.net.Uri[]{ data.getData() };
            }
            fileCb.onReceiveValue(got); fileCb = null; return;
        }
        super.onActivityResult(req, code, data);
    }
    @Override protected void onDestroy() { if (tts != null) { tts.shutdown(); tts = null; } super.onDestroy(); }
}
