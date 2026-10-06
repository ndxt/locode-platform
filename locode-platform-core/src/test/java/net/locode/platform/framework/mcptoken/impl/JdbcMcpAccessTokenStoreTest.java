package net.locode.platform.framework.mcptoken.impl;

import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.config.H2SessionPersistenceConfig;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.mcptoken.McpAccessTokenRecord;
import net.locode.platform.framework.mcptoken.McpAccessTokenStore;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.aop.support.AopUtils;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.core.env.Environment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.dao.annotation.PersistenceExceptionTranslationPostProcessor;
import org.springframework.mock.web.MockServletContext;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;

import javax.sql.DataSource;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

class JdbcMcpAccessTokenStoreTest {

    private static final String SECRET_HASH = "8e9916c5340c43fa003d4f5f8b551da74d8a24473a852c466abe916a4e1c1581";

    @TempDir
    Path directory;

    @Test
    @SuppressWarnings("unchecked")
    void sharesHashedMetadataAcrossContextsAndRestartIndependentlyOfHttpSessions() {
        try (var first = openContext(); var second = openContext()) {
            var store = first.getBean(McpAccessTokenStore.class);
            Assertions.assertEquals(McpAccessTokenStore.CreateResult.CREATED,
                    store.create(token("persisted", "user", 0, days(1)), 10, 50, 365, 30));
            Assertions.assertEquals(SECRET_HASH, second.getBean(McpAccessTokenStore.class)
                    .getById("persisted").getTokenSecretHash());

            var sessions = (FindByIndexNameSessionRepository<Session>)
                    (FindByIndexNameSessionRepository<?>) first.getBean(JdbcIndexedSessionRepository.class);
            var session = sessions.createSession();
            session.setAttribute(FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME, "user");
            sessions.save(session);
            second.getBean(JdbcIndexedSessionRepository.class).deleteById(session.getId());
            Assertions.assertNull(sessions.findById(session.getId()));
            Assertions.assertNotNull(store.getById("persisted"), "HTTP logout must not revoke an independent PAT");

            JdbcTemplate sessionJdbc = sessionJdbc(first);
            Assertions.assertEquals(SECRET_HASH, sessionJdbc.queryForObject(
                    "SELECT SECRET_HASH FROM LOCODE_MCP_PAT_TOKEN WHERE TOKEN_ID = 'persisted'", String.class));
            JdbcTemplate businessJdbc = new JdbcTemplate(first.getBean("businessDataSource", DataSource.class));
            Assertions.assertEquals(0, businessJdbc.queryForObject("""
                    SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
                    WHERE TABLE_NAME = 'LOCODE_MCP_PAT_TOKEN'
                    """, Integer.class), "PAT data must never be written to the business data source");
        }
        try (var restarted = openContext()) {
            var token = restarted.getBean(McpAccessTokenStore.class).getById("persisted");
            Assertions.assertEquals(SECRET_HASH, token.getTokenSecretHash());
            Assertions.assertEquals("user", token.getUserCode());
        }
    }

    @Test
    void emptyOwnerRowRaceEnforcesActiveLimitAcrossTwoContexts() throws Exception {
        try (var first = openContext(); var second = openContext()) {
            var stores = List.of(first.getBean(McpAccessTokenStore.class), second.getBean(McpAccessTokenStore.class));
            var writers = Executors.newFixedThreadPool(12);
            CountDownLatch ready = new CountDownLatch(12);
            CountDownLatch start = new CountDownLatch(1);
            List<Future<McpAccessTokenStore.CreateResult>> results = new ArrayList<>();
            try {
                for (int i = 0; i < 12; i++) {
                    final int index = i;
                    results.add(writers.submit(() -> {
                        ready.countDown();
                        Assertions.assertTrue(start.await(10, TimeUnit.SECONDS));
                        return stores.get(index % 2).create(
                                token("parallel-" + index, "new-owner", 0, days(1)), 3, 20, 365, 30);
                    }));
                }
                Assertions.assertTrue(ready.await(10, TimeUnit.SECONDS));
                start.countDown();
                int created = 0;
                int limited = 0;
                for (var result : results) {
                    var value = result.get(30, TimeUnit.SECONDS);
                    if (value == McpAccessTokenStore.CreateResult.CREATED) created++;
                    else if (value == McpAccessTokenStore.CreateResult.ACTIVE_LIMIT_REACHED) limited++;
                    else Assertions.fail("Distinct token IDs must not become conflicts while initializing an owner");
                }
                Assertions.assertEquals(3, created);
                Assertions.assertEquals(9, limited);
                Assertions.assertEquals(3, stores.get(0).listByUser("new-owner", new Date()).size());
                Assertions.assertEquals(1, sessionJdbc(first).queryForObject(
                        "SELECT COUNT(*) FROM LOCODE_MCP_PAT_OWNER WHERE USER_CODE = 'new-owner'", Integer.class));
            } finally {
                start.countDown();
                writers.shutdownNow();
            }
        }
    }

    @Test
    void detectsTokenIdConflictAndPreservesActiveLimitPriority() {
        try (var context = openContext()) {
            var store = context.getBean(McpAccessTokenStore.class);
            Assertions.assertEquals(McpAccessTokenStore.CreateResult.CREATED,
                    store.create(token("same-id", "user-one", 0, days(1)), 1, 10, 365, 30));
            Assertions.assertEquals(McpAccessTokenStore.CreateResult.ACTIVE_LIMIT_REACHED,
                    store.create(token("same-id", "user-one", 0, days(1)), 1, 10, 365, 30));
            Assertions.assertEquals(McpAccessTokenStore.CreateResult.TOKEN_ID_CONFLICT,
                    store.create(token("same-id", "user-two", 0, days(1)), 1, 10, 365, 30));
            Assertions.assertEquals("user-one", store.getById("same-id").getUserCode());
            Assertions.assertTrue(store.listByUser("user-two", new Date()).isEmpty());
        }
    }

    @Test
    void expiryReleasesActiveSlotsWhileRetentionAndOldestInactiveTrimmingProtectActiveTokens() {
        try (var context = openContext()) {
            var store = context.getBean(McpAccessTokenStore.class);
            store.create(token("old-active", "user", -days(4), days(1)), 2, 3, 365, 30);
            store.create(token("expired-history", "user", -days(3), -TimeUnit.HOURS.toMillis(1)), 2, 3, 365, 30);
            Assertions.assertNotNull(store.getById("expired-history"));
            Assertions.assertEquals(McpAccessTokenStore.CreateResult.CREATED,
                    store.create(token("revoked-history", "user", -days(2), days(1)), 2, 3, 365, 30));
            store.revoke("user", "revoked-history", new Date());
            Assertions.assertEquals(McpAccessTokenStore.CreateResult.CREATED,
                    store.create(token("new-active", "user", 0, days(1)), 2, 3, 365, 30));
            Assertions.assertNotNull(store.getById("old-active"));
            Assertions.assertNull(store.getById("expired-history"));
            Assertions.assertNotNull(store.getById("revoked-history"));
            Assertions.assertEquals(3, store.listByUser("user", new Date()).size());

            store.create(token("retention-elapsed", "other", -days(3), -days(2)), 10, 50, 365, 1);
            Assertions.assertNull(store.getById("retention-elapsed"));
            Assertions.assertTrue(store.listByUser("other", new Date()).isEmpty());
            Assertions.assertEquals(0, sessionJdbc(context).queryForObject(
                    "SELECT COUNT(*) FROM LOCODE_MCP_PAT_TOKEN WHERE TOKEN_ID = 'retention-elapsed'", Integer.class));
            store.create(token("zero-retention", "other", -days(1), -1), 10, 50, 365, 0);
            Assertions.assertTrue(store.listByUser("other", new Date()).isEmpty());
            Assertions.assertNull(store.getById("zero-retention"));
        }
    }

    @Test
    void revokeChecksOwnerIsIdempotentAndDoesNotShortenRetention() {
        try (var context = openContext()) {
            var store = context.getBean(McpAccessTokenStore.class);
            var original = token("revoke", "owner", 0, days(1));
            store.create(original, 10, 50, 365, 30);
            long cleanupAt = sessionJdbc(context).queryForObject(
                    "SELECT CLEANUP_AT FROM LOCODE_MCP_PAT_TOKEN WHERE TOKEN_ID = 'revoke'", Long.class);
            Date firstRevoke = new Date();
            Assertions.assertEquals(McpAccessTokenStore.RevokeResult.OWNER_MISMATCH,
                    store.revoke("other", "revoke", firstRevoke));
            Assertions.assertEquals(ConstValueRepo.DATA_VALID_STATUS_TRUE, store.getById("revoke").getStatus());
            Assertions.assertEquals(McpAccessTokenStore.RevokeResult.NOT_FOUND,
                    store.revoke("owner", "missing", firstRevoke));
            Assertions.assertEquals(McpAccessTokenStore.RevokeResult.REVOKED,
                    store.revoke("owner", "revoke", firstRevoke));
            Assertions.assertEquals(McpAccessTokenStore.RevokeResult.REVOKED,
                    store.revoke("owner", "revoke", new Date(firstRevoke.getTime() + 1000)));
            Assertions.assertEquals(firstRevoke, store.getById("revoke").getRevokeTime());
            Assertions.assertEquals(cleanupAt, sessionJdbc(context).queryForObject(
                    "SELECT CLEANUP_AT FROM LOCODE_MCP_PAT_TOKEN WHERE TOKEN_ID = 'revoke'", Long.class));
            Assertions.assertNotNull(store.getById("revoke"));
        }
    }

    @Test
    void lastUsedUpdateHasExactThrottleBoundaryAndRejectsRevokedOrExpiredTokens() {
        try (var context = openContext()) {
            var store = context.getBean(McpAccessTokenStore.class);
            var token = token("used", "owner", 0, days(1));
            store.create(token, 10, 50, 365, 30);
            Date firstUsed = new Date();
            long interval = TimeUnit.MINUTES.toMillis(5);
            store.updateLastUsedIfDue("used", firstUsed, "127.0.0.1", interval);
            store.updateLastUsedIfDue("used", new Date(firstUsed.getTime() + interval - 1), "127.0.0.2", interval);
            Assertions.assertEquals(firstUsed, store.getById("used").getLastUsedTime());
            Assertions.assertEquals("127.0.0.1", store.getById("used").getLastUsedIp());
            Date boundary = new Date(firstUsed.getTime() + interval);
            store.updateLastUsedIfDue("used", boundary, null, interval);
            Assertions.assertEquals(boundary, store.getById("used").getLastUsedTime());
            Assertions.assertNull(store.getById("used").getLastUsedIp());
            store.revoke("owner", "used", boundary);
            store.updateLastUsedIfDue("used", new Date(boundary.getTime() + interval), "ignored", interval);
            Assertions.assertEquals(boundary, store.getById("used").getLastUsedTime());
            store.create(token("expired", "owner", -days(1), -1), 10, 50, 365, 30);
            store.updateLastUsedIfDue("expired", new Date(), "ignored", interval);
            Assertions.assertNull(store.getById("expired").getLastUsedTime());
            store.updateLastUsedIfDue("missing", new Date(), "ignored", interval);
        }
    }

    @Test
    void scheduledRetentionCleanupRemovesInactiveUsersHistoryWithoutDeletingActiveOrRetainedTokens() {
        try (var context = openContext()) {
            var store = context.getBean(McpAccessTokenStore.class);
            Assertions.assertTrue(AopUtils.isJdkDynamicProxy(store),
                    "The cleanup scheduler must work alongside the production repository proxy");
            for (int i = 0; i < 3; i++) {
                store.create(token("inactive-" + i, "inactive-user-" + i, -days(3), -days(2)),
                        10, 50, 365, 1);
            }
            store.create(token("retained-history", "history-user", -days(1), -TimeUnit.HOURS.toMillis(1)),
                    10, 50, 365, 1);
            store.create(token("active", "active-user", 0, days(1)), 10, 50, 365, 1);
            var jdbc = sessionJdbc(context);
            Assertions.assertEquals(5, jdbc.queryForObject("SELECT COUNT(*) FROM LOCODE_MCP_PAT_TOKEN", Integer.class));

            context.getBean(JdbcMcpTokenHistoryCleanup.class).cleanUpExpiredHistory();

            Assertions.assertEquals(List.of("active", "retained-history"), jdbc.queryForList(
                    "SELECT TOKEN_ID FROM LOCODE_MCP_PAT_TOKEN ORDER BY TOKEN_ID", String.class));
            Assertions.assertEquals(5, jdbc.queryForObject("SELECT COUNT(*) FROM LOCODE_MCP_PAT_OWNER", Integer.class),
                    "Stable owner lock rows must survive cleanup to preserve cross-context serialization");
        }
    }

    @Test
    void patTransactionCommitsIndependentlyOfBusinessTransactionRollback() {
        try (var context = openContext()) {
            var store = context.getBean(McpAccessTokenStore.class);
            var businessTransaction = new TransactionTemplate(context.getBean("transactionManager",
                    PlatformTransactionManager.class));
            businessTransaction.executeWithoutResult(transaction -> {
                Assertions.assertEquals(McpAccessTokenStore.CreateResult.CREATED,
                        store.create(token("independent", "owner", 0, days(1)), 10, 50, 365, 30));
                transaction.setRollbackOnly();
            });
            Assertions.assertNotNull(store.getById("independent"));
        }
    }

    @Test
    void doesNotRegisterWhenPatDisabledOrSessionRedisEnabled() {
        try (var disabled = openContext(false, false); var redis = openContext(true, true)) {
            Assertions.assertTrue(disabled.getBeansOfType(McpAccessTokenStore.class).isEmpty());
            Assertions.assertTrue(redis.getBeansOfType(McpAccessTokenStore.class).isEmpty());
        }
    }

    private AnnotationConfigWebApplicationContext openContext() {
        return openContext(true, false);
    }

    private AnnotationConfigWebApplicationContext openContext(boolean patEnabled, boolean sessionRedisEnabled) {
        var context = new AnnotationConfigWebApplicationContext();
        context.setServletContext(new MockServletContext());
        context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("test", Map.of(
                "auth.mcp-token.enabled", String.valueOf(patEnabled),
                "framework.session-redis.enabled", String.valueOf(sessionRedisEnabled),
                "session.test-directory", directory.toString())));
        context.register(TestDataSources.class, H2SessionPersistenceConfig.class, JdbcMcpAccessTokenStore.class,
                JdbcMcpTokenHistoryCleanup.class);
        context.refresh();
        return context;
    }

    private JdbcTemplate sessionJdbc(AnnotationConfigWebApplicationContext context) {
        return new JdbcTemplate(context.getBean("sessionDataSource", DataSource.class));
    }

    private McpAccessTokenRecord token(String id, String userCode, long createOffset, long expiryOffset) {
        long now = System.currentTimeMillis();
        var token = new McpAccessTokenRecord();
        token.setTokenId(id);
        token.setTokenSecretHash(SECRET_HASH);
        token.setUserCode(userCode);
        token.setTokenName("Codex");
        token.setClientName("Codex");
        token.setScopes("locode:mcp");
        token.setStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        token.setCreateTime(new Date(now + createOffset));
        token.setExpireTime(new Date(now + expiryOffset));
        token.setCreateIp("127.0.0.1");
        return token;
    }

    private long days(int count) {
        return TimeUnit.DAYS.toMillis(count);
    }

    @Configuration
    @EnableScheduling
    static class TestDataSources {
        @Bean
        static PersistenceExceptionTranslationPostProcessor persistenceExceptionTranslationPostProcessor() {
            return new PersistenceExceptionTranslationPostProcessor();
        }

        @Bean
        ApplicationProperties applicationProperties(Environment environment) {
            var properties = new ApplicationProperties();
            var app = new ApplicationProperties.AppConfig();
            app.setFileDbDir(environment.getProperty("session.test-directory"));
            properties.setApp(app);
            properties.setSession(new ApplicationProperties.SessionConfig());
            return properties;
        }

        @Bean
        @Primary
        DataSource businessDataSource() {
            var dataSource = new JdbcDataSource();
            dataSource.setURL("jdbc:h2:mem:business-" + UUID.randomUUID());
            return dataSource;
        }

        @Bean
        @Primary
        PlatformTransactionManager transactionManager(@Qualifier("businessDataSource") DataSource dataSource) {
            return new DataSourceTransactionManager(dataSource);
        }
    }
}
