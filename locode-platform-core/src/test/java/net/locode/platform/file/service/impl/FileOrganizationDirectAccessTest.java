package net.locode.platform.file.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.file.dao.FileDownloadAuthDao;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;


class FileOrganizationDirectAccessTest {
    private final FileFolderManagerImpl manager = new FileFolderManagerImpl();
    private final FileLibraryInfoDao libraries = Mockito.mock(FileLibraryInfoDao.class);
    private final FileFolderInfoDao folders = Mockito.mock(FileFolderInfoDao.class);
    private final UserUnitDao memberships = Mockito.mock(UserUnitDao.class);
    private final FileDownloadAuthDao downloads = Mockito.mock(FileDownloadAuthDao.class);
    private FileLibraryInfo library;
    private FileFolderInfo folder;
    private FileInfo file;
    private UserInfo user;

    @BeforeEach
    void setup() {
        ReflectionTestUtils.setField(manager, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(manager, "fileFolderInfoDao", folders);
        ReflectionTestUtils.setField(manager, "userUnitDao", memberships);
        ReflectionTestUtils.setField(manager, "fileDownloadAuthDao", downloads);
        library = new FileLibraryInfo();
        library.setLibraryId("mre_unit_a");
        library.setLibraryType("U");
        library.setTopUnit("mre_tenant_a");
        library.setOwnUnit("mre_unit_a");
        library.setOwnUser("mre_user_a");
        folder = new FileFolderInfo();
        folder.setFolderId("mre_unit_a");
        folder.setLibraryId("mre_unit_a");
        folder.setReadPower("D");
        folder.setWritePower("D");
        file = new FileInfo();
        file.setFileId("mre_file_a");
        file.setFolderId("mre_unit_a");
        file.setLibraryId("mre_unit_a");
        file.setTopUnit("mre_tenant_a");
        file.setFileOwner("mre_user_a");
        user = new UserInfo();
        user.setUserCode("mre_user_a");
        Mockito.when(libraries.getObjectById("mre_unit_a")).thenReturn(library);
        Mockito.when(folders.getObjectById("mre_unit_a")).thenReturn(folder);
    }

    @Test
    void currentDirectMemberCanReadAndUploadWithoutWorkgroupOrAdministratorGrants() {
        Mockito.when(memberships.hasDirectMembership("mre_tenant_a", "mre_user_a", "mre_unit_a"))
                .thenReturn(true);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertTrue(manager.checkWebAccessFolderPower(user, folder, "R"));
            Assertions.assertTrue(manager.checkWebAccessFolderPower(user, folder, "W"));
            Assertions.assertTrue(manager.checkWebAccessFilePower(user, file));
            security.verifyNoInteractions();
            Mockito.verifyNoInteractions(downloads);
        }
    }

    @Test
    void formerUploaderAndLibraryOwnerCannotBypassDirectMembershipOrUseSharingAuthorization() {
        Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "R"));
        Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "W"));
        Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
        Mockito.verifyNoInteractions(downloads);
    }

    @Test
    void tenantAdministratorWithoutDirectMembershipCannotBypassDPermission() {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantAdmin("mre_tenant_a", "mre_user_a")).thenReturn(true);
            Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "R"));
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
            security.verifyNoInteractions();
        }
    }

    @Test
    void directPermissionRequiresMatchingFileTenantAndLibraryEvenForCurrentMember() {
        Mockito.when(memberships.hasDirectMembership("mre_tenant_a", "mre_user_a", "mre_unit_a"))
                .thenReturn(true);
        file.setTopUnit("mre_tenant_b");
        Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
        file.setTopUnit("mre_tenant_a");
        file.setLibraryId("mre_other_library");
        Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
    }

    @Test
    void deletedAndNonOrganizationLibrariesNeverGainDirectUnitAccess() {
        Mockito.when(memberships.hasDirectMembership("mre_tenant_a", "mre_user_a", "mre_unit_a"))
                .thenReturn(true);
        library.setIsDeleted(true);
        Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "R"));
        library.setIsDeleted(false);
        library.setLibraryType("G");
        Assertions.assertFalse(manager.checkWebAccessFolderPower(user, folder, "R"));
        Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(user, file));
        Assertions.assertFalse(manager.checkWebAccessFolderPower(null, folder, "R"));
    }

}
