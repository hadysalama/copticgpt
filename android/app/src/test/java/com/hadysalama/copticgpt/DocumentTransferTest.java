package com.hadysalama.copticgpt;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class DocumentTransferTest {
    @Rule public TemporaryFolder folder = new TemporaryFolder();

    @Test
    public void restartUsesOnlyTheSavedIdAndCleansUpOtherExports() throws IOException {
        PendingExport original = new PendingExport(folder.getRoot());
        byte[] contents = {'P', 'K', 3, 4, 0, 12, -1};
        String abandoned = original.stage(contents);
        String selected = original.stage(contents);
        PendingExport restored = new PendingExport(folder.getRoot());
        restored.recover(selected);
        assertThrows(IOException.class, () -> restored.read(abandoned));
        assertThrows(IOException.class, () -> restored.read("../" + selected));
        assertArrayEquals(contents, restored.read(selected));
        restored.discard(selected);
        assertThrows(IOException.class, () -> restored.read(selected));
    }

    @Test
    public void incompleteStagingNeverReachesTheDestination() throws IOException {
        PendingExport export = new PendingExport(folder.getRoot());
        String id = export.stage(new byte[] {'P', 'K', 3, 4, 5});
        File staged = new File(folder.getRoot(), "pending-exports/" + id);
        try (RandomAccessFile file = new RandomAccessFile(staged, "rw")) {
            file.setLength(file.length() - 1);
        }
        assertThrows(IOException.class, () -> export.read(id));
        export.recover(null);
        assertFalse(staged.exists());
    }

    @Test
    public void finishCanReleaseAProviderBlockedInRead() throws Exception {
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch closed = new CountDownLatch(1);
        LibraryStream reader = new LibraryStream(() -> new InputStream() {
            @Override public int read() throws IOException {
                started.countDown();
                try {
                    assertTrue(closed.await(3, TimeUnit.SECONDS));
                } catch (InterruptedException stopped) {
                    throw new IOException(stopped);
                }
                throw new IOException("Closed");
            }
            @Override public void close() { closed.countDown(); }
        });
        var worker = Executors.newSingleThreadExecutor();
        try {
            var result = worker.submit(() -> assertThrows(IOException.class, () -> reader.read(0, 8)));
            assertTrue(started.await(3, TimeUnit.SECONDS));
            reader.close();
            result.get(3, TimeUnit.SECONDS);
            assertEquals(0, closed.getCount());
        } finally {
            worker.shutdownNow();
        }
    }

    @Test
    public void providerOpenedAfterCancellationIsClosedAndNeverRead() throws Exception {
        CountDownLatch opening = new CountDownLatch(1);
        CountDownLatch resume = new CountDownLatch(1);
        AtomicBoolean closed = new AtomicBoolean();
        LibraryStream reader = new LibraryStream(() -> {
            opening.countDown();
            try {
                assertTrue(resume.await(3, TimeUnit.SECONDS));
            } catch (InterruptedException stopped) {
                throw new IOException(stopped);
            }
            return new ByteArrayInputStream(new byte[8]) {
                @Override public void close() { closed.set(true); }
            };
        });
        var worker = Executors.newSingleThreadExecutor();
        try {
            var result = worker.submit(() -> assertThrows(IOException.class, () -> reader.read(0, 8)));
            assertTrue(opening.await(3, TimeUnit.SECONDS));
            reader.close();
            resume.countDown();
            result.get(3, TimeUnit.SECONDS);
            assertTrue(closed.get());
        } finally {
            worker.shutdownNow();
        }
    }

    @Test
    public void sequentialReadsAndBackwardsSeeksProduceTheRightBlocks() throws IOException {
        byte[] bytes = {0, 1, 2, 3, 4, 5, 6, 7};
        try (LibraryStream reader = new LibraryStream(() -> new ByteArrayInputStream(bytes))) {
            assertArrayEquals(new byte[] {2, 3}, reader.read(2, 2));
            assertArrayEquals(new byte[] {4, 5, 6}, reader.read(4, 3));
            assertArrayEquals(new byte[] {1, 2, 3}, reader.read(1, 3));
            assertThrows(IOException.class, () -> reader.read(6, 3));
        }
    }
}
