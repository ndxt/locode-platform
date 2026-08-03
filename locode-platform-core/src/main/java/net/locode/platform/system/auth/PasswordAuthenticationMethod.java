package net.locode.platform.system.auth;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.AuthenticatedPrincipal;
import net.locode.platform.framework.certification.AuthenticationMethod;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserAuthManager;
import net.locode.platform.system.service.impl.UserAuthManagerImpl;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * 用户名/手机号/邮箱 + 密码认证方式，包装 {@link UserAuthManagerImpl#validatePasswordCredential}。
 * 现有的 {@code /sys/auth/login} 接口仍然直接调用 {@link UserAuthManagerImpl#userLogin}，
 * 本类是为后续统一编排新增认证方式预留的形状，不替换现有调用链路。
 */
@Component
public class PasswordAuthenticationMethod implements AuthenticationMethod<LoginDto> {

    @Autowired
    private UserAuthManager userAuthManager;

    @Override
    public String methodCode() {
        return ConstValueRepo.USER_LOGIN_TYPE_PWD;
    }

    @Override
    public int authLevel() {
        // 密码校验通过时的基础强度；userLogin 中命中设备绑定会额外提升到 2，
        // 属于登录收尾阶段的判断，不改变这里对外声明的基础认证强度。
        return 1;
    }

    @Override
    public AuthenticatedPrincipal authenticate(LoginDto credential, HttpServletRequest request) {
        UserInfo userInfo = userAuthManager.validatePasswordCredential(credential);
        return new AuthenticatedPrincipal(userInfo);
    }
}
