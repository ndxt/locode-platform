package net.locode.platform.framework.certification;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.aspectj.lang.JoinPoint;
import org.aspectj.lang.reflect.MethodSignature;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

class WorkgroupRoleAuthorizationTest {
    @CertificateFilter(topUnit = "topUnit", projectId = "applicationId", groupRole = ConstValueRepo.GROUP_ROLE_MEMBER)
    public void memberEndpoint(String topUnit, String applicationId) {}

    @CertificateFilter(topUnit = "topUnit", projectId = "applicationId", groupRole = ConstValueRepo.GROUP_ROLE_MANAGER)
    public void managerEndpoint(String topUnit, String applicationId) {}

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"manager", "member", "developer", "projectMember", "unknown", "tenantAdmin"})
    void developmentAndCertificateChecksAcceptOnlyCurrentGroupRoles(String role) throws Exception {
        boolean member = "manager".equals(role) || "member".equals(role);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class, Mockito.CALLS_REAL_METHODS)) {
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "actor", "app")).thenReturn(role);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "actor", "tenant")).thenReturn(null);
            Assertions.assertEquals(member, SecurityMetadata.isApplicationDeveloper("tenant", "app", "actor"));
            if (member) {
                Assertions.assertDoesNotThrow(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "actor"));
            } else {
                Assertions.assertThrows(ObjectException.class,
                        () -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "actor"));
            }
            verifyCertificate("memberEndpoint", member);
            verifyCertificate("managerEndpoint", "manager".equals(role));
            security.verify(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "actor", "app"), Mockito.atLeastOnce());
        }
    }

    @Test
    void tenantAdministrationKeepsServiceAccessWithoutBecomingAProjectGroupRole() throws Exception {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class, Mockito.CALLS_REAL_METHODS)) {
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "actor", "app")).thenReturn(null);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant", "actor", "tenant")).thenReturn("tenantAdmin");
            Assertions.assertDoesNotThrow(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "actor"));
            verifyCertificate("memberEndpoint", false);
        }
    }

    private void verifyCertificate(String methodName, boolean allowed) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        UserInfo actor = new UserInfo();
        actor.setUserCode("actor");
        JoinPoint invocation = Mockito.mock(JoinPoint.class);
        MethodSignature signature = Mockito.mock(MethodSignature.class);
        Mockito.when(invocation.getSignature()).thenReturn(signature);
        Mockito.when(signature.getParameterNames()).thenReturn(new String[]{"topUnit", "applicationId"});
        Mockito.when(invocation.getArgs()).thenReturn(new Object[]{"tenant", "app"});
        CertificateFilter filter = getClass().getMethod(methodName, String.class, String.class)
                .getAnnotation(CertificateFilter.class);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.getSessionUser(request)).thenReturn(actor);
            CertificateFilterAspect aspect = new CertificateFilterAspect();
            if (allowed) {
                Assertions.assertDoesNotThrow(() -> aspect.doBefore(invocation, filter));
            } else {
                Assertions.assertThrows(ObjectException.class, () -> aspect.doBefore(invocation, filter));
            }
        } finally {
            RequestContextHolder.resetRequestAttributes();
        }
    }
}
