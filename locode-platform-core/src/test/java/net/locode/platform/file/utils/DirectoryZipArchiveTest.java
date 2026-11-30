package net.locode.platform.file.utils;

import com.centit.support.common.ObjectException;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.zip.ZipInputStream;

class DirectoryZipArchiveTest {
    @TempDir
    Path temporary;
    private final FileFolderManager libraries = Mockito.mock(FileFolderManager.class);
    private final FileManager files = Mockito.mock(FileManager.class);
    private final FileStore storage = Mockito.mock(FileStore.class);
    private final UserInfo user = new UserInfo();
    private final FileFolderInfo root = folder("library", "root", "/");
    private String previousTemporary;

    @BeforeEach
    void setup() {
        previousTemporary = SystemTempFileUtils.getTempDirectory();
        SystemTempFileUtils.setTempFileDirectory(temporary.toString());
        Mockito.when(libraries.checkWebAccessFolderPower(Mockito.eq(user), Mockito.any(), Mockito.eq("R")))
                .thenReturn(true);
        Mockito.when(storage.checkFile(Mockito.any(FileStoreInfo.class))).thenReturn(true);
    }

    @AfterEach
    void restoreTemporary() {
        SystemTempFileUtils.setTempFileDirectory(previousTemporary);
    }

    @Test
    void latestUsesUploadTimeThenIdAndRetainsCaseDistinctAndNestedNames() throws Exception {
        FileFolderInfo child = folder("child", "子目录", "library");
        FileFolderInfo empty = folder("empty", "空目录", "library");
        Mockito.when(libraries.listSubFoldersByFolderId("library")).thenReturn(List.of(empty, child));
        FileInfo old = file("old", "a.txt", "old", 1);
        FileInfo tieB = file("b", "a.txt", "tie-b", 3);
        FileInfo tieA = file("a", "a.txt", "tie-a", 3);
        FileInfo upper = file("upper", "A.txt", "upper", 2);
        Mockito.when(libraries.listFilesByFolderId("library"))
                .thenReturn(List.of(old, tieB, tieA, upper));
        FileInfo nested = file("nested", "a.txt", "nested", 1);
        Mockito.when(libraries.listFilesByFolderId("child")).thenReturn(List.of(nested));

        Map<String, String> contents = unzip(archive(true).materialize());

        Assertions.assertEquals(Map.of("a.txt", "tie-a", "A.txt", "upper",
                "子目录/", "", "子目录/a.txt", "nested", "空目录/", ""), contents);
        Mockito.verify(libraries, Mockito.never()).checkWebAccessFilePower(user, old);
        Mockito.verify(libraries, Mockito.never()).checkWebAccessFilePower(user, tieB);
        Mockito.verify(libraries).checkWebAccessFilePower(user, nested);
    }

    @Test
    void allIncludesEveryRecordWithoutStealingAnExistingFilename() throws Exception {
        FileInfo newest = file("new", "a.txt", "new", 3);
        FileInfo old = file("old", "a.txt", "old", 1);
        FileInfo realSuffix = file("real", "a(1).txt", "real", 2);
        Mockito.when(libraries.listFilesByFolderId("library"))
                .thenReturn(List.of(old, realSuffix, newest));

        Map<String, String> contents = unzip(archive(false).materialize());

        Assertions.assertEquals(Map.of("a.txt", "new", "a(1).txt", "real", "a(2).txt", "old"), contents);
        Assertions.assertNotEquals(archive(true).entityTag(), archive(false).entityTag());
    }

    @Test
    void reuploadingExistingVersionsChangesManifestAndCachedBytesImmediately() throws Exception {
        FileInfo old = file("old", "a.txt", "old", 1);
        FileInfo newest = file("new", "a.txt", "new", 2);
        Mockito.when(libraries.listFilesByFolderId("library")).thenReturn(List.of(old, newest));
        DirectoryZipArchive first = archive(true);
        Path firstFile = first.materialize();
        old.setLastUpdateTime(new Date(3));
        DirectoryZipArchive second = archive(true);

        Assertions.assertNotEquals(first.entityTag(), second.entityTag());
        Assertions.assertNotEquals(firstFile, second.materialize());
        Assertions.assertEquals(Map.of("a.txt", "old"), unzip(second.materialize()));
        Assertions.assertEquals(Map.of("a.txt", "new"), unzip(firstFile));

        newest.setLastUpdateTime(new Date(4));
        DirectoryZipArchive third = archive(true);
        Assertions.assertEquals(first.entityTag(), third.entityTag());
        Assertions.assertEquals(firstFile, third.materialize());
    }

    @Test
    void boundedSnapshotReadsOnlyLatestQualifiedFilesAndRejectsTotalBeforeContentReads() throws Exception {
        FileInfo old = file("old", "a.txt", "old", 1);
        FileInfo newest = file("new", "a.txt", "new", 2);
        FileFolderInfo child = folder("sub", "nested", "library");
        FileInfo nested = file("nested", "a.txt", "child", 1);
        Mockito.when(libraries.listSubFoldersByFolderId("library")).thenReturn(List.of(child));
        Mockito.when(libraries.listFilesByFolderId("library")).thenReturn(List.of(old, newest));
        Mockito.when(libraries.listFilesByFolderId("sub")).thenReturn(List.of(nested));
        DirectoryZipArchive scoped = new DirectoryZipArchive(root, libraries, files, storage, user, true, "tenant");

        Assertions.assertThrows(ObjectException.class, () -> scoped.readFiles(4, 20));
        Assertions.assertThrows(ObjectException.class, () -> scoped.readFiles(5, 7));
        Mockito.verify(storage, Mockito.never()).loadFileStream(Mockito.any());
        Map<String, byte[]> contents = scoped.readFiles(5, 8);
        Assertions.assertEquals(List.of("a.txt", "nested/a.txt"), List.copyOf(contents.keySet()));
        Assertions.assertArrayEquals("new".getBytes(StandardCharsets.UTF_8), contents.get("a.txt"));
        Assertions.assertArrayEquals("child".getBytes(StandardCharsets.UTF_8), contents.get("nested/a.txt"));
    }

    @Test
    void projectSnapshotRejectsForeignMetadataEvenUnderPublicStaticFolder() throws Exception {
        FileInfo foreign = file("foreign", "wrong.txt", "data", 1);
        foreign.setTopUnit("foreign-tenant");
        Mockito.when(libraries.listFilesByFolderId("library")).thenReturn(List.of(foreign));
        Assertions.assertThrows(ObjectException.class,
                () -> new DirectoryZipArchive(root, libraries, files, storage, user, true, "tenant"));
        Mockito.verify(storage, Mockito.never()).loadFileStream(Mockito.any());
    }

    @Test
    void rechecksChildPermissionsEvenWhenACompleteArchiveAlreadyExists() throws Exception {
        FileFolderInfo child = folder("child", "private", "library");
        Mockito.when(libraries.listSubFoldersByFolderId("library")).thenReturn(List.of(child));
        archive(true).materialize();
        Mockito.when(libraries.checkWebAccessFolderPower(user, child, "R")).thenReturn(false);

        Assertions.assertThrows(ObjectException.class, () -> archive(true));
    }

    @Test
    void fileAccessDenialRejectsWholeSelection() throws Exception {
        FileInfo denied = file("private", "secret.txt", "private", 1);
        Mockito.when(libraries.listFilesByFolderId("library")).thenReturn(List.of(denied));
        Mockito.when(libraries.checkWebAccessFilePower(user, denied))
                .thenThrow(new ObjectException(403, "denied"));

        Assertions.assertThrows(ObjectException.class, () -> archive(true));
        Mockito.verify(storage, Mockito.never()).loadFileStream(Mockito.any());
    }

    @Test
    void authorizedPublicFileWithNoDownloadLogIsIncluded() throws Exception {
        FileInfo publicFile = file("public", "public.txt", "public", 1);
        Mockito.when(libraries.listFilesByFolderId("library")).thenReturn(List.of(publicFile));
        Mockito.when(libraries.checkWebAccessFilePower(user, publicFile)).thenReturn(false);

        Assertions.assertEquals(Map.of("public.txt", "public"),
                unzip(archive(true).materialize()));
    }

    @Test
    void storageFailureDoesNotPublishOrRetainPartialArchive() throws Exception {
        FileInfo broken = file("broken", "broken.txt", "broken", 1);
        Mockito.when(libraries.listFilesByFolderId("library")).thenReturn(List.of(broken));
        Mockito.when(storage.loadFileStream(Mockito.any()))
                .thenThrow(new IOException("storage unavailable"));

        Assertions.assertThrows(IOException.class, () -> archive(true).materialize());
        try (var pending = Files.list(temporary.resolve("directory-zip"))) {
            Assertions.assertEquals(0, pending.count());
        }
    }

    @Test
    void incompleteStoredContentDoesNotPublishAnArchive() throws Exception {
        FileInfo truncated = file("truncated", "truncated.txt", "abc", 1);
        files.getFileStoreInfoById(truncated.getFileMd5()).setFileSize(10L);
        Mockito.when(libraries.listFilesByFolderId("library")).thenReturn(List.of(truncated));

        Assertions.assertThrows(IOException.class, () -> archive(true).materialize());
        try (var pending = Files.list(temporary.resolve("directory-zip"))) {
            Assertions.assertEquals(0, pending.count());
        }
    }

    @Test
    void concurrentRequestsPublishOnlyACompleteSharedArchive() throws Exception {
        FileInfo member = file("new", "a.txt", "content", 1);
        Mockito.when(libraries.listFilesByFolderId("library")).thenReturn(List.of(member));
        DirectoryZipArchive selection = archive(true);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var left = pool.submit(() -> selection.materialize());
            var right = pool.submit(() -> selection.materialize());
            Assertions.assertEquals(left.get(), right.get());
            Assertions.assertEquals(Map.of("a.txt", "content"), unzip(left.get()));
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void highlyCompressibleContentRemainsAValidArchive() throws Exception {
        String repeated = "a".repeat(100_000);
        FileInfo text = file("text", "text.txt", repeated, 1);
        Mockito.when(libraries.listFilesByFolderId("library")).thenReturn(List.of(text));

        Path complete = archive(true).materialize();

        Assertions.assertEquals(repeated, unzip(complete).get("text.txt"));
    }

    @Test
    void archiveCannotExceedTheImportersPathDepth() {
        String parent = "library";
        for (int depth = 0; depth <= FileLibraryPaths.ZIP_MAX_DEPTH; depth++) {
            FileFolderInfo child = folder("child-" + depth, "nested-" + depth, parent);
            Mockito.when(libraries.listSubFoldersByFolderId(parent)).thenReturn(List.of(child));
            parent = child.getFolderId();
        }

        Assertions.assertThrows(ObjectException.class, () -> archive(true));
    }

    private DirectoryZipArchive archive(boolean latest) {
        return new DirectoryZipArchive(root, libraries, files, storage, user, latest);
    }

    private FileInfo file(String id, String name, String text, long time) {
        FileInfo file = new FileInfo();
        file.setFileId(id);
        file.setFileName(name);
        file.setLibraryId("library");
        file.setTopUnit("tenant");
        file.setLastUpdateTime(new Date(time));
        file.setFileMd5(id + "-md5");
        byte[] content = text.getBytes(StandardCharsets.UTF_8);
        file.setFileSize((long) content.length);
        FileStoreInfo stored = new FileStoreInfo();
        stored.setFileMd5(file.getFileMd5());
        stored.setFileSize(file.getFileSize());
        Mockito.when(files.getFileStoreInfoById(file.getFileMd5())).thenReturn(stored);
        try {
            Mockito.when(storage.loadFileStream(stored))
                    .thenAnswer(invocation -> new ByteArrayInputStream(content));
        } catch (IOException error) {
            throw new IllegalStateException(error);
        }
        return file;
    }

    private static FileFolderInfo folder(String id, String name, String parent) {
        FileFolderInfo folder = new FileFolderInfo();
        folder.setFolderId(id);
        folder.setFolderName(name);
        folder.setParentFolder(parent);
        folder.setLibraryId("library");
        return folder;
    }

    private static Map<String, String> unzip(Path path) throws IOException {
        Map<String, String> result = new LinkedHashMap<>();
        try (ZipInputStream input = new ZipInputStream(Files.newInputStream(path), StandardCharsets.UTF_8)) {
            java.util.zip.ZipEntry entry;
            while ((entry = input.getNextEntry()) != null) {
                result.put(entry.getName(), new String(input.readAllBytes(), StandardCharsets.UTF_8));
                input.closeEntry();
            }
        }
        return result;
    }
}
