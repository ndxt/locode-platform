package net.locode.platform.page.dao;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.page.controller.PageController;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

class RecycledPagePreviewTest {
    @Test
    void evenAnAuthorizedDeveloperMustRestoreBeforePreviewing() {
        PageController controller = new PageController();
        PageDefineManager manager = Mockito.mock(PageDefineManager.class);
        ReflectionTestUtils.setField(controller, "pageDefineManager", manager);
        PageDraft draft = new PageDraft();
        draft.setDeleted(true);
        Mockito.when(manager.getPageDraft("page")).thenReturn(draft);
        MockHttpServletRequest request = new MockHttpServletRequest();
        try (var session = Mockito.mockStatic(SessionDataUtils.class);
             var security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(new UserInfo());
            Assertions.assertThrows(ObjectException.class, () -> controller.getPageDraft("page", request));
            draft.setDeleted(false);
            Assertions.assertSame(draft, controller.getPageDraft("page", request));
        }
    }
}
