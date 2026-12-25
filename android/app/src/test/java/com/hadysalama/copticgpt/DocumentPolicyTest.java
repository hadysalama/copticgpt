package com.hadysalama.copticgpt;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class DocumentPolicyTest {
    @Test
    public void libraryRequiresAnExpectedBasenameAndSize() {
        assertTrue(DocumentPolicy.library("Coptic Fathers.e5pack", 1024));
        assertTrue(DocumentPolicy.library("آباء الكنيسة.JSONL.GZ", DocumentPolicy.MAX_LIBRARY));
        assertFalse(DocumentPolicy.library("archive.gz", 12345));
        assertFalse(DocumentPolicy.library("books.e5pack", 0));
        assertFalse(DocumentPolicy.library("books.e5pack", DocumentPolicy.MAX_LIBRARY + 1L));
        assertFalse(DocumentPolicy.library("../private.e5pack", 1024));
        assertFalse(DocumentPolicy.library("foo\\bar.jsonl.gz", 1024));
        assertFalse(DocumentPolicy.library("file\u202E.txt.e5pack", 1024));
        assertFalse(DocumentPolicy.library(null, 1024));
    }

    @Test
    public void everyReadIsAuthorizedAndBoundedWithoutOverflow() {
        int size = DocumentPolicy.MAX_LIBRARY;
        int length = DocumentPolicy.MAX_CHUNK;
        assertTrue(DocumentPolicy.permitsRead("a", "a", size, size - length, length));
        assertTrue(DocumentPolicy.permitsRead("a", "a", size, 0, 16));
        assertFalse(DocumentPolicy.permitsRead("a", "b", size, 0, length));
        assertFalse(DocumentPolicy.permitsRead(null, null, size, 0, length));
        assertFalse(DocumentPolicy.permitsRead("a", "a", size, 0, length + 1));
        assertFalse(DocumentPolicy.permitsRead("a", "a", size, 0, 0));
        assertFalse(DocumentPolicy.permitsRead("a", "a", size, -1, length));
        assertFalse(DocumentPolicy.permitsRead("a", "a", size, size - 1, 2));
        assertFalse(DocumentPolicy.permitsRead("a", "a", size, Integer.MAX_VALUE, length));
    }

    @Test
    public void generatedFilesRequireMatchingMimeTypesAndNames() {
        String office = "application/vnd.openxmlformats-officedocument.";
        assertTrue(DocumentPolicy.export("CopticGPT.docx", office + "wordprocessingml.document"));
        assertTrue(DocumentPolicy.export("CopticGPT.xlsx", office + "spreadsheetml.sheet"));
        assertTrue(DocumentPolicy.export("CopticGPT.pptx", office + "presentationml.presentation"));
        assertTrue(DocumentPolicy.export("coptic-agent.zip", "application/zip"));
        assertFalse(DocumentPolicy.export("CopticGPT.pptx", "application/zip"));
        assertFalse(DocumentPolicy.export("CopticGPT.zip.apk", "application/zip"));
        assertFalse(DocumentPolicy.export("../test.zip", "application/zip"));
        assertFalse(DocumentPolicy.export("zip", "application/zip"));
        assertFalse(DocumentPolicy.export("CopticGPT.docx", null));
    }
}
