package net.locode.platform.system.service.impl;

import net.locode.platform.framework.certification.AuthenticatedPrincipal;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.auth.LdapAuthenticationMethod;
import net.locode.platform.system.auth.PasswordAuthenticationMethod;
import net.locode.platform.system.auth.ThirdPartyAuthenticationMethod;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.dto.ThirdPartyLoginCredential;
import net.locode.platform.system.dto.ThirdUserInfoDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.LdapUserManager;
import net.locode.platform.system.service.ThirdAuthManager;
import net.locode.platform.system.service.UserAuthManager;
import org.apache.commons.lang3.tuple.Pair;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;

/**
 * 验证三个 AuthenticationMethod 包装类：methodCode/authLevel 与包装前硬编码值一致，
 * authenticate 正确委托给对应 Manager 的校验方法（不重复实现校验逻辑，也不额外写 Session）。
 * 这里不用 Mockito（当前构建环境下 inline mock maker 无法自附加，与本次改动无关），
 * 改用子类覆写校验方法的方式验证委托关系。
 */
class AuthenticationMethodWrappersTest {

    @Test
    void passwordAuthenticationMethod_reportsPwdCodeAndLevelOne_andDelegatesToUserAuthManager() {
        UserInfo expected = new UserInfo();
        expected.setUserCode("U0001");

        UserAuthManager delegate = new UserAuthManagerImpl() {
            @Override
            public UserInfo validatePasswordCredential(LoginDto loginUser) {
                assertSame(loginUserDto, loginUser);
                return expected;
            }
        };

        PasswordAuthenticationMethod method = new PasswordAuthenticationMethod();
        ReflectionTestUtils.setField(method, "userAuthManager", delegate);

        assertEquals(ConstValueRepo.USER_LOGIN_TYPE_PWD, method.methodCode());
        assertEquals(1, method.authLevel());

        AuthenticatedPrincipal principal = method.authenticate(loginUserDto, null);
        assertSame(expected, principal.getUserInfo());
    }

    private static final LoginDto loginUserDto = new LoginDto();

    @Test
    void ldapAuthenticationMethod_reportsEnterpriseCodeAndLevelOne_andDelegatesToLdapUserManager() {
        UserInfo expected = new UserInfo();
        expected.setUserCode("U0002");
        LoginDto credential = new LoginDto();

        LdapUserManager delegate = new LdapUserManagerImpl() {
            @Override
            public Pair<UserInfo, String> validateLdapCredential(LoginDto loginInfo) {
                assertSame(credential, loginInfo);
                return Pair.of(expected, "tenantA");
            }
        };

        LdapAuthenticationMethod method = new LdapAuthenticationMethod();
        ReflectionTestUtils.setField(method, "ldapUserManager", delegate);

        assertEquals(ConstValueRepo.USER_LOGIN_TYPE_ENTERPRISE, method.methodCode());
        assertEquals(1, method.authLevel());

        AuthenticatedPrincipal principal = method.authenticate(credential, null);
        assertSame(expected, principal.getUserInfo());
        assertEquals("tenantA", principal.getClaims().get("topUnit"));
    }

    @Test
    void thirdPartyAuthenticationMethod_reportsThirdAppCodeAndLevelOne_andDelegatesToThirdAuthManager() {
        UserInfo expected = new UserInfo();
        expected.setUserCode("U0003");
        ThirdUserInfoDto thirdUser = new ThirdUserInfoDto();
        thirdUser.setOpenId("openid-1");

        ThirdAuthManager delegate = new ThirdAuthManagerImpl() {
            @Override
            public UserInfo validateThirdPartyBinding(String platform, ThirdUserInfoDto thirdUserInfoDto) {
                assertEquals("WX", platform);
                assertSame(thirdUser, thirdUserInfoDto);
                return expected;
            }
        };

        ThirdPartyAuthenticationMethod method = new ThirdPartyAuthenticationMethod();
        ReflectionTestUtils.setField(method, "thirdAuthManager", delegate);

        assertEquals(ConstValueRepo.USER_LOGIN_TYPE_THIRD_APP, method.methodCode());
        assertEquals(1, method.authLevel());

        AuthenticatedPrincipal principal = method.authenticate(
                new ThirdPartyLoginCredential("WX", thirdUser), null);
        assertSame(expected, principal.getUserInfo());
    }
}
