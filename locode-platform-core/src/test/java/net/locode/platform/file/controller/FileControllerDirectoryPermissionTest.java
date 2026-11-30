package net.locode.platform.file.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;
import java.util.List;

class FileControllerDirectoryPermissionTest {
    private final FileLibraryManager manager = Mockito.mock(FileLibraryManager.class);
    private final FileFolderManager folderManager = Mockito.mock(FileFolderManager.class);
    private final FileManager files = Mockito.mock(FileManager.class);
    private final FileController controller = new FileController();
    private final HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
    private FileFolderInfo stored;
    private FileFolderInfo change;
    private FileLibraryInfo library;
    private UserInfo user;

    @Test
    void folderFileListSerializesUpdateTimeAndOperator() {
        long uploadedAt = 1_793_664_000_101L;
        FileInfo previous = new FileInfo();
        FileInfo uploaded = new FileInfo();
        uploaded.setLastUpdator("staff-uploader");
        uploaded.setLastUpdateTime(new Date(uploadedAt));
        Mockito.when(folderManager.checkWebAccessFolderPower(user, stored, "R")).thenReturn(true);
        Mockito.when(folderManager.listFilesByFolderId("materials")).thenReturn(List.of(previous, uploaded));

        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            String json = ResponseData.makeResponseData(controller.listFolderFiles("materials", request))
                    .toJSONString();
            JSONArray rows = JSON.parseObject(json).getJSONArray("data");
            Assertions.assertNull(rows.getJSONObject(0).get("lastUpdateTime"));
            Assertions.assertEquals(uploadedAt, rows.getJSONObject(1).get("lastUpdateTime"));
            Assertions.assertEquals("staff-uploader", rows.getJSONObject(1).getString("lastUpdator"));
        }
    }

    @Test
    void applicationAndTenantLibrariesRetainDirectoryWritePermission() {
        Mockito.when(manager.isStandaloneFileLibrary(library)).thenReturn(false);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<OperationLogCenter> logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            for (String libraryId : new String[] { "application", "tenant" }) {
                stored.setLibraryId(libraryId);
                Mockito.when(manager.getFileLibraryInfoById(libraryId)).thenReturn(library);
                controller.createFileFolder(change, request);
                controller.updateFileFolder(change, request);
                controller.deleteFileFolder("materials", request);
            }
            Mockito.verify(folderManager, Mockito.times(2)).saveFileFolderInfo(change);
            Mockito.verify(folderManager, Mockito.times(2)).updateFileFolderInfo(stored);
            Mockito.verify(folderManager, Mockito.times(2)).deleteFileFolder("materials");
            Mockito.verify(manager, Mockito.never()).checkWebManageLibraryPower(Mockito.any(), Mockito.any());
        }
    }

    @Test
    void nonStandaloneLibraryCannotBypassDirectoryWritePermission() {
        Mockito.when(manager.isStandaloneFileLibrary(library)).thenReturn(false);
        Mockito.when(folderManager.checkWebAccessFolderPower(user, stored, "W")).thenReturn(false);
        Mockito.when(manager.checkWebManageLibraryPower(user, library)).thenReturn(true);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            Assertions.assertThrows(ObjectException.class, () -> controller.createFileFolder(change, request));
            Assertions.assertThrows(ObjectException.class, () -> controller.updateFileFolder(change, request));
            Assertions.assertThrows(ObjectException.class, () -> controller.deleteFileFolder("materials", request));
            Mockito.verify(folderManager, Mockito.never()).saveFileFolderInfo(Mockito.any());
            Mockito.verify(folderManager, Mockito.never()).updateFileFolderInfo(Mockito.any());
            Mockito.verify(folderManager, Mockito.never()).deleteFileFolder(Mockito.anyString());
        }
    }

    @BeforeEach
    void setup() {
        ReflectionTestUtils.setField(controller, "fileLibraryManager", manager);
        ReflectionTestUtils.setField(controller, "fileFolderManager", folderManager);
        ReflectionTestUtils.setField(controller, "fileManager", files);
        stored = new FileFolderInfo();
        stored.setFolderId("materials");
        stored.setLibraryId("approval-library");
        stored.setParentFolder("root");
        stored.setReadPower("W");
        stored.setWritePower("W");
        change = new FileFolderInfo();
        change.setFolderId("materials");
        change.setParentFolder("materials");
        change.setFolderName("documents");
        change.setLibraryId("forged-library");
        change.setReadPower("A");
        change.setWritePower("G");
        library = new FileLibraryInfo();
        library.setLibraryId("approval-library");
        library.setTopUnit("tenant-a");
        user = new UserInfo();
        user.setUserCode("reviewer");
        Mockito.when(folderManager.getFileFolderInfoById("materials")).thenReturn(stored);
        Mockito.when(manager.getFileLibraryInfoById("approval-library")).thenReturn(library);
        Mockito.when(folderManager.checkWebAccessFolderPower(user, stored, "W")).thenReturn(true);
    }

    @Test
    void contentWriterCannotCreateDirectoriesChangeAclOrDeleteDirectory() {
        Mockito.when(manager.isStandaloneFileLibrary(library)).thenReturn(true);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            Assertions.assertThrows(ObjectException.class, () -> controller.createFileFolder(change, request));
            Assertions.assertThrows(ObjectException.class, () -> controller.updateFileFolder(change, request));
            Assertions.assertThrows(ObjectException.class, () -> controller.deleteFileFolder("materials", request));
            Assertions.assertEquals("W", stored.getReadPower());
            Assertions.assertEquals("W", stored.getWritePower());
            Mockito.verify(folderManager, Mockito.never()).saveFileFolderInfo(Mockito.any());
            Mockito.verify(folderManager, Mockito.never()).updateFileFolderInfo(Mockito.any());
            Mockito.verify(folderManager, Mockito.never()).deleteFileFolder(Mockito.anyString());
            Mockito.verify(manager, Mockito.never()).getFileLibraryInfoById("forged-library");
        }
    }

    @Test
    void authorizedLibraryAdministratorRetainsDirectoryOperations() {
        Mockito.when(manager.isStandaloneFileLibrary(library)).thenReturn(true);
        Mockito.when(manager.checkWebManageLibraryPower(user, library)).thenReturn(true);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<OperationLogCenter> logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            controller.createFileFolder(change, request);
            Assertions.assertEquals("approval-library", change.getLibraryId());
            controller.updateFileFolder(change, request);
            controller.deleteFileFolder("materials", request);
            Mockito.verify(folderManager).saveFileFolderInfo(change);
            Mockito.verify(folderManager).updateFileFolderInfo(stored);
            Mockito.verify(folderManager).deleteFileFolder("materials");
        }
    }

    @Test
    void rootFolderCannotBeDeletedEvenByLibraryAdministrator() {
        Mockito.when(manager.isStandaloneFileLibrary(library)).thenReturn(true);
        stored.setParentFolder("/");
        Mockito.when(manager.checkWebManageLibraryPower(user, library)).thenReturn(true);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            Assertions.assertThrows(ObjectException.class, () -> controller.deleteFileFolder("materials", request));
            Mockito.verify(folderManager, Mockito.never()).deleteFileFolder(Mockito.anyString());
        }
    }

    @Test
    void ordinaryStandaloneLibraryWriterCannotDeleteStoredFilesEvenIfUploader() {
        FileInfo file = new FileInfo();
        file.setFileId("document");
        file.setFolderId("materials");
        file.setFileOwner("reviewer");
        Mockito.when(files.getFileInfoById("document")).thenReturn(file);
        Mockito.when(manager.isStandaloneFileLibrary(library)).thenReturn(true);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            Assertions.assertThrows(ObjectException.class, () -> controller.deleteFile("document", request));
            Mockito.verify(files, Mockito.never()).deleteFile(Mockito.anyString());
        }
    }

    @Test
    void applicationLibraryKeepsItsExistingFileDeleteContract() {
        FileInfo file = new FileInfo();
        file.setFileId("document");
        file.setFolderId("materials");
        Mockito.when(files.getFileInfoById("document")).thenReturn(file);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<OperationLogCenter> logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            controller.deleteFile("document", request);
            Mockito.verify(files).deleteFile("document");
        }
    }

    @Test
    void standaloneMemberCannotChangeOwnershipOrMoveOutToBypassDeleteProtection() {
        FileInfo file = new FileInfo();
        file.setFileId("document");
        file.setFolderId("materials");
        file.setApplicationId("app-a");
        file.setLibraryId("approval-library");
        file.setFileOwner("original-owner");
        Mockito.when(files.getFileInfoById("document")).thenReturn(file);
        Mockito.when(manager.isStandaloneFileLibrary(library)).thenReturn(true);
        FileInfo move = new FileInfo();
        move.setFileId("document");
        move.setFileOwner("reviewer");
        move.setApplicationId("other-app");
        move.setFolderId("other-folder");
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            Assertions.assertThrows(ObjectException.class, () -> controller.updateFileInfo(move, request));
            Assertions.assertEquals("materials", file.getFolderId());
            Assertions.assertEquals("original-owner", file.getFileOwner());
            Assertions.assertEquals("app-a", file.getApplicationId());
            Mockito.verify(files, Mockito.never()).updateFileInfo(Mockito.any());
        }
    }

    @Test
    void movingIntoStandaloneLibraryRequiresItsManagementPermission() {
        FileInfo file = new FileInfo();
        file.setFileId("document");
        file.setFolderId("materials");
        Mockito.when(files.getFileInfoById("document")).thenReturn(file);
        FileFolderInfo target = new FileFolderInfo();
        target.setFolderId("target");
        target.setLibraryId("isolated");
        FileLibraryInfo isolated = new FileLibraryInfo();
        isolated.setLibraryId("isolated");
        isolated.setTopUnit("tenant-a");
        Mockito.when(folderManager.getFileFolderInfoById("target")).thenReturn(target);
        Mockito.when(manager.getFileLibraryInfoById("isolated")).thenReturn(isolated);
        Mockito.when(manager.isStandaloneFileLibrary(isolated)).thenReturn(true);
        Mockito.when(folderManager.checkWebAccessFolderPower(user, target, "W")).thenReturn(true);
        FileInfo move = new FileInfo();
        move.setFileId("document");
        move.setFolderId("target");
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            Assertions.assertThrows(ObjectException.class, () -> controller.updateFileInfo(move, request));
            Mockito.verify(files, Mockito.never()).updateFileInfo(Mockito.any());
            Mockito.when(manager.checkWebManageLibraryPower(user, isolated)).thenReturn(true);
            isolated.setTopUnit("tenant-b");
            Assertions.assertThrows(ObjectException.class, () -> controller.updateFileInfo(move, request));
            Mockito.verify(files, Mockito.never()).updateFileInfo(Mockito.any());
        }
    }
}
