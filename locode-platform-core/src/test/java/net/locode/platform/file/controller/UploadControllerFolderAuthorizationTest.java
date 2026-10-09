package net.locode.platform.file.controller;

import com.centit.support.common.ObjectException;

import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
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

    @Mock
    private FileManager fileManager;

    private UploadController controller;
    private FileLibraryInfo library;
    private FileInfo file;
    private UserInfo user;

    @BeforeEach
    void setUp() {
        controller = new UploadController();
        ReflectionTestUtils.setField(controller, "fileLibraryManager", fileLibraryManager);
        ReflectionTestUtils.setField(controller, "developTaskManager", developTaskManager);
        ReflectionTestUtils.setField(controller, "fileManager", fileManager);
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

    @Test
    void standaloneLibraryMemberUploadsOnlyToPrecreatedPathWithoutCreatingDirectories() {
        FileFolderInfo existing = folder("precreated");
        Mockito.when(fileLibraryManager.checkTenantFileSpace(TOP_UNIT)).thenReturn(true);
        Mockito.when(fileLibraryManager.isStandaloneFileLibrary(library)).thenReturn(true);
        Mockito.when(fileLibraryManager.getFileFolderByPath(library, FOLDER_PATH)).thenReturn(existing);
        Mockito.when(fileLibraryManager.checkWebAccessFolderPower(user, existing, "W")).thenReturn(true);

        Assertions.assertDoesNotThrow(this::checkUserUploadFilePower);

        Assertions.assertEquals("precreated", file.getFolderId());
        Mockito.verifyNoInteractions(developTaskManager);
    }

    @Test
    void standaloneLibraryMemberCannotUseUploadToCreateMissingDirectory() {
        Mockito.when(fileLibraryManager.checkTenantFileSpace(TOP_UNIT)).thenReturn(true);
        Mockito.when(fileLibraryManager.isStandaloneFileLibrary(library)).thenReturn(true);

        Assertions.assertThrows(ObjectException.class, this::checkUserUploadFilePower);

        Mockito.verifyNoInteractions(developTaskManager);
        Mockito.verify(fileLibraryManager, Mockito.never()).getExistFolderByPath(library, FOLDER_PATH);
    }

    @Test
    void standaloneLibraryAdministratorMayStillPrepareMissingDirectoryAfterAuthorization() {
        FileFolderInfo parent = folder("parent");
        FileFolderInfo prepared = folder("prepared");
        Mockito.when(fileLibraryManager.checkTenantFileSpace(TOP_UNIT)).thenReturn(true);
        Mockito.when(fileLibraryManager.isStandaloneFileLibrary(library)).thenReturn(true);
        Mockito.when(fileLibraryManager.checkWebManageLibraryPower(user, library)).thenReturn(true);
        Mockito.when(fileLibraryManager.getExistFolderByPath(library, FOLDER_PATH)).thenReturn(parent);
        Mockito.when(fileLibraryManager.checkWebAccessFolderPower(user, parent, "W")).thenReturn(true);
        Mockito.when(developTaskManager.getFolderByPathNoExistCreate(library, FOLDER_PATH)).thenReturn(prepared);

        Assertions.assertDoesNotThrow(this::checkUserUploadFilePower);

        Assertions.assertEquals("prepared", file.getFolderId());
        InOrder order = Mockito.inOrder(fileLibraryManager, developTaskManager);
        order.verify(fileLibraryManager).checkWebManageLibraryPower(user, library);
        order.verify(developTaskManager).getFolderByPathNoExistCreate(library, FOLDER_PATH);
    }

    @Test
    void explicitFolderFromDifferentLibraryIsRejectedBeforeAnyWrite() {
        FileFolderInfo foreign = folder("foreign");
        foreign.setLibraryId("other-library");
        file.setFolderId("foreign");
        Mockito.when(fileLibraryManager.checkTenantFileSpace(TOP_UNIT)).thenReturn(true);
        Mockito.when(fileLibraryManager.getFileFolderInfoById("foreign")).thenReturn(foreign);

        Assertions.assertThrows(ObjectException.class, this::checkUserUploadFilePower);

        Mockito.verify(fileLibraryManager, Mockito.never()).checkWebAccessFolderPower(user, foreign, "W");
        Mockito.verifyNoInteractions(developTaskManager);
    }

    @Test
    void deletedLibraryAndForgedTenantOrLibraryAreRejectedBeforeQuotaOrFolderWork() {
        library.setIsDeleted(true);
        Assertions.assertThrows(ObjectException.class, this::checkUserUploadFilePower);
        library.setIsDeleted(false);
        file.setTopUnit("other-tenant");
        Assertions.assertThrows(ObjectException.class, this::checkUserUploadFilePower);
        file.setTopUnit(TOP_UNIT);
        file.setLibraryId("other-library");
        Assertions.assertThrows(ObjectException.class, this::checkUserUploadFilePower);
        Mockito.verifyNoInteractions(fileLibraryManager, developTaskManager);
    }

    @Test
    void standaloneUploadCannotOverwriteExistingFileIdEvenWhenOwnedByUploader() {
        file.setFileId("already-bound");
        FileInfo existing = new FileInfo();
        existing.setFileId("already-bound");
        existing.setLibraryId(library.getLibraryId());
        existing.setTopUnit(TOP_UNIT);
        existing.setFileOwner(user.getUserCode());
        Mockito.when(fileManager.getFileInfoById("already-bound")).thenReturn(existing);
        Mockito.when(fileLibraryManager.isStandaloneFileLibrary(library)).thenReturn(true);
        Assertions.assertThrows(ObjectException.class, this::checkUserUploadFilePower);
        Mockito.verify(fileLibraryManager, Mockito.never()).checkTenantFileSpace(Mockito.anyString());
        Mockito.verify(fileManager, Mockito.never()).saveFileInfo(Mockito.any());
        Mockito.verifyNoInteractions(developTaskManager);
    }

    @Test
    void applicationUploadCannotStealFileIdFromDifferentTenantOrLibrary() {
        file.setFileId("victim");
        FileInfo existing = new FileInfo();
        existing.setTopUnit("other-tenant");
        existing.setLibraryId(library.getLibraryId());
        Mockito.when(fileManager.getFileInfoById("victim")).thenReturn(existing);
        Assertions.assertThrows(ObjectException.class, this::checkUserUploadFilePower);
        existing.setTopUnit(TOP_UNIT);
        existing.setLibraryId("private-library");
        Assertions.assertThrows(ObjectException.class, this::checkUserUploadFilePower);
        Mockito.verify(fileLibraryManager, Mockito.never()).checkTenantFileSpace(Mockito.anyString());
        Mockito.verifyNoInteractions(developTaskManager);
    }

    @Test
    void legitimateApplicationFileUpdateRetainsOriginalFolderAuthorization() {
        file.setFileId("owned");
        file.setFolderId("current");
        FileInfo existing = new FileInfo();
        existing.setTopUnit(TOP_UNIT);
        existing.setLibraryId(library.getLibraryId());
        existing.setFileOwner(user.getUserCode());
        existing.setFolderId("current");
        FileFolderInfo current = folder("current");
        Mockito.when(fileManager.getFileInfoById("owned")).thenReturn(existing);
        Mockito.when(fileLibraryManager.getFileFolderInfoById("current")).thenReturn(current);
        Mockito.when(fileLibraryManager.checkWebAccessFolderPower(user, current, "W")).thenReturn(true);
        Mockito.when(fileLibraryManager.checkTenantFileSpace(TOP_UNIT)).thenReturn(true);
        Assertions.assertDoesNotThrow(this::checkUserUploadFilePower);
        Mockito.verify(fileLibraryManager, Mockito.times(2)).checkWebAccessFolderPower(user, current, "W");
        Mockito.verifyNoInteractions(developTaskManager);
    }

    @Test
    void standaloneUploadPersistsNewIdentityWithoutImplicitMetadataDeduplication() {
        Mockito.when(fileLibraryManager.isStandaloneFileLibrary(library)).thenReturn(true);
        ReflectionTestUtils.invokeMethod(controller, "saveUploadedFileInfo", library, file);
        Mockito.verify(fileManager).saveNewFileInfo(file);
        Mockito.verify(fileManager, Mockito.never()).saveFileInfo(Mockito.any());
    }

    @Test
    void applicationWriterCannotOverwriteAnotherOwnersFileWithoutManagementPermission() {
        file.setFileId("owned-by-other");
        FileInfo existing = new FileInfo();
        existing.setTopUnit(TOP_UNIT);
        existing.setLibraryId(library.getLibraryId());
        existing.setFileOwner("another-user");
        Mockito.when(fileManager.getFileInfoById("owned-by-other")).thenReturn(existing);
        Assertions.assertThrows(ObjectException.class, this::checkUserUploadFilePower);
        Mockito.verify(fileLibraryManager, Mockito.never()).checkTenantFileSpace(Mockito.anyString());
        Mockito.verifyNoInteractions(developTaskManager);
    }

    @Test
    void applicationManagerCanOverwriteOnlyWhileOriginalFolderRemainsWritable() {
        file.setFileId("managed");
        file.setFolderId("current");
        FileInfo existing = new FileInfo();
        existing.setTopUnit(TOP_UNIT);
        existing.setLibraryId(library.getLibraryId());
        existing.setFileOwner("another-user");
        existing.setFolderId("current");
        FileFolderInfo current = folder("current");
        Mockito.when(fileManager.getFileInfoById("managed")).thenReturn(existing);
        Mockito.when(fileLibraryManager.checkWebManageLibraryPower(user, library)).thenReturn(true);
        Mockito.when(fileLibraryManager.getFileFolderInfoById("current")).thenReturn(current);
        Assertions.assertThrows(ObjectException.class, this::checkUserUploadFilePower);
        Mockito.verify(fileLibraryManager, Mockito.never()).checkTenantFileSpace(Mockito.anyString());
        Mockito.when(fileLibraryManager.checkWebAccessFolderPower(user, current, "W")).thenReturn(true);
        Mockito.when(fileLibraryManager.checkTenantFileSpace(TOP_UNIT)).thenReturn(true);
        Assertions.assertDoesNotThrow(this::checkUserUploadFilePower);
        Mockito.verifyNoInteractions(developTaskManager);
    }

    @Test
    void applicationUploadRetainsExistingPersistencePath() {
        ReflectionTestUtils.invokeMethod(controller, "saveUploadedFileInfo", library, file);
        Mockito.verify(fileManager).saveFileInfo(file);
        Mockito.verify(fileManager, Mockito.never()).saveNewFileInfo(Mockito.any());
    }

    private FileFolderInfo folder(String folderId) {
        FileFolderInfo folder = new FileFolderInfo();
        folder.setFolderId(folderId);
        folder.setLibraryId(library.getLibraryId());
        return folder;
    }
}
