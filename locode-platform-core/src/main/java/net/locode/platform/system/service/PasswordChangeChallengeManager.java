package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.List;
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

    private final StringRedisTemplate redis;

    public PasswordChangeChallengeManager(@Qualifier("cacheRedisTemplate") StringRedisTemplate redis) {
        this.redis = redis;
    }

    public void clear(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null && session.getAttribute(ATTRIBUTE) instanceof String nonce) {
            redis.delete(PREFIX + nonce);
            session.removeAttribute(ATTRIBUTE);
        }
    }

    public void issue(HttpServletRequest request, String userCode) {
        clear(request);
        HttpSession session = request.getSession();
        String nonce = UUID.randomUUID().toString();
        JSONObject grant = new JSONObject();
        grant.put("userCode", userCode);
        grant.put("sessionId", session.getId());
        redis.opsForValue().set(PREFIX + nonce, grant.toJSONString(), TTL);
        session.setAttribute(ATTRIBUTE, nonce);
    }

    public String resolve(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null && session.getAttribute(ATTRIBUTE) instanceof String nonce) {
            String raw = redis.opsForValue().get(PREFIX + nonce);
            if (raw != null) {
                JSONObject grant = JSONObject.parseObject(raw);
                String userCode = grant.getString("userCode");
                if (session.getId().equals(grant.getString("sessionId")) && userCode != null) {
                    return userCode;
                }
            }
        }
        throw expired();
    }

    public void consume(HttpServletRequest request, String userCode) {
        HttpSession session = request.getSession(false);
        if (session == null || !(session.getAttribute(ATTRIBUTE) instanceof String nonce)
                || !userCode.equals(redis.execute(CONSUME, List.of(PREFIX + nonce), session.getId(), userCode))) {
            throw expired();
        }
        session.removeAttribute(ATTRIBUTE);
    }

    private ObjectException expired() {
        return new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                I18nSupport.getMessage("error.302.password_change_permission_expired"));
    }
}
