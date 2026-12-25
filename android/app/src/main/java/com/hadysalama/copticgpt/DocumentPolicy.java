package com.hadysalama.copticgpt;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Process;
import java.util.Locale;

final class DocumentPolicy {
    static final int MAX_EXPORT = 8 * 1024 * 1024;
    static final int MAX_ENCODED = 4 * ((MAX_EXPORT + 2) / 3);
    static final int MAX_LIBRARY = 1024 * 1024 * 1024;
    static final int MAX_CHUNK = 512 * 1024;
    private static final String OFFICE = "application/vnd.openxmlformats-officedocument.";

    private DocumentPolicy() {}

    static boolean granted(Context context, Uri uri, boolean write) {
        if (uri == null || !"content".equals(uri.getScheme()) || uri.getAuthority() == null) return false;
        String authority = uri.getAuthority();
        if (authority.substring(authority.lastIndexOf('@') + 1).equals(context.getPackageName() + ".fileprovider"))
            return false;
        int mode = write ? Intent.FLAG_GRANT_WRITE_URI_PERMISSION : Intent.FLAG_GRANT_READ_URI_PERMISSION;
        return context.checkUriPermission(uri, Process.myPid(), Process.myUid(), mode)
            == PackageManager.PERMISSION_GRANTED;
    }

    static boolean validName(String name) {
        return name != null && !name.isEmpty() && name.length() <= 255 && !name.startsWith(".") &&
            name.equals(name.trim()) && !name.matches(".*[/\\\\].*") &&
            name.codePoints().noneMatch(c -> Character.isISOControl(c) || Character.getType(c) == Character.FORMAT);
    }

    static boolean library(String name, long size) {
        if (!validName(name) || size < 16 || size > MAX_LIBRARY) return false;
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".e5pack") || lower.endsWith(".jsonl.gz");
    }

    static boolean permitsRead(String currentId, String id, int size, int offset, int length) {
        return currentId != null && currentId.equals(id) && offset >= 0 && length > 0 &&
            length <= MAX_CHUNK && offset <= size - length;
    }

    static boolean export(String name, String mime) {
        if (!validName(name) || mime == null) return false;
        String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        if (name.indexOf('.') < 1) return false;
        return switch (extension) {
            case "docx" -> mime.equals(OFFICE + "wordprocessingml.document");
            case "xlsx" -> mime.equals(OFFICE + "spreadsheetml.sheet");
            case "pptx" -> mime.equals(OFFICE + "presentationml.presentation");
            case "zip" -> mime.equals("application/zip");
            default -> false;
        };
    }
}
