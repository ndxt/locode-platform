package net.locode.platform.dde.controller;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class DoApiRoleAuthorizationTest {
    private static final String TENANT = "role-test-tenant";
    private static final String APP = "role-test-app";
    private static final String API = "role-test-api";
    private static final String USER = "role-test-user";

    private MockedStatic<SecurityMetadata> security;
    private final DoApiController controller = new DoApiController() {};
    private final MockHttpServletRequest request = new MockHttpServletRequest();
    private final OptApiInfo api = new OptApiInfo();
    private final UserInfo user = new UserInfo();

    @BeforeEach
    void setUp() {
        security = Mockito.mockStatic(SecurityMetadata.class);
        api.setOptApiId(API);
        api.setOptName("Role authorization test");
        api.setApplicationId(APP);
        api.setTopUnit(TENANT);
        user.setUserCode(USER);
    }

    @AfterEach
    void closeStaticMock() {
        security.close();
    }

    private void roles(List<String> required, List<String> assigned) {
        security.when(() -> SecurityMetadata.getApiRoleList(API)).thenReturn(required);
        security.when(() -> SecurityMetadata.getUserRolesByTopUnit(TENANT, USER)).thenReturn(assigned);
    }

    private void authorize(boolean draft, UserInfo principal) {
        if (draft) {
            controller.judgeDraftPower(TENANT, api, principal, request);
        } else {
            controller.judgePower(TENANT, api, principal, request);
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void acceptsExactAssignedRoleWithUnsortedMixedCaseDatabaseRows(boolean draft) {
        var required = new ArrayList<>(List.of("G-ckry", "G-SJRY"));
        var assigned = new ArrayList<>(List.of("G-SJRY", ConstValueRepo.ROLE_CODE_PUBLIC));
        roles(required, assigned);

        assertDoesNotThrow(() -> authorize(draft, user));
        assertEquals(List.of("G-ckry", "G-SJRY"), required);
        assertEquals(List.of("G-SJRY", ConstValueRepo.ROLE_CODE_PUBLIC), assigned);
        security.verify(() -> SecurityMetadata.getUserRolesByTopUnit(TENANT, USER));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void acceptsWhenBothRoleListsAreUnsortedAndContainDuplicates(boolean draft) {
        roles(List.of("G-z", "G-a", "G-a"), List.of("G-y", "G-a", "G-c"));
        assertDoesNotThrow(() -> authorize(draft, user));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void rejectsUnassignedRoleWithoutAddingAliasesOrCaseFolding(boolean draft) {
        for (String assigned : List.of("SJRY", "G-sjry", "G-SJRY ", "G-OTHER")) {
            roles(List.of("G-SJRY", "G-ckry"), List.of(assigned));
            assertThrows(ObjectException.class, () -> authorize(draft, user));
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void usesOnlyTheApiTenantUserRolesRegardlessOfRequestHints(boolean draft) {
        roles(List.of("G-SJRY"), List.of());
        security.when(() -> SecurityMetadata.getUserRolesByTopUnit("other-tenant", USER))
                .thenReturn(List.of("G-SJRY"));
        request.addParameter("topUnit", "other-tenant");
        request.addHeader("X-Top-Unit", "other-tenant");

        assertThrows(ObjectException.class, () -> authorize(draft, user));
        security.verify(() -> SecurityMetadata.getUserRolesByTopUnit(TENANT, USER));
        security.verify(() -> SecurityMetadata.getUserRolesByTopUnit("other-tenant", USER), Mockito.never());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void rejectsMissingTenantRoleList(boolean draft) {
        roles(List.of("G-SJRY"), null);
        assertThrows(ObjectException.class, () -> authorize(draft, user));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void explicitAnonymousPermissionStillAllowsNoUser(boolean draft) {
        roles(List.of(ConstValueRepo.ROLE_CODE_ANONYMOUS, "G-SJRY"), List.of());
        assertDoesNotThrow(() -> authorize(draft, null));
        security.verify(() -> SecurityMetadata.getUserRolesByTopUnit(TENANT, USER), Mockito.never());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void explicitLoggedInPermissionStillRequiresUser(boolean draft) {
        roles(List.of(ConstValueRepo.ROLE_CODE_LOGGED_IN), List.of());
        assertThrows(ObjectException.class, () -> authorize(draft, null));
        assertDoesNotThrow(() -> authorize(draft, user));
        security.verify(() -> SecurityMetadata.getUserRolesByTopUnit(TENANT, USER), Mockito.never());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void roleRestrictedApiStillRejectsNoUser(boolean draft) {
        roles(List.of("G-SJRY"), List.of("G-SJRY"));
        assertThrows(ObjectException.class, () -> authorize(draft, null));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void unconfiguredApiRetainsExactAdminOrDeveloperGate(boolean draft) {
        roles(List.of(), List.of("G-SJRY"));
        security.when(() -> SecurityMetadata.assertAdminOrDeveloper(TENANT, APP, USER))
                .thenThrow(new ObjectException(403, "not authorized"));
        assertThrows(ObjectException.class, () -> authorize(draft, user));
        security.verify(() -> SecurityMetadata.assertAdminOrDeveloper(TENANT, APP, USER));
        security.verify(() -> SecurityMetadata.getUserRolesByTopUnit(TENANT, USER), Mockito.never());
    }
}
