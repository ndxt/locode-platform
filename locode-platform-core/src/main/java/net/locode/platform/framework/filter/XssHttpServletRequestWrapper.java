package net.locode.platform.framework.filter;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import org.springframework.web.util.HtmlUtils;

/**
 * XSS 防护请求包装器
 * <p>
 * 对请求参数和请求头中的 HTML 特殊字符进行转义，防止 XSS 攻击。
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
