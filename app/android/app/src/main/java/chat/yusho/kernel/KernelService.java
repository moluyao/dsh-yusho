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
        return START_NOT_STICKY; // 进程被杀后不单独拉起服务：内核要由界面启动（Node 一个进程只能起一次），只有服务没内核就是空转
    }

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
                JSONObject r = new JSONObject(get("/api/events?after=" + after, 35000));
                JSONArray ev = r.getJSONArray("events");
                for (int i = 0; i < ev.length(); i++) {
                    JSONObject e = ev.getJSONObject(i);
                    after = Math.max(after, e.getLong("seq"));
                    if (MainActivity.visible) { Log.i("shoal", "App 在前台，不弹：" + e.optString("title")); continue; }
                    String kind = e.optString("kind");
                    boolean need = "need".equals(kind), chat = "chat".equals(kind) || "friend".equals(kind), remind = "reminder".equals(kind);
                    int nid = nextId++;
                    JSONObject openTo = e.optJSONObject("open");
                    Notification n = builder(need ? CH_NEED : remind ? CH_REMIND : chat ? CH_CHAT : CH_BACK, openTo == null ? null : openTo.toString(), nid).setContentTitle(e.optString("title")).setContentText(e.optString("body"))
                            .setStyle(new Notification.BigTextStyle().bigText(e.optString("body"))).setAutoCancel(true)
                            .setCategory(need || remind ? Notification.CATEGORY_REMINDER : chat ? Notification.CATEGORY_MESSAGE : Notification.CATEGORY_STATUS).build();
                    getSystemService(NotificationManager.class).notify(nid, n);
                    Log.i("shoal", "通知：" + e.optString("title"));
                }
                after = Math.max(after, r.getLong("seq"));
            } catch (Exception ex) {
                Log.w("shoal", "等通知出错：" + ex);
                try { Thread.sleep(3000); } catch (InterruptedException ie) { return; } // 内核还没起来或重启中
            }
        }
    }

    @Override public void onDestroy() { running = false; if (loop != null) loop.interrupt(); super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }
}
