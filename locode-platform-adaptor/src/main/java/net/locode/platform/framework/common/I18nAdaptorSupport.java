package net.locode.platform.framework.common;

import java.text.MessageFormat;
import java.util.Locale;
import java.util.MissingResourceException;
import java.util.ResourceBundle;

/**
 * 适配器层国际化支持工具类
 * 使用 Java 原生 ResourceBundle，不依赖 Spring
 * @author codefan
 */
public class I18nAdaptorSupport {

    private static final String BUNDLE_NAME = "i18n.adaptor";

    public static String getMessage(String code, Object... args) {
        return getMessage(code, Locale.getDefault(), args);
    }

    public static String getMessage(String code, Locale locale, Object... args) {
        try {
            ResourceBundle bundle = ResourceBundle.getBundle(BUNDLE_NAME, locale);
            String pattern = bundle.getString(code);
            if (args == null || args.length == 0) {
                return pattern;
            }
            return MessageFormat.format(pattern, args);
        } catch (MissingResourceException e) {
            return code;
        }
    }
}
