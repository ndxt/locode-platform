package net.locode.platform.im.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.im.dao.ImConversationDao;
import net.locode.platform.im.dao.ImGroupDao;
import net.locode.platform.im.dao.ImGroupMemberDao;
import net.locode.platform.im.dao.ImMessageDao;
import net.locode.platform.im.po.ImGroup;
import net.locode.platform.im.service.ImGroupManager;
import net.locode.platform.im.service.ImMessageManager;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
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

import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

class ImGroupLifecycleJdbcTest {
    @ParameterizedTest
    @ValueSource(strings = {"MySQL", "PostgreSQL"})
    void listsWorkGroupsByActiveProjectMembershipRegardlessOfTenant(String mode) {
        Fixture fixture = fixture(mode);
        JdbcTemplate jdbc = fixture.jdbc();
        jdbc.execute("CREATE TABLE F_WORK_GROUP (GROUP_ID VARCHAR(32), USER_CODE VARCHAR(32), PRIMARY KEY (GROUP_ID, USER_CODE))");
        jdbc.execute("CREATE TABLE F_APPLICATION_INFO (APPLICATION_ID VARCHAR(32) PRIMARY KEY, APP_STATUS CHAR(1))");
        jdbc.update("""
                INSERT INTO F_APPLICATION_INFO VALUES ('first', 'T'), ('second', 'T'), ('unjoined', 'T'),
                    ('deleted', 'T'), ('ordinary', 'T'), ('inactive', 'F')
                """);
        jdbc.update("""
                INSERT INTO F_IM_GROUP (GROUP_ID, TOP_UNIT, GROUP_TYPE, IS_DELETED) VALUES
                    ('first', 'tenant', 'W', 'F'), ('second', 'other', 'W', 'F'),
                    ('unjoined', 'tenant', 'W', 'F'), ('deleted', 'other', 'W', 'T'),
                    ('ordinary', 'other', 'G', 'F'), ('inactive', 'other', 'W', 'F'), ('library', 'tenant', 'W', 'F')
                """);
        jdbc.update("""
                INSERT INTO F_WORK_GROUP VALUES ('first', 'alice'), ('second', 'alice'),
                    ('first', 'bob'), ('unjoined', 'bob'), ('deleted', 'alice'), ('ordinary', 'alice'),
                    ('inactive', 'alice'), ('library', 'alice')
                """);

        Assertions.assertEquals(List.of("first", "second"), fixture.groups().listUserGroups("W", null, "alice")
                .stream().map(ImGroup::getGroupId).sorted().toList());
        Assertions.assertEquals(List.of("first", "second"), fixture.groups().listUserGroups("W", "other", "alice")
                .stream().map(ImGroup::getGroupId).sorted().toList());
        Assertions.assertThrows(ObjectException.class, () -> fixture.groups().listUserGroups("G", null, "alice"));
        Assertions.assertThrows(ObjectException.class, () -> fixture.groups().listUserGroups("U", null, "alice"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"MySQL", "PostgreSQL"})
    void createsGroupAndReceiverMessagesAtomicallyAndPreservesExistingInvitationSummary(String mode) {
        Fixture fixture = fixture(mode);
        JdbcTemplate jdbc = fixture.jdbc();

        Assertions.assertThrows(ObjectException.class,
                () -> fixture.messages().createGroup(ordinaryGroup(), List.of("bob", "foreign")));
        Assertions.assertEquals(0, count(jdbc, "f_im_group"));
        Assertions.assertEquals(0, count(jdbc, "f_im_group_member"));
        Assertions.assertEquals(0, count(jdbc, "f_im_message"));
        Assertions.assertEquals(0, count(jdbc, "f_im_conversation"));

        ImGroup group = ordinaryGroup();
        String summaryTitle = "研".repeat(63);
        group.setGroupName(summaryTitle + "🦛组");
        ImMessageManager.GroupCreation created =
                fixture.messages().createGroup(group, List.of("alice", "bob", "bob"));
        Assertions.assertEquals(group.getGroupName(), created.group().getGroupName());
        Assertions.assertEquals(List.of("alice", "bob"), jdbc.queryForList(
                "SELECT RECEIVER FROM f_im_message ORDER BY RECEIVER", String.class));
        Assertions.assertEquals(List.of("O", "U"), jdbc.queryForList(
                "SELECT ROLE_CODE FROM f_im_group_member ORDER BY USER_CODE", String.class));
        Assertions.assertEquals(List.of(0, 1), jdbc.queryForList(
                "SELECT UNREAD_COUNT FROM f_im_conversation ORDER BY USER_CODE", Integer.class));
        Assertions.assertEquals(List.of(summaryTitle, summaryTitle), jdbc.queryForList(
                "SELECT TARGET_NAME FROM f_im_conversation ORDER BY USER_CODE", String.class));
        Assertions.assertEquals(1, jdbc.queryForObject(
                "SELECT COUNT(DISTINCT CONTENT) FROM f_im_message WHERE MSG_TYPE = 'G'", Integer.class));

        fixture.groups().addGroupMember(created.group().getGroupId(), "carol", "bob", null);
        Assertions.assertEquals(3, count(jdbc, "f_im_conversation"));
        Assertions.assertEquals(2, count(jdbc, "f_im_message"));
        Assertions.assertNull(jdbc.queryForObject(
                "SELECT LAST_MSG_CONTENT FROM f_im_conversation WHERE USER_CODE = 'carol'", String.class));
        fixture.groups().removeGroupMember(created.group().getGroupId(), "bob", "alice");
        fixture.groups().addGroupMember(created.group().getGroupId(), "bob", "alice", null);
        Assertions.assertEquals(1, jdbc.queryForObject(
                "SELECT UNREAD_COUNT FROM f_im_conversation WHERE USER_CODE = 'bob'", Integer.class));
    }

    @ParameterizedTest
    @ValueSource(strings = {"MySQL", "PostgreSQL"})
    void concurrentInstitutionOpenCreatesOnceAndFormerMemberLosesAccess(String mode) throws Exception {
        Fixture fixture = fixture(mode);
        CountDownLatch start = new CountDownLatch(1);
        var workers = Executors.newFixedThreadPool(2);
        try {
            var first = workers.submit(() -> {
                start.await();
                return fixture.groups().openUnitGroup("app", "unit", "alice");
            });
            var second = workers.submit(() -> {
                start.await();
                return fixture.groups().openUnitGroup("app", "unit", "bob");
            });
            start.countDown();
            ImGroup firstGroup = first.get(5, TimeUnit.SECONDS);
            ImGroup secondGroup = second.get(5, TimeUnit.SECONDS);
            Assertions.assertEquals("unit", firstGroup.getGroupId());
            Assertions.assertEquals(firstGroup.getGroupId(), secondGroup.getGroupId());
            Assertions.assertEquals(firstGroup.getCreator(), secondGroup.getCreator());
            Assertions.assertEquals(firstGroup.getCreateTime().getTime(), secondGroup.getCreateTime().getTime());
        } finally {
            workers.shutdownNow();
        }
        Assertions.assertEquals(1, count(fixture.jdbc(), "f_im_group"));
        Assertions.assertEquals(0, count(fixture.jdbc(), "f_im_group_member"));
        Assertions.assertTrue(fixture.groups().isGroupMember("unit", "alice"));
        fixture.jdbc().update("DELETE FROM F_USER_UNIT WHERE USER_CODE = 'alice'");
        Assertions.assertFalse(fixture.groups().isGroupMember("unit", "alice"));
        Assertions.assertThrows(ObjectException.class,
                () -> fixture.groups().openUnitGroup("app", "unit", "alice"));
        Assertions.assertEquals(List.of("bob", "carol"),
                fixture.groups().listGroupMemberUserCodes("unit").stream().sorted().toList());
    }

    private static Fixture fixture(String mode) {
        JdbcDataSource source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1;MODE=" + mode);
        JdbcTemplate jdbc = new JdbcTemplate(source);
        jdbc.execute("""
                CREATE TABLE f_im_group (GROUP_ID VARCHAR(32) PRIMARY KEY, TOP_UNIT VARCHAR(32), GROUP_TYPE CHAR(1),
                    GROUP_NAME VARCHAR(100), CREATOR VARCHAR(32), CREATE_TIME TIMESTAMP, GROUP_NOTICE VARCHAR(1000),
                    IS_DELETED CHAR(1), LAST_UPDATOR VARCHAR(32), LAST_UPDATE_TIME TIMESTAMP)
                """);
        jdbc.execute("""
                CREATE TABLE f_im_group_member (GROUP_ID VARCHAR(32), USER_CODE VARCHAR(32), GROUP_MEMO VARCHAR(1000),
                    GROUP_ALIAS VARCHAR(100), JOIN_TIME TIMESTAMP, LAST_READ_TIME TIMESTAMP, ROLE_CODE VARCHAR(8),
                    PRIMARY KEY (GROUP_ID, USER_CODE))
                """);
        jdbc.execute("""
                CREATE TABLE f_im_conversation (USER_CODE VARCHAR(32), CONVERSATION_TYPE VARCHAR(1), TARGET_ID VARCHAR(32),
                    TARGET_NAME VARCHAR(64), LAST_MSG_TIME TIMESTAMP, LAST_MSG_CONTENT VARCHAR(1000),
                    LAST_MSG_TYPE VARCHAR(16), UNREAD_COUNT INT, PRIMARY KEY (USER_CODE, CONVERSATION_TYPE, TARGET_ID))
                """);
        jdbc.execute("""
                CREATE TABLE f_im_message (MSG_ID VARCHAR(32) PRIMARY KEY, MSG_TYPE CHAR(1), GROUP_ID VARCHAR(32),
                    SENDER VARCHAR(32), SENDER_NAME VARCHAR(100), RECEIVER VARCHAR(32), SEND_TIME TIMESTAMP,
                    MSG_STATE CHAR(1), READ_TIME TIMESTAMP, CONTENT_TYPE VARCHAR(16), CONTENT VARCHAR(1000), EXTRA_PARAMS VARCHAR(400))
                """);
        jdbc.execute("CREATE TABLE F_USER_INFO (USER_CODE VARCHAR(32) PRIMARY KEY, USER_STATUS CHAR(1))");
        jdbc.execute("CREATE TABLE F_UNIT_INFO (UNIT_CODE VARCHAR(32) PRIMARY KEY, TOP_UNIT VARCHAR(32), UNIT_NAME VARCHAR(100), UNIT_STATUS CHAR(1))");
        jdbc.execute("CREATE TABLE F_USER_UNIT (USER_UNIT_ID VARCHAR(32) PRIMARY KEY, TOP_UNIT VARCHAR(32), UNIT_CODE VARCHAR(32), USER_CODE VARCHAR(32))");
        jdbc.update("INSERT INTO F_UNIT_INFO VALUES ('unit', 'tenant', 'Development', 'T')");
        jdbc.update("INSERT INTO F_USER_INFO VALUES ('alice', 'T'), ('bob', 'T'), ('carol', 'T'), ('foreign', 'T')");
        jdbc.update("""
                INSERT INTO F_USER_UNIT VALUES ('ua', 'tenant', 'unit', 'alice'), ('ub', 'tenant', 'unit', 'bob'),
                    ('uc', 'tenant', 'unit', 'carol'), ('uf', 'other-tenant', 'unit', 'foreign')
                """);

        ImGroupDao groups = new ImGroupDao();
        groups.setDataSource(source);
        ImGroupMemberDao members = new ImGroupMemberDao();
        members.setDataSource(source);
        ImConversationDao conversations = Mockito.spy(new ImConversationDao());
        conversations.setDataSource(source);
        Mockito.doReturn("PostgreSQL".equals(mode) ? DBType.PostgreSql : DBType.MySql).when(conversations).getDBtype();
        ImMessageDao messages = new ImMessageDao();
        messages.setDataSource(source);
        UnitInfoDao units = new UnitInfoDao();
        units.setDataSource(source);
        UserUnitDao userUnits = new UserUnitDao();
        userUnits.setDataSource(source);
        ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        ApplicationInfo application = new ApplicationInfo();
        application.setTopUnit("tenant");
        application.setAppSetUp(JSONObject.of("im", JSONObject.of("unitAsImGroup", true)));
        Mockito.when(applications.getAppRunningInfoById("app")).thenReturn(application);
        UserInfoDao users = Mockito.mock(UserInfoDao.class);
        UserInfo creator = new UserInfo();
        creator.setUserCode("alice");
        creator.setUserName("Alice");
        Mockito.when(users.getUserByCode("alice")).thenReturn(creator);

        DataSourceTransactionManager transactions = new DataSourceTransactionManager(source);
        ImGroupManagerImpl groupManager = new ImGroupManagerImpl();
        ReflectionTestUtils.setField(groupManager, "imGroupDao", groups);
        ReflectionTestUtils.setField(groupManager, "imGroupMemberDao", members);
        ReflectionTestUtils.setField(groupManager, "userUnitDao", userUnits);
        ReflectionTestUtils.setField(groupManager, "unitInfoDao", units);
        ReflectionTestUtils.setField(groupManager, "imConversationDao", conversations);
        ReflectionTestUtils.setField(groupManager, "applicationManager", applications);
        ImGroupManager groupTransactions = transactional(groupManager, ImGroupManager.class, transactions);

        ImMessageManagerImpl messageManager = new ImMessageManagerImpl();
        ReflectionTestUtils.setField(messageManager, "imGroupManager", groupTransactions);
        ReflectionTestUtils.setField(messageManager, "imConversationDao", conversations);
        ReflectionTestUtils.setField(messageManager, "imMessageDao", messages);
        ReflectionTestUtils.setField(messageManager, "userInfoDao", users);
        return new Fixture(jdbc, groupTransactions, transactional(messageManager, ImMessageManager.class, transactions));
    }

    private static <T> T transactional(T target, Class<T> type, DataSourceTransactionManager transactions) {
        ProxyFactory factory = new ProxyFactory(target);
        factory.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        return type.cast(factory.getProxy());
    }

    private static int count(JdbcTemplate jdbc, String table) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class);
    }

    private static ImGroup ordinaryGroup() {
        ImGroup group = new ImGroup();
        group.setTopUnit("tenant");
        group.setGroupName("Team");
        group.setCreator("alice");
        return group;
    }

    private record Fixture(JdbcTemplate jdbc, ImGroupManager groups, ImMessageManager messages) {
    }
}
