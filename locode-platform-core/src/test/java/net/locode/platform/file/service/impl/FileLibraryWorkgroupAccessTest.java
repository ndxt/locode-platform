package net.locode.platform.file.service.impl;

import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.file.controller.FileController;
import net.locode.platform.file.controller.UploadController;
import net.locode.platform.file.dao.FileDownloadAuthDao;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class FileLibraryWorkgroupAccessTest {
    private final FileLibraryInfoDao libraries = Mockito.mock(FileLibraryInfoDao.class);
    private final FileFolderInfoDao folders = Mockito.mock(FileFolderInfoDao.class);
    private final ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
    private final TenantInfoDao tenants = Mockito.mock(TenantInfoDao.class);
    private final FileLibraryManagerImpl manager = new FileLibraryManagerImpl();
    private final FileFolderManagerImpl folderManager = new FileFolderManagerImpl();
    private FileLibraryInfo library;
    private FileFolderInfo folder;
    private FileInfo file;
    private UserInfo user;

    @BeforeEach
    void setup() {
        ReflectionTestUtils.setField(manager, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(manager, "fileFolderManager", folderManager);
        ReflectionTestUtils.setField(folderManager, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(folderManager, "fileFolderInfoDao", folders);
        ReflectionTestUtils.setField(folderManager, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(folderManager, "tenantInfoDao", tenants);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(manager, "tenantInfoDao", tenants);
        ReflectionTestUtils.setField(manager, "workGroupDao", Mockito.mock(WorkGroupDao.class));
        ReflectionTestUtils.setField(folderManager, "fileDownloadAuthDao", Mockito.mock(FileDownloadAuthDao.class));
        library = new FileLibraryInfo();
        library.setLibraryId("approval-library");
        library.setLibraryType("G");
        library.setTopUnit("tenant-a");
        library.setOwnUser("owner");
        folder = new FileFolderInfo();
        folder.setFolderId("materials");
        folder.setLibraryId("approval-library");
        folder.setReadPower("W");
        folder.setWritePower("W");
        file = new FileInfo();
        file.setFileId("file-a");
        file.setFolderId("materials");
        file.setLibraryId("approval-library");
        file.setApplicationId("app-a");
        file.setTopUnit("tenant-a");
        file.setFileOwner("uploader");
        user = new UserInfo();
        user.setUserCode("reviewer");
        Mockito.when(libraries.getObjectById("approval-library")).thenReturn(library);
        Mockito.when(folders.getObjectById("materials")).thenReturn(folder);
    }

    @Test
    void libraryMemberCanReadAndUploadWithoutApplicationMembership() {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library"))
                    .thenReturn("member");
            Assertions.assertTrue(folderManager.checkWebAccessFilePower(user, file));
            Assertions.assertTrue(folderManager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
            security.verify(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "app-a"), Mockito.never());
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"manager", "member", "developer", "projectMember"})
    void standaloneFileOperationsUseTheTargetGroupsCurrentRoles(String role) {
        library.setLibraryType("G");
        FileManager files = Mockito.mock(FileManager.class);
        Mockito.when(files.getFileInfoById("file-a")).thenReturn(file);
        FileController fileController = new FileController();
        ReflectionTestUtils.setField(fileController, "fileLibraryManager", manager);
        ReflectionTestUtils.setField(fileController, "fileFolderManager", folderManager);
        ReflectionTestUtils.setField(fileController, "fileManager", files);
        UploadController uploadController = new UploadController();
        ReflectionTestUtils.setField(uploadController, "fileLibraryManager", manager);
        ReflectionTestUtils.setField(uploadController, "fileFolderManager", folderManager);
        FileInfo upload = new FileInfo();
        upload.setLibraryId(library.getLibraryId());
        upload.setTopUnit(library.getTopUnit());
        upload.setFolderId(folder.getFolderId());
        FileFolderInfo child = new FileFolderInfo();
        child.setParentFolder(folder.getFolderId());
        child.setFolderName("new-directory");
        HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class);
             MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<OperationLogCenter> logs = Mockito.mockStatic(OperationLogCenter.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library"))
                    .thenReturn(role);
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(user);
            if ("member".equals(role) || "manager".equals(role)) {
                Assertions.assertDoesNotThrow(() -> ReflectionTestUtils.invokeMethod(uploadController,
                        "checkUserUploadFilePower", library, upload, user));
            } else {
                Assertions.assertThrows(ObjectException.class, () -> ReflectionTestUtils.invokeMethod(uploadController,
                        "checkUserUploadFilePower", library, upload, user));
            }
            if ("manager".equals(role)) {
                Assertions.assertSame(child, fileController.createFileFolder(child, request));
                fileController.deleteFile("file-a", request);
                Mockito.verify(folders).saveNewObject(child);
                Mockito.verify(files).deleteFile("file-a");
            } else {
                Assertions.assertThrows(ObjectException.class, () -> fileController.createFileFolder(child, request));
                Assertions.assertThrows(ObjectException.class, () -> fileController.deleteFile("file-a", request));
                Mockito.verify(folders, Mockito.never()).saveNewObject(Mockito.any());
                Mockito.verify(files, Mockito.never()).deleteFile(Mockito.anyString());
            }
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"application-member", "standalone-member", "other-application-member"})
    void onlyTheTargetApplicationMemberCanOverwriteAnotherUsersDevelopmentAttachment(String authority) {
        String libraryId = library.getLibraryId();
        if (!"standalone-member".equals(authority)) {
            library.setLibraryType("I");
            ApplicationInfo application = new ApplicationInfo();
            application.setApplicationId(libraryId);
            application.setTopUnit(library.getTopUnit());
            Mockito.when(applications.getObjectById(libraryId)).thenReturn(application);
        }
        FileManager files = Mockito.mock(FileManager.class);
        Mockito.when(files.getFileInfoById("file-a")).thenReturn(file);
        UploadController controller = new UploadController();
        ReflectionTestUtils.setField(controller, "fileLibraryManager", manager);
        ReflectionTestUtils.setField(controller, "fileFolderManager", folderManager);
        ReflectionTestUtils.setField(controller, "fileManager", files);
        FileInfo upload = new FileInfo();
        upload.setFileId(file.getFileId());
        upload.setLibraryId(libraryId);
        upload.setTopUnit(library.getTopUnit());
        upload.setFolderId(folder.getFolderId());
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            String groupId = "other-application-member".equals(authority) ? "app-a" : libraryId;
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", groupId))
                    .thenReturn("member");
            if ("application-member".equals(authority)) {
                Assertions.assertTrue(manager.checkWebManageLibraryPower(user, library));
                Assertions.assertDoesNotThrow(() -> ReflectionTestUtils.invokeMethod(controller,
                        "checkUserUploadFilePower", library, upload, user));
            } else {
                Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
                Assertions.assertThrows(ObjectException.class, () -> ReflectionTestUtils.invokeMethod(controller,
                        "checkUserUploadFilePower", library, upload, user));
            }
        }
    }

    @Test
    void applicationLibraryCannotUseAnApplicationFromAnotherTenantForMemberAdministration() {
        library.setLibraryType("I");
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId(library.getLibraryId());
        application.setTopUnit("tenant-b");
        Mockito.when(applications.getObjectById(library.getLibraryId())).thenReturn(application);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library"))
                    .thenReturn("member");
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
        }
    }

    @Test
    void ordinaryLibrariesRetainAuthorizedWorkgroupReadAndWrite() {
        library.setLibraryType("I");
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId(library.getLibraryId()); application.setTopUnit(library.getTopUnit());
        Mockito.when(applications.getObjectById(library.getLibraryId())).thenReturn(application);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library"))
                    .thenReturn("member");
            Assertions.assertFalse(manager.isStandaloneFileLibrary(library));
            Assertions.assertTrue(folderManager.checkWebAccessFilePower(user, file));
            Assertions.assertTrue(folderManager.checkWebAccessFolderPower(user, folder, "R"));
            Assertions.assertTrue(folderManager.checkWebAccessFolderPower(user, folder, "W"));
        }
    }

    @Test
    void ordinaryLibrariesRejectNonmembersAndStaleCrossTenantMembership() {
        library.setLibraryType("I");
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId(library.getLibraryId()); application.setTopUnit(library.getTopUnit());
        Mockito.when(applications.getObjectById(library.getLibraryId())).thenReturn(application);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "W"));
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library"))
                    .thenReturn("member");
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(false);
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "W"));
        }
    }

    @Test
    void applicationMemberDoesNotInheritIsolatedLibraryAccess() {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "app-a")).thenReturn("member");
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"developer", "projectMember", "tenantMember", "unknown"})
    void unsupportedProjectAndLibraryRolesCannotGrantWorkgroupAccess(String role) {
        library.setOwnUser(null);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library"))
                    .thenReturn(role);
            Assertions.assertFalse(manager.checkWebAccessLibraryPower(user, library));
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "R"));
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"tenantOwner", "tenantAdmin", "orgAdmin", "resourceAdmin", "tenantMember"})
    void tenantRoleCodesDoNotBecomeFileLibraryGroupRoles(String role) {
        library.setLibraryId("tenant-a");
        folder.setLibraryId("tenant-a");
        file.setLibraryId("tenant-a");
        Mockito.when(libraries.getObjectById("tenant-a")).thenReturn(library);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "tenant-a"))
                    .thenReturn(role);
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "R"));
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
        }
    }

    @ParameterizedTest
    @CsvSource({"P,member", "P,manager", "U,member", "U,manager"})
    void personalAndInstitutionLibrariesCannotUseWorkgroupRowsAsAuthorization(String type, String role) {
        library.setLibraryType(type);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library"))
                    .thenReturn(role);
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "R"));
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void applicationLibraryMetadataRequiresItsActualApplicationEvenForTenantAdministrators(boolean wrongTenant) {
        library.setLibraryType("I");
        if (wrongTenant) {
            ApplicationInfo application = new ApplicationInfo();
            application.setApplicationId(library.getLibraryId()); application.setTopUnit("tenant-b");
            Mockito.when(applications.getObjectById(library.getLibraryId())).thenReturn(application);
        }
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "reviewer")).thenReturn(true);
            Assertions.assertFalse(manager.checkWebAccessLibraryPower(user, library));
        }
    }

    @Test
    void aFileWithoutStoredLibraryIdentityCannotBorrowItsApplicationMembership() {
        file.setLibraryId(null);
        file.setApplicationId("approval-library");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library")).thenReturn("member");
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
            file.setApplicationId("app-a");
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
        }
    }

    @Test
    void rejectsConflictingFileLibraryAndTenantEvenForFileOwner() {
        user.setUserCode("uploader");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "uploader")).thenReturn(true);
            file.setLibraryId("another-library");
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
            file.setLibraryId("approval-library");
            file.setTopUnit("tenant-b");
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
            file.setTopUnit(null);
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
        }
    }

    @Test
    void staleWorkgroupOutsideTenantCannotReadUploadOrManage() {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library")).thenReturn("member");
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
            library.setOwnUser("reviewer");
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"owner", "tenant-admin", "manager"})
    void directoryAdministrationRetainsLegitimateLibraryAdministrators(String authority) {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            if ("owner".equals(authority)) library.setOwnUser("reviewer");
            else if ("tenant-admin".equals(authority)) security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "reviewer")).thenReturn(true);
            else security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library")).thenReturn(authority);
            Assertions.assertTrue(manager.checkWebManageLibraryPower(user, library));
            library.setIsDeleted(true);
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
        }
    }

    @Test
    void standaloneGroupCannotAliasAnyApplicationOrTenant() {
        Assertions.assertTrue(manager.isStandaloneFileLibrary(library));
        Mockito.when(applications.getObjectById("approval-library")).thenReturn(new ApplicationInfo());
        Assertions.assertFalse(manager.isStandaloneFileLibrary(library));
        Mockito.when(applications.getObjectById("approval-library")).thenReturn(null);
        Mockito.when(tenants.getObjectById("approval-library")).thenReturn(new TenantInfo());
        Assertions.assertFalse(manager.isStandaloneFileLibrary(library));
        Assertions.assertFalse(manager.isStandaloneFileLibrary(null));
    }

    @Test
    void exactPathLookupNeverFallsBackToParentOrCreatesDirectory() {
        FileFolderInfo root = new FileFolderInfo();
        root.setFolderId("approval-library");
        root.setLibraryId("approval-library");
        Mockito.when(folders.getObjectById("approval-library")).thenReturn(root);
        Mockito.when(folders.getObjectByProperties(Mockito.argThat(properties ->
                "materials".equals(properties.get("folderName"))
                        && "approval-library".equals(properties.get("parentFolder")))))
                .thenReturn(folder);
        Assertions.assertSame(folder, folderManager.getFileFolderByPath(library, "/materials/"));
        Assertions.assertNull(folderManager.getFileFolderByPath(library, "materials/missing"));
        Mockito.verify(folders, Mockito.never()).saveNewObject(Mockito.any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"A", "G", "T", "W"})
    void softDeletedStandaloneLibraryCannotBeReadOrWrittenRegardlessOfFolderAcl(String power) {
        library.setIsDeleted(true);
        folder.setReadPower(power);
        folder.setWritePower(power);
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "R"));
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "W"));
        Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
    }

    @Test
    void existingApplicationAnonymousStaticAccessIsPreserved() {
        library.setLibraryType("I");
        Mockito.when(applications.getObjectById("approval-library")).thenReturn(new ApplicationInfo());
        folder.setReadPower("A");
        Assertions.assertTrue(folderManager.checkWebAccessFolderPower(null, folder, "R"));
        Assertions.assertFalse(folderManager.checkWebAccessFilePower(null, file));
    }

    @Test
    void privateReadWorkgroupWriteAllowsUploadButNotOtherCaseFileEnumerationOrDownload() {
        folder.setReadPower("P");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library")).thenReturn("member");
            Assertions.assertTrue(folderManager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(user, folder, "R"));
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(user, file));
            file.setFileOwner("reviewer");
            Assertions.assertTrue(folderManager.checkWebAccessFilePower(user, file));
        }
    }
}
