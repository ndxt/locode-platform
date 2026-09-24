package net.locode.platform.im.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.im.dao.ImAgentConversationDao;
import net.locode.platform.im.service.ImAgentConversationManager;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.util.UUID;

class ImAgentConversationJdbcTest {
    @Test void metadataPagesContinueBeyondOneHundredWithStableTiesAndOwnerIsolation() {
        JdbcDataSource source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1");
        JdbcTemplate jdbc = new JdbcTemplate(source);
        jdbc.execute("CREATE TABLE f_im_message (MSG_ID VARCHAR(32) PRIMARY KEY, MSG_TYPE VARCHAR(1), GROUP_ID VARCHAR(32), SENDER VARCHAR(32), SENDER_NAME VARCHAR(100), RECEIVER VARCHAR(32), SEND_TIME TIMESTAMP, MSG_STATE VARCHAR(1), READ_TIME TIMESTAMP, CONTENT_TYPE VARCHAR(16), CONTENT VARCHAR(1000), EXTRA_PARAMS VARCHAR(400))");
        ImAgentConversationDao dao = new ImAgentConversationDao();
        dao.setDataSource(source);
        for (int i = 0; i < 125; i++) dao.insert(String.format("s%03d", i), "scope", "A", "agent-session", "{}", null);
        dao.insert("other", "scope", "B", "agent-session", "{}", null);
        dao.insert("otherApp", "anotherScope", "A", "agent-session", "{}", null);
        dao.insert("part", "scope", "A", "agent-part", "private text", null);
        long time = 1700000000000L;
        jdbc.update("UPDATE f_im_message SET SEND_TIME = ?", new java.util.Date(time));
        JSONArray page = dao.listPage("scope", "A", 20, null, null);
        java.util.Set<String> seen = new java.util.HashSet<>();
        Assertions.assertEquals(20, page.size());
        // Newer insertion and deletion of an already viewed item must not shift older pages.
        dao.insert("newest", "scope", "A", "agent-session", "{}", null);
        jdbc.update("DELETE FROM f_im_message WHERE MSG_ID = 's124'");
        while (!page.isEmpty()) {
            for (Object item : page) Assertions.assertTrue(seen.add(((JSONObject) item).getString("msgId")));
            JSONObject last = page.getJSONObject(page.size() - 1);
            page = dao.listPage("scope", "A", 20, last.getDate("sendTime").getTime(), last.getString("msgId"));
        }
        Assertions.assertEquals(125, seen.size());
        Assertions.assertFalse(seen.contains("other"));
        Assertions.assertFalse(seen.contains("otherApp"));
        Assertions.assertFalse(seen.contains("part"));
    }

    @Test void actualImRowsRoundTripAndFailedReplacementRollsBackAllChunks() {
        JdbcDataSource source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1");
        JdbcTemplate jdbc = new JdbcTemplate(source);
        // Deliberately use the smaller historical IM column sizes.
        jdbc.execute("CREATE TABLE f_im_message (MSG_ID VARCHAR(32) PRIMARY KEY, MSG_TYPE VARCHAR(1), GROUP_ID VARCHAR(32), SENDER VARCHAR(32), SENDER_NAME VARCHAR(100), RECEIVER VARCHAR(32), SEND_TIME TIMESTAMP, MSG_STATE VARCHAR(1), READ_TIME TIMESTAMP, CONTENT_TYPE VARCHAR(16), CONTENT VARCHAR(1000), EXTRA_PARAMS VARCHAR(400))");
        boolean[] fail = {false};
        ImAgentConversationDao dao = Mockito.spy(new ImAgentConversationDao());
        Mockito.doAnswer(call -> {
            if (fail[0] && (int) call.getArgument(3) == 1) throw new IllegalStateException("simulated storage failure");
            return call.callRealMethod();
        }).when(dao).insertPart(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyInt(), Mockito.anyString());
        dao.setDataSource(source);
        ApplicationInfoDao apps = Mockito.mock(ApplicationInfoDao.class);
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant");
        Mockito.when(apps.getObjectById("app")).thenReturn(app);
        ImAgentConversationManagerImpl impl = new ImAgentConversationManagerImpl();
        ReflectionTestUtils.setField(impl, "conversationDao", dao);
        ReflectionTestUtils.setField(impl, "applicationInfoDao", apps);
        ProxyFactory factory = new ProxyFactory(impl);
        factory.addAdvice(new TransactionInterceptor(new DataSourceTransactionManager(source), new AnnotationTransactionAttributeSource()));
        ImAgentConversationManager manager = (ImAgentConversationManager) factory.getProxy();
        try (var ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject state = JSONObject.of("session", JSONObject.of("id", "session", "profileId", "default"),
                "messages", JSONArray.of(JSONObject.of("role", "user", "content", "原始😀".repeat(1000))));
            String revision = manager.save("session", "app", null, state, "A").getString("revision");
            Assertions.assertEquals(state, manager.get("session", "A").getJSONObject("state"));
            Assertions.assertEquals(1, manager.list("app", "A").size());
            Assertions.assertTrue(manager.list("app", "B").isEmpty());
            Assertions.assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM f_im_message WHERE MSG_STATE='U' OR MSG_TYPE IN ('C','G')", Integer.class));
            fail[0] = true;
            JSONObject changed = JSONObject.from(state);
            changed.getJSONArray("messages").getJSONObject(0).put("content", "updated".repeat(1000));
            Assertions.assertThrows(IllegalStateException.class, () -> manager.save("session", "app", revision, changed, "A"));
            JSONObject recovered = manager.get("session", "A");
            Assertions.assertEquals(revision, recovered.getString("revision"));
            Assertions.assertTrue(recovered.getJSONObject("state").getJSONArray("messages").getJSONObject(0).getString("content").startsWith("原始"));
            Assertions.assertThrows(ObjectException.class, () -> manager.delete("session", "stale", "A"));
            manager.delete("session", revision, "A");
            Assertions.assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM f_im_message", Integer.class));
            fail[0] = false;
            for (int index = 0; index < 105; index++) {
                String id = "history" + index;
                JSONObject empty = JSONObject.of("session", JSONObject.of("id", id, "profileId", "default"),
                    "messages", new JSONArray());
                manager.save(id, "app", null, empty, "A");
            }
            Assertions.assertEquals(105, jdbc.queryForObject(
                "SELECT COUNT(*) FROM f_im_message WHERE CONTENT_TYPE='agent-session'", Integer.class));
            Assertions.assertEquals("history104", manager.get("history104", "A").getJSONObject("state")
                .getJSONObject("session").getString("id"));
        }
    }
}
