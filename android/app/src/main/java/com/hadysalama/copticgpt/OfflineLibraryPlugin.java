package com.hadysalama.copticgpt;

import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.net.Uri;
import android.os.CancellationSignal;
import android.provider.OpenableColumns;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** One temporary Android document grant. Only its opaque id is usable by the web client. */
@CapacitorPlugin(name = "OfflineLibrary")
public class OfflineLibraryPlugin extends Plugin {
    private static final String[] COLUMNS = { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
    private static final String INVALID = "Choose a readable Epignosis library in Import library from Files.";
    private String id;
    private String name;
    private int size;
    private LibraryStream stream;
    private CancellationSignal opening;
    private ExecutorService reads;
    private PluginCall reading;
    private boolean destroyed;

    void receive(Intent intent) {
        // Only the Capacitor queue changes the pending offer and active call.
        bridge.execute(() -> inspect(intent));
    }

    @SuppressWarnings("deprecation")
    private void inspect(Intent intent) {
        if (destroyed) return;
        if (id != null) {
            notifyListeners("available", new JSObject().put("error", "Finish the current library import first."));
            return;
        }
        try {
            Uri uri = Intent.ACTION_SEND.equals(intent.getAction()) ?
                intent.getParcelableExtra(Intent.EXTRA_STREAM) : intent.getData();
            if (!DocumentPolicy.granted(getContext(), uri, false)) throw new IOException();
            try (Cursor meta = getContext().getContentResolver().query(uri, COLUMNS, null, null, null)) {
                if (meta == null || !meta.moveToFirst()) throw new IOException();
                String title = meta.getString(meta.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME));
                long bytes = meta.getLong(meta.getColumnIndexOrThrow(OpenableColumns.SIZE));
                if (!DocumentPolicy.library(title, bytes)) throw new IOException();
                id = UUID.randomUUID().toString();
                size = (int) bytes;
                name = title;
                var resolver = getContext().getContentResolver();
                var signal = new CancellationSignal();
                opening = signal;
                reads = Executors.newSingleThreadExecutor();
                stream = new LibraryStream(() -> {
                    AssetFileDescriptor file = resolver.openAssetFileDescriptor(uri, "r", signal);
                    if (file == null) throw new IOException();
                    try {
                        return file.createInputStream(); // Closing this stream owns the descriptor.
                    } catch (IOException | RuntimeException error) {
                        file.close();
                        throw error;
                    }
                });
            }
            // Only metadata is inspected here. The app must ask before reading the file.
            notifyListeners("available", new JSObject(), true);
        } catch (IOException | RuntimeException unreadable) {
            release();
            notifyListeners("available", new JSObject().put("error", INVALID), true);
        }
    }

    @PluginMethod
    public void pending(PluginCall call) {
        JSObject result = new JSObject();
        if (id != null) result.put("id", id).put("name", name).put("size", size);
        call.resolve(result);
    }

    @PluginMethod
    public void read(PluginCall call) {
        int offset = call.getInt("offset", -1);
        int length = call.getInt("length", -1);
        if (reading != null || !DocumentPolicy.permitsRead(id, call.getString("id"), size, offset, length)) {
            call.reject("Invalid library read request.");
            return;
        }
        // A blocked cloud provider must not monopolize the shared plugin queue.
        reading = call;
        LibraryStream selected = stream;
        reads.execute(() -> {
            try {
                String bytes = Base64.encodeToString(selected.read(offset, length), Base64.NO_WRAP);
                bridge.execute(() -> complete(call, bytes));
            } catch (IOException | RuntimeException error) {
                bridge.execute(() -> complete(call, null));
            }
        });
    }

    private void complete(PluginCall call, String bytes) {
        if (reading != call) return;
        reading = null;
        if (bytes == null) call.reject(INVALID);
        else call.resolve(new JSObject().put("base64", bytes));
    }

    @PluginMethod
    public void finish(PluginCall call) {
        if (id != null && id.equals(call.getString("id"))) release();
        call.resolve();
    }

    private void release() {
        if (reading != null) reading.reject("Import canceled.");
        reading = null;
        if (reads != null) reads.shutdownNow();
        reads = null;
        LibraryStream old = stream;
        CancellationSignal signal = opening;
        if (old != null) {
            new Thread(() -> {
                try (old) {
                    signal.cancel();
                } catch (IOException | RuntimeException ignored) {
                    // A provider may already have closed the stream.
                }
            }, "CopticLibraryClose").start();
        }
        stream = null;
        opening = null;
        id = null;
        name = null;
        size = 0;
    }

    @Override
    protected void handleOnDestroy() {
        // Bridge drains its task queue with quitSafely after this callback.
        bridge.execute(() -> {
            destroyed = true;
            release();
        });
    }
}
