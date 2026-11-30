package net.locode.platform.file.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.file.dao.FileDownloadAuthDao;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class FileFolderFeedbackAccessTest {

    @Test
    void tenantUsersCanUploadAndReadFeedbackWhileOtherTenantsAreDeniedWithoutReadingParents() {
        FileFolderInfoDao fileFolderInfoDao = Mockito.mock(FileFolderInfoDao.class);
        FileLibraryInfoDao fileLibraryInfoDao = Mockito.mock(FileLibraryInfoDao.class);
        FileFolderManagerImpl manager = new FileFolderManagerImpl();
        ReflectionTestUtils.setField(manager, "fileFolderInfoDao", fileFolderInfoDao);
        ReflectionTestUtils.setField(manager, "fileLibraryInfoDao", fileLibraryInfoDao);
        ReflectionTestUtils.setField(manager, "fileDownloadAuthDao", Mockito.mock(FileDownloadAuthDao.class));
        FileFolderInfo feedback = new FileFolderInfo();
        feedback.setFolderId("feedback-a");
        feedback.setLibraryId("app-a");
        feedback.setParentFolder("attachments-a");
        feedback.setReadPower("T");
        feedback.setWritePower("T");
        Mockito.when(fileFolderInfoDao.getObjectById("feedback-a")).thenReturn(feedback);
        FileLibraryInfo library = new FileLibraryInfo();
        library.setLibraryId("app-a");
        library.setTopUnit("tenant-a");
        library.setOwnUser("application-owner");
        Mockito.when(fileLibraryInfoDao.getObjectById("app-a")).thenReturn(library);
        FileInfo file = new FileInfo();
        file.setFileId("screenshot-a");
        file.setFolderId("feedback-a");
        file.setApplicationId("app-a");
        file.setLibraryId("app-a");
        file.setTopUnit("tenant-a");
        file.setFileOwner("reporter");
        UserInfo developer = user("developer");
        UserInfo outsider = user("outsider");
        UserUnit membership = new UserUnit();
        membership.setTopUnit("tenant-a");
        membership.setUserCode("developer");
        try (MockedStatic<CodeRepositoryUtil> repository = Mockito.mockStatic(CodeRepositoryUtil.class)) {
            repository.when(() -> CodeRepositoryUtil.listUserUnits("tenant-a", "developer"))
                .thenReturn(List.of(membership));
            repository.when(() -> CodeRepositoryUtil.listUserUnits("tenant-a", "outsider"))
                .thenReturn(List.of());

            Assertions.assertTrue(manager.checkWebAccessFolderPower(developer, feedback, "W"));
            Assertions.assertTrue(manager.checkWebAccessFilePower(developer, file));
            Assertions.assertFalse(manager.checkWebAccessFolderPower(outsider, feedback, "W"));
            Assertions.assertThrows(ObjectException.class, () -> manager.checkWebAccessFilePower(outsider, file));
        }
        Mockito.verify(fileFolderInfoDao, Mockito.never()).getObjectById("attachments-a");
        Mockito.verify(fileFolderInfoDao, Mockito.never()).getObjectById("app-a");
    }

    private UserInfo user(String userCode) {
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        return user;
    }
}
