package net.locode.platform.system.auth;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.AuthenticatedPrincipal;
import net.locode.platform.framework.certification.AuthenticationMethod;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.EnterpriseUserManager;
import net.locode.platform.system.service.impl.EnterpriseUserManagerImpl;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.Map;

/**
 * 企业 LDAP 认证方式，包装 {@link EnterpriseUserManagerImpl#validateLdapCredential}。
 * 现有的 {@code /sys/ldap/login} 接口仍然直接调用 {@link EnterpriseUserManagerImpl#enterpriseLogin}，
 * 本类是为后续统一编排新增认证方式预留的形状，不替换现有调用链路。
 */
@Component
public class LdapAuthenticationMethod implements AuthenticationMethod<LoginDto> {

    private static final String CLAIM_TOP_UNIT = "topUnit";

    @Autowired
    private EnterpriseUserManager enterpriseUserManager;

    @Override
    public String methodCode() {
        return ConstValueRepo.USER_LOGIN_TYPE_ENTERPRISE;
    }

    @Override
    public int authLevel() {
        return 1;
    }

    @Override
    public AuthenticatedPrincipal authenticate(LoginDto credential, HttpServletRequest request) {
        Pair<UserInfo, String> validated = enterpriseUserManager.validateLdapCredential(credential);
        return new AuthenticatedPrincipal(validated.getLeft(), Map.of(CLAIM_TOP_UNIT, validated.getRight()));
    }
}
