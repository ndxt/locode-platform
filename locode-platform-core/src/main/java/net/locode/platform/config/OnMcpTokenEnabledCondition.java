package net.locode.platform.config;

import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * Locode MCP PAT 相关 Bean 的注册条件。
 */
public class OnMcpTokenEnabledCondition implements Condition {

    @Override
    public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
        if (context == null || context.getEnvironment() == null) {
            return false;
        }
        return context.getEnvironment().getProperty(
                AuthProperties.PREFIX + ".mcp-token.enabled", Boolean.class, Boolean.FALSE);
    }
}
