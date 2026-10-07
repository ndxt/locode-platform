package net.locode.platform.pm.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.LinkedHashMap;
import java.util.Map;

@ExtendWith(MockitoExtension.class)
class DevelopTaskFolderPathTest {

    @Mock
    private FileFolderInfoDao fileFolderInfoDao;

    private DevelopTaskManagerImpl manager;

    @BeforeEach
    void setUp() {
        manager = new DevelopTaskManagerImpl();
        ReflectionTestUtils.setField(manager, "fileFolderInfoDao", fileFolderInfoDao);
    }

    @Test
    void existingPathReturnsFinalFolderWithoutCreatingAnything() {
        FileFolderInfo root = folder("app-a", "/", "root");
        FileFolderInfo attachments = folder("attachments-a", "app-a", "attachments");
        Mockito.when(fileFolderInfoDao.getObjectById("app-a")).thenReturn(root);
        Mockito.when(fileFolderInfoDao.getObjectByProperties(Map.of(
            "libraryId", "app-a", "folderName", "attachments", "parentFolder", "app-a")))
            .thenReturn(attachments);

        Assertions.assertSame(attachments, manager.getFolderByPathNoExistCreate(library(), "attachments"));

        Mockito.verify(fileFolderInfoDao, Mockito.never()).saveNewObject(ArgumentMatchers.any(FileFolderInfo.class));
    }

    @Test
    void missingTailCreatesNestedFoldersWithInheritedPermissionsAndRepeatedCallReusesThem() {
        FileFolderInfo root = folder("app-a", "/", "root");
        root.setReadPower("W");
        root.setWritePower("W");
        FileFolderInfo attachments = folder("attachments-a", "app-a", "attachments");
        attachments.setReadPower("P");
        attachments.setWritePower("T");
        attachments.setCreator("application-creator");
        Map<String, FileFolderInfo> stored = new LinkedHashMap<>();
        stored.put(root.getFolderId(), root);
        stored.put(attachments.getFolderId(), attachments);
        Mockito.when(fileFolderInfoDao.getObjectById("app-a")).thenAnswer(invocation -> copy(root));
        Mockito.when(fileFolderInfoDao.getObjectByProperties(ArgumentMatchers.anyMap())).thenAnswer(invocation -> {
            Map<String, Object> filter = invocation.getArgument(0);
            return stored.values().stream().filter(folder -> folder.getLibraryId().equals(filter.get("libraryId"))
                && folder.getFolderName().equals(filter.get("folderName"))
                && folder.getParentFolder().equals(filter.get("parentFolder")))
                .findFirst().map(this::copy).orElse(null);
        });
        Mockito.doAnswer(invocation -> {
            FileFolderInfo folder = invocation.getArgument(0);
            stored.put(folder.getFolderId(), copy(folder));
            return null;
        }).when(fileFolderInfoDao).saveNewObject(ArgumentMatchers.any(FileFolderInfo.class));

        FileFolderInfo images = manager.getFolderByPathNoExistCreate(library(), "attachments/incoming/images");
        FileFolderInfo repeated = manager.getFolderByPathNoExistCreate(library(), "attachments/incoming/images");

        FileFolderInfo incoming = stored.values().stream()
            .filter(folder -> "incoming".equals(folder.getFolderName())).findFirst().orElseThrow();
        Assertions.assertEquals("attachments-a", incoming.getParentFolder());
        Assertions.assertEquals(incoming.getFolderId(), images.getParentFolder());
        Assertions.assertEquals(images.getFolderId(), repeated.getFolderId());
        Assertions.assertEquals("P", incoming.getReadPower());
        Assertions.assertEquals("T", incoming.getWritePower());
        Assertions.assertEquals("P", images.getReadPower());
        Assertions.assertEquals("T", images.getWritePower());
        Assertions.assertEquals("application-creator", images.getCreator());
        Assertions.assertEquals("app-a", images.getLibraryId());
        Assertions.assertNotNull(images.getCreateTime());
        Assertions.assertEquals("attachments", attachments.getFolderName());
        Assertions.assertEquals("app-a", attachments.getParentFolder());
        Assertions.assertEquals("W", root.getWritePower());
        Mockito.verify(fileFolderInfoDao, Mockito.times(2)).saveNewObject(ArgumentMatchers.any(FileFolderInfo.class));
        Mockito.verify(fileFolderInfoDao, Mockito.never()).updateObject(ArgumentMatchers.any(FileFolderInfo.class));
    }

    @Test
    void missingLibraryCannotCreateFolders() {
        Assertions.assertThrows(ObjectException.class,
            () -> manager.getFolderByPathNoExistCreate(null, "attachments/images"));

        Mockito.verifyNoInteractions(fileFolderInfoDao);
    }

    @Test
    void missingRootCannotCreateOrLookUpAnyChild() {
        Assertions.assertThrows(ObjectException.class,
            () -> manager.getFolderByPathNoExistCreate(library(), "attachments/images"));

        Mockito.verify(fileFolderInfoDao, Mockito.never()).getObjectByProperties(ArgumentMatchers.anyMap());
        Mockito.verify(fileFolderInfoDao, Mockito.never()).saveNewObject(ArgumentMatchers.any(FileFolderInfo.class));
    }

    private FileFolderInfo copy(FileFolderInfo folder) {
        return JSONObject.parseObject(JSONObject.toJSONString(folder), FileFolderInfo.class);
    }

    private FileFolderInfo folder(String id, String parent, String name) {
        FileFolderInfo folder = new FileFolderInfo();
        folder.setFolderId(id);
        folder.setLibraryId("app-a");
        folder.setParentFolder(parent);
        folder.setFolderName(name);
        return folder;
    }

    private FileLibraryInfo library() {
        FileLibraryInfo library = new FileLibraryInfo();
        library.setLibraryId("app-a");
        return library;
    }
}
