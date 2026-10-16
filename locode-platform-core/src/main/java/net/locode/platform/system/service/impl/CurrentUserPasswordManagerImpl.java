package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.CheckFailLogs;
import net.locode.platform.framework.utils.DataValidateUtils;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.CurrentUserPasswordManager;
import net.locode.platform.system.service.UserInfoManager;
import org.apache.commons.lang3.StringUtils;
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
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/** 自助改密与当前自动登录凭据撤销在同一事务内完成；正确密码已通过、
 * 但密码过期时签发的单用途改密许可不建立登录态。 */
@Service
@Transactional
public class CurrentUserPasswordManagerImpl implements CurrentUserPasswordManager {
    private static final String CHALLENGE_ATTRIBUTE = "passwordChangeChallenge";
    private static final String CHALLENGE_PREFIX = "locode:auth:password-change:";
    private static final Duration CHALLENGE_TTL = Duration.ofMinutes(5);
    private static final DefaultRedisScript<String> CONSUME_CHALLENGE = new DefaultRedisScript<>(
            "local value=redis.call('GET',KEYS[1]); if not value then return nil end; "
                    + "local grant=cjson.decode(value); "
                    + "if grant.sessionId~=ARGV[1] or grant.userCode~=ARGV[2] then return nil end; "
                    + "redis.call('DEL',KEYS[1]); return grant.userCode", String.class);

    @Autowired private UserInfoDao userInfoDao;
    @Autowired private UserInfoManager userInfoManager;
    @Autowired private LoginInfoDao loginInfoDao;
    @Autowired private PasswordEncoder passwordEncoder;

    private final ChallengeStore challengeStore;

    @Autowired
    public CurrentUserPasswordManagerImpl(
            @Qualifier("sessionRedisTemplate") ObjectProvider<StringRedisTemplate> redis,
            @SpringSessionDataSource ObjectProvider<DataSource> sessionDataSource,
            @SpringSessionTransactionManager ObjectProvider<PlatformTransactionManager> sessionTransactionManager,
            @Value("${framework.session-redis.enabled:true}") boolean sessionRedisEnabled) {
        this(sessionRedisEnabled ? redis.getObject() : null,
                sessionRedisEnabled ? null : sessionDataSource.getObject(),
                sessionRedisEnabled ? null : sessionTransactionManager.getObject(),
                sessionRedisEnabled, Clock.systemUTC());
    }

    CurrentUserPasswordManagerImpl(StringRedisTemplate redis, DataSource sessionDataSource,
                                   PlatformTransactionManager sessionTransactionManager,
                                   boolean sessionRedisEnabled, Clock clock) {
        this(sessionRedisEnabled ? new RedisChallengeStore(redis)
                : new JdbcChallengeStore(sessionDataSource, sessionTransactionManager, clock));
    }

    CurrentUserPasswordManagerImpl(ChallengeStore challengeStore) {
        this.challengeStore = Objects.requireNonNull(challengeStore);
    }

    @Override
    public void changePassword(LoginDto dto, HttpServletRequest request) {
        if (ApiClientAuthenticationContext.getPrincipal(request) != null
                || McpAccessTokenAuthenticationContext.getPrincipal(request) != null) {
            throw denied();
        }
        HttpSession session = request.getSession(false);
        UserInfo sessionUser = session != null && session.getAttribute("userInfo") instanceof UserInfo user ? user : null;
        LoginInfo login = session != null && session.getAttribute("loginInfo") instanceof LoginInfo info ? info : null;
        boolean authenticated = sessionUser != null && login != null
                && sessionUser.getUserCode().equals(login.getUserCode())
                && session.getId().equals(login.getAccessToken());
        String userCode = authenticated ? sessionUser.getUserCode() : resolvePasswordChangeChallenge(request);
        if (StringUtils.isNotBlank(dto.getUserCode()) && !userCode.equals(dto.getUserCode())) {
            throw denied();
        }
        if (StringUtils.isNotBlank(dto.getUsername())) {
            UserInfo requested = findLoginUser(dto.getUsername());
            if (requested == null || !userCode.equals(requested.getUserCode())) {
                throw denied();
            }
        }
        UserInfo user = userInfoDao.getObjectById(userCode);
        if (user == null || ConstValueRepo.DATA_VALID_STATUS_FALSE.equals(user.getUserStatus())) {
            throw denied();
        }
        if (!authenticated && (user.getPwdExpiredTime() == null
                || !user.getPwdExpiredTime().before(DatetimeOpt.currentUtilDate()))) {
            throw denied();
        }
        if (CheckFailLogs.isLocked(userCode)) {
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                    I18nSupport.getMessage("error.302.user_is_locked"));
        }
        if (!passwordEncoder.checkPassword(user, dto.getPassword())) {
            CheckFailLogs.plusCheckFail(userCode);
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.password_not_match"));
        }
        if (passwordEncoder.isWeakPassword(dto.getNewPassword(), 6)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.weak_password"));
        }
        if (!authenticated) {
            consumePasswordChangeChallenge(request, userCode);
        }
        dto.setUserCode(userCode);
        dto.setUsername(null);
        userInfoManager.changeUserPassword(dto, 1);
        if (authenticated) {
            loginInfoDao.closeAutoLogin(userCode, login.getLoginSource(), login.getAccessToken());
        }
        CheckFailLogs.removeCheckFail(userCode);
    }

    @Override
    public void issuePasswordChangeChallenge(HttpServletRequest request, String userCode) {
        clearPasswordChangeChallenge(request);
        HttpSession session = request.getSession();
        String nonce = UUID.randomUUID().toString();
        challengeStore.put(nonce, userCode, session.getId());
        session.setAttribute(CHALLENGE_ATTRIBUTE, nonce);
    }

    @Override
    public void clearPasswordChangeChallenge(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null && session.getAttribute(CHALLENGE_ATTRIBUTE) instanceof String nonce) {
            challengeStore.remove(nonce, session.getId());
            session.removeAttribute(CHALLENGE_ATTRIBUTE);
        }
    }

    String resolvePasswordChangeChallenge(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null && session.getAttribute(CHALLENGE_ATTRIBUTE) instanceof String nonce) {
            String userCode = challengeStore.resolve(nonce, session.getId());
            if (userCode != null) {
                return userCode;
            }
        }
        throw expired();
    }

    void consumePasswordChangeChallenge(HttpServletRequest request, String userCode) {
        HttpSession session = request.getSession(false);
        if (session == null || !(session.getAttribute(CHALLENGE_ATTRIBUTE) instanceof String nonce)
                || !challengeStore.consume(nonce, session.getId(), userCode)) {
            throw expired();
        }
        session.removeAttribute(CHALLENGE_ATTRIBUTE);
    }

    private ObjectException denied() {
        return new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.can_only_operate_own_account"));
    }

    private ObjectException expired() {
        return new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                I18nSupport.getMessage("error.302.password_change_permission_expired"));
    }

    private UserInfo findLoginUser(String userId) {
        if (userId.indexOf('@') >= 0) {//邮箱
            return userInfoDao.getUserByEmailId(userId);
        }
        if (DataValidateUtils.isCellPhoneNumber(userId)) {//手机
            return userInfoDao.getUserByPhoneNumber(userId);
        }
        return userInfoDao.getUserByLoginName(userId);
    }

    interface ChallengeStore {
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
            redis.opsForValue().set(CHALLENGE_PREFIX + nonce, grant.toJSONString(), CHALLENGE_TTL);
        }

        public String resolve(String nonce, String sessionId) {
            String raw = redis.opsForValue().get(CHALLENGE_PREFIX + nonce);
            if (raw == null) {
                return null;
            }
            JSONObject grant = JSONObject.parseObject(raw);
            return sessionId.equals(grant.getString("sessionId")) ? grant.getString("userCode") : null;
        }

        public boolean consume(String nonce, String sessionId, String userCode) {
            return userCode != null && userCode.equals(
                    redis.execute(CONSUME_CHALLENGE, List.of(CHALLENGE_PREFIX + nonce), sessionId, userCode));
        }

        public void remove(String nonce, String sessionId) {
            redis.delete(CHALLENGE_PREFIX + nonce);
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
                        """, sessionId, nonce, userCode, now + CHALLENGE_TTL.toMillis());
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
