package net.locode.platform.file.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.utils.FileLibraryPaths;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class FileLibraryPathTest {
    @Test
    void rootIsEmptyAndNestedPathOmitsVirtualRoot() {
        FileFolderInfoDao dao = Mockito.mock(FileFolderInfoDao.class);
        FileLibraryManagerImpl manager = new FileLibraryManagerImpl();
        ReflectionTestUtils.setField(manager, "fileFolderInfoDao", dao);
        FileFolderInfo root = folder("lib", "/", "root");
        FileFolderInfo images = folder("images", "lib", "图片 + #");
        FileFolderInfo nested = folder("nested", "images", "templates");
        Mockito.when(dao.getObjectById("lib")).thenReturn(root);
        Mockito.when(dao.getObjectById("images")).thenReturn(images);
        Assertions.assertEquals("", manager.getFileFolderPath(root));
        Assertions.assertEquals("图片 + #/templates", manager.getFileFolderPath(nested));
    }

    @Test
    void brokenCrossLibraryAndCyclicParentsAreRejected() {
        FileFolderInfoDao dao = Mockito.mock(FileFolderInfoDao.class);
        FileLibraryManagerImpl manager = new FileLibraryManagerImpl();
        ReflectionTestUtils.setField(manager, "fileFolderInfoDao", dao);
        FileFolderInfo child = folder("child", "parent", "child");
        Assertions.assertThrows(ObjectException.class, () -> manager.getFileFolderPath(child));
        FileFolderInfo foreign = folder("parent", "lib", "parent");
        foreign.setLibraryId("other");
        Mockito.when(dao.getObjectById("parent")).thenReturn(foreign);
        Assertions.assertThrows(ObjectException.class, () -> manager.getFileFolderPath(child));
        FileFolderInfo cycle = folder("parent", "child", "parent");
        Mockito.when(dao.getObjectById("parent")).thenReturn(cycle);
        Mockito.when(dao.getObjectById("child")).thenReturn(child);
        Assertions.assertThrows(ObjectException.class, () -> manager.getFileFolderPath(child));
    }

    @Test
    void normalizedPathsPreserveNamesButRejectTraversalAndEmptyMiddleSegments() {
        Assertions.assertEquals("static/图片 + #", FileLibraryPaths.normalizeFolderPath("/static/图片 + #/"));
        Assertions.assertEquals("", FileLibraryPaths.normalizeFolderPath("/"));
        for (String path : new String[]{"static/../secret", "static//image", "static/a\\b", "static/app:other"}) {
            Assertions.assertThrows(ObjectException.class, () -> FileLibraryPaths.normalizeFolderPath(path));
        }
    }

    private FileFolderInfo folder(String id, String parent, String name) {
        FileFolderInfo folder = new FileFolderInfo();
        folder.setFolderId(id);
        folder.setLibraryId("lib");
        folder.setFolderName(name);
        folder.setParentFolder(parent);
        return folder;
    }
}
