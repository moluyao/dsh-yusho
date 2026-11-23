package chat.yusho.kernel;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.widget.TextView;

import java.io.File;

/**
 * 重启内核用：跑在单独的进程里（:restart）。主进程把自己结束后，这里等它退干净，再把 App 重新打开。
 * Android 10 起不让后台用定时器拉起界面，所以要由一个前台页面来接力。
 */
public class RestartActivity extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        TextView t = new TextView(this);
        t.setText("正在重启内核…");
        t.setPadding(64, 160, 64, 64);
        t.setTextSize(17);
        setContentView(t);
        int pid = getIntent().getIntExtra("pid", -1);
        new Thread(() -> {
            for (int i = 0; i < 50 && pid > 0 && new File("/proc/" + pid).exists(); i++) {
                try { Thread.sleep(100); } catch (InterruptedException e) { break; }
            }
            runOnUiThread(() -> {
                Intent i = new Intent(this, MainActivity.class);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                startActivity(i);
                finish();
                Runtime.getRuntime().exit(0);
            });
        }, "shoal-restart").start();
    }
}
