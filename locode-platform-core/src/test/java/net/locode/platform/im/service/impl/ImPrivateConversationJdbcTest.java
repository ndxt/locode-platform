package net.locode.platform.im.service.impl;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.im.dao.ImConversationDao;
import net.locode.platform.im.dao.ImMessageDao;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.service.ImMessageManager;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.po.UserInfo;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.sql.Timestamp;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

class ImPrivateConversationJdbcTest {
    @ParameterizedTest
    @ValueSource(strings = {"MySQL", "PostgreSQL"})
    void openingExactPeerPersistsOnlyTheOwnersHistoryAndPreservesTheFirstMessage(String mode) throws Exception {
        JdbcDataSource source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1;MODE=" + mode);
        JdbcTemplate jdbc = new JdbcTemplate(source);
        jdbc.execute("""
            CREATE TABLE f_im_conversation (USER_CODE VARCHAR(32), CONVERSATION_TYPE VARCHAR(1), TARGET_ID VARCHAR(64),
                TARGET_NAME VARCHAR(64), LAST_MSG_TIME TIMESTAMP NOT NULL, LAST_MSG_CONTENT VARCHAR(1000),
                LAST_MSG_TYPE VARCHAR(16), UNREAD_COUNT INT, PRIMARY KEY (USER_CODE, CONVERSATION_TYPE, TARGET_ID))
            """);
        jdbc.execute("""
            CREATE TABLE f_im_message (MSG_ID VARCHAR(32) PRIMARY KEY, MSG_TYPE VARCHAR(1), GROUP_ID VARCHAR(32),
                SENDER VARCHAR(32), SENDER_NAME VARCHAR(64), RECEIVER VARCHAR(32), SEND_TIME TIMESTAMP,
                MSG_STATE VARCHAR(1), READ_TIME TIMESTAMP, CONTENT_TYPE VARCHAR(16), CONTENT VARCHAR(1000), EXTRA_PARAMS VARCHAR(400))
            """);
        ImMessageManager manager = manager(source, "PostgreSQL".equals(mode) ? DBType.PostgreSql : DBType.MySql);

        Assertions.assertThrows(ObjectException.class, () -> manager.openPrivateConversation("alice", "BOB"));
        Assertions.assertThrows(ObjectException.class, () -> manager.openPrivateConversation("alice", "inactive"));
        manager.openPrivateConversation("alice", "bob");
        Timestamp opened = jdbc.queryForObject("SELECT LAST_MSG_TIME FROM f_im_conversation", Timestamp.class);
        Assertions.assertNotNull(opened);
        manager.openPrivateConversation("alice", "bob");
        Assertions.assertEquals(opened, jdbc.queryForObject("SELECT LAST_MSG_TIME FROM f_im_conversation", Timestamp.class));
        Assertions.assertEquals("alice", jdbc.queryForObject("SELECT USER_CODE FROM f_im_conversation", String.class));
        Assertions.assertNull(jdbc.queryForObject("SELECT LAST_MSG_CONTENT FROM f_im_conversation", String.class));
        Assertions.assertNull(jdbc.queryForObject("SELECT LAST_MSG_TYPE FROM f_im_conversation", String.class));
        Assertions.assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM f_im_message", Integer.class));

        ImMessage message = new ImMessage();
        message.setSender("alice");
        message.setReceiver("bob");
        message.setContent("First message");
        var workers = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch start = new CountDownLatch(1);
            var send = workers.submit(() -> {
                start.await();
                return manager.sendChatMessage(message);
            });
            var open = workers.submit(() -> {
                start.await();
                manager.openPrivateConversation("bob", "alice");
                return null;
            });
            start.countDown();
            send.get(5, TimeUnit.SECONDS);
            open.get(5, TimeUnit.SECONDS);
        } finally {
            workers.shutdownNow();
        }

        manager.openPrivateConversation("bob", "alice");
        Assertions.assertEquals("First message", jdbc.queryForObject(
            "SELECT LAST_MSG_CONTENT FROM f_im_conversation WHERE USER_CODE = 'bob'", String.class));
        Assertions.assertEquals(1, jdbc.queryForObject(
            "SELECT UNREAD_COUNT FROM f_im_conversation WHERE USER_CODE = 'bob'", Integer.class));
        Assertions.assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM f_im_conversation", Integer.class));
        Assertions.assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM f_im_message", Integer.class));
    }

    private static ImMessageManager manager(JdbcDataSource source, DBType type) {
        ImMessageDao messages = new ImMessageDao();
        messages.setDataSource(source);
        ImConversationDao conversations = Mockito.spy(new ImConversationDao());
        conversations.setDataSource(source);
        Mockito.doReturn(type).when(conversations).getDBtype();
        UserInfoDao users = Mockito.mock(UserInfoDao.class);
        UserInfo bob = user("bob", ConstValueRepo.DATA_VALID_STATUS_TRUE);
        Mockito.when(users.getUserByCode("alice")).thenReturn(user("alice", ConstValueRepo.DATA_VALID_STATUS_TRUE));
        Mockito.when(users.getUserByCode("bob")).thenReturn(bob);
        Mockito.when(users.getUserByCode("BOB")).thenReturn(bob);
        Mockito.when(users.getUserByCode("inactive")).thenReturn(user("inactive", "F"));

        ImMessageManagerImpl implementation = new ImMessageManagerImpl();
        ReflectionTestUtils.setField(implementation, "imConversationDao", conversations);
        ReflectionTestUtils.setField(implementation, "imMessageDao", messages);
        ReflectionTestUtils.setField(implementation, "userInfoDao", users);
        ProxyFactory factory = new ProxyFactory(implementation);
        factory.addAdvice(new TransactionInterceptor(new DataSourceTransactionManager(source),
            new AnnotationTransactionAttributeSource()));
        return (ImMessageManager) factory.getProxy();
    }

    private static UserInfo user(String code, String status) {
        UserInfo user = new UserInfo();
        user.setUserCode(code);
        user.setUserName(code);
        user.setUserStatus(status);
        return user;
    }
}
