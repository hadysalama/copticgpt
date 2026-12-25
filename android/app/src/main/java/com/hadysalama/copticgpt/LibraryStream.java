package com.hadysalama.copticgpt;

import java.io.IOException;
import java.io.InputStream;

/** One sequential reader. Cancellation may close it from a different thread. */
final class LibraryStream implements AutoCloseable {
    interface Source {
        InputStream open() throws IOException;
    }

    private final Source source;
    private volatile InputStream stream;
    private volatile boolean closed;
    private int position;

    LibraryStream(Source source) {
        this.source = source;
    }

    byte[] read(int offset, int length) throws IOException {
        if (closed) throw new IOException();
        InputStream input = stream;
        if (input == null || offset < position) {
            if (input != null) input.close();
            input = source.open();
            if (input == null) throw new IOException();
            stream = input;
            position = 0;
            // Cancel may have won while a provider was still opening the file.
            if (closed) {
                input.close();
                throw new IOException();
            }
        }
        while (position < offset) {
            if (closed) throw new IOException();
            long skipped = input.skip(offset - position);
            if (skipped == 0) {
                if (input.read() == -1) throw new IOException();
                skipped = 1;
            }
            position += (int) skipped;
        }
        byte[] data = new byte[length];
        while (position < offset + length) {
            if (closed) throw new IOException();
            int count = input.read(data, position - offset, offset + length - position);
            if (count < 1) throw new IOException();
            position += count;
        }
        if (closed) throw new IOException();
        return data;
    }

    @Override
    public void close() throws IOException {
        closed = true;
        InputStream input = stream;
        if (input != null) input.close();
    }
}
