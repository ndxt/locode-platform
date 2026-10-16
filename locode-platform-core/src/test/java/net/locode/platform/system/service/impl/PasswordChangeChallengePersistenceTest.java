package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.service.UserInfoManager;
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
    private CurrentUserPasswordManagerImpl manager;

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
                    var bean = context.getBean(CurrentUserPasswordManagerImpl.class);
                    if (sessionRedis) {
                        Assertions.assertNotNull(bean);
                        Assertions.assertFalse(context.containsBean("sessionDataSource"));
                    } else {
                        Assertions.assertFalse(context.containsBean("sessionRedisTemplate"));
                        bean.issuePasswordChangeChallenge(request, "fixture-user");
                        Assertions.assertEquals("fixture-user", bean.resolvePasswordChangeChallenge(request));
                    }
                }
            }
        }
    }

    @Test
    void enabledRedisDoesNotFallBackWhenBeanOrStorageIsUnavailable() {
        try (var context = new AnnotationConfigApplicationContext()) {
            context.register(CurrentUserPasswordManagerImpl.class);
            var failure = Assertions.assertThrows(BeanCreationException.class, context::refresh);
            Assertions.assertInstanceOf(NoSuchBeanDefinitionException.class, failure.getMostSpecificCause());
        }
        var redis = Mockito.mock(StringRedisTemplate.class);
        Mockito.when(redis.opsForValue()).thenThrow(new DataAccessResourceFailureException("fixture unavailable"));
        var redisManager = new CurrentUserPasswordManagerImpl(redis, null, null, true, clock);
        var request = new MockHttpServletRequest();
        Assertions.assertThrows(DataAccessResourceFailureException.class,
                () -> redisManager.issuePasswordChangeChallenge(request, "fixture-user"));
        Assertions.assertNull(request.getSession().getAttribute(ATTRIBUTE));
        Assertions.assertEquals(0, jdbc.queryForObject(
                "SELECT COUNT(*) FROM LOCODE_PASSWORD_CHANGE_CHALLENGE", Integer.class));
    }

    @Test
    void grantIsBoundToUserAndSessionAndExpiresExactlyAfterFiveMinutes() {
        var request = issue();
        Assertions.assertEquals("fixture-user", manager.resolvePasswordChangeChallenge(request));
        Assertions.assertEquals(clock.millis() + Duration.ofMinutes(5).toMillis(), jdbc.queryForObject(
                "SELECT EXPIRES_AT FROM LOCODE_PASSWORD_CHANGE_CHALLENGE", Long.class));
        String nonce = (String) request.getSession().getAttribute(ATTRIBUTE);
        UUID.fromString(nonce);
        var other = snapshot(request, "different-session");
        Assertions.assertThrows(ObjectException.class, () -> manager.resolvePasswordChangeChallenge(other));
        Assertions.assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(other, "fixture-user"));
        Assertions.assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(request, "other-user"));
        Assertions.assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(request, null));
        Assertions.assertEquals("fixture-user", manager.resolvePasswordChangeChallenge(request));
        clock.advance(Duration.ofMinutes(5).minusMillis(1));
        Assertions.assertEquals("fixture-user", manager.resolvePasswordChangeChallenge(request));
        clock.advance(Duration.ofMillis(1));
        Assertions.assertThrows(ObjectException.class, () -> manager.resolvePasswordChangeChallenge(request));
        Assertions.assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(request, "fixture-user"));
    }

    @Test
    void secondManagerReplacementRevokesOldNonceEvenWithStaleSessionSnapshot() {
        var first = issue();
        var stale = snapshot(first, first.getSession().getId());
        var replacement = snapshot(first, first.getSession().getId());
        var secondManager = jdbcManager(dataSource);
        secondManager.issuePasswordChangeChallenge(replacement, "replacement-user");
        Assertions.assertNotEquals(stale.getSession().getAttribute(ATTRIBUTE),
                replacement.getSession().getAttribute(ATTRIBUTE));
        Assertions.assertThrows(ObjectException.class, () -> manager.resolvePasswordChangeChallenge(stale));
        Assertions.assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(stale, "fixture-user"));
        manager.clearPasswordChangeChallenge(stale);
        Assertions.assertEquals("replacement-user", manager.resolvePasswordChangeChallenge(replacement));
        Assertions.assertEquals(1, jdbc.queryForObject(
                "SELECT COUNT(*) FROM LOCODE_PASSWORD_CHANGE_CHALLENGE", Integer.class));
        secondManager.consumePasswordChangeChallenge(replacement, "replacement-user");
        Assertions.assertThrows(ObjectException.class, () -> manager.resolvePasswordChangeChallenge(replacement));
    }

    @Test
    void clearRevokesSharedGrantAndMissingSessionOrNonceNeverCreatesPermission() {
        var request = issue();
        var stale = snapshot(request, request.getSession().getId());
        jdbcManager(dataSource).clearPasswordChangeChallenge(request);
        Assertions.assertThrows(ObjectException.class, () -> manager.resolvePasswordChangeChallenge(stale));
        var empty = new MockHttpServletRequest();
        Assertions.assertThrows(ObjectException.class, () -> manager.resolvePasswordChangeChallenge(empty));
        Assertions.assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(empty, "fixture-user"));
        Assertions.assertNull(empty.getSession(false));
        empty.getSession().setAttribute(ATTRIBUTE, "unknown-nonce");
        Assertions.assertThrows(ObjectException.class, () -> manager.resolvePasswordChangeChallenge(empty));
        Assertions.assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(empty, "fixture-user"));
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
                        selected.consumePasswordChangeChallenge(concurrent, "fixture-user");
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
            Assertions.assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(request, "fixture-user"));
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
            manager.consumePasswordChangeChallenge(request, "fixture-user");
            status.setRollbackOnly();
        });
        Assertions.assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM PASSWORD_CHANGE_FIXTURE", Integer.class));
        Assertions.assertThrows(ObjectException.class, () -> jdbcManager(dataSource).consumePasswordChangeChallenge(stale, "fixture-user"));
    }

    @Test
    void issueReplacementCommitsIndependentlyOfOuterTransactionRollback() {
        var request = issue();
        var old = snapshot(request, request.getSession().getId());
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            manager.issuePasswordChangeChallenge(request, "replacement-user");
            status.setRollbackOnly();
        });
        Assertions.assertThrows(ObjectException.class, () -> manager.consumePasswordChangeChallenge(old, "fixture-user"));
        Assertions.assertEquals("replacement-user", jdbcManager(dataSource).resolvePasswordChangeChallenge(request));
    }

    @Test
    void persistedGrantSurvivesStoreRecreationAndSharedSchemaInitialization() {
        String url = "jdbc:h2:file:" + directory.resolve("sessions").toString().replace('\\', '/');
        JdbcDataSource firstDataSource = dataSource(url);
        new ResourceDatabasePopulator(new ClassPathResource("session/schema-h2.sql")).execute(firstDataSource);
        var firstManager = jdbcManager(firstDataSource);
        var request = new MockHttpServletRequest();
        firstManager.issuePasswordChangeChallenge(request, "fixture-user");
        JdbcDataSource reopenedDataSource = dataSource(url);
        new ResourceDatabasePopulator(new ClassPathResource("session/schema-h2.sql")).execute(reopenedDataSource);
        var reopened = jdbcManager(reopenedDataSource);
        Assertions.assertEquals("fixture-user", reopened.resolvePasswordChangeChallenge(request));
        reopened.consumePasswordChangeChallenge(request, "fixture-user");
        Assertions.assertThrows(ObjectException.class, () -> firstManager.consumePasswordChangeChallenge(request, "fixture-user"));
    }

    @Test
    void jdbcFailureNeverFallsBackOrIssuesLocalPermission() {
        var request = issue();
        jdbc.execute("DROP TABLE LOCODE_PASSWORD_CHANGE_CHALLENGE");
        Assertions.assertThrows(DataAccessException.class, () -> manager.resolvePasswordChangeChallenge(request));
        Assertions.assertThrows(DataAccessException.class, () -> manager.consumePasswordChangeChallenge(request, "fixture-user"));
        var empty = new MockHttpServletRequest();
        Assertions.assertThrows(DataAccessException.class, () -> manager.issuePasswordChangeChallenge(empty, "fixture-user"));
        Assertions.assertNull(empty.getSession().getAttribute(ATTRIBUTE));
    }

    private MockHttpServletRequest issue() {
        var request = new MockHttpServletRequest();
        manager.issuePasswordChangeChallenge(request, "fixture-user");
        return request;
    }

    private MockHttpServletRequest snapshot(MockHttpServletRequest original, String sessionId) {
        var request = new MockHttpServletRequest();
        var session = new MockHttpSession(null, sessionId);
        session.setAttribute(ATTRIBUTE, original.getSession().getAttribute(ATTRIBUTE));
        request.setSession(session);
        return request;
    }

    private CurrentUserPasswordManagerImpl jdbcManager(DataSource source) {
        return new CurrentUserPasswordManagerImpl(null, source,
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
        context.registerBean(UserInfoDao.class, () -> Mockito.mock(UserInfoDao.class));
        context.registerBean(UserInfoManager.class, () -> Mockito.mock(UserInfoManager.class));
        context.registerBean(LoginInfoDao.class, () -> Mockito.mock(LoginInfoDao.class));
        context.registerBean(PasswordEncoder.class, () -> Mockito.mock(PasswordEncoder.class));
        // DAO mock 仍会被扫描 @Autowired setDataSource，提供 Primary 占位数据源消歧；
        // Impl 构造器用 @SpringSessionDataSource qualifier 解析，qualifier 优先于 Primary，不受影响
        context.registerBean("dataSource", DataSource.class, () -> Mockito.mock(DataSource.class),
                bean -> bean.setPrimary(true));
        context.register(CurrentUserPasswordManagerImpl.class);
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
