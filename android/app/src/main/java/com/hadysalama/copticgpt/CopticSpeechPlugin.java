package com.hadysalama.copticgpt;

import android.os.Handler;
import android.os.HandlerThread;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

@CapacitorPlugin(name = "CopticSpeech")
public class CopticSpeechPlugin extends Plugin {
    private static final String UNAVAILABLE = "Device speech is unavailable.";
    // Keep binder calls off the UI thread. Initialization, cancellation and
    // progress callbacks all pass through the same queue.
    private final HandlerThread thread = new HandlerThread("CopticSpeech");
    private Handler worker;
    private volatile boolean foreground = true;
    private TextToSpeech engine;
    private boolean ready;
    private long generation;
    private long sequence;
    private final List<PluginCall> waiting = new ArrayList<>();
    private final Map<String, Voice> voices = new TreeMap<>();
    private Utterance current;
    private final Runnable timeout = () -> release(true);

    private static final class Utterance {
        final PluginCall call;
        final String id, token, language;
        final float speed;
        String text;

        Utterance(PluginCall call, String id, String token, String language, String text, float speed) {
            this.call = call;
            this.id = id;
            this.token = token;
            this.language = language;
            this.text = text;
            this.speed = speed;
        }
    }

    @Override
    public void load() {
        thread.start();
        worker = new Handler(thread.getLooper());
    }

    @PluginMethod
    public void languages(PluginCall call) {
        if (!worker.post(() -> {
            waiting.add(call);
            if (!foreground) release(false);
            else if (ready) listLanguages();
            else initialize();
        })) call.resolve(new JSObject().put("languages", new JSArray()));
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String id = call.getString("id");
        String language = call.getString("language");
        String text = call.getString("text");
        call.getData().remove("text");
        Double speed = call.getDouble("speed");
        if (id == null || !id.matches("[a-z0-9-]{1,64}") ||
                language == null || !language.matches("[a-z]{2,3}") ||
                text == null || text.length() >= 2000 || text.trim().isEmpty() ||
                text.length() > TextToSpeech.getMaxSpeechInputLength() ||
                speed == null || !(speed >= 0.85 && speed <= 1.3)) {
            call.reject(UNAVAILABLE);
            return;
        }
        if (!worker.post(() -> {
            cancel();
            current = new Utterance(call, id, Long.toString(++sequence), language, text, speed.floatValue());
            if (!foreground) release(false);
            else if (ready) play();
            else initialize();
        })) call.reject(UNAVAILABLE);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        String id = call.getString("id");
        if (!worker.post(() -> {
            if (current != null && current.id.equals(id)) {
                cancel();
                if (!ready && waiting.isEmpty()) release(false);
            }
            call.resolve();
        })) call.resolve();
    }

    private void initialize() {
        if (engine != null) return;
        long attempt = ++generation;
        try {
            // Android can report failure before the constructor returns.
            engine = new TextToSpeech(getContext().getApplicationContext(),
                status -> worker.post(() -> initialized(attempt, status)));
            worker.postDelayed(timeout, 15000);
        } catch (RuntimeException failure) {
            release(true);
        }
    }

    private void initialized(long attempt, int status) {
        if (attempt != generation) return;
        worker.removeCallbacks(timeout);
        if (!foreground || status != TextToSpeech.SUCCESS) {
            release(foreground);
            return;
        }
        try {
            if (engine.setOnUtteranceProgressListener(listener) != TextToSpeech.SUCCESS) {
                release(true);
                return;
            }
            Set<Voice> installed = engine.getVoices();
            if (installed != null) {
                for (Voice voice : installed) {
                    if (!local(voice)) continue;
                    String language = voice.getLocale().getLanguage().toLowerCase(Locale.ROOT);
                    if (!language.matches("[a-z]{2,3}") || "und".equals(language)) continue;
                    Voice previous = voices.get(language);
                    if (previous == null || voice.getQuality() > previous.getQuality() ||
                            (voice.getQuality() == previous.getQuality() &&
                                voice.getLatency() < previous.getLatency())) {
                        if (engine.isLanguageAvailable(voice.getLocale()) >= TextToSpeech.LANG_AVAILABLE) {
                            voices.put(language, voice);
                        }
                    }
                }
            }
            ready = true;
            listLanguages();
            if (current != null) play();
        } catch (RuntimeException failure) {
            release(true);
        }
    }

    // Selecting an uninstalled voice can trigger Android's download flow.
    private static boolean local(Voice voice) {
        return voice != null && voice.getLocale() != null && !voice.isNetworkConnectionRequired() &&
            voice.getFeatures() != null &&
            !voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);
    }

    private void listLanguages() {
        for (PluginCall call : waiting) {
            call.resolve(new JSObject().put("languages", new JSArray(voices.keySet())));
        }
        waiting.clear();
    }

    private void play() {
        Utterance request = current;
        Voice voice = voices.get(request.language);
        try {
            if (!local(voice) || engine.isLanguageAvailable(voice.getLocale()) < TextToSpeech.LANG_AVAILABLE ||
                    engine.setVoice(voice) != TextToSpeech.SUCCESS) {
                finish(request.token, null);
                return;
            }
            Voice selected = engine.getVoice();
            if (!local(selected) || !voice.getName().equals(selected.getName()) ||
                    engine.setSpeechRate(request.speed) != TextToSpeech.SUCCESS) {
                finish(request.token, null);
                return;
            }
            if (!foreground) {
                release(false);
                return;
            }
            int length = request.text.length();
            int result = engine.speak(request.text, TextToSpeech.QUEUE_FLUSH, null, request.token);
            request.text = null;
            if (result != TextToSpeech.SUCCESS) finish(request.token, null);
            else worker.postDelayed(timeout, 20000L + 250L * length);
        } catch (RuntimeException failure) {
            release(true);
        }
    }

    private final UtteranceProgressListener listener = new UtteranceProgressListener() {
        @Override public void onStart(String token) {}
        @Override public void onDone(String token) { worker.post(() -> finish(token, true)); }
        @Override public void onStop(String token, boolean interrupted) { worker.post(() -> finish(token, false)); }
        @Override public void onError(String token) { worker.post(() -> finish(token, null)); }
        @Override public void onError(String token, int code) { onError(token); }
    };

    // Private tokens keep late callbacks from a stopped engine or sentence
    // separate even if the caller reuses the same ID for its next sentence.
    private void finish(String token, Boolean completed) {
        if (current == null || !current.token.equals(token)) return;
        Utterance request = current;
        current = null;
        if (ready) worker.removeCallbacks(timeout);
        if (completed == null) request.call.reject(UNAVAILABLE);
        else request.call.resolve(new JSObject().put("completed", completed));
    }

    private void cancel() {
        if (current == null) return;
        finish(current.token, false);
        if (ready) {
            try {
                if (engine.stop() != TextToSpeech.SUCCESS) release(false);
            } catch (RuntimeException ignored) {
                release(false);
            }
        }
    }

    private void release(boolean failed) {
        ++generation;
        worker.removeCallbacks(timeout);
        if (current != null) finish(current.token, failed ? null : Boolean.FALSE);
        ready = false;
        voices.clear();
        listLanguages();
        if (engine != null) {
            try { engine.stop(); } catch (RuntimeException ignored) {}
            try { engine.shutdown(); } catch (RuntimeException ignored) {}
            engine = null;
        }
    }

    @Override
    protected void handleOnStart() {
        foreground = true;
    }

    @Override
    protected void handleOnStop() {
        foreground = false;
        worker.post(() -> release(false));
    }

    @Override
    protected void handleOnDestroy() {
        foreground = false;
        worker.post(() -> release(false));
        thread.quitSafely();
    }
}
