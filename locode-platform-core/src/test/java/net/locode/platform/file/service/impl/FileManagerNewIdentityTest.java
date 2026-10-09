package net.locode.platform.file.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileStore;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class FileManagerNewIdentityTest {
    @Test
    void newIdentityDoesNotReuseOrUpdateExistingMetadataAndDoesNotDeleteStorage() {
        FileInfoDao dao = Mockito.mock(FileInfoDao.class);
        FileStore store = Mockito.mock(FileStore.class);
        FileManagerImpl manager = new FileManagerImpl();
        ReflectionTestUtils.setField(manager, "fileInfoDao", dao);
        ReflectionTestUtils.setField(manager, "fileStore", store);
        FileInfo file = new FileInfo();
        file.setFileMd5("same-content");
        file.setFileName("same-name.pdf");
        manager.saveNewFileInfo(file);
        String firstId = file.getFileId();
        Assertions.assertNotNull(firstId);
        Mockito.verify(dao).saveNewObject(file);
        Mockito.verify(dao, Mockito.never()).fetchFileInfoByContent(Mockito.any());
        Mockito.verify(dao, Mockito.never()).updateObject(Mockito.any());
        Mockito.verifyNoInteractions(store);
        Assertions.assertThrows(ObjectException.class, () -> manager.saveNewFileInfo(file));
        Assertions.assertEquals(firstId, file.getFileId());
        Mockito.verify(dao, Mockito.times(1)).saveNewObject(Mockito.any());
    }
}
