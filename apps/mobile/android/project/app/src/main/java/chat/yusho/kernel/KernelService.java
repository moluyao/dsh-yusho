package chat.yusho.kernel;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * 后台待命：App 切到后台、甚至界面被关掉后，内核（同一个进程里的 Node）继续跑，
 * 电脑那边要你批的事、交回来的结果照样收得到，并弹系统通知。
 * 国内手机没有 Google 推送，所以用前台服务保住进程（状态栏常驻一条低打扰的“待命”通知）；正式版再接各家厂商推送。
 * 通知内容来自内核的 GET /api/events（长轮询，只在本机 127.0.0.1）。App 在前台时不弹（页面上已经看得到）。
 */
public class KernelService extends Service {
    static final String CH_IDLE = "idle", CH_NEED = "need", CH_BACK = "back", CH_CHAT = "chat", CH_REMIND = "remind";
    private static final int ID_IDLE = 1;
    private static volatile boolean running = false;
    private Thread loop;
    private int nextId = 100;

    /** 只能在 App 在前台时调（安卓 12 起后台不准开前台服务）；被拒也绝不能让 App 崩，内核和提醒都在这个进程里 */
    static void start(android.content.Context c) {
        if (running) return;
        try {
            Intent i = new Intent(c, KernelService.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) { Log.w("shoal", "后台待命没开起来，回到前台时再开：" + e); }
    }

    @Override public void onCreate() {
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CH_IDLE, "后台待命", NotificationManager.IMPORTANCE_MIN));
        NotificationChannel need = new NotificationChannel(CH_NEED, "需要你批准", NotificationManager.IMPORTANCE_HIGH);
        need.setDescription("电脑上的 Agent 要做一步需要你同意的操作");
        nm.createNotificationChannel(need);
        NotificationChannel back = new NotificationChannel(CH_BACK, "电脑交回来了", NotificationManager.IMPORTANCE_DEFAULT);
        back.setDescription("交给电脑的活做完了");
        nm.createNotificationChannel(back);
        NotificationChannel chat = new NotificationChannel(CH_CHAT, "好友消息", NotificationManager.IMPORTANCE_HIGH);
        chat.setDescription("好友发来的消息、加好友的申请");
        nm.createNotificationChannel(chat);
        NotificationChannel remind = new NotificationChannel(CH_REMIND, "提醒", NotificationManager.IMPORTANCE_HIGH);
        remind.setDescription("你让助理设的提醒、定时任务到点了");
        nm.createNotificationChannel(remind);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Notification idle = builder(CH_IDLE).setContentTitle("鱼Sho 在后台待命").setContentText("提醒到点、电脑交回结果、需要你批准、好友来消息时会通知你").setOngoing(true).build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID_IDLE, idle, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(ID_IDLE, idle);
        if (!running) { running = true; loop = new Thread(this::pollLoop, "shoal-events"); loop.start(); }
        // 网络是 Wi-Fi 还是流量：电脑发来大文件时，用流量要先问你（设置 › 直连传文件）
        if (netCb == null) try {
            android.net.ConnectivityManager cm = getSystemService(android.net.ConnectivityManager.class);
            netCb = new android.net.ConnectivityManager.NetworkCallback() {
                @Override public void onCapabilitiesChanged(android.net.Network n, android.net.NetworkCapabilities c) {
                    String v = (c.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR) ? "c" : "w") + (c.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_NOT_METERED) ? "u" : "m");
                    if (v.equals(NET)) return; NET = v;
                    new Thread(() -> { try { get("/api/shell/net?net=" + v, 3000); } catch (Exception ignored) {} }, "shoal-net").start();
                }
            };
            cm.registerDefaultNetworkCallback(netCb);
        } catch (Exception e) { Log.w("shoal", "看不了网络类型：" + e); }
        return START_NOT_STICKY; // 进程被杀后不单独拉起服务：内核要由界面启动（Node 一个进程只能起一次），只有服务没内核就是空转
    }

    private String lastIdle = null;
    private Notification.Builder builder(String ch) { return builder(ch, null, 0); }
    /** 点通知打开 App；open 是内核给的“点开去哪”（JSON），交给界面跳到对应的页面 */
    private Notification.Builder builder(String ch, String openJson, int code) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (openJson != null) open.putExtra("open", openJson);
        PendingIntent pi = PendingIntent.getActivity(this, code, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, ch).setSmallIcon(R.drawable.ic_notify).setColor(0xFF3A58EE).setContentIntent(pi);
    }

    private static String get(String path, int readTimeout) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL("http://127.0.0.1:8765" + path).openConnection();
        c.setRequestProperty("x-shoal-secret", MainActivity.SECRET); // 内核本机接口要外壳的密钥
        c.setConnectTimeout(2000); c.setReadTimeout(readTimeout);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
            return new String(o.toByteArray(), StandardCharsets.UTF_8);
        } finally { c.disconnect(); }
    }

    private void pollLoop() {
        long after = -1;
        while (running) {
            try {
                if (after < 0) { after = new JSONObject(get("/api/events", 5000)).getLong("seq"); continue; } // 从现在起，旧的不弹
                JSONObject r = new JSONObject(get("/api/events?after=" + after + (NET.isEmpty() ? "" : "&net=" + NET), 35000));
                JSONArray ev = r.getJSONArray("events");
                for (int i = 0; i < ev.length(); i++) {
                    JSONObject e = ev.getJSONObject(i);
                    after = Math.max(after, e.getLong("seq"));
                    if (MainActivity.visible) { Log.i("shoal", "App 在前台，不弹：" + e.optString("title")); continue; }
                    String kind = e.optString("kind");
                    boolean need = "need".equals(kind), chat = "chat".equals(kind) || "friend".equals(kind), remind = "reminder".equals(kind);
                    int nid = nextId++;
                    JSONObject openTo = e.optJSONObject("open");
                    Notification.Builder nb = builder(need ? CH_NEED : remind ? CH_REMIND : chat ? CH_CHAT : CH_BACK, openTo == null ? null : openTo.toString(), nid).setContentTitle(e.optString("title")).setContentText(e.optString("body"))
                            .setStyle(new Notification.BigTextStyle().bigText(e.optString("body"))).setAutoCancel(true)
                            .setCategory(need || remind ? Notification.CATEGORY_REMINDER : chat ? Notification.CATEGORY_MESSAGE : Notification.CATEGORY_STATUS);
                    // 通知上的按钮（比如新版本的“立即更新”）：点了打开 App，带上“去哪、做什么”
                    JSONArray acts = e.optJSONArray("actions");
                    if (acts != null) for (int k = 0; k < Math.min(2, acts.length()); k++) {
                        JSONObject a = acts.getJSONObject(k); JSONObject ao = a.optJSONObject("open");
                        Intent ai = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP).putExtra("open", ao == null ? "{}" : ao.toString()).putExtra("nid", nid);
                        PendingIntent api = PendingIntent.getActivity(this, nid * 10 + k + 1, ai, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
                        nb.addAction(new Notification.Action.Builder(null, a.optString("label", "打开"), api).build());
                    }
                    Notification n = nb.build();
                    getSystemService(NotificationManager.class).notify(nid, n);
                    Log.i("shoal", "通知：" + e.optString("title"));
                }
                after = Math.max(after, r.getLong("seq"));
                // 常驻的那一条（后台待命）：内核说写什么就写什么（设置里能选：只说待命 / 她的心情 / 工作进度 / 都显示），变了才更新
                JSONObject idle = r.optJSONObject("idle");
                if (idle != null) { String sig = idle.toString(); if (!sig.equals(lastIdle)) { lastIdle = sig;
                    Notification.Builder ib = builder(CH_IDLE).setContentTitle(idle.optString("title", "鱼Sho 在后台待命")).setContentText(idle.optString("text")).setOngoing(true).setOnlyAlertOnce(true);
                    android.graphics.Bitmap av = roundAvatar(idle.optString("avatar", "")); if (av != null) ib.setLargeIcon(av);
                    Notification in = ib.build();
                    getSystemService(NotificationManager.class).notify(ID_IDLE, in); } }
            } catch (Exception ex) {
                Log.w("shoal", "等通知出错：" + ex);
                try { Thread.sleep(3000); } catch (InterruptedException ie) { return; } // 内核还没起来或重启中
            }
        }
    }

    /** 现在的助理头像：读文件、缩到 192、裁成圆的（读不到就不放，用默认样子） */
    private android.graphics.Bitmap roundAvatar(String path) {
        if (path == null || path.isEmpty()) return null;
        try {
            android.graphics.Bitmap src = android.graphics.BitmapFactory.decodeFile(path); if (src == null) return null;
            int n = 192, side = Math.min(src.getWidth(), src.getHeight());
            android.graphics.Bitmap sq = android.graphics.Bitmap.createBitmap(src, (src.getWidth() - side) / 2, 0, side, side);
            android.graphics.Bitmap sc = android.graphics.Bitmap.createScaledBitmap(sq, n, n, true);
            android.graphics.Bitmap out = android.graphics.Bitmap.createBitmap(n, n, android.graphics.Bitmap.Config.ARGB_8888);
            android.graphics.Canvas c = new android.graphics.Canvas(out); android.graphics.Paint p = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            p.setColor(0xFFEEF2FF); c.drawCircle(n / 2f, n / 2f, n / 2f, p);
            p.setShader(new android.graphics.BitmapShader(sc, android.graphics.Shader.TileMode.CLAMP, android.graphics.Shader.TileMode.CLAMP)); c.drawCircle(n / 2f, n / 2f, n / 2f, p);
            return out;
        } catch (Throwable t) { Log.w("shoal", "通知头像读不了：" + t); return null; }
    }

    static volatile String NET = "";
    private android.net.ConnectivityManager.NetworkCallback netCb;
    @Override public void onDestroy() { running = false; if (loop != null) loop.interrupt(); try { if (netCb != null) getSystemService(android.net.ConnectivityManager.class).unregisterNetworkCallback(netCb); } catch (Exception ignored) {} super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }
}
