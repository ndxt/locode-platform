package net.locode.platform.system.service;

import com.centit.support.common.ObjectException;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.api.Assertions;
import org.mockito.Mockito;
import org.springframework.beans.factory.BeanCreationException;
import org.springframework.beans.factory.NoSuchBeanDefinitionException;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.beans.factory.support.AutowireCandidateQualifier;
import org.springframework.beans.factory.support.AbstractBeanDefinition;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.session.jdbc.config.annotation.SpringSessionDataSource;
import org.springframework.session.jdbc.config.annotation.SpringSessionTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

class PasswordChangeChallengePersistenceTest {
    private static final String ATTRIBUTE = "passwordChangeChallenge";
    @TempDir
    Path directory;
    private JdbcDataSource dataSource;
    private DataSourceTransactionManager transactionManager;
    private JdbcTemplate jdbc;
    private MutableClock clock;
    private PasswordChangeChallengeManager manager;

    @BeforeEach
    void setUp() {
        dataSource = dataSource("jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1");
        new ResourceDatabasePopulator(new ClassPathResource("session/schema-h2.sql")).execute(dataSource);
        transactionManager = new DataSourceTransactionManager(dataSource);
        jdbc = new JdbcTemplate(dataSource);
        clock = new MutableClock();
        manager = jdbcManager(dataSource);
    }

    @Test
    void sessionBackendSelectsStoreForAllCacheAndSessionRedisCombinations() {
        for (boolean cacheRedis : List.of(false, true)) {
            for (boolean sessionRedis : List.of(false, true)) {
                try (var context = context(cacheRedis, sessionRedis)) {
                    var request = new MockHttpServletRequest();
                    var bean = context.getBean(PasswordChangeChallengeManager.class);
                    if (sessionRedis) {
                        Assertions.assertNotNull(bean);
                        Assertions.assertFalse(context.containsBean("sessionDataSource"));
                    } else {
                        Assertions.assertFalse(context.containsBean("sessionRedisTemplate"));
                        bean.issue(request, "fixture-user");
                        Assertions.assertEquals("fixture-user", bean.resolve(request));
                    }
                }
            }
        }
    }

    @Test
    void enabledRedisDoesNotFallBackWhenBeanOrStorageIsUnavailable() {
        try (var context = new AnnotationConfigApplicationContext()) {
            context.register(PasswordChangeChallengeManager.class);
            var failure = Assertions.assertThrows(BeanCreationException.class, context::refresh);
            Assertions.assertInstanceOf(NoSuchBeanDefinitionException.class, failure.getMostSpecificCause());
        }
        var redis = Mockito.mock(StringRedisTemplate.class);
        Mockito.when(redis.opsForValue()).thenThrow(new DataAccessResourceFailureException("fixture unavailable"));
        var redisManager = new PasswordChangeChallengeManager(redis, null, null, true, clock);
        var request = new MockHttpServletRequest();
        Assertions.assertThrows(DataAccessResourceFailureException.class,
                () -> redisManager.issue(request, "fixture-user"));
        Assertions.assertNull(request.getSession().getAttribute(ATTRIBUTE));
        Assertions.assertEquals(0, jdbc.queryForObject(
                "SELECT COUNT(*) FROM LOCODE_PASSWORD_CHANGE_CHALLENGE", Integer.class));
    }

    @Test
    void grantIsBoundToUserAndSessionAndExpiresExactlyAfterFiveMinutes() {
        var request = issue();
        Assertions.assertEquals("fixture-user", manager.resolve(request));
        Assertions.assertEquals(clock.millis() + Duration.ofMinutes(5).toMillis(), jdbc.queryForObject(
                "SELECT EXPIRES_AT FROM LOCODE_PASSWORD_CHANGE_CHALLENGE", Long.class));
        String nonce = (String) request.getSession().getAttribute(ATTRIBUTE);
        UUID.fromString(nonce);
        var other = snapshot(request, "different-session");
        Assertions.assertThrows(ObjectException.class, () -> manager.resolve(other));
        Assertions.assertThrows(ObjectException.class, () -> manager.consume(other, "fixture-user"));
        Assertions.assertThrows(ObjectException.class, () -> manager.consume(request, "other-user"));
        Assertions.assertThrows(ObjectException.class, () -> manager.consume(request, null));
        Assertions.assertEquals("fixture-user", manager.resolve(request));
        clock.advance(Duration.ofMinutes(5).minusMillis(1));
        Assertions.assertEquals("fixture-user", manager.resolve(request));
        clock.advance(Duration.ofMillis(1));
        Assertions.assertThrows(ObjectException.class, () -> manager.resolve(request));
        Assertions.assertThrows(ObjectException.class, () -> manager.consume(request, "fixture-user"));
    }

    @Test
    void secondManagerReplacementRevokesOldNonceEvenWithStaleSessionSnapshot() {
        var first = issue();
        var stale = snapshot(first, first.getSession().getId());
        var replacement = snapshot(first, first.getSession().getId());
        var secondManager = jdbcManager(dataSource);
        secondManager.issue(replacement, "replacement-user");
        Assertions.assertNotEquals(stale.getSession().getAttribute(ATTRIBUTE),
                replacement.getSession().getAttribute(ATTRIBUTE));
        Assertions.assertThrows(ObjectException.class, () -> manager.resolve(stale));
        Assertions.assertThrows(ObjectException.class, () -> manager.consume(stale, "fixture-user"));
        manager.clear(stale);
        Assertions.assertEquals("replacement-user", manager.resolve(replacement));
        Assertions.assertEquals(1, jdbc.queryForObject(
                "SELECT COUNT(*) FROM LOCODE_PASSWORD_CHANGE_CHALLENGE", Integer.class));
        secondManager.consume(replacement, "replacement-user");
        Assertions.assertThrows(ObjectException.class, () -> manager.resolve(replacement));
    }

    @Test
    void clearRevokesSharedGrantAndMissingSessionOrNonceNeverCreatesPermission() {
        var request = issue();
        var stale = snapshot(request, request.getSession().getId());
        jdbcManager(dataSource).clear(request);
        Assertions.assertThrows(ObjectException.class, () -> manager.resolve(stale));
        var empty = new MockHttpServletRequest();
        Assertions.assertThrows(ObjectException.class, () -> manager.resolve(empty));
        Assertions.assertThrows(ObjectException.class, () -> manager.consume(empty, "fixture-user"));
        Assertions.assertNull(empty.getSession(false));
        empty.getSession().setAttribute(ATTRIBUTE, "unknown-nonce");
        Assertions.assertThrows(ObjectException.class, () -> manager.resolve(empty));
        Assertions.assertThrows(ObjectException.class, () -> manager.consume(empty, "fixture-user"));
    }

    @Test
    void twoManagersAtomicallyConsumeExactlyOnceAcrossEightRequests() throws Exception {
        var request = issue();
        var secondManager = jdbcManager(dataSource);
        var ready = new CountDownLatch(8);
        var start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(8);
        try {
            List<Future<Boolean>> futures = new ArrayList<>();
            for (int i = 0; i < 8; i++) {
                var selected = i % 2 == 0 ? manager : secondManager;
                var concurrent = snapshot(request, request.getSession().getId());
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    Assertions.assertTrue(start.await(5, TimeUnit.SECONDS));
                    try {
                        selected.consume(concurrent, "fixture-user");
                        return true;
                    } catch (ObjectException expected) {
                        return false;
                    }
                }));
            }
            Assertions.assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();
            int successes = 0;
            for (var future : futures) {
                if (future.get(10, TimeUnit.SECONDS)) {
                    successes++;
                }
            }
            Assertions.assertEquals(1, successes);
            Assertions.assertThrows(ObjectException.class, () -> manager.consume(request, "fixture-user"));
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void consumeCommitsIndependentlyOfSubsequentOuterTransactionRollback() {
        var request = issue();
        var stale = snapshot(request, request.getSession().getId());
        jdbc.execute("CREATE TABLE PASSWORD_CHANGE_FIXTURE (ID INTEGER PRIMARY KEY)");
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            jdbc.update("INSERT INTO PASSWORD_CHANGE_FIXTURE VALUES (1)");
            manager.consume(request, "fixture-user");
            status.setRollbackOnly();
        });
        Assertions.assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM PASSWORD_CHANGE_FIXTURE", Integer.class));
        Assertions.assertThrows(ObjectException.class, () -> jdbcManager(dataSource).consume(stale, "fixture-user"));
    }

    @Test
    void issueReplacementCommitsIndependentlyOfOuterTransactionRollback() {
        var request = issue();
        var old = snapshot(request, request.getSession().getId());
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            manager.issue(request, "replacement-user");
            status.setRollbackOnly();
        });
        Assertions.assertThrows(ObjectException.class, () -> manager.consume(old, "fixture-user"));
        Assertions.assertEquals("replacement-user", jdbcManager(dataSource).resolve(request));
    }

    @Test
    void persistedGrantSurvivesStoreRecreationAndSharedSchemaInitialization() {
        String url = "jdbc:h2:file:" + directory.resolve("sessions").toString().replace('\\', '/');
        JdbcDataSource firstDataSource = dataSource(url);
        new ResourceDatabasePopulator(new ClassPathResource("session/schema-h2.sql")).execute(firstDataSource);
        var firstManager = jdbcManager(firstDataSource);
        var request = new MockHttpServletRequest();
        firstManager.issue(request, "fixture-user");
        JdbcDataSource reopenedDataSource = dataSource(url);
        new ResourceDatabasePopulator(new ClassPathResource("session/schema-h2.sql")).execute(reopenedDataSource);
        var reopened = jdbcManager(reopenedDataSource);
        Assertions.assertEquals("fixture-user", reopened.resolve(request));
        reopened.consume(request, "fixture-user");
        Assertions.assertThrows(ObjectException.class, () -> firstManager.consume(request, "fixture-user"));
    }

    @Test
    void jdbcFailureNeverFallsBackOrIssuesLocalPermission() {
        var request = issue();
        jdbc.execute("DROP TABLE LOCODE_PASSWORD_CHANGE_CHALLENGE");
        Assertions.assertThrows(DataAccessException.class, () -> manager.resolve(request));
        Assertions.assertThrows(DataAccessException.class, () -> manager.consume(request, "fixture-user"));
        var empty = new MockHttpServletRequest();
        Assertions.assertThrows(DataAccessException.class, () -> manager.issue(empty, "fixture-user"));
        Assertions.assertNull(empty.getSession().getAttribute(ATTRIBUTE));
    }

    private MockHttpServletRequest issue() {
        var request = new MockHttpServletRequest();
        manager.issue(request, "fixture-user");
        return request;
    }

    private MockHttpServletRequest snapshot(MockHttpServletRequest original, String sessionId) {
        var request = new MockHttpServletRequest();
        var session = new MockHttpSession(null, sessionId);
        session.setAttribute(ATTRIBUTE, original.getSession().getAttribute(ATTRIBUTE));
        request.setSession(session);
        return request;
    }

    private PasswordChangeChallengeManager jdbcManager(DataSource source) {
        return new PasswordChangeChallengeManager(null, source,
                new DataSourceTransactionManager(source), false, clock);
    }

    private JdbcDataSource dataSource(String url) {
        var source = new JdbcDataSource();
        source.setURL(url);
        source.setUser("sa");
        source.setPassword("");
        return source;
    }

    private AnnotationConfigApplicationContext context(boolean cacheRedis, boolean sessionRedis) {
        var context = new AnnotationConfigApplicationContext();
        context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("fixture", Map.of(
                "framework.cache-redis.enabled", Boolean.toString(cacheRedis),
                "framework.session-redis.enabled", Boolean.toString(sessionRedis))));
        if (sessionRedis) {
            context.registerBean("sessionRedisTemplate", StringRedisTemplate.class,
                    () -> Mockito.mock(StringRedisTemplate.class));
        } else {
            context.registerBean("sessionDataSource", DataSource.class, () -> dataSource,
                    bean -> ((AbstractBeanDefinition) bean).addQualifier(
                            new AutowireCandidateQualifier(SpringSessionDataSource.class)));
            context.registerBean("sessionTransactionManager", PlatformTransactionManager.class, () -> transactionManager,
                    bean -> ((AbstractBeanDefinition) bean).addQualifier(
                            new AutowireCandidateQualifier(SpringSessionTransactionManager.class)));
        }
        context.register(PasswordChangeChallengeManager.class);
        context.refresh();
        return context;
    }

    private static class MutableClock extends Clock {
        private Instant current = Instant.parse("2026-10-16T00:00:00Z");

        void advance(Duration duration) {
            current = current.plus(duration);
        }

        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        public Clock withZone(ZoneId zone) {
            return Clock.fixed(current, zone);
        }

        public Instant instant() {
            return current;
        }
    }
}
