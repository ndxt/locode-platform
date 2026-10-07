package net.locode.platform.file.controller;

import com.centit.support.common.ObjectException;

import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.pm.service.DevelopTaskManager;
import net.locode.platform.system.po.UserInfo;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class UploadControllerFolderAuthorizationTest {

    private static final String TOP_UNIT = "tenant-a";
    private static final String FOLDER_PATH = "/attachments/feedback/images";

    @Mock
    private FileLibraryManager fileLibraryManager;

    @Mock
    private DevelopTaskManager developTaskManager;

    private UploadController controller;
    private FileLibraryInfo library;
    private FileInfo file;
    private UserInfo user;

    @BeforeEach
    void setUp() {
        controller = new UploadController();
        ReflectionTestUtils.setField(controller, "fileLibraryManager", fileLibraryManager);
        ReflectionTestUtils.setField(controller, "developTaskManager", developTaskManager);
        library = new FileLibraryInfo();
        library.setLibraryId("app-a");
        library.setTopUnit(TOP_UNIT);
        file = new FileInfo();
        file.setLibraryId(library.getLibraryId());
        file.setTopUnit(TOP_UNIT);
        file.setFolderPath(FOLDER_PATH);
        user = new UserInfo();
        user.setUserCode("tenant-user");
    }

    @Test
    void insufficientTenantSpaceRejectsUploadBeforePreparingFolders() {
        Mockito.when(fileLibraryManager.checkTenantFileSpace(TOP_UNIT)).thenReturn(false);

        ObjectException denied = Assertions.assertThrows(ObjectException.class,
            this::checkUserUploadFilePower);

        Assertions.assertEquals(ObjectException.DATA_VALIDATE_ERROR, denied.getExceptionCode());
        Assertions.assertNull(file.getFolderId());
        Mockito.verify(fileLibraryManager).checkTenantFileSpace(TOP_UNIT);
        Mockito.verifyNoMoreInteractions(fileLibraryManager);
        Mockito.verifyNoInteractions(developTaskManager);
    }

    @Test
    void deniedWriteOnNearestExistingFolderDoesNotPrepareFolders() {
        FileFolderInfo existingParent = folder("feedback-a");
        Mockito.when(fileLibraryManager.checkTenantFileSpace(TOP_UNIT)).thenReturn(true);
        Mockito.when(fileLibraryManager.getExistFolderByPath(library, FOLDER_PATH))
            .thenReturn(existingParent);
        Mockito.when(fileLibraryManager.checkWebAccessFolderPower(user, existingParent, "W"))
            .thenReturn(false);

        ObjectException denied = Assertions.assertThrows(ObjectException.class,
            this::checkUserUploadFilePower);

        Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, denied.getExceptionCode());
        Assertions.assertNull(file.getFolderId());
        Mockito.verify(fileLibraryManager).checkWebAccessFolderPower(user, existingParent, "W");
        Mockito.verifyNoInteractions(developTaskManager);
    }

    @Test
    void permittedWritePrecedesFolderPreparationAndSetsPreparedFolderId() {
        FileFolderInfo existingParent = folder("feedback-a");
        FileFolderInfo preparedFolder = folder("images-a");
        Mockito.when(fileLibraryManager.checkTenantFileSpace(TOP_UNIT)).thenReturn(true);
        Mockito.when(fileLibraryManager.getExistFolderByPath(library, FOLDER_PATH))
            .thenReturn(existingParent);
        Mockito.when(fileLibraryManager.checkWebAccessFolderPower(user, existingParent, "W"))
            .thenReturn(true);
        Mockito.when(developTaskManager.getFolderByPathNoExistCreate(library, FOLDER_PATH))
            .thenReturn(preparedFolder);

        Assertions.assertDoesNotThrow(this::checkUserUploadFilePower);

        Assertions.assertEquals("images-a", file.getFolderId());
        InOrder order = Mockito.inOrder(fileLibraryManager, developTaskManager);
        order.verify(fileLibraryManager).checkTenantFileSpace(TOP_UNIT);
        order.verify(fileLibraryManager).getFileFolderInfoById(null);
        order.verify(fileLibraryManager).getExistFolderByPath(library, FOLDER_PATH);
        order.verify(fileLibraryManager).checkWebAccessFolderPower(user, existingParent, "W");
        order.verify(developTaskManager).getFolderByPathNoExistCreate(library, FOLDER_PATH);
    }

    @Test
    void existingFolderIdStillRequiresWritePermissionAndDoesNotPrepareFolders() {
        FileFolderInfo existingFolder = folder("existing-a");
        file.setFolderId(existingFolder.getFolderId());
        Mockito.when(fileLibraryManager.checkTenantFileSpace(TOP_UNIT)).thenReturn(true);
        Mockito.when(fileLibraryManager.getFileFolderInfoById("existing-a"))
            .thenReturn(existingFolder);
        Mockito.when(fileLibraryManager.checkWebAccessFolderPower(user, existingFolder, "W"))
            .thenReturn(false);

        ObjectException denied = Assertions.assertThrows(ObjectException.class,
            this::checkUserUploadFilePower);

        Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, denied.getExceptionCode());
        Assertions.assertEquals("existing-a", file.getFolderId());
        Mockito.verify(fileLibraryManager).checkWebAccessFolderPower(user, existingFolder, "W");
        Mockito.verify(fileLibraryManager, Mockito.never()).getExistFolderByPath(library, FOLDER_PATH);
        Mockito.verifyNoInteractions(developTaskManager);
    }

    @Test
    void permittedExistingFolderPreservesFolderIdWithoutPreparingPath() {
        FileFolderInfo existingFolder = folder("existing-a");
        file.setFolderId(existingFolder.getFolderId());
        Mockito.when(fileLibraryManager.checkTenantFileSpace(TOP_UNIT)).thenReturn(true);
        Mockito.when(fileLibraryManager.getFileFolderInfoById("existing-a"))
            .thenReturn(existingFolder);
        Mockito.when(fileLibraryManager.checkWebAccessFolderPower(user, existingFolder, "W"))
            .thenReturn(true);

        Assertions.assertDoesNotThrow(this::checkUserUploadFilePower);

        Assertions.assertEquals("existing-a", file.getFolderId());
        Mockito.verify(fileLibraryManager).checkWebAccessFolderPower(user, existingFolder, "W");
        Mockito.verify(fileLibraryManager, Mockito.never()).getExistFolderByPath(library, FOLDER_PATH);
        Mockito.verifyNoInteractions(developTaskManager);
    }

    private void checkUserUploadFilePower() {
        ReflectionTestUtils.invokeMethod(controller, "checkUserUploadFilePower", library, file, user);
    }

    private FileFolderInfo folder(String folderId) {
        FileFolderInfo folder = new FileFolderInfo();
        folder.setFolderId(folderId);
        folder.setLibraryId(library.getLibraryId());
        return folder;
    }
}
