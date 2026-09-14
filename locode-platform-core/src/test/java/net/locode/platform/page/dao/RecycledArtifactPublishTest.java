package net.locode.platform.page.dao;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.service.impl.OptApiInfoManagerImpl;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.impl.PageDefineManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class RecycledArtifactPublishTest {
    @Test
    void recycledPageCannotBeRepublishedOutsideWorkspace() {
        PageDraft draft = new PageDraft();
        draft.setDeleted(true);
        PageDraftDao dao = Mockito.mock(PageDraftDao.class);
        Mockito.when(dao.getObjectById("page")).thenReturn(draft);
        PageDefineManagerImpl manager = new PageDefineManagerImpl();
        ReflectionTestUtils.setField(manager, "pageDraftDao", dao);
        Assertions.assertThrows(ObjectException.class, () -> manager.publishPageDraft("page", "tester"));
        Mockito.verify(dao).getObjectById("page");
        Mockito.verifyNoMoreInteractions(dao);
    }

    @Test
    void recycledApiCannotBeRepublishedOutsideWorkspace() {
        OptApiDraft draft = new OptApiDraft();
        draft.setDeleted(true);
        OptApiDraftDao dao = Mockito.mock(OptApiDraftDao.class);
        Mockito.when(dao.getObjectById("api")).thenReturn(draft);
        OptApiInfoManagerImpl manager = new OptApiInfoManagerImpl();
        ReflectionTestUtils.setField(manager, "optApiDraftDao", dao);
        Assertions.assertThrows(ObjectException.class, () -> manager.publishOptApiDraft("api", "tester"));
        Mockito.verify(dao).getObjectById("api");
        Mockito.verifyNoMoreInteractions(dao);
    }
}
