package com.hadysalama.copticgpt;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.widget.Toast;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "CopticFiles")
public class CopticFilesPlugin extends Plugin {
    private ActivityResultLauncher<Intent> create;
    private static final String STATE = "coptic.export";
    private PluginCall pending;
    private volatile String exportId;
    private PendingExport files;

    @Override
    public void load() {
        files = new PendingExport(getContext().getNoBackupFilesDir());
        var registry = getActivity().getSavedStateRegistry();
        Bundle restored = registry.consumeRestoredStateForKey(STATE);
        exportId = restored == null ? null : restored.getString("id");
        registry.registerSavedStateProvider(STATE, () -> {
            Bundle state = new Bundle();
            state.putString("id", exportId);
            return state;
        });
        bridge.execute(() -> files.recover(exportId));
        create = bridge.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(),
            result -> bridge.execute(() -> complete(result)));
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        if (exportId != null) {
            call.reject("Finish the current export before saving another file.");
            return;
        }
        String name = call.getString("name");
        String mime = call.getString("mimeType");
        String encoded = call.getString("base64");
        call.getData().remove("base64");
        if (!DocumentPolicy.export(name, mime) || encoded == null) {
            call.reject("Choose an Office document or ZIP archive.");
            return;
        }
        if (encoded.length() > DocumentPolicy.MAX_ENCODED) {
            call.reject("Android exports are limited to 8 MiB.");
            return;
        }
        try {
            byte[] bytes = Base64.decode(encoded, Base64.NO_WRAP);
            if (bytes.length > DocumentPolicy.MAX_EXPORT) {
                call.reject("Android exports are limited to 8 MiB.");
                return;
            }
            if (bytes.length < 4 || bytes[0] != 'P' || bytes[1] != 'K' || bytes[2] != 3 || bytes[3] != 4) {
                call.reject("The document could not be opened.");
                return;
            }
            exportId = files.stage(bytes);
        } catch (IOException storage) {
            call.reject("Could not prepare the document. Check storage and try again.");
            return;
        } catch (IllegalArgumentException invalid) {
            call.reject("The document could not be opened.");
            return;
        }
        pending = call;
        Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name);
        bridge.executeOnMainThread(() -> {
            try {
                create.launch(picker);
            } catch (RuntimeException unavailable) {
                bridge.execute(() -> {
                    pending = null;
                    files.discard(exportId);
                    exportId = null;
                    call.reject("The Android document picker is unavailable.");
                });
            }
        });
    }

    private void complete(ActivityResult result) {
        PluginCall call = pending;
        String id = exportId;
        pending = null;
        exportId = null;
        try {
            if (result.getResultCode() != Activity.RESULT_OK) {
                if (call != null) call.resolve(new JSObject().put("saved", false));
                else restoredNotice("Save canceled.");
                return;
            }
            Uri uri = result.getData() == null ? null : result.getData().getData();
            if (!DocumentPolicy.granted(getContext(), uri, true)) throw new IOException();
            // Validate staging before opening or truncating the destination.
            byte[] data = files.read(id);
            try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException();
                out.write(data);
            }
            if (call != null) call.resolve(new JSObject().put("saved", true));
            else restoredNotice("File saved.");
        } catch (IOException | RuntimeException failure) {
            if (call != null) call.reject("Could not save the document. Check storage and try again.");
            else restoredNotice("Save interrupted. Open the document and try again.");
        } finally {
            files.discard(id);
        }
    }

    // After Android restores the picker, the original WebView no longer exists.
    private void restoredNotice(String message) {
        bridge.executeOnMainThread(() -> Toast.makeText(getContext(), message, Toast.LENGTH_LONG).show());
    }
}
