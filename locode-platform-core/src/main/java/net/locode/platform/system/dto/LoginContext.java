package net.locode.platform.system.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import net.locode.platform.system.utils.LoginSessionHelper;

/**
 * 登录收尾时需要的上下文参数，配合 {@link LoginSessionHelper} 使用。
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class LoginContext {

    /** 登录来源，对应 {@link net.locode.platform.system.po.LoginInfo#getLoginSource()} */
    private String loginSource;

    private boolean autoLogin;

    private String topUnit;

    private String applicationId;

    /** 登录方式，取值参考 {@link net.locode.platform.framework.dictionary.ConstValueRepo} 中 USER_LOGIN_TYPE_* 常量 */
    private String methodCode;

    /** 认证强度，1=密码等同强度，数值越大代表凭证强度越高 */
    private int authLevel;
}
