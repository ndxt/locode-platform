package net.locode.platform.config;

import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * USBKey 认证相关 Bean（UsbKeyManager / UsbKeyAuthenticationMethod / UsbKeyController）
 * 的注册条件：仅当 {@code framework.auth.usbkey.enabled=true} 时注册。
 * <p>
 * locode-platform-core 不依赖 spring-boot-autoconfigure，无法直接用 @ConditionalOnProperty，
 * 故用 spring-context 的 {@link Condition} 等价实现，语义一致且零新增依赖。
 */
public class OnUsbKeyEnabledCondition implements Condition {

    @Override
    public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
        if (context.getEnvironment() == null) {
            return false;
        }
        return context.getEnvironment().getProperty(
                UsbKeyProperties.PREFIX + ".enabled", Boolean.class, Boolean.FALSE);
    }
}
