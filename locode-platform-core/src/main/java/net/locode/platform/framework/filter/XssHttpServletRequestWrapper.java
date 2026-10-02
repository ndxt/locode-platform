package net.locode.platform.framework.filter;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import org.springframework.web.util.HtmlUtils;

/**
 * XSS 防护请求包装器
 * <p>
 * 对请求参数和文本请求头中的 HTML 特殊字符进行转义，防止 XSS 攻击。
 * 项目代数映射头保留原始 JSON，由项目门禁解析及校验。
 * 注意：仅处理 request parameters 和 headers，不处理 JSON body
 * （JSON body 由 FastJson 的反序列化机制和业务层校验负责）。
 */
public class XssHttpServletRequestWrapper extends HttpServletRequestWrapper {

    public XssHttpServletRequestWrapper(HttpServletRequest request) {
        super(request);
    }

    @Override
    public String getParameter(String name) {
        String value = super.getParameter(name);
        return xssEncode(value);
    }

    @Override
    public String[] getParameterValues(String name) {
        String[] values = super.getParameterValues(name);
        if (values == null) {
            return null;
        }
        String[] encodedValues = new String[values.length];
        for (int i = 0; i < values.length; i++) {
            encodedValues[i] = xssEncode(values[i]);
        }
        return encodedValues;
    }

    @Override
    public String getHeader(String name) {
        String value = super.getHeader(name);
        // 结构化代数证明由项目门禁严格解析，HTML 转义会破坏原 JSON 字节。
        if (ProjectWriteTargetResolver.GENERATIONS_HEADER.equalsIgnoreCase(name)) {
            return value;
        }
        return xssEncode(value);
    }

    /**
     * HTML 特殊字符转义
     */
    private String xssEncode(String value) {
        if (value == null || value.isEmpty()) {
            return value;
        }
        return HtmlUtils.htmlEscape(value);
    }
}
