package chat.yusho.kernel;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.util.Log;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig;
import java.io.File;

/**
 * 离线朗读（Kokoro v1.1 中英，sherpa-onnx）：模型由内核下载、解压到 files/data/models/kokoro-int8-multi-lang-v1_1/。
 * 一句一句合成，合成好一句就放一句（AudioTrack 流式播放），长段话也能很快开口；随时能停。
 */
final class LocalTts {
    private static final String TAG = "shoal-tts";
    private static final String NAME = "kokoro-int8-multi-lang-v1_1";
    private static OfflineTts tts; private static String loadedFrom;
    private final File dir;
    private volatile int gen = 0;
    private AudioTrack track;
    private final Object lock = new Object();

    LocalTts(File dataDir) { this.dir = new File(dataDir, "models/" + NAME); }

    static boolean ready(File dataDir) {
        File d = new File(dataDir, "models/" + NAME);
        return new File(d, ".verified").exists() && new File(d, "model.int8.onnx").exists() && new File(d, "voices.bin").exists();
    }

    private synchronized OfflineTts load() {
        String p = dir.getAbsolutePath();
        if (tts != null && p.equals(loadedFrom)) return tts;
        long t0 = System.currentTimeMillis();
        OfflineTtsKokoroModelConfig k = new OfflineTtsKokoroModelConfig();
        k.setModel(new File(dir, "model.int8.onnx").getAbsolutePath());
        k.setVoices(new File(dir, "voices.bin").getAbsolutePath());
        k.setTokens(new File(dir, "tokens.txt").getAbsolutePath());
        k.setDataDir(new File(dir, "espeak-ng-data").getAbsolutePath());
        k.setDictDir(new File(dir, "dict").getAbsolutePath());
        k.setLexicon(new File(dir, "lexicon-us-en.txt").getAbsolutePath() + "," + new File(dir, "lexicon-zh.txt").getAbsolutePath());
        k.setLengthScale(1.0f);
        OfflineTtsModelConfig m = new OfflineTtsModelConfig();
        m.setKokoro(k); m.setNumThreads(Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() - 1))); m.setProvider("cpu"); m.setDebug(false);
        OfflineTtsConfig c = new OfflineTtsConfig();
        c.setModel(m);
        c.setRuleFsts(new File(dir, "date-zh.fst").getAbsolutePath() + "," + new File(dir, "phone-zh.fst").getAbsolutePath() + "," + new File(dir, "number-zh.fst").getAbsolutePath());
        c.setMaxNumSentences(1);
        tts = new OfflineTts(null, c); loadedFrom = p;
        Log.i(TAG, "离线朗读模型加载用时 " + (System.currentTimeMillis() - t0) + "ms");
        return tts;
    }

    /** 读一段话（sid = 说话人编号）。新的一次会打断上一次 */
    void speak(String text, int sid, Runnable onEnd) {
        final int my = ++gen;
        stopTrack();
        new Thread(() -> {
            try {
                OfflineTts t = load(); if (my != gen) return;
                int rate = t.sampleRate();
                AudioTrack at = new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                    .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setSampleRate(rate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                    .setBufferSizeInBytes(Math.max(AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT), rate * 4))
                    .setTransferMode(AudioTrack.MODE_STREAM).build();
                synchronized (lock) { if (my != gen) { at.release(); return; } track = at; }
                // 一句合成好就写进播放器；返回 0 表示停下（被新的朗读打断、或者用户停了）
                t.generateWithCallback(text, sid, 1.0f, new Sink(at, my));
                if (my == gen) { // 等最后一点放完再收尾
                    int total = at.getPlaybackHeadPosition(); long until = System.currentTimeMillis() + 3000;
                    while (my == gen && System.currentTimeMillis() < until) { Thread.sleep(80); int now = at.getPlaybackHeadPosition(); if (now == total) break; total = now; }
                }
            } catch (Throwable e) { Log.e(TAG, "离线朗读出错", e); }
            finally { if (my == gen) { stopTrack(); if (onEnd != null) onEnd.run(); } }
        }, "local-tts").start();
    }
    // 原生代码按确切的方法签名 invoke(float[]) → Integer 找回调；Java 的 lambda 只有泛型擦除后的 invoke(Object)，会直接让 App 崩掉，所以写成具名类
    private final class Sink implements kotlin.jvm.functions.Function1<float[], Integer> {
        private final AudioTrack at; private final int my;
        Sink(AudioTrack at, int my) { this.at = at; this.my = my; }
        @Override public Integer invoke(float[] samples) {
            if (my != gen) return 0;
            if (at.getPlayState() != AudioTrack.PLAYSTATE_PLAYING) at.play(); // 第一句合成好了再开始放，免得一开头就“断粮”
            at.write(samples, 0, samples.length, AudioTrack.WRITE_BLOCKING);
            return my == gen ? 1 : 0;
        }
    }
    void stop() { gen++; stopTrack(); }
    private void stopTrack() { synchronized (lock) { if (track != null) { try { track.pause(); track.flush(); track.stop(); } catch (Exception ignored) { } track.release(); track = null; } } }
}
