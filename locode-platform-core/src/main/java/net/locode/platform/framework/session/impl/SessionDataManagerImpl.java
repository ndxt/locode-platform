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
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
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
    private FindByIndexNameSessionRepository<? extends Session> sessionRepository;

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
                if(!Strings.CS.equals(ent.getKey(), exceptSessionId)) {
                    this.sessionRepository.deleteById(ent.getKey());
                }
            }
        }
    }

    /**
     * 找出同类型的其他 session（web 或 mobile）
     */
    private List<Session> getOtherSessions(String userCode, String exceptSessionId, boolean isCurrentWeb,
                                          ApplicationProperties.SessionConfig sessionConfig) {
        List<Session> result = new ArrayList<>();
        Map<String, ? extends Session> mapSession = this.sessionRepository.findByPrincipalName(userCode);
        if(mapSession != null) {
            for (Map.Entry<String, ? extends Session> ent : mapSession.entrySet()) {
                if (!Strings.CS.equals(ent.getKey(), exceptSessionId)) {
                    Object loginData = ent.getValue().getAttribute("loginInfo");
                    if (loginData instanceof LoginInfo loginInfo) {
                        boolean isWeb = isWebSource(loginInfo.getLoginSource(), sessionConfig);
                        if (isCurrentWeb == isWeb) {
                            result.add(ent.getValue());
                        }
                    }
                }
            }
        }
        return result;
    }

    @Override
    public void setSessionData(HttpServletRequest request, UserInfo userInfo, LoginInfo loginInfo) {
        String userCode = userInfo.getUserCode();
        // 1. 执行并发检查（使用登录前的 session ID）
        checkConcurrentLogin(userCode, request.getSession().getId(), loginInfo.getLoginSource());
        // 2. 防止 session 固定攻击：登录成功后轮换 session ID
        request.changeSessionId();
        // 3. SessionDataUtils 统一写入敏感字段已脱敏的 userInfo 副本。
        SessionDataUtils.setSessionUser(request, userInfo);
        // 4. 写入 loginInfo（使用轮换后的新 session ID）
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
        boolean isCurrentWeb = isWebSource(currentLoginSource, sessionConfig);
        // 获取该用户所有其他 session
        List<Session> sameSessions = getOtherSessions(userCode, currentSessionId, isCurrentWeb, sessionConfig);
        if (sameSessions.isEmpty()) {
            return;
        }
        // 获取对应类型的最大并发限制
        int maxConcurrentLogin = isCurrentWeb ? sessionConfig.getWebMaxConcurrentLogin() :
                                                 sessionConfig.getMobileMaxConcurrentLogin();

        // 检查是否超过限制
        if (maxConcurrentLogin > 0 && sameSessions.size() >= maxConcurrentLogin) {
            handleExceedLimit(userCode, sameSessions, isCurrentWeb, sessionConfig);
        }
    }

    /**
     * 处理超出并发限制
     */
    private void handleExceedLimit(String userCode, List<Session> sameSessions, boolean isWeb,
                                   ApplicationProperties.SessionConfig sessionConfig) {
        String strategy = sessionConfig.getExceedStrategy();

        if ("reject-new".equals(strategy)) {
            logger.warn("User {} exceeded max concurrent login limit for {}", userCode, isWeb ? "web" : "mobile");
            String messageKey = isWeb ? "error.702.web_concurrent_login_exceed_limit" :
                                        "error.702.mobile_concurrent_login_exceed_limit";
            throw new ObjectException(I18nSupport.getMessage(messageKey));
        }
        // 默认策略：kick-oldest
        String oldestSessionId = findOldestSession(sameSessions);
        if (oldestSessionId != null) {
            logger.info("Kicking oldest {} session {} for user {}", isWeb ? "web" : "mobile", oldestSessionId, userCode);
            deleteSession(oldestSessionId);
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
    private String findOldestSession(List<Session> sessions) {
        if (sessions == null || sessions.isEmpty()) {
            return null;
        }
        Session oldestSession = sessions.get(0);
        long oldestCreationTime = oldestSession.getCreationTime().toEpochMilli();
        for (Session session : sessions) {
            long creationTime = session.getCreationTime().toEpochMilli();
            if (creationTime < oldestCreationTime) {
                oldestCreationTime = creationTime;
                oldestSession = session;
            }
        }
        return oldestSession.getId();
    }
}
