package net.locode.platform.framework.session.impl;

import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.session.Session;
import org.springframework.session.data.redis.RedisIndexedSessionRepository;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Session 数据管理实现
 * 处理 session 写入和并发登录检查
 */
@Service
public class SessionDataManagerImpl implements SessionDataManager {

    private static final Logger logger = LoggerFactory.getLogger(SessionDataManagerImpl.class);

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private RedisIndexedSessionRepository sessionRepository;

    @Override
    public Session getSessionById(String sessionId){
        return this.sessionRepository.findById(sessionId);
    }

    @Override
    public void deleteSession(String sessionId) {
        this.sessionRepository.deleteById(sessionId);
    }

    @Override
    public void kickOtherSessionByName(String userCode, String exceptSessionId) {
        Map<String, ? extends Session> mapSession = this.sessionRepository.findByPrincipalName(userCode);
        if(mapSession!=null) {
            for (Map.Entry<String, ? extends Session> ent : mapSession.entrySet()) {
                if(!StringUtils.equals(ent.getKey(), exceptSessionId)) {
                    this.sessionRepository.deleteById(ent.getKey());
                }
            }
        }
    }

    public List<Session> getOtherSessions(String userCode, String exceptSessionId) {
        List<Session> result = new ArrayList<>();
        Map<String, ? extends Session> mapSession = this.sessionRepository.findByPrincipalName(userCode);
        if(mapSession != null) {
            for (Map.Entry<String, ? extends Session> ent : mapSession.entrySet()) {
                if (!StringUtils.equals(ent.getKey(), exceptSessionId)) {
                    result.add(ent.getValue());
                }
            }
        }
        return result;
    }

    @Override
    public void setSessionData(HttpServletRequest request, UserInfo userInfo, LoginInfo loginInfo) {
        String sessionId = request.getSession().getId();
        String userCode = userInfo.getUserCode();
        // 1. 执行并发检查
        checkConcurrentLogin(userCode, sessionId, loginInfo.getLoginSource());
        // 2. 写入 userInfo 和 Redis 索引
        SessionDataUtils.setSessionUser(request, userInfo);
        // 3. 写入 loginInfo
        loginInfo.setAccessToken(request.getSession().getId());
        request.getSession().setAttribute("loginInfo", loginInfo);
    }

    /**
     * 检查并发登录
     * @param userCode 用户代码
     * @param currentSessionId 当前 session ID
     * @param currentLoginSource 当前登录源
     */
    private void checkConcurrentLogin(String userCode, String currentSessionId, String currentLoginSource) {
        ApplicationProperties.SessionConfig sessionConfig = applicationProperties.getSession();
        if (sessionConfig == null) {
            return;
        }
        // 获取该用户所有 session 的 loginSource
        List<Session> sessionLogins = getOtherSessions(userCode, currentSessionId);
        if (sessionLogins.isEmpty()) {
            return;
        }
        // 策略 1：限制最大并发数
        int maxConcurrentLogin = sessionConfig.getMaxConcurrentLogin();
        if (maxConcurrentLogin > 0 && sessionLogins.size() >= maxConcurrentLogin) {
            handleExceedLimit(userCode, sessionLogins, sessionConfig);
            return;
        }
        // 策略 2：web/移动端互斥
        if (sessionConfig.isWebMobileExclusive()) {
            handleWebMobileExclusive(userCode, sessionLogins, currentLoginSource, sessionConfig);
        }
    }

    /**
     * 处理超出并发限制
     */
    private void handleExceedLimit(String userCode, List<Session> oldSessions,
                                   ApplicationProperties.SessionConfig sessionConfig) {
        String strategy = sessionConfig.getExceedStrategy();

        if ("reject-new".equals(strategy)) {
            logger.warn("User {} exceeded max concurrent login limit", userCode);
            throw new ObjectException(I18nSupport.getMessage("error.702.concurrent_login_exceed_limit"));
        }

        // 默认策略：kick-oldest
        String oldestSessionId = findOldestSession(oldSessions);
        if (oldestSessionId != null) {
            logger.info("Kicking oldest session {} for user {}", oldestSessionId, userCode);
            deleteSession(oldestSessionId);
        }
    }

    private List<Session> findSameTypeSessions(List<Session> oldSessions,  boolean isCurrentWeb,
                                           ApplicationProperties.SessionConfig sessionConfig) {
        List<Session> sameSessions = new ArrayList<>();
        for(Session session : oldSessions){
            Object loginData = session.getAttribute("loginInfo");
            if(loginData instanceof LoginInfo loginInfo){
                boolean isWeb = isWebSource(loginInfo.getLoginSource(), sessionConfig);
                if(isCurrentWeb == isWeb) {
                    sameSessions.add(session);
                }
            }
        }
        return sameSessions;
    }

    /**
     * 处理 web/移动端互斥
     */
    private void handleWebMobileExclusive(String userCode, List<Session> oldSessions,
                                          String currentLoginSource, ApplicationProperties.SessionConfig sessionConfig) {
        boolean isCurrentWeb = isWebSource(currentLoginSource, sessionConfig);
        // 找出同类型的 session
        List<Session> sameSessions = findSameTypeSessions(oldSessions, isCurrentWeb, sessionConfig);

        if (!sameSessions.isEmpty()) {
            String strategy = sessionConfig.getExceedStrategy();
            if ("reject-new".equals(strategy)) {
                logger.warn("User {} already has {} session", userCode, isCurrentWeb ? "web" : "mobile");
                String messageKey = isCurrentWeb ? "error.702.concurrent_login_web_exclusive" :
                        "error.702.concurrent_login_mobile_exclusive";
                throw new ObjectException( I18nSupport.getMessage(messageKey));
            }

            // 默认策略：kick-oldest
            String oldestSessionId = findOldestSession(sameSessions);
            if (oldestSessionId != null) {
                logger.info("Kicking {} session {} for user {}", isCurrentWeb ? "web" : "mobile", oldestSessionId, userCode);
                deleteSession(oldestSessionId);
            }
        }
    }

    /**
     * 判断是否为 web 端登录源
     */
    private boolean isWebSource(String loginSource, ApplicationProperties.SessionConfig sessionConfig) {
        if (StringUtils.isBlank(loginSource)) {
            return true;
        }
        Set<String> pcOsPrefixes = sessionConfig.getPcOsPrefixes();
        if (pcOsPrefixes == null || pcOsPrefixes.isEmpty()) {
            // 默认 PC 端前缀
            pcOsPrefixes = Set.of("windows", "win", "macos", "mac", "linux", "ubuntu", "web");
        }
        String lower = loginSource.toLowerCase();
        return pcOsPrefixes.stream().anyMatch(lower::startsWith);
    }

    /**
     * 找出最早的 session（按创建时间）
     */
    private String findOldestSession(List<Session> oldSessions) {
        if (oldSessions == null || oldSessions.isEmpty()) {
            return null;
        }
        Session oldestSession = oldSessions.get(0);
        long oldestCreationTime = oldestSession.getCreationTime().toEpochMilli();
        for (Session session : oldSessions) {
            long creationTime = session.getCreationTime().toEpochMilli();
            if (creationTime < oldestCreationTime) {
                oldestCreationTime = creationTime;
                oldestSession = session;
            }
        }
        return oldestSession.getId();
    }
}
