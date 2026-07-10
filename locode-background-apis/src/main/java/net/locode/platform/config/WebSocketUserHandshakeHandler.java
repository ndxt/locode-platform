package net.locode.platform.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.support.DefaultHandshakeHandler;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.util.Map;

@Component
public class WebSocketUserHandshakeHandler extends DefaultHandshakeHandler {

    private static final Logger logger = LoggerFactory.getLogger(WebSocketUserHandshakeHandler.class);

    @Autowired
    private SessionDataManager sessionDataManager;

    @Override
    protected Principal determineUser(ServerHttpRequest request, WebSocketHandler wsHandler,
                                      Map<String, Object> attributes) {
        UserResolution resolution = resolveUserCode(request);
        String userCode = resolution.userCode;
        if (StringUtils.isBlank(userCode)) {
            Principal principal = request.getPrincipal();
            userCode = principal != null ? principal.getName() : null;
            if (StringUtils.isNotBlank(userCode)) {
                resolution.source = "requestPrincipal";
            }
        }
        if (StringUtils.isBlank(userCode)) {
            logger.error("IM WebSocket 握手未解析到用户: path={}, hasHttpSession={}, hasSessionUser={}, "
                    + "hasSessionHeader={}, hasAccessTokenHeader={}, hasAccessTokenQuery={}, sessionFound={}, "
                    + "sessionLookupError={}",
                safePath(request), resolution.hasHttpSession, resolution.hasSessionUser,
                resolution.hasSessionHeader, resolution.hasAccessTokenHeader, resolution.hasAccessTokenQuery,
                resolution.sessionFound, resolution.sessionLookupError);
            return super.determineUser(request, wsHandler, attributes);
        }
        /*logger.debug("IM WebSocket 握手解析用户成功: path={}, userCode={}, source={}, hasHttpSession={}, "
                + "hasSessionHeader={}, hasAccessTokenHeader={}, hasAccessTokenQuery={}, sessionFound={}",
            safePath(request), userCode, resolution.source, resolution.hasHttpSession,
            resolution.hasSessionHeader, resolution.hasAccessTokenHeader, resolution.hasAccessTokenQuery,
            resolution.sessionFound);*/
        String principalName = userCode;
        return () -> principalName;
    }

    private UserResolution resolveUserCode(ServerHttpRequest request) {
        UserResolution resolution = new UserResolution();
        if (request instanceof ServletServerHttpRequest servletRequest) {
            HttpServletRequest httpRequest = servletRequest.getServletRequest();
            HttpSession session = httpRequest.getSession(false);
            resolution.hasHttpSession = session != null;
            if (session != null) {
                Object user = session.getAttribute("userInfo");
                if (user instanceof UserInfo sessionUser
                        && StringUtils.isNotBlank(sessionUser.getUserCode())) {
                    resolution.hasSessionUser = true;
                    resolution.userCode = sessionUser.getUserCode();
                    resolution.source = "httpSession.userInfo";
                    return resolution;
                }
            }
        }
        resolveUserCodeBySessionId(resolveSessionId(request, resolution), resolution);
        return resolution;
    }

    private String resolveSessionId(ServerHttpRequest request, UserResolution resolution) {
        String sessionId = request.getHeaders().getFirst(ConstValueRepo.SESSION_ID_TOKEN);
        resolution.hasSessionHeader = StringUtils.isNotBlank(sessionId);
        if (StringUtils.isBlank(sessionId)) {
            sessionId = request.getHeaders().getFirst("accessToken");
            resolution.hasAccessTokenHeader = StringUtils.isNotBlank(sessionId);
        }
        if (StringUtils.isBlank(sessionId)) {
            String query = request.getURI().getRawQuery();
            if (StringUtils.isNotBlank(query)) {
                for (String item : query.split("&")) {
                    String[] parts = item.split("=", 2);
                    if (parts.length == 2 && "accessToken".equals(parts[0])) {
                        resolution.hasAccessTokenQuery = true;
                        sessionId = URLDecoder.decode(parts[1], StandardCharsets.UTF_8);
                        break;
                    }
                }
            }
        }
        return sessionId;
    }

    private void resolveUserCodeBySessionId(String sessionId, UserResolution resolution) {
        if (StringUtils.isBlank(sessionId)) {
            return;
        }
        Session session;
        try {
            session = sessionDataManager.getSessionById(sessionId);
        } catch (RuntimeException e) {
            resolution.sessionLookupError = e.getClass().getSimpleName();
            return;
        }
        if (session == null) {
            return;
        }
        resolution.sessionFound = true;
        Object user = session.getAttribute("userInfo");
        if (user instanceof UserInfo userInfo && StringUtils.isNotBlank(userInfo.getUserCode())) {
            resolution.hasSessionUser = true;
            resolution.userCode = userInfo.getUserCode();
            resolution.source = "sessionRepository.userInfo";
            return;
        }
        Object principalName = session.getAttribute(
            FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME);
        if (principalName instanceof String userCode && StringUtils.isNotBlank(userCode)) {
            resolution.userCode = userCode;
            resolution.source = "sessionRepository.principalName";
        }
    }

    private String safePath(ServerHttpRequest request) {
        return request.getURI().getPath();
    }

    private static class UserResolution {
        private String userCode;
        private String source = "none";
        private boolean hasHttpSession;
        private boolean hasSessionUser;
        private boolean hasSessionHeader;
        private boolean hasAccessTokenHeader;
        private boolean hasAccessTokenQuery;
        private boolean sessionFound;
        private String sessionLookupError = "none";
    }
}
