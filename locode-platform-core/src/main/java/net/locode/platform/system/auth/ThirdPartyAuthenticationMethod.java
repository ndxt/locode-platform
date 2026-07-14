package net.locode.platform.system.auth;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.AuthenticatedPrincipal;
import net.locode.platform.framework.certification.AuthenticationMethod;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dto.ThirdPartyLoginCredential;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.ThirdAuthManager;
import net.locode.platform.system.service.impl.ThirdAuthManagerImpl;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * 第三方 OAuth 账号登录认证方式，包装 {@link ThirdAuthManagerImpl#validateThirdPartyBinding}。
 * 现有的 OAuth 回调接口仍然直接调用 {@link ThirdAuthManagerImpl#thirdPartyLogin}，
 * 本类是为后续统一编排新增认证方式预留的形状，不替换现有调用链路。
 * <p>
 * 未绑定本地用户时返回的 {@link AuthenticatedPrincipal} 的 userInfo 为 null，
 * 与包装前 {@code thirdPartyLogin} 返回 null 的既有语义一致，调用方需要自行判断。
 */
@Component
public class ThirdPartyAuthenticationMethod implements AuthenticationMethod<ThirdPartyLoginCredential> {

    @Autowired
    private ThirdAuthManager thirdAuthManager;

    @Override
    public String methodCode() {
        return ConstValueRepo.USER_LOGIN_TYPE_THIRD_APP;
    }

    @Override
    public int authLevel() {
        return 1;
    }

    @Override
    public AuthenticatedPrincipal authenticate(ThirdPartyLoginCredential credential, HttpServletRequest request) {
        UserInfo userInfo = thirdAuthManager.validateThirdPartyBinding(
                credential.getPlatform(), credential.getThirdUserInfo());
        return new AuthenticatedPrincipal(userInfo);
    }
}
