package net.locode.platform.system.utils;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dto.LoginContext;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Test;
import org.springframework.session.Session;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 验证 {@link LoginSessionHelper} 的行为：这里不用 Mockito，因为当前 JDK/构建环境下
 * Mockito 的 inline mock maker 无法自附加（与本次改动无关的既有环境限制），
 * 改用手写的最小 fake 实现来记录调用，保证测试本身不依赖 agent 附加机制。
 */
class LoginSessionHelperTest {

    private static HttpServletRequest fakeRequest() {
        return (HttpServletRequest) Proxy.newProxyInstance(
                HttpServletRequest.class.getClassLoader(),
                new Class<?>[]{HttpServletRequest.class},
                (proxy, method, args) -> {
                    Class<?> returnType = method.getReturnType();
                    if (returnType == boolean.class) return false;
                    if (returnType.isPrimitive()) return 0;
                    return null;
                });
    }

    private static class RecordingSessionDataManager implements SessionDataManager {
        LoginInfo capturedLoginInfo;
        UserInfo capturedUserInfo;
        int callCount = 0;

        @Override
        public void deleteSession(String sessionId) {
        }

        @Override
        public void kickOtherSessionByName(String userCode, String exceptSessionId) {
        }

        @Override
        public Session getSessionById(String sessionId) {
            return null;
        }

        @Override
        public void setSessionData(HttpServletRequest request, UserInfo userInfo, LoginInfo loginInfo) {
            this.capturedUserInfo = userInfo;
            this.capturedLoginInfo = loginInfo;
            this.callCount++;
        }
    }

    private static class RecordingLoginInfoDao extends LoginInfoDao {
        final List<LoginInfo> saved = new ArrayList<>();
        final List<LoginInfo> updated = new ArrayList<>();

        @Override
        public void saveLoginInfo(LoginInfo loginInfo) {
            saved.add(loginInfo);
        }

        @Override
        public void updateLoginInfo(LoginInfo loginInfo) {
            updated.add(loginInfo);
        }
    }

    @Test
    void completeLogin_buildsLoginInfoFromContext_andWritesSessionThenPersists() {
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode("U0001");

        LoginContext ctx = LoginContext.builder()
                .loginSource("WEB")
                .autoLogin(true)
                .topUnit("system")
                .applicationId("app001")
                .methodCode("K")
                .authLevel(3)
                .build();

        RecordingSessionDataManager sessionDataManager = new RecordingSessionDataManager();
        RecordingLoginInfoDao loginInfoDao = new RecordingLoginInfoDao();

        UserInfo returned = LoginSessionHelper.completeLogin(fakeRequest(), userInfo, ctx, sessionDataManager, loginInfoDao);

        assertSame(userInfo, returned);
        assertEquals(1, sessionDataManager.callCount);
        assertSame(userInfo, sessionDataManager.capturedUserInfo);

        LoginInfo written = sessionDataManager.capturedLoginInfo;
        assertNotNull(written);
        assertEquals("U0001", written.getUserCode());
        assertEquals("WEB", written.getLoginSource());
        assertEquals("system", written.getTopUnit());
        assertEquals("app001", written.getApplicationId());
        assertEquals("K", written.getLoginType());
        assertEquals(3, written.getAuthLevel());
        assertTrue(written.getAutoLogin());

        assertEquals(1, loginInfoDao.saved.size());
        assertSame(written, loginInfoDao.saved.get(0));
        assertTrue(loginInfoDao.updated.isEmpty());
    }

    @Test
    void completeAutoLogin_reusesExistingLoginInfo_andUpdatesRatherThanInserts() {
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode("U0002");

        LoginInfo existing = new LoginInfo();
        existing.setUserCode("U0002");
        existing.setLoginSource("WEB");
        existing.setLoginType("A");

        RecordingSessionDataManager sessionDataManager = new RecordingSessionDataManager();
        RecordingLoginInfoDao loginInfoDao = new RecordingLoginInfoDao();

        UserInfo returned = LoginSessionHelper.completeAutoLogin(fakeRequest(), userInfo, existing, sessionDataManager, loginInfoDao);

        assertSame(userInfo, returned);
        assertEquals(1, sessionDataManager.callCount);
        assertSame(existing, sessionDataManager.capturedLoginInfo);

        assertEquals(1, loginInfoDao.updated.size());
        assertSame(existing, loginInfoDao.updated.get(0));
        assertTrue(loginInfoDao.saved.isEmpty());
    }
}
