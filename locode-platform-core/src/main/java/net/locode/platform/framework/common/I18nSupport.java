package net.locode.platform.framework.common;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.stereotype.Component;

import java.util.Locale;

/**
 * 国际化支持工具类
 * 用于在 Service 层获取国际化消息
 * @author codefan
 */
@Component
public class I18nSupport {

    private static MessageSource messageSource;

    @Autowired
    public void setMessageSource(MessageSource messageSource) {
        I18nSupport.messageSource = messageSource;
    }

    /**
     * 获取国际化消息
     * @param code 消息码
     * @param args 参数
     * @return 国际化消息
     */
    public static String getMessage(String code, Object... args) {
        return getMessage(code, LocaleContextHolder.getLocale(), args);
    }

    /**
     * 获取国际化消息
     * @param code 消息码
     * @param locale 语言环境
     * @param args 参数
     * @return 国际化消息
     */
    public static String getMessage(String code, Locale locale, Object... args) {
        if (messageSource == null) {
            return code;
        }
        String defaultMsg = args == null || args.length == 0 ? code : code + " " + java.util.Arrays.toString(args);
        return messageSource.getMessage(code, args, defaultMsg, locale);
    }
}
