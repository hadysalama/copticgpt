package com.hadysalama.copticgpt;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.graphics.drawable.AdaptiveIconDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.LayerDrawable;
import android.net.Uri;
import android.os.Build;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class BundledAppTest {
    @Test
    public void hasCopticLauncherArtworkForThisAndroidVersion() {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        Drawable icon = context.getDrawable(R.mipmap.ic_launcher);
        assertNotNull(icon);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            assertTrue(icon instanceof LayerDrawable);
            assertEquals(2, ((LayerDrawable) icon).getNumberOfLayers());
            return;
        }
        assertTrue(icon instanceof AdaptiveIconDrawable);
        AdaptiveIconDrawable adaptive = (AdaptiveIconDrawable) icon;
        assertNotNull(adaptive.getBackground());
        assertNotNull(adaptive.getForeground());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            assertNotNull(adaptive.getMonochrome());
        }
    }

    @Test
    public void shipsOfflineStudyAssets() throws IOException {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.hadysalama.copticgpt", appContext.getPackageName());
        assertEquals(0, appContext.getApplicationInfo().flags & ApplicationInfo.FLAG_ALLOW_BACKUP);
        for (String path : new String[] {
            "public/index.html", "public/cross.png", "public/monastery.webp",
            "public/bible/en.json", "public/bible/ar.json", "public/bible/cop.json", "public/bible/fathers.json",
            "public/fonts/NotoSansCoptic-Regular.ttf", "public/fonts/OFL.txt",
            "public/runtime/voice-v1/transformers.min.js", "public/runtime/voice-v1/ort.min.js",
            "public/runtime/voice-v1/ort-wasm-simd-threaded.jsep.wasm"
        }) {
            try (InputStream asset = appContext.getAssets().open(path)) {
                assertTrue(path, asset.read() >= 0);
            }
        }
    }

    @Test
    public void registersLocalPluginsAndRejectsLocalPaths() {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                assertEquals("https://localhost", activity.getBridge().getLocalUrl());
                for (String name : new String[]{"CopticFiles", "OfflineLibrary", "CopticSpeech"}) {
                    assertNotNull(name, activity.getBridge().getPlugin(name));
                    assertNotNull(name, activity.getBridge().getPlugin(name).getInstance());
                }
                var model = activity.getBridge().getPlugin("CopticLiteRT");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    assertNotNull(model);
                    assertTrue(model.getInstance() instanceof CopticLiteRTPlugin);
                } else {
                    assertNull(model);
                }
                assertFalse(DocumentPolicy.granted(activity, Uri.parse("file:///book.e5pack"), false));
                assertFalse(DocumentPolicy.granted(activity, Uri.parse("https://example.com/book.e5pack"), false));
                Uri own = Uri.parse("content://" + activity.getPackageName() + ".fileprovider/shared/example");
                assertFalse(DocumentPolicy.granted(activity, own, true));
            });
        }
    }

    // No document picker, model installation, microphone or network needed.
    @Test
    @androidx.test.filters.SdkSuppress(minSdkVersion = 26)
    public void modelBridgeRefusesBackgroundWorkAndSurvivesRelaunch() throws InterruptedException {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            AtomicReference<CopticLiteRTPlugin> current = new AtomicReference<>();
            scenario.onActivity(activity -> current.set((CopticLiteRTPlugin)
                activity.getBridge().getPlugin("CopticLiteRT").getInstance()));
            scenario.moveToState(Lifecycle.State.CREATED);
            JSObject data = new JSObject().put("system", "Test").put("prompt", "Test");
            CountDownLatch rejected = new CountDownLatch(1);
            current.get().generate(new PluginCall(null, "CopticLiteRT", "-1", "generate", data) {
                @Override public void reject(String reason) { rejected.countDown(); }
            });
            assertEquals(0, rejected.getCount());
            assertFalse(data.has("prompt"));
            assertFalse(data.has("system"));
            scenario.moveToState(Lifecycle.State.RESUMED);
            scenario.recreate();
            CountDownLatch ready = new CountDownLatch(1);
            scenario.onActivity(activity -> {
                var plugin = (CopticLiteRTPlugin) activity.getBridge().getPlugin("CopticLiteRT").getInstance();
                plugin.status(new PluginCall(null, "CopticLiteRT", "-1", "status", new JSObject()) {
                    @Override public void resolve(JSObject state) {
                        if (state.opt("installed") instanceof Boolean) ready.countDown();
                    }
                });
            });
            assertTrue(ready.await(10, TimeUnit.SECONDS));
        }
    }
}
