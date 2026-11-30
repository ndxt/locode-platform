package net.locode.platform.file.controller;

import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Date;
import java.util.List;
import java.util.zip.ZipInputStream;

class DownloadControllerDirectoryZipTest {
    @TempDir
    Path temporary;
    private final FileFolderManager libraries = Mockito.mock(FileFolderManager.class);
    private final FileManager files = Mockito.mock(FileManager.class);
    private final FileStore storage = Mockito.mock(FileStore.class);
    private final DownloadController controller = new DownloadController();
    private final UserInfo user = new UserInfo();
    private String previousTemporary;

    @BeforeEach
    void setup() throws Exception {
        previousTemporary = SystemTempFileUtils.getTempDirectory();
        SystemTempFileUtils.setTempFileDirectory(temporary.toString());
        user.setUserCode("developer");
        ReflectionTestUtils.setField(controller, "fileFolderManager", libraries);
        ReflectionTestUtils.setField(controller, "fileManager", files);
        ReflectionTestUtils.setField(controller, "fileStore", storage);
        FileFolderInfo root = new FileFolderInfo();
        root.setFolderId("folder");
        root.setLibraryId("library");
        root.setFolderName("资料");
        Mockito.when(libraries.getFileFolderInfoById("folder")).thenReturn(root);
        Mockito.when(libraries.checkWebAccessFolderPower(Mockito.any(), Mockito.eq(root), Mockito.eq("R")))
                .thenReturn(true);
        Mockito.when(storage.checkFile(Mockito.any(FileStoreInfo.class))).thenReturn(true);
        FileInfo old = stored("old", "old", 1);
        FileInfo latest = stored("latest", "latest", 2);
        Mockito.when(libraries.listFilesByFolderId("folder")).thenReturn(List.of(old, latest));
    }

    @AfterEach
    void restoreTemporary() {
        SystemTempFileUtils.setTempFileDirectory(previousTemporary);
    }

    @Test
    void routeDefaultsToLatestAndKeepsTheZipFilename() throws Exception {
        var result = MockMvcBuilders.standaloneSetup(controller).build()
                .perform(MockMvcRequestBuilders.get("/file/download/folder/folder")
                        .sessionAttr("userInfo", user))
                .andReturn().getResponse();

        Assertions.assertEquals(200, result.getStatus());
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(result.getContentAsByteArray()))) {
            Assertions.assertEquals("a.txt", zip.getNextEntry().getName());
            Assertions.assertEquals("latest", new String(zip.readAllBytes(), StandardCharsets.UTF_8));
            Assertions.assertNull(zip.getNextEntry());
        }
        Assertions.assertTrue(result.getHeader("Content-Disposition").contains(".zip"));
        Assertions.assertEquals("private, no-cache", result.getHeader("Cache-Control"));
    }

    @Test
    void cacheValidatorAndRangesReferToTheSameCompleteArchive() throws Exception {
        MockHttpServletResponse complete = download(null, null, null);
        String tag = complete.getHeader("ETag");
        MockHttpServletResponse notModified = download(tag, null, null);
        MockHttpServletResponse partial = download(null, "bytes=0-0", tag);
        MockHttpServletResponse replaced = download(null, "bytes=0-0", "\"old\"");

        Assertions.assertEquals(304, notModified.getStatus());
        Assertions.assertEquals(206, partial.getStatus());
        Assertions.assertArrayEquals(new byte[]{complete.getContentAsByteArray()[0]}, partial.getContentAsByteArray());
        Assertions.assertEquals(200, replaced.getStatus());
        Assertions.assertArrayEquals(complete.getContentAsByteArray(), replaced.getContentAsByteArray());
    }

    private MockHttpServletResponse download(String match, String range, String ifRange) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/file/download/folder/folder");
        request.getSession().setAttribute("userInfo", user);
        if (match != null) request.addHeader("If-None-Match", match);
        if (range != null) request.addHeader("Range", range);
        if (ifRange != null) request.addHeader("If-Range", ifRange);
        MockHttpServletResponse response = new MockHttpServletResponse();
        controller.downloadFolderAsZip("folder", null, true, request, response);
        return response;
    }

    private FileInfo stored(String id, String text, long time) throws Exception {
        byte[] content = text.getBytes(StandardCharsets.UTF_8);
        FileInfo file = new FileInfo();
        file.setFileId(id);
        file.setFileName("a.txt");
        file.setFileMd5(id);
        file.setLastUpdateTime(new Date(time));
        FileStoreInfo stored = new FileStoreInfo();
        stored.setFileMd5(id);
        stored.setFileSize((long) content.length);
        Mockito.when(files.getFileStoreInfoById(id)).thenReturn(stored);
        Mockito.when(storage.loadFileStream(stored)).thenAnswer(invocation -> new ByteArrayInputStream(content));
        return file;
    }
}
