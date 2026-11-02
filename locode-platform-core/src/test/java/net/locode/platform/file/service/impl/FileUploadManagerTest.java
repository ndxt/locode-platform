package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.service.FileUploadManager;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.compress.archivers.zip.ZipArchiveEntry;
import org.apache.commons.compress.archivers.zip.ZipArchiveOutputStream;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

class FileUploadManagerTest {
    @TempDir
    Path directory;
    private String previousTemp;
    private FileUploadManagerImpl manager;
    private FileLibraryManager libraries;
    private FileFolderInfoDao folderDao;
    private FileManager fileManager;
    private FileStore store;
    private UserInfo user;
    private FileLibraryInfo library;
    private FileFolderInfo target;
    private Map<String, FileFolderInfo> folders;
    private List<FileInfo> metadata;
    private Map<String, FileStoreInfo> stored;
    private Map<String, byte[]> content;

    @BeforeEach
    void setUp() throws Exception {
        previousTemp = SystemTempFileUtils.getTempDirectory();
        SystemTempFileUtils.setTempFileDirectory(directory.toString());
        libraries = Mockito.mock(FileLibraryManager.class);
        folderDao = Mockito.mock(FileFolderInfoDao.class);
        fileManager = Mockito.mock(FileManager.class);
        store = Mockito.mock(FileStore.class);
        folders = new LinkedHashMap<>();
        metadata = new ArrayList<>();
        stored = new HashMap<>();
        content = new HashMap<>();
        library = new FileLibraryInfo();
        library.setLibraryId("app");
        library.setTopUnit("tenant");
        target = new FileFolderInfo();
        target.setFolderId("static");
        target.setFolderName("static");
        target.setParentFolder("app");
        target.setLibraryId("app");
        target.setReadPower("A");
        target.setWritePower("W");
        folders.put("static", target);
        user = new UserInfo();
        user.setUserCode("uploader");
        Mockito.when(libraries.getFileLibraryInfoById("app")).thenReturn(library);
        Mockito.when(libraries.getFileFolderInfoById(Mockito.anyString()))
                .thenAnswer(invocation -> folders.get(invocation.getArgument(0)));
        Mockito.when(libraries.getFileFolderPath(Mockito.any())).thenAnswer(invocation -> path(invocation.getArgument(0)));
        Mockito.when(libraries.checkWebAccessFolderPower(Mockito.eq(user), Mockito.any(), Mockito.eq("W"))).thenReturn(true);
        Mockito.when(libraries.checkTenantFileSpace("tenant")).thenReturn(true);
        Mockito.when(folderDao.getFolderByIdForUpdate("static")).thenReturn(target);
        Mockito.when(folderDao.getObjectByProperties(Mockito.anyMap())).thenAnswer(invocation -> {
            Map<String, Object> filter = invocation.getArgument(0);
            return folders.values().stream().filter(folder -> folder.getLibraryId().equals(filter.get("libraryId"))
                    && folder.getParentFolder().equals(filter.get("parentFolder"))
                    && folder.getFolderName().equals(filter.get("folderName"))).findFirst().orElse(null);
        });
        Mockito.doAnswer(invocation -> {
            FileFolderInfo folder = invocation.getArgument(0);
            folders.put(folder.getFolderId(), folder);
            return null;
        }).when(libraries).saveFileFolderInfo(Mockito.any());
        Mockito.when(fileManager.getFileStoreInfoById(Mockito.anyString())).thenAnswer(invocation -> stored.get(invocation.getArgument(0)));
        Mockito.when(store.checkFile(Mockito.any(FileStoreInfo.class))).thenReturn(true);
        Mockito.when(store.saveFile(Mockito.anyString(), Mockito.anyString(), Mockito.eq(false))).thenAnswer(invocation -> {
            String md5 = invocation.getArgument(0);
            byte[] bytes = Files.readAllBytes(Path.of((String) invocation.getArgument(1)));
            content.put(md5, bytes);
            FileStoreInfo info = new FileStoreInfo();
            info.setFileMd5(md5);
            info.setFileSize((long) bytes.length);
            return info;
        });
        Mockito.doAnswer(invocation -> {
            FileStoreInfo info = invocation.getArgument(0);
            stored.put(info.getFileMd5(), info);
            return null;
        }).when(fileManager).saveFileStoreInfo(Mockito.any());
        Mockito.doAnswer(invocation -> {
            FileInfo file = invocation.getArgument(0);
            FileInfo same = metadata.stream().filter(old -> old.getFileMd5().equals(file.getFileMd5())
                    && old.getFileName().equals(file.getFileName()) && old.getFolderId().equals(file.getFolderId()))
                    .findFirst().orElse(null);
            if (same == null) {
                file.setFileId("file-" + metadata.size());
                metadata.add(file);
            } else file.setFileId(same.getFileId());
            return null;
        }).when(fileManager).saveFileInfo(Mockito.any());
        Mockito.doAnswer(invocation -> {
            FileInfo file = invocation.getArgument(0);
            file.setFileId("file-" + metadata.size());
            metadata.add(file);
            return null;
        }).when(fileManager).saveNewFileInfo(Mockito.any());
        manager = new FileUploadManagerImpl();
        ReflectionTestUtils.setField(manager, "fileLibraryManager", libraries);
        ReflectionTestUtils.setField(manager, "fileManager", fileManager);
        ReflectionTestUtils.setField(manager, "fileStore", store);
        ReflectionTestUtils.setField(manager, "fileFolderInfoDao", folderDao);
    }

    @AfterEach
    void restoreTemp() {
        SystemTempFileUtils.setTempFileDirectory(previousTemp);
    }

    @Test
    void nestedFilesEmptyDirectoriesAndHighlyCompressibleDataRoundTripWithInheritedAcl() throws Exception {
        byte[] repeated = new byte[18_000];
        JSONObject result = upload(zip(new String[]{"empty/", "图片 + #/logo.png", "large.txt"},
                new byte[][]{new byte[0], new byte[]{1, 2, 3}, repeated}));
        Assertions.assertEquals(2, result.getIntValue("importedFileCount"));
        Assertions.assertEquals(2, result.getIntValue("createdFolderCount"));
        Assertions.assertEquals("static/图片 + #/logo.png", result.getJSONArray("files").getJSONObject(0).getString("path"));
        Assertions.assertEquals(18_000, content.get(metadata.get(1).getFileMd5()).length);
        for (FileFolderInfo folder : folders.values()) {
            Assertions.assertEquals("A", folder.getReadPower());
            Assertions.assertEquals("W", folder.getWritePower());
        }
        assertNoTemporaryFiles();
    }

    @Test
    void ordinaryLibrarySameContentDeduplicatesButChangedContentAndStandaloneUploadsHaveNewIdentity() throws Exception {
        byte[] archive = zip(new String[]{"logo.png", "readme.txt"}, new byte[][]{{1, 2, 3}, "hello".getBytes()});
        JSONObject first = upload(archive);
        JSONObject repeated = upload(archive);
        Assertions.assertEquals(2, metadata.size());
        Assertions.assertEquals(first.getJSONArray("files").getJSONObject(0).getString("fileId"),
                repeated.getJSONArray("files").getJSONObject(0).getString("fileId"));
        upload(zip(new String[]{"logo.png"}, new byte[][]{{4, 5, 6}}));
        Assertions.assertEquals(3, metadata.size());
        Mockito.when(libraries.isStandaloneFileLibrary(library)).thenReturn(true);
        upload(zip(new String[]{"logo.png"}, new byte[][]{{4, 5, 6}}));
        Assertions.assertEquals(4, metadata.size());
        Mockito.verify(fileManager, Mockito.never()).deleteFile(Mockito.anyString());
    }

    @Test
    void existingContentSharesTheSameIdentityRulesAndFinalPathAsZipUploads() throws Exception {
        JSONObject uploaded = upload(zip(new String[]{"script.js"}, new byte[][]{{1, 2, 3}}))
                .getJSONArray("files").getJSONObject(0);
        FileStoreInfo existing = stored.get(uploaded.getString("fileMd5"));
        for (boolean standalone : new boolean[]{false, true}) {
            Mockito.when(libraries.isStandaloneFileLibrary(library)).thenReturn(standalone);
            FileInfo reused = new FileInfo();
            reused.setFileName("script.js");
            reused.setFolderId("static");
            reused.setLibraryId("app");
            reused.setFileMd5(existing.getFileMd5());
            reused.setFileSize(999L);
            manager.saveExistingFile(library, reused, existing);
            JSONObject result = manager.uploadedFileInfo(reused);
            Assertions.assertEquals("static/script.js.rn", result.getString("path"));
            Assertions.assertEquals(3L, result.getLongValue("fileSize"));
            if (standalone) {
                Assertions.assertNotEquals(uploaded.getString("fileId"), result.getString("fileId"));
                Assertions.assertEquals(2, metadata.size());
            } else {
                Assertions.assertEquals(uploaded.getString("fileId"), result.getString("fileId"));
                Assertions.assertEquals(1, metadata.size());
            }
        }
        Mockito.verify(store, Mockito.times(1)).saveFile(Mockito.anyString(), Mockito.anyString(), Mockito.eq(false));
    }

    @Test
    void invalidPathsDuplicatesAndFinalSensitiveNameConflictsHaveNoMetadataSideEffects() throws Exception {
        for (String name : new String[]{"../escape", "/absolute", "C:/file", "a\\b", "a//b",
                String.join("/", java.util.Collections.nCopies(33, "deep"))}) {
            Assertions.assertThrows(ObjectException.class,
                    () -> upload(singleEntryZip(name)), name);
        }
        Assertions.assertThrows(ObjectException.class, () -> upload(zip(new String[]{"same.txt", "same.txt"},
                new byte[][]{{1}, {2}})));
        Assertions.assertThrows(ObjectException.class, () -> upload(zip(new String[]{"a.js", "a.js.rn"},
                new byte[][]{{1}, {2}})));
        Assertions.assertThrows(ObjectException.class, () -> upload(zip(new String[]{"folder", "folder/file"},
                new byte[][]{{1}, {2}})));
        Assertions.assertEquals(1, folders.size());
        Assertions.assertTrue(metadata.isEmpty());
        Mockito.verify(libraries, Mockito.never()).saveFileFolderInfo(Mockito.any());
        Mockito.verify(store, Mockito.never()).saveFile(Mockito.anyString(), Mockito.anyString(), Mockito.anyBoolean());
        assertNoTemporaryFiles();
    }

    @Test
    void symlinkAndCorruptCrcAreRejectedBeforeWrites() throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipArchiveOutputStream zip = new ZipArchiveOutputStream(bytes)) {
            ZipArchiveEntry symlink = new ZipArchiveEntry("link");
            symlink.setUnixMode(0120777);
            zip.putArchiveEntry(symlink);
            zip.write("target".getBytes());
            zip.closeArchiveEntry();
        }
        Assertions.assertThrows(ObjectException.class, () -> upload(bytes.toByteArray()));
        byte[] corrupt = zip(new String[]{"bad.txt"}, new byte[][]{{1, 2, 3}});
        // The central-directory CRC is authoritative for a random-access ZIP reader.
        for (int i = 0; i < corrupt.length - 20; i++) {
            if (corrupt[i] == 0x50 && corrupt[i + 1] == 0x4b && corrupt[i + 2] == 1 && corrupt[i + 3] == 2) {
                corrupt[i + 16] ^= 1;
                break;
            }
        }
        Assertions.assertThrows(ObjectException.class, () -> upload(corrupt));
        Assertions.assertTrue(metadata.isEmpty());
        Mockito.verify(libraries, Mockito.never()).saveFileFolderInfo(Mockito.any());
        assertNoTemporaryFiles();
    }

    @Test
    void deniedExistingChildAndStandaloneMissingDirectoryAreRejectedBeforeWrites() throws Exception {
        FileFolderInfo child = new FileFolderInfo();
        child.setFolderId("denied"); child.setParentFolder("static"); child.setLibraryId("app"); child.setFolderName("denied");
        folders.put(child.getFolderId(), child);
        Mockito.when(libraries.checkWebAccessFolderPower(user, child, "W")).thenReturn(false);
        Assertions.assertThrows(ObjectException.class, () -> upload(zip(new String[]{"denied/file"}, new byte[][]{{1}})));
        Mockito.when(libraries.isStandaloneFileLibrary(library)).thenReturn(true);
        Assertions.assertThrows(ObjectException.class, () -> upload(zip(new String[]{"new/file"}, new byte[][]{{1}})));
        Mockito.verify(libraries, Mockito.never()).saveFileFolderInfo(Mockito.any());
        Assertions.assertTrue(metadata.isEmpty());
    }

    @Test
    void storageFailureRollsBackAllDirectoryAndFileMetadataUsingRealAnnotationTransaction() throws Exception {
        JdbcDataSource dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:zip-" + System.nanoTime() + ";DB_CLOSE_DELAY=-1");
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("create table zip_folder(id varchar(64) primary key)");
        jdbc.execute("create table zip_file(id varchar(64) primary key)");
        Mockito.doAnswer(invocation -> {
            FileFolderInfo folder = invocation.getArgument(0);
            folders.put(folder.getFolderId(), folder);
            jdbc.update("insert into zip_folder values (?)", folder.getFolderId());
            return null;
        }).when(libraries).saveFileFolderInfo(Mockito.any());
        AtomicInteger writes = new AtomicInteger();
        Mockito.doAnswer(invocation -> {
            FileInfo info = invocation.getArgument(0);
            info.setFileId("file-" + writes.incrementAndGet());
            jdbc.update("insert into zip_file values (?)", info.getFileId());
            return null;
        }).when(fileManager).saveFileInfo(Mockito.any());
        Mockito.doAnswer(invocation -> {
            if (writes.get() > 0) throw new IOException("storage unavailable");
            FileStoreInfo info = new FileStoreInfo();
            info.setFileMd5(invocation.getArgument(0));
            info.setFileSize(1L);
            return info;
        }).when(store).saveFile(Mockito.anyString(), Mockito.anyString(), Mockito.eq(false));
        ProxyFactory proxy = new ProxyFactory(manager);
        proxy.addAdvice(new TransactionInterceptor(new DataSourceTransactionManager(dataSource),
                new AnnotationTransactionAttributeSource()));
        FileUploadManager transactional = (FileUploadManager) proxy.getProxy();
        byte[] archive = zip(new String[]{"new/a", "new/b"}, new byte[][]{{1}, {2}});
        Assertions.assertThrows(IOException.class, () -> transactional.importZip(
                multipart(archive), "static", user, null, null, null));
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from zip_folder", Integer.class));
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from zip_file", Integer.class));
        Mockito.verify(store, Mockito.never()).deleteFile(Mockito.any());
        assertNoTemporaryFiles();
    }

    private JSONObject upload(byte[] bytes) throws IOException {
        return manager.importZip(multipart(bytes), "static", user, "app", "app", "tenant");
    }

    private MockMultipartFile multipart(byte[] bytes) {
        return new MockMultipartFile("file", "files.zip", "application/zip", bytes);
    }

    private String path(FileFolderInfo folder) {
        return folder == target ? "static" : path(folders.get(folder.getParentFolder())) + "/" + folder.getFolderName();
    }

    private byte[] zip(String[] names, byte[][] bytes) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (ZipArchiveOutputStream zip = new ZipArchiveOutputStream(output)) {
            zip.setEncoding("UTF-8");
            for (int i = 0; i < names.length; i++) {
                zip.putArchiveEntry(new ZipArchiveEntry(names[i]));
                zip.write(bytes[i]);
                zip.closeArchiveEntry();
            }
        }
        return output.toByteArray();
    }

    private byte[] singleEntryZip(String name) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (java.util.zip.ZipOutputStream zip = new java.util.zip.ZipOutputStream(output)) {
            zip.putNextEntry(new java.util.zip.ZipEntry(name));
            zip.write(1);
            zip.closeEntry();
        }
        return output.toByteArray();
    }

    private void assertNoTemporaryFiles() throws IOException {
        try (var files = Files.list(directory)) { Assertions.assertEquals(0, files.count()); }
    }
}
