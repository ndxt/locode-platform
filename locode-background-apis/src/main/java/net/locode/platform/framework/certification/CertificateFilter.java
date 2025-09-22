package net.locode.platform.framework.certification;

import net.locode.platform.framework.dicitionary.ConstValueRepo;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface CertificateFilter {

    /**
     *
     * @return 身份要求
     */
    String userType() default ConstValueRepo.USER_TYPE_ANY;
    /**
     *
     * @return 返回提示内容表达式，理论上这个不能为空
     */
    String message() default "";
}
