package com.hadysalama.copticgpt;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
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
        for (String path : new String[] {"public/index.html", "public/cross.svg", "public/monastery.webp"}) {
            try (InputStream asset = appContext.getAssets().open(path)) {
                assertTrue(path, asset.read() >= 0);
            }
        }
    }
}
