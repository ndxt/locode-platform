package net.locode.platform.framework.certification;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;

/**
 * MCP PAT 请求作用域上下文，不创建或修改 HttpSession。
 */
public abstract class McpAccessTokenAuthenticationContext {

    private static final String ATTRIBUTE_NAME =
            McpAccessTokenAuthenticationContext.class.getName() + ".principal";

    public static void setPrincipal(HttpServletRequest request, McpAccessTokenPrincipal principal) {
        if (request != null) {
            request.setAttribute(ATTRIBUTE_NAME, principal);
        }
    }

    public static McpAccessTokenPrincipal getPrincipal(HttpServletRequest request) {
        if (request == null) {
            return null;
        }
        Object value = request.getAttribute(ATTRIBUTE_NAME);
        return value instanceof McpAccessTokenPrincipal principal ? principal : null;
    }

    private McpAccessTokenAuthenticationContext() {
        throw new IllegalStateException("工具类不能实例化");
    }
}
