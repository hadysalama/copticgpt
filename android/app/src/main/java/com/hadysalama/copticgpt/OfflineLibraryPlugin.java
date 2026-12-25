package com.hadysalama.copticgpt;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;

/** One temporary Android document grant. Only its opaque id is usable by the web client. */
@CapacitorPlugin(name = "OfflineLibrary")
public class OfflineLibraryPlugin extends Plugin {
    private static final String[] COLUMNS = { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
    private static final String INVALID = "Choose a readable Epignosis library in Import library from Files.";
    private String id;
    private String name;
    private int size;
    private Uri document;
    private InputStream stream;
    private int position;
    private boolean destroyed;

    void receive(Intent intent) {
        // The Capacitor plugin queue serializes access to the stream off the UI thread.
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
                document = uri;
                id = UUID.randomUUID().toString();
                size = (int) bytes;
                name = title;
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
        if (!DocumentPolicy.permitsRead(id, call.getString("id"), size, offset, length)) {
            call.reject("Invalid library read request.");
            return;
        }
        try {
            // Cloud providers may return a pipe. Keep the sequential read path
            // streaming and reopen only for a backwards seek.
            if (stream == null || offset < position) {
                closeStream();
                stream = getContext().getContentResolver().openInputStream(document);
                if (stream == null) throw new IOException();
            }
            while (position < offset) {
                long skipped = stream.skip(offset - position);
                if (skipped == 0) {
                    if (stream.read() == -1) throw new IOException();
                    skipped = 1;
                }
                position += (int) skipped;
            }
            byte[] data = new byte[length];
            while (position < offset + length) {
                int count = stream.read(data, position - offset, offset + length - position);
                if (count < 1) throw new IOException();
                position += count;
            }
            call.resolve(new JSObject().put("base64", Base64.encodeToString(data, Base64.NO_WRAP)));
        } catch (IOException | RuntimeException error) {
            closeStream();
            call.reject(INVALID);
        }
    }

    @PluginMethod
    public void finish(PluginCall call) {
        if (id != null && id.equals(call.getString("id"))) release();
        call.resolve();
    }

    private void closeStream() {
        if (stream != null) {
            try {
                stream.close();
            } catch (IOException ignored) {
                // A provider may already have closed the stream.
            }
        }
        stream = null;
        position = 0;
    }

    private void release() {
        closeStream();
        id = null;
        name = null;
        document = null;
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
