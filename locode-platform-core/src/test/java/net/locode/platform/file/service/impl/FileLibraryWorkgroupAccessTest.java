package net.locode.platform.file.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.file.dao.FileDownloadAuthDao;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class FileLibraryWorkgroupAccessTest {
    private final FileLibraryInfoDao libraries = Mockito.mock(FileLibraryInfoDao.class);
    private final FileFolderInfoDao folders = Mockito.mock(FileFolderInfoDao.class);
    private final ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
    private final TenantInfoDao tenants = Mockito.mock(TenantInfoDao.class);
    private final FileLibraryManagerImpl manager = new FileLibraryManagerImpl();
    private FileLibraryInfo library;
    private FileFolderInfo folder;
    private FileInfo file;
    private UserInfo user;

    @BeforeEach
    void setup() {
        ReflectionTestUtils.setField(manager, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(manager, "fileFolderInfoDao", folders);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(manager, "tenantInfoDao", tenants);
        ReflectionTestUtils.setField(manager, "fileDownloadAuthDao", Mockito.mock(FileDownloadAuthDao.class));
        library = new FileLibraryInfo();
        library.setLibraryId("approval-library");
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
    void libraryMemberCanReadAndUploadWithoutBecomingApplicationDeveloper() {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library"))
                    .thenReturn("projectMember");
            Assertions.assertTrue(manager.checkWebAccessFilePower(user, file));
            Assertions.assertTrue(manager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
            security.verify(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "app-a"), Mockito.never());
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"application", "tenant"})
    void ordinaryLibrariesRetainAuthorizedWorkgroupReadAndWrite(String kind) {
        if ("application".equals(kind)) {
            Mockito.when(applications.getObjectById("approval-library")).thenReturn(new ApplicationInfo());
        } else {
            Mockito.when(tenants.getObjectById("approval-library")).thenReturn(new TenantInfo());
        }
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library"))
                    .thenReturn("developer");
            Assertions.assertFalse(manager.isStandaloneFileLibrary(library));
            Assertions.assertTrue(manager.checkWebAccessFilePower(user, file));
            Assertions.assertTrue(manager.checkWebAccessFolderPower(user, folder, "R"));
            Assertions.assertTrue(manager.checkWebAccessFolderPower(user, folder, "W"));
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"application", "tenant"})
    void ordinaryLibrariesRejectNonmembersAndStaleCrossTenantMembership(String kind) {
        if ("application".equals(kind)) {
            Mockito.when(applications.getObjectById("approval-library")).thenReturn(new ApplicationInfo());
        } else {
            Mockito.when(tenants.getObjectById("approval-library")).thenReturn(new TenantInfo());
        }
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
            Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "W"));
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library"))
                    .thenReturn("developer");
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(false);
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
            Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "W"));
        }
    }

    @Test
    void applicationDeveloperDoesNotInheritIsolatedLibraryAccess() {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "app-a")).thenReturn("developer");
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
            Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
        }
    }

    @Test
    void legacyApplicationFileWithNoLibraryIdUsesOnlyMatchingApplicationLibrary() {
        file.setLibraryId(null);
        file.setApplicationId("approval-library");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library")).thenReturn("developer");
            Assertions.assertTrue(manager.checkWebAccessFilePower(user, file));
            file.setApplicationId("app-a");
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
        }
    }

    @Test
    void rejectsConflictingFileLibraryAndTenantEvenForFileOwner() {
        user.setUserCode("uploader");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "uploader")).thenReturn(true);
            file.setLibraryId("another-library");
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
            file.setLibraryId("approval-library");
            file.setTopUnit("tenant-b");
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
            file.setTopUnit(null);
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
        }
    }

    @Test
    void staleWorkgroupOutsideTenantCannotReadUploadOrManage() {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library")).thenReturn("developer");
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
            Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
            library.setOwnUser("reviewer");
            Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"owner", "tenant-admin", "manager", "developer"})
    void directoryAdministrationRetainsLegitimateLibraryAdministrators(String authority) {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            if ("owner".equals(authority)) library.setOwnUser("reviewer");
            else if ("tenant-admin".equals(authority)) security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "reviewer")).thenReturn(true);
            else security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library")).thenReturn(authority);
            Assertions.assertTrue(manager.checkWebManageLibraryPower(user, library));
            library.setIsDeleted(true);
            Assertions.assertFalse(manager.checkWebManageLibraryPower(user, library));
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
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
        Assertions.assertSame(folder, manager.getFileFolderByPath(library, "/materials/"));
        Assertions.assertNull(manager.getFileFolderByPath(library, "materials/missing"));
        Mockito.verify(folders, Mockito.never()).saveNewObject(Mockito.any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"A", "G", "T", "W"})
    void softDeletedStandaloneLibraryCannotBeReadOrWrittenRegardlessOfFolderAcl(String power) {
        library.setIsDeleted(true);
        folder.setReadPower(power);
        folder.setWritePower(power);
        Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "R"));
        Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "W"));
        Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
    }

    @Test
    void existingApplicationAnonymousStaticAccessIsPreserved() {
        Mockito.when(applications.getObjectById("approval-library")).thenReturn(new ApplicationInfo());
        folder.setReadPower("A");
        Assertions.assertTrue(manager.checkWebAccessFolderPower(null, folder, "R"));
        Assertions.assertFalse(manager.checkWebAccessFilePower(null, file));
    }

    @Test
    void privateReadWorkgroupWriteAllowsUploadButNotOtherCaseFileEnumerationOrDownload() {
        folder.setReadPower("P");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "reviewer")).thenReturn(true);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "reviewer", "approval-library")).thenReturn("projectMember");
            Assertions.assertTrue(manager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "R"));
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
            file.setFileOwner("reviewer");
            Assertions.assertTrue(manager.checkWebAccessFilePower(user, file));
        }
    }
}
