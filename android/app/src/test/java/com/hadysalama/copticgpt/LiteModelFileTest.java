package com.hadysalama.copticgpt;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.CancellationException;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class LiteModelFileTest {
    @Rule public TemporaryFolder folder = new TemporaryFolder();

    private static byte[] fixture(String tag) {
        ByteBuffer model = ByteBuffer.allocate(LiteModelFile.PREFIX + 512).order(ByteOrder.LITTLE_ENDIAN);
        model.put("LITERTLM".getBytes(StandardCharsets.US_ASCII));
        model.putInt(8, 1);
        model.putLong(24, 128);
        model.position(32);
        model.put(tag.getBytes(StandardCharsets.US_ASCII));
        return model.array();
    }

    @Test
    public void onlyNativeFileNamesAndBoundedSizesAreEligible() {
        assertTrue(LiteModelFile.allowed("gemma-4-E2B-it.litertlm", 2481831936L));
        assertTrue(LiteModelFile.allowed("gemma-4-E4B-it.litertlm", 3486040064L));
        assertFalse(LiteModelFile.allowed("../gemma.litertlm", 2481831936L));
        assertFalse(LiteModelFile.allowed("gemma-4-E2B-it-web.litertlm", 2481831936L));
        assertFalse(LiteModelFile.allowed("gemma-4-E2B-it-GPU.litertlm", 2481831936L));
        assertFalse(LiteModelFile.allowed("gemma.mediatek.mt6993.litertlm", 554663936L));
        assertFalse(LiteModelFile.allowed("gemma-4-E2B-it.gguf", 2481831936L));
        assertFalse(LiteModelFile.allowed("gemma.litertlm", LiteModelFile.MAX_SIZE + 1));
        assertFalse(LiteModelFile.allowed("gemma.litertlm", 0));
    }

    @Test
    public void resourceChecksKeep64BitSizesAndHeadroomBeforeOpeningAnEngine() {
        long mib = 1024L * 1024;
        long gib = 1024 * mib;
        long e4b = 3486040064L;
        assertTrue(LiteModelFile.fitsStorage(4 * gib, 4 * gib + 128 * mib));
        assertFalse(LiteModelFile.fitsStorage(4 * gib, 4 * gib + 128 * mib - 1));
        assertFalse(LiteModelFile.fitsStorage(Long.MAX_VALUE, Long.MAX_VALUE));
        assertTrue(LiteModelFile.fitsMemory(e4b, 8 * gib, 4 * gib, 512 * mib));
        assertFalse(LiteModelFile.fitsMemory(e4b, 4 * gib, 4 * gib, 512 * mib));
        assertFalse(LiteModelFile.fitsMemory(e4b, 8 * gib, 2 * gib, 512 * mib));
        assertTrue(LiteModelFile.fitsMemory(343 * mib, 4 * gib, 2 * gib, 512 * mib));
        assertFalse(LiteModelFile.fitsMemory(343 * mib, 4 * gib, 256 * mib, 512 * mib));
    }

    @Test
    public void aLargeAdvertisedSizeDoesNotAllocateItsWeightInMemoryOrIgnoreMidCopyStop()
            throws IOException {
        File file = folder.newFile("candidate.litertlm");
        AtomicBoolean cancel = new AtomicBoolean();
        byte[] source = fixture("tf_lite_prefill_decode");
        var stream = new ByteArrayInputStream(source) {
            @Override public int read(byte[] bytes, int offset, int length) {
                assertTrue(length <= 1024 * 1024);
                int read = super.read(bytes, offset, Math.min(321, length));
                if (pos > LiteModelFile.PREFIX) cancel.set(true);
                return read;
            }
        };
        assertThrows(CancellationException.class, () ->
            LiteModelFile.copy(stream, file, 3486040064L, cancel));
        assertEquals(LiteModelFile.PREFIX + 321, file.length());
        assertTrue(stream.available() > 0);
    }

    @Test
    public void invalidMagicVersionOffsetsAndRenamedWebFilesFailBeforeInitialization() {
        byte[] nativeModel = fixture("tf_lite_prefill_decode");
        assertTrue(LiteModelFile.validHeader(nativeModel, nativeModel.length));
        assertFalse(LiteModelFile.validHeader(fixture("tf_lite_artisan_text_decoder"), nativeModel.length));
        assertFalse(LiteModelFile.validHeader(nativeModel, 128));
        nativeModel[8] = 2;
        assertFalse(LiteModelFile.validHeader(nativeModel, nativeModel.length));
        nativeModel[8] = 1;
        nativeModel[0] = 0;
        assertFalse(LiteModelFile.validHeader(nativeModel, nativeModel.length));
    }

    @Test
    public void stagingCopiesExactlyTheDeclaredBytesOrFails() throws IOException {
        byte[] source = fixture("tf_lite_prefill_decode");
        File file = folder.newFile("candidate.litertlm");
        AtomicBoolean cancel = new AtomicBoolean();
        LiteModelFile.copy(new ByteArrayInputStream(source), file, source.length, cancel);
        assertArrayEquals(source, Files.readAllBytes(file.toPath()));
        for (int reportedSize : new int[]{source.length - 1, source.length + 1}) {
            assertThrows(IOException.class, () -> LiteModelFile.copy(
                new ByteArrayInputStream(source), file, reportedSize, cancel));
        }
        cancel.set(true);
        assertThrows(CancellationException.class, () -> LiteModelFile.copy(
            new ByteArrayInputStream(source), file, source.length, cancel));
    }
}
