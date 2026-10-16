package net.locode.platform.config;

import com.centit.support.common.ObjectException;
import com.centit.support.image.CaptchaImageUtil;
import jakarta.servlet.Filter;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.framework.session.impl.SessionDataManagerImpl;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockServletContext;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;

class H2SessionPersistenceConfigTest {
    @TempDir
    Path directory;

    private AnnotationConfigWebApplicationContext openContext() {
        AnnotationConfigWebApplicationContext context = new AnnotationConfigWebApplicationContext();
        context.setServletContext(new MockServletContext());
        context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("test", Map.of(
                "framework.session-redis.enabled", "false", "session.directory", directory.toString())));
        context.register(PropertiesConfig.class, H2SessionPersistenceConfig.class,
                SessionPersistenceConfig.class, RedisSessionPersistenceConfig.class, SessionDataManagerImpl.class);
        context.refresh();
        return context;
    }

    @Test
    void loginSurvivesRestartAndSupportsHeaderCookieAndLogout() throws Exception {
        String sessionId;
        Cookie cookie;
        try (var context = openContext()) {
            Filter filter = context.getBean("springSessionRepositoryFilter", Filter.class);
            SessionDataManager manager = context.getBean(SessionDataManager.class);
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(new MockHttpServletRequest(), response, (request, result) -> {
                HttpServletRequest http = (HttpServletRequest) request;
                String originalId = http.getSession().getId();
                UserInfo user = new UserInfo();
                user.setUserCode("session-user");
                user.setUserPin("secret");
                LoginInfo login = new LoginInfo();
                login.setLoginSource("web");
                manager.setSessionData(http, user, login);
                Assertions.assertNotEquals(originalId, http.getSession().getId());
            });
            sessionId = response.getHeader("x-auth-token");
            cookie = response.getCookie("SESSION");
            Assertions.assertNotNull(sessionId);
            Assertions.assertNotNull(cookie);
            Assertions.assertEquals(Duration.ofSeconds(7200), manager.getSessionById(sessionId).getMaxInactiveInterval());
            Assertions.assertNull(((UserInfo) manager.getSessionById(sessionId).getAttribute("userInfo")).getUserPin());
        }
        Assertions.assertTrue(Files.exists(directory.resolve("locode-sessions.mv.db")));
        try (var context = openContext()) {
            Filter filter = context.getBean("springSessionRepositoryFilter", Filter.class);
            SessionDataManager manager = context.getBean(SessionDataManager.class);
            for (boolean header : new boolean[]{true, false}) {
                MockHttpServletRequest request = new MockHttpServletRequest();
                if (header) request.addHeader("x-auth-token", sessionId);
                else request.setCookies(cookie);
                filter.doFilter(request, new MockHttpServletResponse(), (wrapped, response) -> {
                    var session = ((HttpServletRequest) wrapped).getSession(false);
                    Assertions.assertNotNull(session);
                    Assertions.assertEquals("session-user", ((UserInfo) session.getAttribute("userInfo")).getUserCode());
                    Assertions.assertEquals(sessionId, ((LoginInfo) session.getAttribute("loginInfo")).getAccessToken());
                });
            }
            MockHttpServletRequest request = new MockHttpServletRequest();
            request.addHeader("x-auth-token", sessionId);
            filter.doFilter(request, new MockHttpServletResponse(), (wrapped, response) ->
                    ((HttpServletRequest) wrapped).getSession().invalidate());
            Assertions.assertNull(manager.getSessionById(sessionId));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void principalIndexKickingAndExpiryWork() {
        try (var context = openContext()) {
            var jdbcRepository = context.getBean(JdbcIndexedSessionRepository.class);
            var repository = (FindByIndexNameSessionRepository<Session>)
                    (FindByIndexNameSessionRepository<?>) jdbcRepository;
            var manager = context.getBean(SessionDataManager.class);
            var first = repository.createSession();
            first.setAttribute(FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME, "user");
            repository.save(first);
            var second = repository.createSession();
            second.setAttribute(FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME, "user");
            repository.save(second);
            manager.kickOtherSessionByName("user", second.getId());
            Assertions.assertNull(repository.findById(first.getId()));
            Assertions.assertNotNull(repository.findById(second.getId()));
            second.setLastAccessedTime(Instant.now().minusSeconds(7201));
            repository.save(second);
            Assertions.assertNull(repository.findById(second.getId()));
            jdbcRepository.cleanUpExpiredSessions();
            Assertions.assertTrue(repository.findByPrincipalName("user").isEmpty());
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void duplicateConcurrentAttributeWritesUpsertInsteadOfFailing() {
        try (var apiContext = openContext(); var agentContext = openContext()) {
            var apiRepository = (FindByIndexNameSessionRepository<Session>)
                    (FindByIndexNameSessionRepository<?>) apiContext.getBean(JdbcIndexedSessionRepository.class);
            var agentRepository = (FindByIndexNameSessionRepository<Session>)
                    (FindByIndexNameSessionRepository<?>) agentContext.getBean(JdbcIndexedSessionRepository.class);
            var session = apiRepository.createSession();
            apiRepository.save(session);

            // 模拟同一匿名会话的两个并发请求（如登录页并行拉验证码）：
            // 两个视角都在对方提交前加载会话，session_checkcode 均不在属性快照中
            Session first = apiRepository.findById(session.getId());
            Session second = agentRepository.findById(session.getId());
            first.setAttribute(CaptchaImageUtil.SESSIONCHECKCODE, "1111");
            apiRepository.save(first);
            second.setAttribute(CaptchaImageUtil.SESSIONCHECKCODE, "2222");
            // 新增属性若走纯 INSERT，这里抛 DuplicateKeyException；应 upsert 且后写胜出
            agentRepository.save(second);
            Session reloaded = apiRepository.findById(session.getId());
            Assertions.assertEquals("2222", reloaded.getAttribute(CaptchaImageUtil.SESSIONCHECKCODE));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void concurrentContextsShareSessionsAndPrincipalIndex() {
        try (var apiContext = openContext(); var agentContext = openContext()) {
            var apiRepository = (FindByIndexNameSessionRepository<Session>)
                    (FindByIndexNameSessionRepository<?>) apiContext.getBean(JdbcIndexedSessionRepository.class);
            var agentRepository = (FindByIndexNameSessionRepository<Session>)
                    (FindByIndexNameSessionRepository<?>) agentContext.getBean(JdbcIndexedSessionRepository.class);
            var session = apiRepository.createSession();
            session.setAttribute(FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME, "shared-user");
            apiRepository.save(session);

            Assertions.assertNotNull(agentRepository.findById(session.getId()));
            Assertions.assertEquals(1, agentRepository.findByPrincipalName("shared-user").size());
            agentContext.getBean(SessionDataManager.class).kickOtherSessionByName("shared-user", null);
            Assertions.assertNull(apiRepository.findById(session.getId()));
        }
    }

    @Test
    void concurrentLoginKicksOldWebSessionAndRejectsNewOneWithoutKickingMobile() throws Exception {
        try (var context = openContext()) {
            var settings = context.getBean(ApplicationProperties.class).getSession();
            settings.setWebMaxConcurrentLogin(1);
            var manager = context.getBean(SessionDataManager.class);
            String mobileId = login(context, "android");
            String firstWebId = login(context, "web");
            String secondWebId = login(context, "windows");
            Assertions.assertNull(manager.getSessionById(firstWebId));
            Assertions.assertNotNull(manager.getSessionById(secondWebId));
            Assertions.assertNotNull(manager.getSessionById(mobileId));
            settings.setExceedStrategy("reject-new");
            Assertions.assertThrows(ObjectException.class, () -> login(context, "web"));
            Assertions.assertNotNull(manager.getSessionById(secondWebId));
        }
    }

    private String login(AnnotationConfigWebApplicationContext context, String source) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        context.getBean("springSessionRepositoryFilter", Filter.class).doFilter(
                new MockHttpServletRequest(), response, (request, result) -> {
                    UserInfo user = new UserInfo();
                    user.setUserCode("concurrent-user");
                    LoginInfo login = new LoginInfo();
                    login.setLoginSource(source);
                    context.getBean(SessionDataManager.class).setSessionData((HttpServletRequest) request, user, login);
                });
        return response.getHeader("x-auth-token");
    }

    @Configuration
    static class PropertiesConfig {
        @Bean
        ApplicationProperties applicationProperties(Environment environment) {
            ApplicationProperties properties = new ApplicationProperties();
            var app = new ApplicationProperties.AppConfig();
            app.setFileDbDir(environment.getProperty("session.directory"));
            properties.setApp(app);
            properties.setSession(new ApplicationProperties.SessionConfig());
            return properties;
        }
    }
}
