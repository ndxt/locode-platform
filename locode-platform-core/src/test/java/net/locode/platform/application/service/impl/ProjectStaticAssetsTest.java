package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.service.FileUploadManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.ByteArrayInputStream;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;

class ProjectStaticAssetsTest {
    private final ProjectStaticAssets assets = new ProjectStaticAssets();
    private final FileLibraryManager libraries = Mockito.mock(FileLibraryManager.class);
    private final FileFolderManager folders = Mockito.mock(FileFolderManager.class);
    private final FileFolderInfoDao folderDao = Mockito.mock(FileFolderInfoDao.class);
    private final FileManager files = Mockito.mock(FileManager.class);
    private final FileStore storage = Mockito.mock(FileStore.class);
    private final FileUploadManager uploads = Mockito.mock(FileUploadManager.class);
    private final ApplicationInfo application = new ApplicationInfo();
    private final UserInfo user = new UserInfo();
    private final FileLibraryInfo library = new FileLibraryInfo();

    @BeforeEach
    void setup() {
        ReflectionTestUtils.setField(assets, "libraries", libraries);
        ReflectionTestUtils.setField(assets, "folders", folders);
        ReflectionTestUtils.setField(assets, "folderDao", folderDao);
        ReflectionTestUtils.setField(assets, "files", files);
        ReflectionTestUtils.setField(assets, "storage", storage);
        ReflectionTestUtils.setField(assets, "uploads", uploads);
        application.setApplicationId("project");
        application.setTopUnit("tenant");
        user.setUserCode("developer");
        library.setLibraryId("project");
        library.setTopUnit("tenant");
        library.setLibraryType("I");
        Mockito.when(libraries.getFileLibraryInfoById("project")).thenReturn(library);
    }

    @Test
    void capturesBinaryContentUnderProjectStaticPrefix() throws Exception {
        FileFolderInfo folder = folder("static-id", "static", "project");
        Mockito.when(folders.getFileFolderByPath(library, "static")).thenReturn(folder);
        Mockito.when(folders.checkWebAccessFolderPower(user, folder, "R")).thenReturn(true);
        FileInfo asset = new FileInfo();
        asset.setFileName("logo.png");
        asset.setFileId("file");
        asset.setFileMd5("stored-md5");
        asset.setLibraryId("project");
        asset.setTopUnit("tenant");
        Mockito.when(folders.listFilesByFolderId("static-id")).thenReturn(List.of(asset));
        FileStoreInfo store = new FileStoreInfo();
        store.setFileMd5("stored-md5");
        store.setFileSize(3L);
        Mockito.when(files.getFileStoreInfoById("stored-md5")).thenReturn(store);
        Mockito.when(storage.checkFile(store)).thenReturn(true);
        byte[] bytes = {0, -1, 2};
        Mockito.when(storage.loadFileStream(store)).thenReturn(new ByteArrayInputStream(bytes));

        Map<String, byte[]> captured = assets.capture(application, user);
        Assertions.assertEquals(Set.of(".locode/static/logo.png"), captured.keySet());
        Assertions.assertArrayEquals(bytes, captured.get(".locode/static/logo.png"));
        Mockito.verify(folders).checkWebAccessFilePower(user, asset);
    }

    @Test
    void importsOnlyStaticFilesAndRecreatesMissingStaticFolderWithProjectDefaults() throws Exception {
        FileFolderInfo root = folder("project", "root", "/");
        Mockito.when(folderDao.getFolderByIdForUpdate("project")).thenReturn(root);
        Mockito.when(folders.checkWebAccessFolderPower(user, root, "W")).thenReturn(true);
        Mockito.when(uploads.importFiles(Mockito.anyMap(), Mockito.anyString(), Mockito.eq(user),
                Mockito.eq("project"), Mockito.eq("tenant"))).thenReturn(1);
        byte[] bytes = {1, 0, -2};
        ProjectArchivePackage archive = archive(Map.of(".locode/static/templates/a.bin", bytes,
                ".locode/application.json", new byte[]{1}, "page.json", new byte[]{2}));

        Assertions.assertEquals(1, assets.importFiles(application, archive, user));
        ArgumentCaptor<FileFolderInfo> captured = ArgumentCaptor.forClass(FileFolderInfo.class);
        Mockito.verify(folders).saveFileFolderInfo(captured.capture());
        FileFolderInfo created = captured.getValue();
        Assertions.assertEquals("static", created.getFolderName());
        Assertions.assertEquals("project", created.getParentFolder());
        Assertions.assertEquals("project", created.getLibraryId());
        Assertions.assertEquals("A", created.getReadPower());
        Assertions.assertEquals("W", created.getWritePower());
        Mockito.verify(uploads).importFiles(Mockito.argThat(imported -> imported.size() == 1
                        && Arrays.equals(bytes, imported.get("templates/a.bin"))),
                Mockito.eq(created.getFolderId()), Mockito.eq(user), Mockito.eq("project"), Mockito.eq("tenant"));
    }

    @Test
    void rejectsAStaticFolderMovedBeforeItWasLocked() {
        FileFolderInfo resolved = folder("static-id", "static", "project");
        FileFolderInfo moved = folder("static-id", "static", "another-folder");
        Mockito.when(folders.getFileFolderByPath(library, "static")).thenReturn(resolved);
        Mockito.when(folderDao.getFolderByIdForUpdate("static-id")).thenReturn(moved);

        Assertions.assertThrows(ObjectException.class, () -> assets.importFiles(application,
                archive(Map.of(".locode/static/a.bin", new byte[]{1})), user));
        Mockito.verifyNoInteractions(uploads);
    }

    @Test
    void missingArchiveAssetsDoesNotAccessFileLibraryAndWrongTenantIsDenied() {
        Assertions.assertEquals(0, assets.importFiles(application, archive(Map.of("page.json", new byte[]{1})), user));
        Mockito.verifyNoInteractions(libraries, folders);
        library.setTopUnit("another-tenant");

        Assertions.assertThrows(ObjectException.class, () -> assets.capture(application, user));
        Assertions.assertThrows(ObjectException.class, () -> assets.importFiles(application,
                archive(Map.of(".locode/static/a.bin", new byte[]{0})), user));
        Mockito.verifyNoInteractions(folders, storage, uploads);
    }

    private static ProjectArchivePackage archive(Map<String, byte[]> content) {
        JSONArray listed = new JSONArray();
        content.keySet().forEach(path -> listed.add(JSONObject.of("path", path)));
        return new ProjectArchivePackage(JSONObject.of("files", listed), content);
    }

    private static FileFolderInfo folder(String id, String name, String parent) {
        FileFolderInfo folder = new FileFolderInfo();
        folder.setFolderId(id);
        folder.setFolderName(name);
        folder.setParentFolder(parent);
        folder.setLibraryId("project");
        return folder;
    }
}
