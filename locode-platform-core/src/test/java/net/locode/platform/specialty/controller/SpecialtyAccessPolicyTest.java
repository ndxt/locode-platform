package net.locode.platform.specialty.controller;

import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.service.SpecialtyAccessPolicy;
import net.locode.platform.system.dto.ApiClientPrincipal;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.List;
import java.util.Map;

class SpecialtyAccessPolicyTest {
    private static final String SYSTEM = ConstValueRepo.SYSTEM_TENANT_TOP_UNIT;
    private static final String USER = "alice";

    @ParameterizedTest
    @ValueSource(strings = {ConstValueRepo.GROUP_ROLE_TENANT_OWNER, ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
            ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN})
    void systemTenantResourceAdministratorsCanEditAndPublish(String role) {
        SpecialtyAccessPolicy policy = new SpecialtyAccessPolicy();
        MockHttpServletRequest request = authenticatedRequest();
        try (MockedStatic<SecurityMetadata> security = systemResourceAdminLookup()) {
            security.when(() -> SecurityMetadata.getUserGroupRoleCode(SYSTEM, USER, SYSTEM)).thenReturn(role);
            Assertions.assertEquals(new SpecialtyActor(USER, List.of("editor", "publisher"), "web"),
                    policy.resolve(request));
        }
    }

    @Test
    void untrustedHeadersAndOtherTenantRolesCannotGrantMaintenance() {
        SpecialtyAccessPolicy policy = new SpecialtyAccessPolicy();
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-Specialty-Channel", "web");
        request.addHeader("X-User-Code", USER);
        request.addHeader("topUnit", "business");
        try (MockedStatic<SecurityMetadata> security = systemResourceAdminLookup()) {
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("business", USER, "business"))
                    .thenReturn(ConstValueRepo.GROUP_ROLE_TENANT_OWNER);
            Assertions.assertEquals(new SpecialtyActor(null, List.of(), "anonymous"), policy.resolve(request));

            SessionDataUtils.setSessionUser(request, user());
            Assertions.assertEquals(new SpecialtyActor(USER, List.of(), "web"), policy.resolve(request));
            security.verify(() -> SecurityMetadata.getUserGroupRoleCode(SYSTEM, USER, SYSTEM));
        }
    }

    @Test
    void apiClientCannotInheritMaintenanceFromAnAdministrativeUser() {
        SpecialtyAccessPolicy policy = new SpecialtyAccessPolicy();
        MockHttpServletRequest request = authenticatedRequest();
        ApiClientAuthenticationContext.setPrincipal(request, new ApiClientPrincipal());
        try (MockedStatic<SecurityMetadata> security = systemResourceAdminLookup()) {
            security.when(() -> SecurityMetadata.getUserGroupRoleCode(SYSTEM, USER, SYSTEM))
                    .thenReturn(ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN);
            Assertions.assertEquals(new SpecialtyActor(null, List.of(), "anonymous"), policy.resolve(request));
            security.verifyNoInteractions();
        }
    }

    @Test
    void patRequiresSpecificDelegationAndCurrentSystemTenantRole() {
        SpecialtyAccessPolicy policy = new SpecialtyAccessPolicy();
        policy.setTokens(Map.of("delegated-token-id", List.of("editor", "reviewer", "publisher")));
        MockHttpServletRequest request = authenticatedRequest();
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
        principal.setUserInfo(user());
        principal.setTokenId("normal-project-token-id");
        principal.setScopes(McpAccessTokenManager.MCP_SCOPE);
        McpAccessTokenAuthenticationContext.setPrincipal(request, principal);
        try (MockedStatic<SecurityMetadata> security = systemResourceAdminLookup()) {
            security.when(() -> SecurityMetadata.getUserGroupRoleCode(SYSTEM, USER, SYSTEM))
                    .thenReturn(ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN);
            Assertions.assertEquals(new SpecialtyActor(USER, List.of(), "mcp"), policy.resolve(request));

            principal.setTokenId("delegated-token-id");
            Assertions.assertEquals(new SpecialtyActor(USER, List.of("editor", "publisher"), "mcp"),
                    policy.resolve(request));

            security.when(() -> SecurityMetadata.getUserGroupRoleCode(SYSTEM, USER, SYSTEM))
                    .thenReturn(ConstValueRepo.GROUP_ROLE_TENANT_MEMBER);
            Assertions.assertEquals(new SpecialtyActor(USER, List.of(), "mcp"), policy.resolve(request));
        }
    }

    @Test
    void dedicatedSpecialtyScopeGrantsMaintenanceWithoutManualTokenMapping() {
        SpecialtyAccessPolicy policy = new SpecialtyAccessPolicy();
        MockHttpServletRequest request = authenticatedRequest();
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
        principal.setUserInfo(user());
        principal.setTokenId("specialty-token-id");
        principal.setScopes(McpAccessTokenManager.SPECIALTY_SCOPE);
        McpAccessTokenAuthenticationContext.setPrincipal(request, principal);
        try (MockedStatic<SecurityMetadata> security = systemResourceAdminLookup()) {
            security.when(() -> SecurityMetadata.getUserGroupRoleCode(SYSTEM, USER, SYSTEM))
                    .thenReturn(ConstValueRepo.GROUP_ROLE_TENANT_ADMIN);
            Assertions.assertEquals(new SpecialtyActor(USER, List.of("editor", "publisher"), "mcp"),
                    policy.resolve(request));
            security.when(() -> SecurityMetadata.getUserGroupRoleCode(SYSTEM, USER, SYSTEM))
                    .thenReturn(ConstValueRepo.GROUP_ROLE_TENANT_MEMBER);
            Assertions.assertEquals(new SpecialtyActor(USER, List.of(), "mcp"), policy.resolve(request));
        }
    }

    private static MockedStatic<SecurityMetadata> systemResourceAdminLookup() {
        MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class);
        security.when(() -> SecurityMetadata.isResourceAdmin(SYSTEM, USER)).thenCallRealMethod();
        return security;
    }

    private static MockHttpServletRequest authenticatedRequest() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        SessionDataUtils.setSessionUser(request, user());
        return request;
    }

    private static UserInfo user() {
        UserInfo user = new UserInfo();
        user.setUserCode(USER);
        return user;
    }
}
