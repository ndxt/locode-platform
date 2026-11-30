package net.locode.platform.pm.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@ExtendWith(MockitoExtension.class)
class IssueAttachmentFolderTest {

    @Mock
    private FileFolderInfoDao fileFolderInfoDao;

    @Mock
    private FileLibraryManager fileLibraryManager;

    @Mock
    private FileFolderManager fileFolderManager;

    private DevelopTaskManagerImpl manager;

    @BeforeEach
    void setUp() {
        manager = new DevelopTaskManagerImpl();
        ReflectionTestUtils.setField(manager, "fileFolderInfoDao", fileFolderInfoDao);
        ReflectionTestUtils.setField(manager, "fileLibraryManager", fileLibraryManager);
        ReflectionTestUtils.setField(manager, "fileFolderManager", fileFolderManager);
    }

    @Test
    void repeatedPreparationCreatesOnlyFeedbackAndPreservesExistingParentAndStaticPermissions() {
        FileFolderInfo root = folder("app-a", "/", "root", "W", "W");
        FileFolderInfo attachments = folder("attachments-a", "app-a", "attachments", "P", "T");
        FileFolderInfo staticFolder = folder("static-a", "app-a", "static", "A", "W");
        List<FileFolderInfo> folders = new ArrayList<>(List.of(root, attachments, staticFolder));
        String rootBefore = JSONObject.toJSONString(root);
        String attachmentsBefore = JSONObject.toJSONString(attachments);
        String staticBefore = JSONObject.toJSONString(staticFolder);
        mockLibrary(root);
        mockFolderStorage(folders);

        FileFolderInfo first = manager.prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user");
        FileFolderInfo second = manager.prepareIssueAttachmentFolder("app-a", "tenant-a", "other-tenant-user");

        Assertions.assertSame(first, second);
        Assertions.assertEquals("attachments-a", first.getParentFolder());
        Assertions.assertEquals("feedback", first.getFolderName());
        Assertions.assertEquals("app-a", first.getLibraryId());
        Assertions.assertEquals("T", first.getReadPower());
        Assertions.assertEquals("T", first.getWritePower());
        Assertions.assertEquals("tenant-user", first.getCreator());
        Assertions.assertEquals(rootBefore, JSONObject.toJSONString(root));
        Assertions.assertEquals(attachmentsBefore, JSONObject.toJSONString(attachments));
        Assertions.assertEquals(staticBefore, JSONObject.toJSONString(staticFolder));
        Mockito.verify(fileFolderManager).saveFileFolderInfo(first);
        Mockito.verify(fileFolderManager, Mockito.never()).updateFileFolderInfo(ArgumentMatchers.any(FileFolderInfo.class));
        InOrder order = Mockito.inOrder(fileFolderInfoDao, fileLibraryManager, fileFolderManager);
        order.verify(fileFolderInfoDao).getFolderByIdForUpdate("app-a");
        order.verify(fileLibraryManager).getFileLibraryInfoById("app-a");
        order.verify(fileFolderInfoDao, Mockito.calls(1)).getObjectByProperties(ArgumentMatchers.anyMap());
    }

    @Test
    void existingApplicationWithoutAttachmentsGetsCanonicalParentAndFeedbackOnce() {
        FileFolderInfo root = folder("app-a", "/", "root", "W", "W");
        List<FileFolderInfo> folders = new ArrayList<>(List.of(root));
        mockLibrary(root);
        mockFolderStorage(folders);

        FileFolderInfo feedback = manager.prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user");
        manager.prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user");

        FileFolderInfo attachments = folders.stream()
            .filter(folder -> "attachments".equals(folder.getFolderName())).findFirst().orElseThrow();
        Assertions.assertEquals("P", attachments.getReadPower());
        Assertions.assertEquals("T", attachments.getWritePower());
        Assertions.assertEquals(attachments.getFolderId(), feedback.getParentFolder());
        Assertions.assertEquals(3, folders.size());
        Assertions.assertEquals("W", root.getWritePower());
        Mockito.verify(fileFolderManager, Mockito.times(2)).saveFileFolderInfo(ArgumentMatchers.any(FileFolderInfo.class));
        Mockito.verify(fileFolderManager, Mockito.never()).updateFileFolderInfo(ArgumentMatchers.any(FileFolderInfo.class));
    }

    @Test
    void existingFeedbackPermissionsAreUpdatedOnceWithoutChangingParentOrFolderIdentity() {
        FileFolderInfo root = folder("app-a", "/", "root", "W", "W");
        FileFolderInfo attachments = folder("attachments-a", "app-a", "attachments", "P", "W");
        FileFolderInfo feedback = folder("feedback-a", "attachments-a", "feedback", "P", "W");
        feedback.setCreator("original-owner");
        mockLibrary(root);
        mockExistingFolders(new ArrayList<>(List.of(root, attachments, feedback)));

        Assertions.assertSame(feedback, manager.prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user"));
        manager.prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user");

        Assertions.assertEquals("feedback-a", feedback.getFolderId());
        Assertions.assertEquals("original-owner", feedback.getCreator());
        Assertions.assertEquals("tenant-user", feedback.getLastUpdator());
        Assertions.assertEquals("T", feedback.getReadPower());
        Assertions.assertEquals("T", feedback.getWritePower());
        Assertions.assertEquals("P", attachments.getReadPower());
        Assertions.assertEquals("W", attachments.getWritePower());
        Mockito.verify(fileFolderManager).updateFileFolderInfo(feedback);
        Mockito.verify(fileFolderManager, Mockito.never()).saveFileFolderInfo(ArgumentMatchers.any(FileFolderInfo.class));
    }

    @Test
    void mismatchedLibraryTenantOrTypeAndRootLibraryAreRejectedBeforeFolderWrites() {
        FileFolderInfo root = folder("app-a", "/", "root", "W", "W");
        FileLibraryInfo library = library();
        Mockito.when(fileFolderInfoDao.getFolderByIdForUpdate("app-a")).thenReturn(root);
        Mockito.when(fileLibraryManager.getFileLibraryInfoById("app-a")).thenReturn(library);

        library.setTopUnit("another-tenant");
        ObjectException wrongTenant = Assertions.assertThrows(ObjectException.class,
            () -> manager.prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user"));
        Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, wrongTenant.getExceptionCode());
        library.setTopUnit("tenant-a");
        library.setLibraryType("O");
        Assertions.assertThrows(ObjectException.class,
            () -> manager.prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user"));
        library.setLibraryType("I");
        root.setLibraryId("another-app");
        Assertions.assertThrows(ObjectException.class,
            () -> manager.prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user"));

        Mockito.verify(fileFolderInfoDao, Mockito.never()).getObjectByProperties(ArgumentMatchers.anyMap());
        Mockito.verify(fileFolderManager, Mockito.never()).saveFileFolderInfo(ArgumentMatchers.any(FileFolderInfo.class));
        Mockito.verify(fileFolderManager, Mockito.never()).updateFileFolderInfo(ArgumentMatchers.any(FileFolderInfo.class));
    }

    @Test
    void deletedLibraryAndMissingRootCannotBeRecreatedByTenantUser() {
        FileFolderInfo root = folder("app-a", "/", "root", "W", "W");
        FileLibraryInfo library = library();
        library.setIsDeleted(true);
        Mockito.when(fileFolderInfoDao.getFolderByIdForUpdate("app-a")).thenReturn(root).thenReturn(null);
        Mockito.when(fileLibraryManager.getFileLibraryInfoById("app-a")).thenReturn(library);

        Assertions.assertThrows(ObjectException.class,
            () -> manager.prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user"));
        Assertions.assertThrows(ObjectException.class,
            () -> manager.prepareIssueAttachmentFolder("app-a", "tenant-a", "tenant-user"));

        Mockito.verify(fileLibraryManager, Mockito.never()).createFileLibraryInfo(ArgumentMatchers.any(FileLibraryInfo.class));
        Mockito.verify(fileFolderManager, Mockito.never()).saveFileFolderInfo(ArgumentMatchers.any(FileFolderInfo.class));
    }

    private void mockLibrary(FileFolderInfo root) {
        Mockito.when(fileFolderInfoDao.getFolderByIdForUpdate("app-a")).thenReturn(root);
        Mockito.when(fileLibraryManager.getFileLibraryInfoById("app-a")).thenReturn(library());
    }

    private void mockFolderStorage(List<FileFolderInfo> folders) {
        mockExistingFolders(folders);
        Mockito.doAnswer(invocation -> {
            folders.add(invocation.getArgument(0, FileFolderInfo.class));
            return null;
        }).when(fileFolderManager).saveFileFolderInfo(ArgumentMatchers.any(FileFolderInfo.class));
    }

    private void mockExistingFolders(List<FileFolderInfo> folders) {
        Mockito.when(fileFolderInfoDao.getObjectByProperties(ArgumentMatchers.anyMap())).thenAnswer(invocation -> {
            Map<String, Object> filter = invocation.getArgument(0);
            return folders.stream().filter(folder -> folder.getLibraryId().equals(filter.get("libraryId"))
                && folder.getParentFolder().equals(filter.get("parentFolder"))
                && folder.getFolderName().equals(filter.get("folderName"))).findFirst().orElse(null);
        });
    }

    private FileFolderInfo folder(String id, String parent, String name, String readPower, String writePower) {
        FileFolderInfo folder = new FileFolderInfo();
        folder.setFolderId(id);
        folder.setLibraryId("app-a");
        folder.setParentFolder(parent);
        folder.setFolderName(name);
        folder.setReadPower(readPower);
        folder.setWritePower(writePower);
        return folder;
    }

    private FileLibraryInfo library() {
        FileLibraryInfo library = new FileLibraryInfo();
        library.setLibraryId("app-a");
        library.setTopUnit("tenant-a");
        library.setLibraryType("I");
        library.setOwnUser("application-owner");
        return library;
    }

}
