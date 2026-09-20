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
        }
    }
}
