package com.hadysalama.copticgpt;

import android.net.Uri;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;

/** Uses Android's document picker even for extensions without a registered MIME type. */
final class DocumentChromeClient extends BridgeWebChromeClient {
    private final ActivityResultLauncher<String[]> picker;
    private ValueCallback<Uri[]> callback;
    private final Bridge bridge;

    DocumentChromeClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
        picker = bridge.registerForActivityResult(new ActivityResultContracts.OpenDocument(), uri -> {
            ValueCallback<Uri[]> waiting = callback;
            callback = null;
            if (waiting == null) return;
            boolean allowed = DocumentPolicy.granted(bridge.getContext(), uri, false);
            waiting.onReceiveValue(allowed ? new Uri[] { uri } : null);
        });
    }

    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
        if (callback != null || params.getMode() != FileChooserParams.MODE_OPEN ||
                !isAppOrigin(Uri.parse(view.getUrl() == null ? "" : view.getUrl()))) {
            result.onReceiveValue(null);
            return true;
        }
        callback = result;
        try {
            // .gguf and .e5pack often arrive as generic binary streams. The app
            // checks the actual file contents and integrity before installing.
            picker.launch(new String[] {"*/*"});
        } catch (RuntimeException unavailable) {
            cancel();
        }
        return true;
    }

    private boolean isAppOrigin(Uri origin) {
        Uri local = Uri.parse(bridge.getLocalUrl());
        return origin != null && local.getScheme().equals(origin.getScheme()) &&
            local.getAuthority().equals(origin.getAuthority());
    }

    @Override
    public void onPermissionRequest(PermissionRequest request) {
        String[] resources = request.getResources();
        if (resources.length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0]) &&
                isAppOrigin(request.getOrigin())) {
            super.onPermissionRequest(request);
        } else {
            request.deny();
        }
    }

    void cancel() {
        ValueCallback<Uri[]> waiting = callback;
        callback = null;
        if (waiting != null) waiting.onReceiveValue(null);
    }
}
