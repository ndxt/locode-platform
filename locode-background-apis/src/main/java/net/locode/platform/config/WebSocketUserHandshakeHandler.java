package net.locode.platform.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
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

    @Autowired
    private SessionDataManager sessionDataManager;

    @Override
    protected Principal determineUser(ServerHttpRequest request, WebSocketHandler wsHandler,
                                      Map<String, Object> attributes) {
        String userCode = resolveUserCode(request);
        if (StringUtils.isBlank(userCode)) {
            Principal principal = request.getPrincipal();
            userCode = principal != null ? principal.getName() : null;
        }
        if (StringUtils.isBlank(userCode)) {
            return super.determineUser(request, wsHandler, attributes);
        }
        String principalName = userCode;
        return () -> principalName;
    }

    private String resolveUserCode(ServerHttpRequest request) {
        if (request instanceof ServletServerHttpRequest servletRequest) {
            HttpServletRequest httpRequest = servletRequest.getServletRequest();
            HttpSession session = httpRequest.getSession(false);
            if (session != null) {
                Object user = session.getAttribute("userInfo");
                if (user instanceof UserInfo sessionUser
                        && StringUtils.isNotBlank(sessionUser.getUserCode())) {
                    return sessionUser.getUserCode();
                }
            }
        }
        return resolveUserCodeBySessionId(resolveSessionId(request));
    }

    private String resolveSessionId(ServerHttpRequest request) {
        String sessionId = request.getHeaders().getFirst(ConstValueRepo.SESSION_ID_TOKEN);
        if (StringUtils.isBlank(sessionId)) {
            sessionId = request.getHeaders().getFirst("accessToken");
        }
        if (StringUtils.isBlank(sessionId)) {
            String query = request.getURI().getRawQuery();
            if (StringUtils.isNotBlank(query)) {
                for (String item : query.split("&")) {
                    String[] parts = item.split("=", 2);
                    if (parts.length == 2 && "accessToken".equals(parts[0])) {
                        sessionId = URLDecoder.decode(parts[1], StandardCharsets.UTF_8);
                        break;
                    }
                }
            }
        }
        return sessionId;
    }

    private String resolveUserCodeBySessionId(String sessionId) {
        if (StringUtils.isBlank(sessionId)) {
            return null;
        }
        Session session;
        try {
            session = sessionDataManager.getSessionById(sessionId);
        } catch (RuntimeException e) {
            return null;
        }
        if (session == null) {
            return null;
        }
        Object user = session.getAttribute("userInfo");
        if (user instanceof UserInfo userInfo && StringUtils.isNotBlank(userInfo.getUserCode())) {
            return userInfo.getUserCode();
        }
        Object principalName = session.getAttribute(
            FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME);
        return principalName instanceof String userCode && StringUtils.isNotBlank(userCode)
            ? userCode
            : null;
    }
}
