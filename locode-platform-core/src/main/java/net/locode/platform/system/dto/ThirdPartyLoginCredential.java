package net.locode.platform.system.dto;

import net.locode.platform.system.auth.ThirdPartyAuthenticationMethod;

/**
 * {@link ThirdPartyAuthenticationMethod} 的凭证：已经通过 OAuth 回调换出的第三方用户信息，
 * 而不是原始的 code/state——第三方登录的"凭证校验"发生在 OAuth 回调阶段
 * （{@code ThirdAuthManagerImpl#handleCallback}），这里只是"凭证已知后，绑定关系是否存在"的判断。
 */
public class ThirdPartyLoginCredential {

    private final String platform;
    private final ThirdUserInfoDto thirdUserInfo;

    public ThirdPartyLoginCredential(String platform, ThirdUserInfoDto thirdUserInfo) {
        this.platform = platform;
        this.thirdUserInfo = thirdUserInfo;
    }

    public String getPlatform() {
        return platform;
    }

    public ThirdUserInfoDto getThirdUserInfo() {
        return thirdUserInfo;
    }
}
