package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.session.jdbc.config.annotation.SpringSessionDataSource;
import org.springframework.session.jdbc.config.annotation.SpringSessionTransactionManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/** 正确密码已通过、但密码过期时的单用途改密许可，不建立登录态。 */
@Service
public class PasswordChangeChallengeManager {
    private static final String ATTRIBUTE = "passwordChangeChallenge";
    private static final String PREFIX = "locode:auth:password-change:";
    private static final Duration TTL = Duration.ofMinutes(5);
    private static final DefaultRedisScript<String> CONSUME = new DefaultRedisScript<>(
            "local value=redis.call('GET',KEYS[1]); if not value then return nil end; "
                    + "local grant=cjson.decode(value); "
                    + "if grant.sessionId~=ARGV[1] or grant.userCode~=ARGV[2] then return nil end; "
                    + "redis.call('DEL',KEYS[1]); return grant.userCode", String.class);

    private final ChallengeStore store;

    @Autowired
    public PasswordChangeChallengeManager(
            @Qualifier("sessionRedisTemplate") ObjectProvider<StringRedisTemplate> redis,
            @SpringSessionDataSource ObjectProvider<DataSource> sessionDataSource,
            @SpringSessionTransactionManager ObjectProvider<PlatformTransactionManager> sessionTransactionManager,
            @Value("${framework.session-redis.enabled:true}") boolean sessionRedisEnabled) {
        this(sessionRedisEnabled ? redis.getObject() : null,
                sessionRedisEnabled ? null : sessionDataSource.getObject(),
                sessionRedisEnabled ? null : sessionTransactionManager.getObject(),
                sessionRedisEnabled, Clock.systemUTC());
    }

    PasswordChangeChallengeManager(StringRedisTemplate redis, DataSource sessionDataSource,
                                   PlatformTransactionManager sessionTransactionManager,
                                   boolean sessionRedisEnabled, Clock clock) {
        store = sessionRedisEnabled ? new RedisChallengeStore(redis)
                : new JdbcChallengeStore(sessionDataSource, sessionTransactionManager, clock);
    }

    public void clear(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null && session.getAttribute(ATTRIBUTE) instanceof String nonce) {
            store.remove(nonce, session.getId());
            session.removeAttribute(ATTRIBUTE);
        }
    }

    public void issue(HttpServletRequest request, String userCode) {
        clear(request);
        HttpSession session = request.getSession();
        String nonce = UUID.randomUUID().toString();
        store.put(nonce, userCode, session.getId());
        session.setAttribute(ATTRIBUTE, nonce);
    }

    public String resolve(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null && session.getAttribute(ATTRIBUTE) instanceof String nonce) {
            String userCode = store.resolve(nonce, session.getId());
            if (userCode != null) {
                return userCode;
            }
        }
        throw expired();
    }

    public void consume(HttpServletRequest request, String userCode) {
        HttpSession session = request.getSession(false);
        if (session == null || !(session.getAttribute(ATTRIBUTE) instanceof String nonce)
                || !store.consume(nonce, session.getId(), userCode)) {
            throw expired();
        }
        session.removeAttribute(ATTRIBUTE);
    }

    private ObjectException expired() {
        return new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                I18nSupport.getMessage("error.302.password_change_permission_expired"));
    }

    private interface ChallengeStore {
        void put(String nonce, String userCode, String sessionId);
        String resolve(String nonce, String sessionId);
        boolean consume(String nonce, String sessionId, String userCode);
        void remove(String nonce, String sessionId);
    }

    private static class RedisChallengeStore implements ChallengeStore {
        private final StringRedisTemplate redis;

        private RedisChallengeStore(StringRedisTemplate redis) {
            this.redis = Objects.requireNonNull(redis);
        }

        public void put(String nonce, String userCode, String sessionId) {
            JSONObject grant = new JSONObject();
            grant.put("userCode", userCode);
            grant.put("sessionId", sessionId);
            redis.opsForValue().set(PREFIX + nonce, grant.toJSONString(), TTL);
        }

        public String resolve(String nonce, String sessionId) {
            String raw = redis.opsForValue().get(PREFIX + nonce);
            if (raw == null) {
                return null;
            }
            JSONObject grant = JSONObject.parseObject(raw);
            return sessionId.equals(grant.getString("sessionId")) ? grant.getString("userCode") : null;
        }

        public boolean consume(String nonce, String sessionId, String userCode) {
            return userCode != null && userCode.equals(
                    redis.execute(CONSUME, List.of(PREFIX + nonce), sessionId, userCode));
        }

        public void remove(String nonce, String sessionId) {
            redis.delete(PREFIX + nonce);
        }
    }

    /** 使用与 JDBC 会话相同的共享库，许可消费单独提交，不随随后改密事务回滚。 */
    private static class JdbcChallengeStore implements ChallengeStore {
        private final JdbcTemplate jdbc;
        private final TransactionTemplate transaction;
        private final Clock clock;

        private JdbcChallengeStore(DataSource dataSource, PlatformTransactionManager transactionManager, Clock clock) {
            jdbc = new JdbcTemplate(Objects.requireNonNull(dataSource));
            transaction = new TransactionTemplate(Objects.requireNonNull(transactionManager));
            transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            this.clock = Objects.requireNonNull(clock);
        }

        public void put(String nonce, String userCode, String sessionId) {
            transaction.executeWithoutResult(status -> {
                long now = clock.millis();
                jdbc.update("DELETE FROM LOCODE_PASSWORD_CHANGE_CHALLENGE WHERE EXPIRES_AT <= ?", now);
                jdbc.update("""
                        MERGE INTO LOCODE_PASSWORD_CHANGE_CHALLENGE (SESSION_ID, NONCE, USER_CODE, EXPIRES_AT)
                        KEY (SESSION_ID) VALUES (?, ?, ?, ?)
                        """, sessionId, nonce, userCode, now + TTL.toMillis());
            });
        }

        public String resolve(String nonce, String sessionId) {
            List<String> users = jdbc.queryForList("""
                    SELECT USER_CODE FROM LOCODE_PASSWORD_CHANGE_CHALLENGE
                    WHERE SESSION_ID = ? AND NONCE = ? AND EXPIRES_AT > ?
                    """, String.class, sessionId, nonce, clock.millis());
            return users.isEmpty() ? null : users.get(0);
        }

        public boolean consume(String nonce, String sessionId, String userCode) {
            if (userCode == null) {
                return false;
            }
            return Boolean.TRUE.equals(transaction.execute(status -> jdbc.update("""
                    DELETE FROM LOCODE_PASSWORD_CHANGE_CHALLENGE
                    WHERE SESSION_ID = ? AND NONCE = ? AND USER_CODE = ? AND EXPIRES_AT > ?
                    """, sessionId, nonce, userCode, clock.millis()) == 1));
        }

        public void remove(String nonce, String sessionId) {
            transaction.executeWithoutResult(status -> jdbc.update("""
                    DELETE FROM LOCODE_PASSWORD_CHANGE_CHALLENGE WHERE SESSION_ID = ? AND NONCE = ?
                    """, sessionId, nonce));
        }
    }
}
