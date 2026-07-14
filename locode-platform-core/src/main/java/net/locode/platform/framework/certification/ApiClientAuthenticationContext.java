package net.locode.platform.framework.certification;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.system.dto.ApiClientPrincipal;

/**
 * API Client 请求作用域上下文，不写入 HttpSession。
 */
public abstract class ApiClientAuthenticationContext {

    private static final String ATTRIBUTE_NAME =
            ApiClientAuthenticationContext.class.getName() + ".principal";

    public static void setPrincipal(HttpServletRequest request, ApiClientPrincipal principal) {
        if (request != null) {
            request.setAttribute(ATTRIBUTE_NAME, principal);
        }
    }

    public static ApiClientPrincipal getPrincipal(HttpServletRequest request) {
        if (request == null) {
            return null;
        }
        Object value = request.getAttribute(ATTRIBUTE_NAME);
        return value instanceof ApiClientPrincipal principal ? principal : null;
    }

    private ApiClientAuthenticationContext() {
        throw new IllegalStateException("工具类不能实例化");
    }
}
