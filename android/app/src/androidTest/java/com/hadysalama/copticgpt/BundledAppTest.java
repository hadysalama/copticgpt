package com.hadysalama.copticgpt;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.IOException;
import java.io.InputStream;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class BundledAppTest {
    @Test
    public void shipsOfflineStudyAssets() throws IOException {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.hadysalama.copticgpt", appContext.getPackageName());
        assertEquals(0, appContext.getApplicationInfo().flags & ApplicationInfo.FLAG_ALLOW_BACKUP);
        for (String path : new String[] {
            "public/index.html", "public/cross.png", "public/monastery.webp",
            "public/bible/en.json", "public/bible/ar.json", "public/bible/fathers.json",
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
                for (String name : new String[]{"CopticFiles", "CopticLiteRT", "OfflineLibrary", "CopticSpeech"}) {
                    assertNotNull(name, activity.getBridge().getPlugin(name));
                    assertNotNull(name, activity.getBridge().getPlugin(name).getInstance());
                }
                assertFalse(DocumentPolicy.granted(activity, Uri.parse("file:///book.e5pack"), false));
                assertFalse(DocumentPolicy.granted(activity, Uri.parse("https://example.com/book.e5pack"), false));
                Uri own = Uri.parse("content://" + activity.getPackageName() + ".fileprovider/shared/example");
                assertFalse(DocumentPolicy.granted(activity, own, true));
            });
        }
    }
}
