package net.locode.platform.framework.filter.idempotent;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 跳过幂等检查注解
 * 标记此注解的方法将不进行重复提交检查
 * 适用于批量导入、文件上传等特殊场景
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface SkipIdempotent {
}
