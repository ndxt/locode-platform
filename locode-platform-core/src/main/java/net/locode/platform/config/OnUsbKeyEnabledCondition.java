package net.locode.platform.config;

import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * USBKey 认证相关 Bean（UsbKeyManager / UsbKeyAuthenticationMethod / UsbKeyController）
 * 的注册条件：仅当 {@code auth.usb-key.enabled=true} 时注册。
 */
public class OnUsbKeyEnabledCondition implements Condition {

    @Override
    public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
        if (context.getEnvironment() == null) {
            return false;
        }
        return context.getEnvironment().getProperty(
                AuthProperties.PREFIX + ".usb-key.enabled", Boolean.class, Boolean.FALSE);
    }
}
