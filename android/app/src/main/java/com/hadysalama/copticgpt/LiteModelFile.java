package com.hadysalama.copticgpt;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.CancellationException;
import java.util.concurrent.atomic.AtomicBoolean;

/** Copies only a bounded, user-picked Gallery package. Native engine validation follows. */
final class LiteModelFile {
    static final long MAX_SIZE = 4L * 1024 * 1024 * 1024;
    static final int PREFIX = 16 * 1024;
    private static final long MIB = 1024L * 1024;
    private static final String UNSUPPORTED =
        "Choose a native CPU .litertlm file from Google AI Edge Gallery, up to 4 GiB.";

    private LiteModelFile() {}

    // A second file stages a replacement until the new engine has opened.
    // Never rely on Android clearing other apps' caches to make it fit.
    static boolean fitsStorage(long size, long free) {
        return size >= PREFIX && size <= MAX_SIZE && free >= size + 128 * MIB;
    }

    static boolean fitsMemory(long size, long total, long available, long lowThreshold) {
        if (size < PREFIX || size > MAX_SIZE || available < lowThreshold) return false;
        // Weights are file-backed. Allow for the WebView, context and CPU workspace,
        // and avoid starting when the device is already close to memory pressure.
        return total >= size + Math.max(1024 * MIB, size / 2) &&
            available - lowThreshold >= Math.max(512 * MIB, size / 2);
    }

    static boolean allowed(String name, long size) {
        if (!DocumentPolicy.validName(name) || size < PREFIX || size > MAX_SIZE) return false;
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".litertlm") &&
            !lower.matches(".*[-._ ](gpu|web|coreai|npu|mediatek|mt[0-9]+|qualcomm|google[-_ ]tensor)[-._ ].*");
    }

    static boolean validHeader(byte[] prefix, long size) {
        if (prefix.length < 40 || !"LITERTLM".equals(new String(prefix, 0, 8, StandardCharsets.US_ASCII)))
            return false;
        ByteBuffer header = ByteBuffer.wrap(prefix).order(ByteOrder.LITTLE_ENDIAN);
        long end = header.getLong(24);
        if (header.getInt(8) != 1 || end < 40 || end >= size || end > (1 << 24)) return false;
        String tags = new String(prefix, 32, (int) Math.min(prefix.length, end) - 32, StandardCharsets.ISO_8859_1);
        return !tags.contains("tf_lite_artisan_text_decoder");
    }

    static void copy(InputStream input, File destination, long size, AtomicBoolean cancelled)
            throws IOException {
        if (input == null || size < PREFIX || size > MAX_SIZE) throw new IOException(UNSUPPORTED);
        byte[] header = new byte[PREFIX];
        int filled = 0;
        while (filled < PREFIX) {
            if (cancelled.get()) throw new CancellationException();
            int n = input.read(header, filled, PREFIX - filled);
            if (n <= 0) throw new IOException(UNSUPPORTED);
            filled += n;
        }
        if (!validHeader(header, size)) throw new IOException(UNSUPPORTED);
        try (FileOutputStream out = new FileOutputStream(destination)) {
            out.write(header);
            long copied = PREFIX;
            byte[] buffer = new byte[1024 * 1024];
            while (copied < size) {
                if (cancelled.get()) throw new CancellationException();
                int n = input.read(buffer, 0, (int) Math.min(size - copied, buffer.length));
                if (n <= 0) throw new IOException(UNSUPPORTED);
                out.write(buffer, 0, n);
                copied += n;
            }
            if (cancelled.get()) throw new CancellationException();
            if (input.read() != -1) throw new IOException(UNSUPPORTED);
            out.getFD().sync();
        }
    }
}
