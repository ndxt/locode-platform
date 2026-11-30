package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.AutoLoginDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

class UserAutoLoginTest {
    @Test
    void restoresOriginalLoginContextAcrossApplications() {
        AutoLoginDto credential = JSON.parseObject("""
            {"userCode":"user-a","accessToken":"test-token","topUnit":"tenant-b","applicationId":"app-b"}
            """, AutoLoginDto.class);
        LoginInfo audit = new LoginInfo();
        audit.setUserCode("user-a");
        audit.setTopUnit("tenant-a");
        audit.setApplicationId("app-a");
        UserInfo user = new UserInfo();
        user.setUserCode("user-a");
        MockHttpServletRequest request = new MockHttpServletRequest();
        UserAuthManagerImpl manager = new UserAuthManagerImpl();
        manager.loginInfoDao = Mockito.mock(LoginInfoDao.class);
        manager.userInfoDao = Mockito.mock(UserInfoDao.class);
        SessionDataManager sessions = Mockito.mock(SessionDataManager.class);
        ReflectionTestUtils.setField(manager, "sessionDataManager", sessions);
        Mockito.when(manager.loginInfoDao.fetchLoginInfo("user-a", "test-token")).thenReturn(audit);
        Mockito.when(manager.userInfoDao.getObjectById("user-a")).thenReturn(user);

        Assertions.assertSame(user, manager.userAutoLogin(credential, request));
        Mockito.verify(sessions).setSessionData(request, user, audit);
        Mockito.verify(manager.loginInfoDao).updateLoginInfo(audit);
        Assertions.assertEquals("tenant-a", audit.getTopUnit());
        Assertions.assertEquals("app-a", audit.getApplicationId());
    }
}
