package net.locode.platform.config;

import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * M2M 认证相关 Bean 的注册条件。
 */
public class OnM2mEnabledCondition implements Condition {

    @Override
    public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
        if (context == null || context.getEnvironment() == null) {
            return false;
        }
        return context.getEnvironment().getProperty(
                AuthProperties.PREFIX + ".m2m.enabled", Boolean.class, Boolean.FALSE);
    }
}
