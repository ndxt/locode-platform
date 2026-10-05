package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.system.dao.TenantUserDirectoryDao;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

class SsoStateStoreRequiredTest {
    @Test
    void disabledStateStoreRejectsAuthUrlBeforeSessionOrDirectoryAccess() {
        var manager = new SsoManagerImpl();
        var directoryDao = Mockito.mock(TenantUserDirectoryDao.class);
        ReflectionTestUtils.setField(manager, "tenantUserDirectoryDao", directoryDao);
        var request = new MockHttpServletRequest();
        Assertions.assertThrows(ObjectException.class,
                () -> manager.generateAuthUrl("directory", "/", request));
        Assertions.assertNull(request.getSession(false));
        Mockito.verifyNoInteractions(directoryDao);
    }

    @Test
    void disabledStateStoreRejectsCallbackBeforeIdentityOrDirectoryAccess() {
        var manager = new SsoManagerImpl();
        var directoryDao = Mockito.mock(TenantUserDirectoryDao.class);
        ReflectionTestUtils.setField(manager, "tenantUserDirectoryDao", directoryDao);
        var request = new MockHttpServletRequest();
        request.setParameter("state", "untrusted");
        Assertions.assertThrows(ObjectException.class, () -> manager.handleCallback("directory", request));
        Mockito.verifyNoInteractions(directoryDao);
    }
}
