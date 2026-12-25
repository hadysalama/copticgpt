package com.hadysalama.copticgpt;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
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
    // Hold one small export in memory. Never serialize file bytes into Android's saved state.
    private PluginCall pending;
    private byte[] contents;

    @Override
    public void load() {
        create = bridge.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(),
            result -> bridge.execute(() -> complete(result)));
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        if (pending != null) {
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
            contents = bytes;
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
                    contents = null;
                    call.reject("The Android document picker is unavailable.");
                });
            }
        });
    }

    private void complete(ActivityResult result) {
        PluginCall call = pending;
        byte[] data = contents;
        pending = null;
        contents = null;
        if (call == null || data == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        Uri uri = result.getData() == null ? null : result.getData().getData();
        try {
            if (!DocumentPolicy.granted(getContext(), uri, true)) throw new IOException();
            try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException();
                out.write(data);
            }
            call.resolve(new JSObject().put("saved", true));
        } catch (IOException | RuntimeException failure) {
            call.reject("Could not save the document. Check storage and try again.");
        }
    }
}
