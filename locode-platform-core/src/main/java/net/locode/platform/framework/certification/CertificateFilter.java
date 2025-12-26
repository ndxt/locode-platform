package net.locode.platform.framework.certification;

import net.locode.platform.framework.dictionary.ConstValueRepo;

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
    String groupRole() default ConstValueRepo.GROUP_ROLE_LOGGED_IN_USER;

    /**
     * 顶级机构，租户ID，system 或者 应用表达式， 从接口的参数列表中获取
     * @return 顶级机构，租户ID，
     */
    String topUnit() default ConstValueRepo.ANY_TENANT_TOP_UNIT;

    /**
     * 项目ID 引用表达式： 从接口的参数列表中获取 projectId | applicationId
     * @return 项目ID
     */
    String projectId() default "";

    /**
     * @return 返回提示内容表达式，理论上这个不能为空
     */
    String message() default "";
}
