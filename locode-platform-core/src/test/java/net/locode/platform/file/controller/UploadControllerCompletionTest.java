package net.locode.platform.file.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.service.impl.FileUploadManagerImpl;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;

class UploadControllerCompletionTest {
    @TempDir
    Path directory;
    private String previousTemp;
    private UploadController controller;
    private FileLibraryManager libraries;
    private FileFolderManager folderManager;
    private FileFolderInfoDao folderDao;
    private FileManager files;
    private FileStore store;
    private String md5;

    @BeforeEach
    void setUp() throws Exception {
        previousTemp = SystemTempFileUtils.getTempDirectory();
        SystemTempFileUtils.setTempFileDirectory(directory.toString());
        md5 = HexFormat.of().formatHex(MessageDigest.getInstance("MD5").digest("abcdef".getBytes()));
        libraries = Mockito.mock(FileLibraryManager.class);
        folderManager = Mockito.mock(FileFolderManager.class);
        folderDao = Mockito.mock(FileFolderInfoDao.class);
        files = Mockito.mock(FileManager.class);
        store = Mockito.mock(FileStore.class);
        FileUploadManagerImpl uploads = new FileUploadManagerImpl();
        ReflectionTestUtils.setField(uploads, "fileLibraryManager", libraries);
        ReflectionTestUtils.setField(uploads, "fileFolderManager", folderManager);
        ReflectionTestUtils.setField(uploads, "fileFolderInfoDao", folderDao);
        ReflectionTestUtils.setField(uploads, "fileManager", files);
        ReflectionTestUtils.setField(uploads, "fileStore", store);
        controller = new UploadController();
        ReflectionTestUtils.setField(controller, "fileLibraryManager", libraries);
        ReflectionTestUtils.setField(controller, "fileFolderManager", folderManager);
        ReflectionTestUtils.setField(controller, "fileManager", files);
        ReflectionTestUtils.setField(controller, "fileStore", store);
        ReflectionTestUtils.setField(controller, "fileUploadManager", uploads);
        FileLibraryInfo library = new FileLibraryInfo();
        library.setLibraryId("app");
        library.setTopUnit("tenant");
        FileFolderInfo folder = new FileFolderInfo();
        folder.setFolderId("images");
        folder.setLibraryId("app");
        Mockito.when(libraries.getFileLibraryInfoById("app")).thenReturn(library);
        Mockito.when(folderManager.getFileFolderInfoById("images")).thenReturn(folder);
        Mockito.when(folderDao.getFolderByIdForUpdate("images")).thenReturn(folder);
        Mockito.when(folderManager.getFileFolderPath(folder)).thenReturn("static/图片 + #");
        Mockito.when(libraries.checkTenantFileSpace("tenant")).thenReturn(true);
        Mockito.when(folderManager.checkWebAccessFolderPower(Mockito.any(), Mockito.eq(folder), Mockito.eq("W"))).thenReturn(true);
        Mockito.doAnswer(invocation -> {
            ((FileInfo) invocation.getArgument(0)).setFileId("uploaded-id");
            return true;
        }).when(files).saveUploadedFileInfo(Mockito.any());
        Mockito.when(store.saveFile(Mockito.anyString(), Mockito.anyString(), Mockito.eq(false)))
                .thenAnswer(invocation -> stored(Files.size(Path.of((String) invocation.getArgument(1)))));
    }

    @AfterEach
    void restoreTemp() {
        SystemTempFileUtils.setTempFileDirectory(previousTemp);
    }

    @Test
    void wholeNewAndDuplicateReturnTheSameLibraryRelativePath() throws Exception {
        assertCompleted(controller.uploadFile(request("whole", "abcdef")), "logo.txt");
        FileStoreInfo existing = stored(6);
        Mockito.when(files.getFileStoreInfoById(md5)).thenReturn(existing);
        Mockito.when(store.checkFile(existing)).thenReturn(true);
        Mockito.doAnswer(invocation -> {
            ((FileInfo) invocation.getArgument(0)).setFileId("uploaded-id");
            return false;
        }).when(files).saveUploadedFileInfo(Mockito.any());
        assertCompleted(controller.uploadFile(request("whole", "abcdef")), "logo.txt");
        Mockito.verify(files, Mockito.never()).increaseFileStoreReference(existing);
        try (var paths = Files.list(directory)) { Assertions.assertEquals(0, paths.count()); }
    }

    @Test
    void rangePartialHasNoPathButFinalAndInstantBranchesHavePath() throws Exception {
        MockHttpServletRequest first = request("range", "abc");
        first.addHeader("Content-Range", "bytes 0-2/6");
        JSONObject partial = controller.uploadFileRange(first);
        Assertions.assertEquals("continue", partial.getString("signal"));
        Assertions.assertFalse(partial.getJSONObject("data").containsKey("path"));
        MockHttpServletRequest last = request("range", "def");
        last.addHeader("Content-Range", "bytes 3-5/6");
        assertCompleted(controller.uploadFileRange(last), "logo.txt");
        FileStoreInfo existing = stored(6);
        Mockito.when(files.getFileStoreInfoById(md5)).thenReturn(existing);
        Mockito.when(store.checkFile(existing)).thenReturn(true);
        assertCompleted(controller.uploadFileRange(request("range", "")), "logo.txt");
        assertCompleted(controller.secondPass(request("secondpass", "")), "logo.txt");
    }

    @Test
    void sensitiveFinalNameIsReflectedInPathAndFolderIdIsUsed() throws Exception {
        MockHttpServletRequest request = request("whole", "abcdef");
        request.setParameter("name", "script.js");
        request.setParameter("folderPath", "stale/renamed-directory");
        assertCompleted(controller.uploadFile(request), "script.js.rn");
        Mockito.verify(folderManager, Mockito.never()).getExistFolderByPath(Mockito.any(), Mockito.anyString());
    }

    @Test
    void instantAndRangeReuseStoredContentWithTheSameNameSizeAndIdentityRules() throws Exception {
        FileStoreInfo existing = stored(6);
        Mockito.when(files.getFileStoreInfoById(md5)).thenReturn(existing);
        Mockito.when(store.checkFile(existing)).thenReturn(true);
        Mockito.when(libraries.isStandaloneFileLibrary(Mockito.any())).thenReturn(true);
        for (String action : new String[]{"secondpass", "range"}) {
            MockHttpServletRequest request = request(action, "");
            request.setParameter("name", "script.js");
            request.setParameter("size", "999");
            JSONObject response = "secondpass".equals(action)
                    ? controller.secondPass(request) : controller.uploadFileRange(request);
            assertCompleted(response, "script.js.rn");
            Assertions.assertEquals(6L, response.getJSONObject("data").getLongValue("fileSize"));
        }
        Mockito.verify(files, Mockito.times(2)).saveUploadedFileInfo(Mockito.any());
        Mockito.verify(files, Mockito.times(2)).increaseFileStoreReference(existing);
        Mockito.verify(store, Mockito.never()).saveFile(Mockito.anyString(), Mockito.anyString(), Mockito.anyBoolean());
    }

    @Test
    void explicitRootPathUsesLibraryRootAndStillRequiresItsWritePermission() throws Exception {
        FileFolderInfo root = new FileFolderInfo();
        root.setFolderId("app");
        root.setLibraryId("app");
        Mockito.when(folderManager.getFileFolderInfoById("app")).thenReturn(root);
        Mockito.when(folderDao.getFolderByIdForUpdate("app")).thenReturn(root);
        Mockito.when(folderManager.getFileFolderPath(root)).thenReturn("");
        Mockito.when(folderManager.checkWebAccessFolderPower(Mockito.any(), Mockito.eq(root), Mockito.eq("W"))).thenReturn(true);
        MockHttpServletRequest request = request("whole", "abcdef");
        request.removeParameter("folderId");
        request.setParameter("folderPath", "/");
        JSONObject response = controller.uploadFile(request);
        Assertions.assertEquals("logo.txt", response.getJSONObject("data").getString("path"));
        Mockito.when(folderManager.checkWebAccessFolderPower(Mockito.any(), Mockito.eq(root), Mockito.eq("W"))).thenReturn(false);
        Assertions.assertThrows(ObjectException.class, () -> controller.uploadFile(request));
        Mockito.verify(files, Mockito.times(1)).saveUploadedFileInfo(Mockito.any());
    }

    private MockHttpServletRequest request(String action, String content) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/file/upload/" + action);
        request.setContentType("application/octet-stream");
        request.setContent(content.getBytes());
        request.setParameter("libraryId", "app");
        request.setParameter("folderId", "images");
        request.setParameter("fileMd5", md5);
        request.setParameter("size", "6");
        request.setParameter("name", "logo.txt");
        UserInfo user = new UserInfo();
        user.setUserCode("user");
        request.getSession().setAttribute("userInfo", user);
        return request;
    }

    private FileStoreInfo stored(long size) {
        FileStoreInfo value = new FileStoreInfo();
        value.setFileMd5(md5);
        value.setFileSize(size);
        return value;
    }

    private void assertCompleted(JSONObject response, String name) {
        Assertions.assertEquals("complete", response.getString("signal"));
        JSONObject data = response.getJSONObject("data");
        Assertions.assertEquals("uploaded-id", data.getString("fileId"));
        Assertions.assertEquals(name, data.getString("fileName"));
        Assertions.assertEquals("static/图片 + #/" + name, data.getString("path"));
    }
}
