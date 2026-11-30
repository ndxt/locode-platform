package net.locode.platform.system.service.impl;

import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.ThirdAuthStateDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

class QrCodeLoginExpiryTest {
    private Connection keepAlive;
    private JdbcTemplate jdbc;
    private final ThirdAuthStateDao states = new ThirdAuthStateDao();
    private final ThirdAuthManagerImpl manager = new ThirdAuthManagerImpl();
    private final SessionDataManager sessions = Mockito.mock(SessionDataManager.class);
    private final LoginInfoDao logins = Mockito.mock(LoginInfoDao.class);
    private final UserInfo user = new UserInfo();

    @BeforeEach
    void setUp() throws SQLException {
        DriverManagerDataSource source = new DriverManagerDataSource(
            "jdbc:h2:mem:qr_" + UUID.randomUUID() + ";MODE=MySQL", "sa", "");
        keepAlive = source.getConnection();
        jdbc = new JdbcTemplate(source);
        jdbc.execute("create table F_THIRD_AUTH_STATE (STATE_ID varchar primary key, AUTH_TYPE varchar, "
            + "AUTH_ACTION varchar, USER_CODE varchar, CLIENT_TYPE varchar, REDIRECT_URI varchar, "
            + "AUTH_STATUS varchar, THIRD_USER_ID varchar, THIRD_USER_INFO varchar, SESSION_ID varchar, "
            + "TOP_UNIT varchar, APPLICATION_ID varchar, CREATE_TIME timestamp, EXPIRE_TIME timestamp, "
            + "LAST_UPDATE_TIME timestamp)");
        states.setDataSource(source);
        user.setUserCode("test-user");
        user.setUserStatus("T");
        UserInfoDao users = Mockito.mock(UserInfoDao.class);
        Mockito.when(users.getObjectById(user.getUserCode())).thenReturn(user);
        ReflectionTestUtils.setField(manager, "thirdAuthStateDao", states);
        ReflectionTestUtils.setField(manager, "userInfoDao", users);
        ReflectionTestUtils.setField(manager, "sessionDataManager", sessions);
        ReflectionTestUtils.setField(manager, "loginInfoDao", logins);
    }

    @AfterEach
    void close() throws SQLException {
        keepAlive.close();
    }

    private void confirmed(Timestamp expires) {
        jdbc.update("insert into F_THIRD_AUTH_STATE "
            + "(STATE_ID, AUTH_TYPE, AUTH_STATUS, SESSION_ID, USER_CODE, EXPIRE_TIME) "
            + "values ('qr', 'SCAN', 'C', 'browser', ?, ?)", user.getUserCode(), expires);
    }

    private MockHttpServletRequest browser() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setSession(new MockHttpSession(null, "browser"));
        return request;
    }

    private String storedStatus() {
        return jdbc.queryForObject("select AUTH_STATUS from F_THIRD_AUTH_STATE where STATE_ID='qr'", String.class);
    }

    @Test
    void expiredRecordStaysUnconsumedBeforeCleanup() {
        confirmed(Timestamp.from(Instant.now().minusSeconds(1)));
        Assertions.assertEquals("EXPIRED", manager.checkQrCodeStatus("qr", browser()).getStatus());
        Assertions.assertNull(manager.completeQrCodeLogin("qr", browser()));
        Assertions.assertEquals("C", storedStatus());
        Mockito.verifyNoInteractions(sessions, logins);
    }

    @Test
    void missingExpiryCannotAuthorizeLogin() {
        confirmed(null);
        Assertions.assertEquals("EXPIRED", manager.checkQrCodeStatus("qr", browser()).getStatus());
        Assertions.assertNull(manager.completeQrCodeLogin("qr", browser()));
        Assertions.assertEquals("C", storedStatus());
        Mockito.verifyNoInteractions(sessions, logins);
    }

    @Test
    void validConfirmationCanEstablishOnlyOneLogin() throws Exception {
        confirmed(Timestamp.from(Instant.now().plusSeconds(60)));
        Assertions.assertEquals("CONFIRMED", manager.checkQrCodeStatus("qr", browser()).getStatus());
        CyclicBarrier bothConfirmed = new CyclicBarrier(2);
        ThirdAuthStateDao concurrentStates = Mockito.spy(states);
        Mockito.doAnswer(invocation -> {
            bothConfirmed.await(5, TimeUnit.SECONDS);
            return invocation.callRealMethod();
        }).when(concurrentStates).consumeConfirmedQrCode("qr");
        ReflectionTestUtils.setField(manager, "thirdAuthStateDao", concurrentStates);
        Callable<UserInfo> complete = () -> manager.completeQrCodeLogin("qr", browser());
        ExecutorService workers = Executors.newFixedThreadPool(2);
        try {
            Future<UserInfo> first = workers.submit(complete);
            Future<UserInfo> second = workers.submit(complete);
            UserInfo firstResult = first.get(10, TimeUnit.SECONDS);
            UserInfo secondResult = second.get(10, TimeUnit.SECONDS);
            Assertions.assertNotEquals(firstResult == null, secondResult == null);
            Assertions.assertSame(user, firstResult != null ? firstResult : secondResult);
        } finally {
            workers.shutdownNow();
        }
        Assertions.assertEquals("U", storedStatus());
        Mockito.verify(sessions).setSessionData(Mockito.any(), Mockito.same(user), Mockito.any());
        Mockito.verify(logins).saveLoginInfo(Mockito.any());
    }
}
