package net.locode.platform.framework.certification;

import net.locode.platform.system.po.UserInfo;

import java.util.Collections;
import java.util.Map;

/**
 * {@link AuthenticationMethod} 校验凭证成功后返回的已认证身份。
 * claims 用于携带认证方式特有的附加信息，不强行塞进 {@link UserInfo}。
 */
public class AuthenticatedPrincipal {

    private final UserInfo userInfo;
    private final Map<String, Object> claims;

    public AuthenticatedPrincipal(UserInfo userInfo) {
        this(userInfo, Collections.emptyMap());
    }

    public AuthenticatedPrincipal(UserInfo userInfo, Map<String, Object> claims) {
        this.userInfo = userInfo;
        this.claims = claims == null ? Collections.emptyMap() : claims;
    }

    public UserInfo getUserInfo() {
        return userInfo;
    }

    public Map<String, Object> getClaims() {
        return claims;
    }
}
