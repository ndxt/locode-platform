package net.locode.platform.agent.service;

import org.springframework.context.ApplicationContext;

/**
 * @author zhf
 */
public final class ContextUtils {
    private static ApplicationContext context;

    private ContextUtils() {
    }

    public static void setApplicationContext(ApplicationContext applicationContext) {
        context = applicationContext;
    }

    /*public static Object getBeanByName(String beanName) {
        return context.getBean(beanName);
    }*/

    static <T> T getBean(Class<T> clazz) {
        return context.getBean(clazz);
    }
}
