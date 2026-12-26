package com.hadysalama.copticgpt;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private DocumentChromeClient documents;

    @Override
    protected void onCreate(Bundle state) {
        SplashScreen.installSplashScreen(this);
        // Keep file URIs out of Capacitor's launch URL and appUrlOpen events.
        Intent launch = getIntent();
        boolean library = isLibraryIntent(launch);
        if (library) setIntent(new Intent(Intent.ACTION_MAIN));
        registerPlugin(CopticFilesPlugin.class);
        registerPlugin(OfflineLibraryPlugin.class);
        // In 0.21.0 both liblitertlm_jni.so binaries were built for API 26.
        // Older phones retain the other tools without advertising this engine.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) registerPlugin(CopticLiteRTPlugin.class);
        registerPlugin(CopticSpeechPlugin.class);
        super.onCreate(state);
        if (bridge == null) return;
        documents = new DocumentChromeClient(bridge);
        bridge.getWebView().setWebChromeClient(documents);
        if (library && state == null) receiveLibrary(launch);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        if (isLibraryIntent(intent)) {
            super.onNewIntent(new Intent(Intent.ACTION_MAIN));
            receiveLibrary(intent);
        } else {
            super.onNewIntent(intent);
        }
    }

    private boolean isLibraryIntent(Intent intent) {
        return intent != null && (Intent.ACTION_SEND.equals(intent.getAction()) ||
            (Intent.ACTION_VIEW.equals(intent.getAction()) && "content".equals(intent.getScheme())));
    }

    private void receiveLibrary(Intent intent) {
        if (bridge == null) return;
        var handle = bridge.getPlugin("OfflineLibrary");
        if (handle != null && handle.getInstance() instanceof OfflineLibraryPlugin plugin) {
            plugin.receive(intent);
        }
    }

    @Override
    public void onDestroy() {
        if (documents != null) documents.cancel();
        super.onDestroy();
    }
}
