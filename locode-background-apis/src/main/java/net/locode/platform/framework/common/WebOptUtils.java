package net.locode.platform.framework.common;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.apache.commons.lang3.StringUtils;
import org.springframework.web.context.ContextLoaderListener;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.i18n.SessionLocaleResolver;

import java.io.IOException;
import java.util.Locale;

/**
 * 系统Web常用工具类可以和spring WebUtils配合使用
 *
 * @author codefan
 * date 2014年10月24日
 */
public abstract class WebOptUtils {
    public static final String LOCAL_LANGUAGE_LABLE = "LOCAL_LANG";
    public static final String CURRENT_USER_CODE_TAG   = "cnt-current-user-code";
    public static final String CURRENT_TOP_UNIT_TAG   = "cnt-current-top-unit";
    public static final String CURRENT_UNIT_CODE_TAG   = "cnt-current-uint-code";
    public static final String CURRENT_STATION_ID_TAG   = "cnt-current-station-id";
    public static final String CORRELATION_ID = "cnt-correlation-id";
    public static final String AUTHORIZATION_TOKEN  = "Authorization";
    public static final String SESSION_ID_TOKEN     = "x-auth-token";

    //不使用http的状态码来标识错误状态
    public static boolean exceptionNotAsHttpError = true;

    public static void setExceptionNotAsHttpError(boolean exceptionNotAsHttpError) {
        WebOptUtils.exceptionNotAsHttpError = exceptionNotAsHttpError;
    }

    public static boolean isAjax(HttpServletRequest request) {
        return StringUtils.equals("XMLHttpRequest", request.getHeader("X-Requested-With"))
            || StringUtils.contains(request.getHeader("content-type"),"application/json")
            || StringUtils.contains(request.getHeader("accept"),"application/json")
            || BooleanBaseOpt.castObjectToBoolean(
                request.getParameter("ajax"), false);
    }


    public static String getRequestAddr(HttpServletRequest request) {
        String sHostIp = request.getHeader("X-Forwarded-For");
        if (StringUtils.isNotBlank(sHostIp) && !"unKnown".equalsIgnoreCase(sHostIp)) {
            //多次反向代理后会有多个ip值，第一个ip才是真实ip
            int index = sHostIp.indexOf(",");
            if (index != -1) {
                return sHostIp.substring(0, index);
            } else {
                return sHostIp;
            }
        }
        sHostIp = request.getHeader("X-Real-Ip");
        if (StringUtils.isNotBlank(sHostIp) && !"unKnown".equalsIgnoreCase(sHostIp)) {
            return sHostIp;
        }
        return request.getRemoteAddr();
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

    public static String getLocalLangParameter(HttpServletRequest request) {
        if(request==null)
            return null;
        String lang = request.getParameter(LOCAL_LANGUAGE_LABLE);
        if(StringUtils.isNotBlank(lang)){
            if("en".equals(lang))
                lang="en_US";
            else if("zh".equals(lang))
                lang="zh_CN";
            return lang;
        }
        return null;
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
        Object obj = request.getParameter(LOCAL_LANGUAGE_LABLE);
        if(obj!=null)
            return String.valueOf(obj);

        Locale local = null;
        Object localeName = request.getSession().getAttribute(SessionLocaleResolver.LOCALE_SESSION_ATTRIBUTE_NAME);
        if (localeName instanceof Locale) {
             local = (Locale) localeName;
        } else if (null != localeName){
            local = new Locale(localeName.toString());
        }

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

    public static void setCurrentLang(HttpSession session ,String localLang){
        if(StringUtils.isBlank(localLang))
            return;

        String [] langs = localLang.split("_");
        if(langs.length<1)
            return;
        if(langs.length>1){
            session.setAttribute(SessionLocaleResolver.LOCALE_SESSION_ATTRIBUTE_NAME,
                    new Locale(langs[0],langs[1]));
        }else{
            session.setAttribute(SessionLocaleResolver.LOCALE_SESSION_ATTRIBUTE_NAME,
                    new Locale(langs[0]));
        }
    }

    public static void setCurrentLang(HttpServletRequest request,String localLang){
        setCurrentLang(request.getSession(),localLang);
    }

    public static <T> T getWebAppContextBean(String beanName, Class<T> clazz ) {
        WebApplicationContext ctx = ContextLoaderListener.getCurrentWebApplicationContext();
        if(ctx == null) {
            return null;
        }
        return ctx.getBean(beanName, clazz);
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

}
