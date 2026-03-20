package net.locode.platform.framework.common;

import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.web.servlet.i18n.SessionLocaleResolver;

import java.io.IOException;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;


/**
 * 系统Web常用工具类可以和spring WebUtils配合使用
 *
 * @author codefan
 * date 2014年10月24日
 */
public final class WebOptUtils {

    private WebOptUtils() {
        throw new IllegalAccessError("Utility class");
    }

    //不使用http的状态码来标识错误状态
    public static boolean exceptionNotAsHttpError = true;

    public static void setExceptionNotAsHttpError(boolean exceptionNotAsHttpError) {
        WebOptUtils.exceptionNotAsHttpError = exceptionNotAsHttpError;
    }

    public static boolean isMobileDevice(HttpServletRequest request) {
        String userAgent = request.getHeader("User-Agent");
        if (userAgent == null) {
            return false;
        }
        userAgent = userAgent.toLowerCase();
        return userAgent.contains("mobile") || userAgent.contains("android")
                || userAgent.contains("iphone") || userAgent.contains("ipad")
                || userAgent.contains("ipod") || userAgent.contains("windows phone");
    }

    /**
     * 获取客户端真实IP地址（考虑代理情况）
     */
    public static String getRequestAddr(HttpServletRequest request) {
        String ip = request.getHeader("X-Forwarded-For");
        if (ip == null || ip.isEmpty() || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getHeader("X-Real-IP");
        }
        if (ip == null || ip.isEmpty() || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getHeader("Proxy-Client-IP");
        }
        if (ip == null || ip.isEmpty() || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getHeader("WL-Proxy-Client-IP");
        }
        if (ip == null || ip.isEmpty() || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getHeader("HTTP_CLIENT_IP");
        }
        if (ip == null || ip.isEmpty() || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getHeader("HTTP_X_FORWARDED_FOR");
        }
        if (ip == null || ip.isEmpty() || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getRemoteAddr();
        }
        // 多个代理时，第一个IP为真实IP
        if (ip != null && ip.contains(",")) {
            ip = ip.split(",")[0].trim();
        }
        return ip;
    }


    public static boolean isFromMobile(HttpServletRequest request) {
        String agent = request.getHeader("User-Agent");
        if(agent ==null)
            return false;
        agent = agent.toLowerCase();
        return StringUtils.containsAny(agent,
            "android", "iphone", "ipad", "windows phone",
            "mqqbrowser", "opera mini", "mobi");
    }

    private static Locale fetchLocaleFromRequest(HttpServletRequest request) {
        Locale local = request.getLocale();
        if(local == null) {
            Object localeName = request.getSession().getAttribute(SessionLocaleResolver.LOCALE_SESSION_ATTRIBUTE_NAME);
            if (localeName instanceof Locale) {
                local = (Locale) localeName;
            } else if (null != localeName) {
                local = new Locale(localeName.toString());
            }
        }
        return local;
    }
    /**
     * 获取请求端希望的语言，策略是
     *     1，首先看请求中有没有通过 LOCAL_LANGUAGE_LABLE="LOCAL_LANG" 参数指定语言
     *  2，看spring有没有在session中保存语言类别
     *  3，看请求的head中有没有浏览器指定的语言
     *  4，默认返回zh_CN
     *
     * @param request 请求request
     * @return 范围语言类型
     */
    public static String getCurrentLang(HttpServletRequest request) {
        if(request==null)
            return "zh_CN";
        Locale local = fetchLocaleFromRequest(request);
        if(local!=null){
            return local.getLanguage() +"_"+local.getCountry();
        }
        /**
         * Accept-Language: zh-cn
         */
        String localLang = request.getHeader("Accept-Language");
        if(StringUtils.isNotBlank(localLang)){
            String [] langs = localLang.split("-");
            if(langs.length>1)
                return StringUtils.lowerCase(langs[0])
                        +"_"+StringUtils.upperCase(langs[1]);
        }
        return "zh_CN";
    }

    public static Locale getCurrentLocale(HttpServletRequest request) {
        if(request==null)
            return Locale.SIMPLIFIED_CHINESE; // createConstant("zh", "CN")
        Locale local = fetchLocaleFromRequest(request);
        if(local!=null){
            return local;
        }
        String localLang = request.getHeader("Accept-Language");
        if(StringUtils.isNotBlank(localLang)){
            if(localLang.length()>4)
                return new Locale(localLang.substring(0, 2), localLang.substring(3, 5));
        }
        return Locale.SIMPLIFIED_CHINESE;
    }

    public static String getRequestBody(HttpServletRequest request) {
        try {
            return FileIOOpt.readStringFromInputStream(request.getInputStream());
        } catch (IOException e) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, e);
        }
    }

    public static String getRequestFirstOneParameter(HttpServletRequest request, String... params) {
        for (String p : params) {
            String value = request.getParameter(p);
            if (StringUtils.isNotBlank(value)) {
                return value;
            }
        }
        return null;
    }

    public static String getRequestFirstOneHeader(HttpServletRequest request, String... params) {
        for (String p : params) {
            String value = request.getHeader(p);
            if (StringUtils.isNotBlank(value)) {
                return value;
            }
        }
        return null;
    }

    public static Map<String, String> fetchRequestCookies(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if(cookies == null || cookies.length == 0)
            return null;
        Map<String, String> cookiesMap = new HashMap<>();
        for (Cookie cookie : cookies) {
            cookiesMap.put(cookie.getName(), cookie.getValue());
        }
        return cookiesMap;
    }

    public static Map<String, String> fetchRequestHeaders(HttpServletRequest request) {
        Enumeration<String> names = request.getHeaderNames();
        if(names == null)
            return null;
        Map<String, String> headersMap = new HashMap<>();
        while(names.hasMoreElements()) {
            String name = names.nextElement();
            //cookie
            if(!"Cookie".equalsIgnoreCase(name)) {
                headersMap.put(name, request.getHeader(name));
            }
        }
        if(request.getSession()!=null) {
            if(StringUtils.isBlank(headersMap.get(ConstValueRepo.SESSION_ID_TOKEN)))
                headersMap.put(ConstValueRepo.SESSION_ID_TOKEN, request.getSession().getId());
        }
        return headersMap;
    }
}
