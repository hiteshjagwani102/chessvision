package com.hiteshjagwani102.chessvision;

import android.Manifest;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "NativeWhisper", permissions = {
    @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
})
public class NativeWhisperPlugin extends Plugin {
    private static final String TAG = "NativeWhisper";
    private static final String MODEL_URL = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin";
    private static final int SAMPLE_RATE = 16000;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService inferenceWorker = Executors.newSingleThreadExecutor();
    private final AtomicBoolean recording = new AtomicBoolean(false);
    private final AtomicBoolean processing = new AtomicBoolean(false);
    private volatile boolean modelReady = false;
    private volatile AudioRecord recorder;

    static { System.loadLibrary("chesswhisper"); }
    private static native boolean nativeInit(String path);
    private static native String nativeTranscribe(float[] samples);
    private static native void nativeRelease();

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "permissionResult");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void permissionResult(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) begin(call);
        else call.reject("Microphone permission is required for voice practice.");
    }

    private void begin(PluginCall call) {
        if (recording.get()) { call.resolve(); return; }
        recording.set(true);
        call.resolve();
        worker.execute(() -> {
            try {
                File model = new File(getContext().getFilesDir(), "ggml-base.en.bin");
                if (!model.exists() || model.length() < 100000000L) downloadModel(model);
                if (!modelReady) {
                    notifyListeners("status", status("Loading Whisper Base English model…"));
                    if (!nativeInit(model.getAbsolutePath())) throw new IllegalStateException("Whisper could not load the downloaded model.");
                    modelReady = true;
                }
                captureLoop();
            } catch (Exception e) {
                Log.e(TAG, "Whisper startup failed", e);
                recording.set(false);
                notifyListeners("error", status(e.getMessage() == null ? "Whisper failed to start." : e.getMessage()));
            }
        });
    }

    private JSObject status(String message) {
        JSObject obj = new JSObject(); obj.put("message", message); return obj;
    }

    private void downloadModel(File destination) throws Exception {
        File partial = new File(destination.getAbsolutePath() + ".part");
        HttpURLConnection connection = (HttpURLConnection) new URL(MODEL_URL).openConnection();
        connection.setConnectTimeout(20000);
        connection.setReadTimeout(60000);
        connection.setInstanceFollowRedirects(true);
        connection.connect();
        int code = connection.getResponseCode();
        if (code < 200 || code >= 300) throw new IllegalStateException("Whisper model download failed (HTTP " + code + ").");
        int total = connection.getContentLength();
        try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(partial)) {
            byte[] buffer = new byte[65536]; long done = 0; int count;
            while (recording.get() && (count = in.read(buffer)) != -1) {
                out.write(buffer, 0, count); done += count;
                JSObject progress = new JSObject();
                progress.put("message", "Downloading Whisper Base: " + (total > 0 ? (done * 100 / total) + "%" : (done / 1048576) + " MB"));
                notifyListeners("status", progress);
            }
        } finally { connection.disconnect(); }
        if (!recording.get()) throw new IllegalStateException("Model download stopped.");
        if (partial.length() < 100000000L) throw new IllegalStateException("Whisper model download was incomplete. Press Start to retry.");
        if (!partial.renameTo(destination)) throw new IllegalStateException("Could not save the Whisper model.");
    }

    private void captureLoop() throws Exception {
        int min = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        int chunk = SAMPLE_RATE * 4;
        int bufferSize = Math.max(min, chunk * 2);
        recorder = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, bufferSize);
        if (recorder.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException("Android could not initialize the microphone.");
        short[] pcm = new short[chunk];
        recorder.startRecording();
        notifyListeners("status", status("Whisper Base is ready. Listening offline."));
        while (recording.get()) {
            int offset = 0;
            while (recording.get() && offset < chunk) {
                int read = recorder.read(pcm, offset, chunk - offset);
                if (read < 0) { if (!recording.get()) break; throw new IllegalStateException("Microphone audio capture failed (" + read + ")."); }
                offset += read;
            }
            if (!recording.get()) break;
            double energy = 0;
            float[] samples = new float[offset];
            for (int i = 0; i < offset; i++) { samples[i] = pcm[i] / 32768.0f; energy += samples[i] * samples[i]; }
            double rms = offset > 0 ? Math.sqrt(energy / offset) : 0;
            JSObject level = new JSObject();
            level.put("message", rms > 0.003 ? "Microphone is capturing speech. Processing audio…" : "Microphone is active. Speak clearly toward the phone.");
            notifyListeners("status", level);
            if (offset > 0 && rms > 0.003) {
                if (processing.compareAndSet(false, true)) {
                    notifyListeners("status", status("Audio captured. Whisper is processing while the microphone keeps listening…"));
                    inferenceWorker.execute(() -> {
                        try {
                            String text = nativeTranscribe(samples);
                            if (text != null && !text.trim().isEmpty()) {
                                JSObject result = new JSObject(); result.put("text", text.trim());
                                notifyListeners("transcription", result);
                            } else {
                                notifyListeners("status", status("Audio captured, but Whisper did not detect clear words. Try saying “A one” slowly."));
                            }
                        } catch (Exception e) {
                            Log.e(TAG, "Whisper transcription failed", e);
                            notifyListeners("error", status("Whisper transcription failed: " + (e.getMessage() == null ? "unknown error" : e.getMessage())));
                        } finally {
                            processing.set(false);
                        }
                    });
                } else {
                    notifyListeners("status", status("Microphone is still listening. Whisper is finishing the previous audio chunk…"));
                }
            }
        }
        try { if (recorder.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) recorder.stop(); } catch (Exception ignored) {}
        recorder.release(); recorder = null;
    }

    @PluginMethod
    public void stop(PluginCall call) {
        recording.set(false);
        AudioRecord active = recorder;
        if (active != null) try { active.stop(); } catch (Exception ignored) {}
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        recording.set(false);
        AudioRecord active = recorder;
        if (active != null) try { active.stop(); } catch (Exception ignored) {}
        worker.shutdownNow();
        inferenceWorker.shutdownNow();
        if (modelReady) nativeRelease();
        super.handleOnDestroy();
    }
}
