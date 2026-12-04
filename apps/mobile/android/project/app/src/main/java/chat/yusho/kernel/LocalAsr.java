package chat.yusho.kernel;

import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.util.Log;
import com.k2fsa.sherpa.onnx.FeatureConfig;
import com.k2fsa.sherpa.onnx.OfflineModelConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizer;
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig;
import com.k2fsa.sherpa.onnx.OfflineSenseVoiceModelConfig;
import com.k2fsa.sherpa.onnx.OfflineStream;
import java.io.File;

/**
 * 离线语音识别（SenseVoice，sherpa-onnx）：自己录 16 kHz 单声道，边录边每隔 1.2 秒把录到的整段重新识别一遍当“边听边出字”，
 * 松手后识别最后一遍给出结果。auto（打电话用）：说过话之后安静 0.8 秒、或者 8 秒都没开口，就自己结束，像手机自带的识别那样。模型由内核下载到 files/data/models/sensevoice/；用户在“设置 › 语音识别”里打开才用。
 */
final class LocalAsr {
    interface Sink { void send(String type, String text, float level, int code); }
    private static final String TAG = "shoal-asr";
    private static final int RATE = 16000;
    private static OfflineRecognizer recognizer; private static String loadedFrom;
    private final File dir; private final Sink sink; private final boolean auto;
    private volatile boolean running, cancelled;
    private Thread rec;
    private final java.io.ByteArrayOutputStream pcm = new java.io.ByteArrayOutputStream();

    LocalAsr(File dataDir, Sink sink, boolean auto) { this.dir = new File(dataDir, "models/sensevoice"); this.sink = sink; this.auto = auto; }

    /** 模型下好了、用户也打开了离线识别 */
    static boolean enabled(File dataDir) {
        File d = new File(dataDir, "models/sensevoice");
        if (!new File(d, ".verified").exists() || !new File(d, "model.int8.onnx").exists() || !new File(d, "tokens.txt").exists()) return false;
        try { String j = new String(java.nio.file.Files.readAllBytes(new File(dataDir, "asr.json").toPath()), java.nio.charset.StandardCharsets.UTF_8); return !j.contains("\"on\":false"); } catch (Exception e) { return false; }
    }

    private synchronized OfflineRecognizer load() {
        String path = dir.getAbsolutePath();
        if (recognizer != null && path.equals(loadedFrom)) return recognizer;
        long t0 = System.currentTimeMillis();
        OfflineSenseVoiceModelConfig sv = new OfflineSenseVoiceModelConfig();
        sv.setModel(new File(dir, "model.int8.onnx").getAbsolutePath()); sv.setLanguage("auto"); sv.setUseInverseTextNormalization(true);
        OfflineModelConfig m = new OfflineModelConfig();
        m.setSenseVoice(sv); m.setTokens(new File(dir, "tokens.txt").getAbsolutePath());
        m.setNumThreads(Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() - 1))); m.setProvider("cpu"); m.setDebug(false);
        OfflineRecognizerConfig c = new OfflineRecognizerConfig();
        c.setFeatConfig(new FeatureConfig()); c.setModelConfig(m); c.setDecodingMethod("greedy_search");
        recognizer = new OfflineRecognizer(null, c); loadedFrom = path;
        Log.i(TAG, "离线识别模型加载用时 " + (System.currentTimeMillis() - t0) + "ms");
        return recognizer;
    }

    private String decode(byte[] bytes) {
        int n = bytes.length / 2; if (n < RATE / 5) return "";
        float[] s = new float[n];
        for (int i = 0; i < n; i++) s[i] = (short) ((bytes[2 * i] & 0xff) | (bytes[2 * i + 1] << 8)) / 32768f;
        OfflineRecognizer r = load(); OfflineStream st = r.createStream();
        try { st.acceptWaveform(s, RATE); r.decode(st); String t = r.getResult(st).getText().trim(); return t.replaceAll("[\\p{P}\\p{S}\\s]", "").isEmpty() ? "" : t; } finally { st.release(); } // 没说话时模型可能只吐一个标点：当成没听到
    }

    void start() {
        running = true; cancelled = false; pcm.reset();
        rec = new Thread(() -> {
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            AudioRecord ar;
            try { ar = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, RATE)); }
            catch (SecurityException e) { sink.send("error", null, 0, -2); return; }
            if (ar.getState() != AudioRecord.STATE_INITIALIZED) { sink.send("error", null, 0, 3); ar.release(); return; }
            // 模型第一次加载要一两秒：先在后台加载，同时开始录，不耽误用户说话
            Thread warm = new Thread(() -> { try { load(); } catch (Throwable t) { Log.e(TAG, "加载离线模型失败", t); } }, "asr-load"); warm.start();
            ar.startRecording(); sink.send("ready", null, 0, 0);
            byte[] buf = new byte[3200]; long lastPartial = System.currentTimeMillis(); Thread[] partial = { null };
            // 自动断句：先用开头 0.3 秒估计环境噪声，比噪声大 3 倍（且够响）算在说话；累计说话 0.25 秒算“开口了”
            final long t0 = System.currentTimeMillis(); double noise = -1; long lastVoice = 0, voiceMs = 0;
            while (running) {
                int k = ar.read(buf, 0, buf.length); if (k <= 0) continue;
                synchronized (pcm) { pcm.write(buf, 0, k); }
                double sum = 0; for (int i = 0; i + 1 < k; i += 2) { short v = (short) ((buf[i] & 0xff) | (buf[i + 1] << 8)); sum += v * (double) v; }
                double rms = Math.sqrt(sum / Math.max(1, k / 2)); sink.send("level", null, (float) (20 * Math.log10(Math.max(1, rms)) / 9 - 2), 0);
                if (auto) {
                    long now = System.currentTimeMillis(), chunk = k * 1000L / (RATE * 2);
                    if (noise < 0) noise = rms; else if (now - t0 < 300) noise = Math.min(noise, rms) * 0.5 + noise * 0.5;
                    boolean voice = now - t0 >= 300 && rms > Math.max(noise * 3, 350);
                    if (voice) { voiceMs += chunk; lastVoice = now; } else if (now - t0 >= 300) noise = noise * 0.97 + Math.min(rms, noise * 2) * 0.03;
                    if (voiceMs >= 250 ? now - lastVoice > 650 : now - t0 > 8000) running = false;
                }
                if (System.currentTimeMillis() - lastPartial > 1200 && (partial[0] == null || !partial[0].isAlive()) && !warm.isAlive()) {
                    lastPartial = System.currentTimeMillis(); final byte[] snap; synchronized (pcm) { snap = pcm.toByteArray(); }
                    partial[0] = new Thread(() -> { try { String t = decode(snap); if (running && !t.isEmpty()) sink.send("partial", t, 0, 0); } catch (Throwable ignored) { } }, "asr-partial"); partial[0].start();
                }
                if (pcm.size() > RATE * 2 * 60) running = false; // 最多一分钟
            }
            ar.stop(); ar.release();
            if (cancelled) { sink.send("end", null, 0, 0); return; }
            try { warm.join(); if (partial[0] != null) partial[0].join(); byte[] all; synchronized (pcm) { all = pcm.toByteArray(); }
                String t = decode(all); if (t.isEmpty()) sink.send("error", null, 0, 6); else sink.send("final", t, 0, 0); }
            catch (Throwable e) { Log.e(TAG, "离线识别出错", e); sink.send("error", null, 0, 3); }
        }, "asr-record");
        rec.start();
    }
    void stop() { running = false; }
    void cancel() { cancelled = true; running = false; }
}
