package net.locode.platform.framework.filter.idempotent;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 幂等性注解，用于自定义幂等检查配置
 * 默认情况下所有 POST/PUT/DELETE 请求自动启用 5 秒幂等检查
 * 使用此注解可自定义过期时间和错误消息
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Idempotent {

    /**
     * 锁过期时间（秒），默认 5 秒
     */
    int expireSeconds() default 5;

    /**
     * 自定义错误消息，为空时使用默认消息
     */
    String message() default "";
}
