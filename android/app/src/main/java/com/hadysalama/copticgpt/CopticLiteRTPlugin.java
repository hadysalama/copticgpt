package com.hadysalama.copticgpt;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.net.Uri;
import android.os.CancellationSignal;
import android.os.StatFs;
import android.provider.OpenableColumns;
import android.util.AtomicFile;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** A single CPU model, with fresh text-only conversation state for each question. */
@CapacitorPlugin(name = "CopticLiteRT")
public class CopticLiteRTPlugin extends Plugin {
    private static final String PICK_ERROR =
        "Could not load this model. Choose a compatible native .litertlm file under 4 GiB and check free space.";
    private static final String GENERATE_ERROR =
        "Could not answer locally. Try a shorter prompt or a smaller CPU model.";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelled = new AtomicBoolean();
    private final Object lifecycle = new Object();
    private boolean foreground = true;
    private boolean busy;
    private PluginCall picking;
    private volatile CancellationSignal importing;
    private ActivityResultLauncher<Intent> picker;

    // Only the worker thread touches the model and engine.
    private File directory;
    private AtomicFile selection;
    private File model;
    private String displayName;
    private volatile NativeGemma engine;

    @Override
    public void load() {
        directory = new File(getContext().getNoBackupFilesDir(), "litert");
        selection = new AtomicFile(new File(directory, "selection"));
        worker.execute(this::restore);
        picker = bridge.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            PluginCall call;
            synchronized (lifecycle) {
                call = picking;
                picking = null;
            }
            if (call == null) return;
            Uri uri = result.getData() == null ? null : result.getData().getData();
            if (cancelled.get() || result.getResultCode() != Activity.RESULT_OK || uri == null) {
                done();
                call.resolve(new JSObject().put("installed", false));
                return;
            }
            worker.execute(() -> install(call, uri));
        });
    }

    private void restore() {
        if (!directory.exists() && !directory.mkdirs()) return;
        try (DataInputStream in = new DataInputStream(selection.openRead())) {
            File saved = new File(directory, UUID.fromString(in.readUTF()) + ".litertlm");
            String name = in.readUTF();
            if (saved.isFile() && LiteModelFile.allowed(name, saved.length())) {
                model = saved;
                displayName = name;
            }
        } catch (IOException | IllegalArgumentException absent) {
            // Missing metadata is expected before the first import.
        }
        // Leave the last model alone if the selection exists but could not be read.
        if (model == null && selection.getBaseFile().exists()) return;
        // An interrupted copy has no active selection. Reclaim only our own staging files.
        File[] files = directory.listFiles();
        if (files != null) {
            for (File file : files) {
                if (file.getName().endsWith(".litertlm") && !file.equals(model)) file.delete();
            }
        }
    }

    private boolean begin(PluginCall call) {
        synchronized (lifecycle) {
            if (!foreground || busy || worker.isShutdown()) {
                call.reject("Finish the current on-device task first.");
                return false;
            }
            busy = true;
            cancelled.set(false);
            return true;
        }
    }

    // A queued Capacitor call can reach us just as the Activity is destroyed.
    private void submit(PluginCall call, Runnable work) {
        synchronized (lifecycle) {
            if (worker.isShutdown()) call.reject("Reopen the app to use the device model.");
            else worker.execute(work);
        }
    }

    private void done() {
        synchronized (lifecycle) {
            busy = false;
        }
    }

    private JSObject details() {
        boolean installed = model != null && model.isFile();
        JSObject result = new JSObject().put("installed", installed);
        if (installed) result.put("name", displayName).put("size", model.length());
        return result;
    }

    @PluginMethod
    public void status(PluginCall call) {
        submit(call, () -> call.resolve(details()));
    }

    @PluginMethod
    public void pick(PluginCall call) {
        synchronized (lifecycle) {
            if (!begin(call)) return;
            picking = call;
        }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*").putExtra(Intent.EXTRA_LOCAL_ONLY, true);
        bridge.executeOnMainThread(() -> {
            synchronized (lifecycle) {
                if (picking != call) return;
                if (!foreground || cancelled.get()) {
                    picking = null;
                    busy = false;
                    call.resolve(new JSObject().put("installed", false));
                    return;
                }
            }
            try {
                picker.launch(intent);
            } catch (RuntimeException unavailable) {
                synchronized (lifecycle) {
                    picking = null;
                }
                done();
                call.reject("The Android document picker is unavailable.");
            }
        });
    }

    private void install(PluginCall call, Uri uri) {
        String id = UUID.randomUUID().toString();
        File candidate = new File(directory, id + ".litertlm");
        CancellationSignal io = new CancellationSignal();
        importing = io;
        try {
            if (cancelled.get()) throw new CancellationException();
            if (!DocumentPolicy.granted(getContext(), uri, false)) throw new IOException();
            String name;
            long size;
            String[] columns = {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
            var resolver = getContext().getContentResolver();
            try (Cursor meta = resolver.query(uri, columns, null, null, null, io)) {
                if (meta == null || !meta.moveToFirst()) throw new IOException();
                name = meta.getString(meta.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME));
                size = meta.getLong(meta.getColumnIndexOrThrow(OpenableColumns.SIZE));
            }
            if (!LiteModelFile.allowed(name, size)) throw new IOException();
            long available = new StatFs(directory.getAbsolutePath()).getAvailableBytes();
            if (!LiteModelFile.fitsStorage(size, available)) {
                call.reject("Free enough Android storage for a private copy of this model.");
                return;
            }
            // Check before copying gigabytes. Keep the previous model on disk.
            closeEngine();
            checkMemory(size);
            // Propagate Stop to the document provider while metadata or open is
            // pending. LiteModelFile observes cancellation between copy blocks.
            try (AssetFileDescriptor file = resolver.openAssetFileDescriptor(uri, "r", io)) {
                if (file == null) throw new IOException();
                try (InputStream input = file.createInputStream()) {
                    LiteModelFile.copy(input, candidate, size, cancelled);
                }
            }
            if (cancelled.get()) throw new CancellationException();
            openEngine(candidate);
            // Commit only after successful initialization. The old file stays usable on failure.
            if (cancelled.get()) throw new CancellationException();
            FileOutputStream output = selection.startWrite();
            try {
                DataOutputStream metadata = new DataOutputStream(output);
                metadata.writeUTF(id);
                metadata.writeUTF(name);
                metadata.flush();
                if (cancelled.get()) throw new CancellationException();
                selection.finishWrite(output);
            } catch (IOException | RuntimeException error) {
                selection.failWrite(output);
                throw error;
            }
            File previous = model;
            model = candidate;
            displayName = name;
            if (previous != null) previous.delete();
            call.resolve(details());
        } catch (Exception | LinkageError | OutOfMemoryError failure) {
            closeEngine();
            if (cancelled.get()) call.resolve(new JSObject().put("installed", false));
            else call.reject(PICK_ERROR);
        } finally {
            importing = null;
            if (!candidate.equals(model)) candidate.delete();
            done();
        }
    }

    private int checkMemory(long size) throws IOException {
        if (cancelled.get()) throw new CancellationException();
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        getContext().getSystemService(ActivityManager.class).getMemoryInfo(memory);
        if (memory.lowMemory || !LiteModelFile.fitsMemory(size, memory.totalMem, memory.availMem,
                memory.threshold)) throw new IOException();
        return memory.totalMem < 6L * 1024 * 1024 * 1024 ? 2048 : 4096;
    }

    private void openEngine(File file) throws IOException {
        long size = file.length();
        engine = new NativeGemma(file.getAbsolutePath(), checkMemory(size), size >= 2L * 1024 * 1024 * 1024);
    }

    @PluginMethod
    public void generate(PluginCall call) {
        String system = call.getString("system", "");
        String prompt = call.getString("prompt", "");
        call.getData().remove("system");
        call.getData().remove("prompt");
        if (prompt.trim().isEmpty() || system.length() + prompt.length() > 12000) {
            call.reject("Provide a shorter question and context.");
            return;
        }
        if (!begin(call)) return;
        submit(call, () -> {
            try {
                if (model == null || !model.isFile()) throw new IOException();
                if (engine == null) openEngine(model);
                if (cancelled.get()) throw new CancellationException();
                String answer = engine.answer(system, prompt, cancelled);
                if (cancelled.get() || answer.isEmpty()) throw new IOException();
                call.resolve(new JSObject().put("text", answer));
            } catch (Exception | LinkageError | OutOfMemoryError failure) {
                closeEngine();
                call.reject(cancelled.get() ? "Generation stopped." : GENERATE_ERROR);
            } finally {
                done();
            }
        });
    }

    private void interrupt() {
        synchronized (lifecycle) {
            cancelled.set(true);
            CancellationSignal io = importing;
            if (io != null) io.cancel();
            NativeGemma current = engine;
            if (current != null) {
                try {
                    current.cancel();
                } catch (RuntimeException ignored) {
                    // A completed response is still discarded when cancelled.
                }
            }
        }
    }

    private void closeEngine() {
        if (engine == null) return;
        try {
            engine.close();
        } catch (RuntimeException | LinkageError ignored) {
            // Initialization may already have released the native engine.
        }
        engine = null;
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        interrupt();
        call.resolve();
    }

    @PluginMethod
    public void unload(PluginCall call) {
        interrupt();
        submit(call, () -> {
            closeEngine();
            call.resolve();
        });
    }

    @PluginMethod
    public void remove(PluginCall call) {
        interrupt();
        submit(call, () -> {
            closeEngine();
            if (model != null && model.exists() && !model.delete()) {
                call.reject("Could not remove the model. Try again.");
                return;
            }
            selection.delete();
            model = null;
            displayName = null;
            call.resolve();
        });
    }

    @Override
    protected void handleOnStart() {
        synchronized (lifecycle) {
            foreground = true;
        }
    }

    @Override
    protected void handleOnStop() {
        synchronized (lifecycle) {
            foreground = false;
            // The system file picker can stop our Activity. Keep its pending
            // result alive, but release any previously loaded model in memory.
            if (picking == null) interrupt();
            if (!worker.isShutdown()) worker.execute(this::closeEngine);
        }
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (lifecycle) {
            foreground = false;
            picking = null;
            interrupt();
            if (!worker.isShutdown()) {
                worker.execute(this::closeEngine);
                worker.shutdown();
            }
        }
    }
}
