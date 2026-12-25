package com.hadysalama.copticgpt;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.UUID;

/** One private staging area. Only an opaque UUID goes into Android saved state. */
final class PendingExport {
    private final File folder;

    PendingExport(File noBackupDirectory) {
        folder = new File(noBackupDirectory, "pending-exports");
    }

    private static boolean valid(String id) {
        if (id == null) return false;
        try {
            return UUID.fromString(id).toString().equals(id);
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }

    String stage(byte[] data) throws IOException {
        if (!folder.isDirectory() && !folder.mkdir()) throw new IOException();
        String id = UUID.randomUUID().toString();
        try (FileOutputStream file = new FileOutputStream(new File(folder, id));
             DataOutputStream out = new DataOutputStream(file)) {
            out.writeInt(data.length);
            out.write(data);
            file.getFD().sync();
        } catch (IOException error) {
            discard(id);
            throw error;
        }
        return id;
    }

    byte[] read(String id) throws IOException {
        if (!valid(id)) throw new IOException();
        File file = new File(folder, id);
        try (DataInputStream input = new DataInputStream(new FileInputStream(file))) {
            int length = input.readInt();
            if (length < 4 || length > DocumentPolicy.MAX_EXPORT || file.length() != length + 4L)
                throw new IOException();
            byte[] data = new byte[length];
            input.readFully(data);
            return data;
        }
    }

    void discard(String id) {
        if (valid(id)) new File(folder, id).delete();
    }

    void recover(String restored) {
        String[] names = folder.list();
        if (names != null) {
            for (String name : names) if (!name.equals(restored)) discard(name);
        }
    }
}
