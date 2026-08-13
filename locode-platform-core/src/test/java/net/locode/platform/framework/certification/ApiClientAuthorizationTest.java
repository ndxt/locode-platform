package net.locode.platform.framework.certification;

import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dto.ApiClientPrincipal;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;

class ApiClientAuthorizationTest {

    @Test
    void allowMatchingTenantApplicationAndRole() {
        ApiClientPrincipal principal = JwtTokenServiceTest.principal();

        Assertions.assertTrue(ApiClientAuthorization.isAllowed(
                principal, "tenant-1", "app-1", List.of("ROLE_API")));
    }

    @Test
    void rejectCrossTenantOrApplication() {
        ApiClientPrincipal principal = JwtTokenServiceTest.principal();

        Assertions.assertFalse(ApiClientAuthorization.isAllowed(
                principal, "tenant-2", "app-1", List.of("ROLE_API")));
        Assertions.assertFalse(ApiClientAuthorization.isAllowed(
                principal, "tenant-1", "app-2", List.of("ROLE_API")));
    }

    @Test
    void rejectMissingOrDifferentRole() {
        ApiClientPrincipal principal = JwtTokenServiceTest.principal();

        Assertions.assertFalse(ApiClientAuthorization.isAllowed(
                principal, "tenant-1", "app-1", List.of()));
        Assertions.assertFalse(ApiClientAuthorization.isAllowed(
                principal, "tenant-1", "app-1", List.of("ROLE_OTHER")));
        // M2M 不走"匿名/登录"宽松放行，API 必须显式配置与绑定角色匹配的角色
        Assertions.assertFalse(ApiClientAuthorization.isAllowed(
                principal, "tenant-1", "app-1", List.of(ConstValueRepo.ROLE_CODE_LOGGED_IN)));
    }
}
