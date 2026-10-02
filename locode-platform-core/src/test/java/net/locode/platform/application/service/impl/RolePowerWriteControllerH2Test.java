package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.controller.RolePowerController;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.dto.RoleApiPowerSyncRequest;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.service.RolePowerManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.Map;

class RolePowerWriteControllerH2Test {
    @Test
    void tenantRoleProtectsRealTenantProjectsButCountsOnlyNativePermissionsAndTypedFlowReferences() {
        Fixture fixture = new Fixture();
        fixture.environment.jdbc.update("insert into F_ROLE_POWER values ('tenant-role','module','M',null)");
        fixture.environment.jdbc.update("insert into F_FLOW_DEFINE values ('flow',0,'other','{\"nodeList\":[{\"roleType\":\"RO\",\"roleCode\":\"tenant-role\"}]}')");
        fixture.environment.jdbc.update("insert into F_FLOW_DEFINE values ('formal',1,'other','{\"nodeList\":[{\"roleType\":\"SF\",\"roleCode\":\"tenant-role\"}]}')");
        var target = fixture.resolver.roleTarget("tenant-role");
        Assertions.assertEquals(java.util.Set.of("app", "other", "unused"), target.protectedApplications());
        Assertions.assertEquals(java.util.Set.of("app", "other"), target.affectedApplications());
        MockHttpServletRequest request = sharedRequest("{\"app\":\"7\",\"other\":\"9\",\"unused\":\"13\"}");
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant", "author")).thenReturn(true);
            fixture.controller.updateRole(fixture.patch("Changed"), request);
        }
        fixture.environment.assertCounters(4, 7);
        Assertions.assertEquals(12L, fixture.environment.applications.getObjectById("other").getProjectRevision());
        Assertions.assertEquals(17L, fixture.environment.applications.getObjectById("unused").getProjectRevision());
        Assertions.assertEquals("Changed", fixture.roles.getObjectById("tenant-role").getRoleName());
    }

    @Test
    void tenantRoleCountsOnlyTypedOntologyPoliciesInNativeDraftsAndPublishedDefinitions() {
        Fixture fixture = new Fixture();
        fixture.environment.jdbc.update("insert into F_APPLICATION_DOCUMENT (DOC_ID,APPLICATION_ID,DOC_TYPE,DOC_CONTENT) values ('draft','app','ontology','{\"policies\":[{\"roles\":[\"tenant-role\"]}]}')");
        fixture.environment.jdbc.update("insert into F_APPLICATION_DOCUMENT (DOC_ID,APPLICATION_ID,DOC_TYPE,DOC_CONTENT) values ('prose','unused','ontology','{\"description\":\"tenant-role\",\"policies\":[{\"roles\":[\"different-role\"]}]}')");
        fixture.environment.jdbc.update("insert into F_ONTOLOGY_DEFINE values ('published',1,'other','{\"policies\":[{\"propertyRules\":[{\"roles\":[\"tenant-role\"]}]}]}')");
        var target = fixture.resolver.roleTarget("tenant-role");
        Assertions.assertEquals(java.util.Set.of("app", "other"), target.affectedApplications());
        MockHttpServletRequest request = sharedRequest("{\"app\":\"7\",\"other\":\"9\",\"unused\":\"13\"}");
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant", "author")).thenReturn(true);
            fixture.controller.updateRole(fixture.patch("Ontology role changed"), request);
        }
        fixture.environment.assertCounters(4, 7);
        Assertions.assertEquals(12L, fixture.environment.applications.getObjectById("other").getProjectRevision());
        Assertions.assertEquals(17L, fixture.environment.applications.getObjectById("unused").getProjectRevision());
    }

    @Test
    void staleIncompleteAndNumericFrozenMapsRejectAndOuterFailureRollsBackRoleAndAllCounters() {
        Fixture fixture = new Fixture(); fixture.environment.jdbc.update("insert into F_ROLE_POWER values ('tenant-role','module','M',null)");
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant", "author")).thenReturn(true);
            for (String map : new String[]{null, "{\"app\":\"7\"}", "{\"app\":7,\"other\":\"9\",\"unused\":\"13\"}", "{\"app\":\"7\",\"other\":\"8\",\"unused\":\"13\"}"}) {
                MockHttpServletRequest request = sharedRequest(map);
                session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
                Assertions.assertThrows(ObjectException.class, () -> fixture.controller.updateRole(fixture.patch("rejected"), request));
            }
            MockHttpServletRequest request = sharedRequest("{\"app\":\"7\",\"other\":\"9\",\"unused\":\"13\"}");
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            Assertions.assertThrows(IllegalStateException.class, () -> fixture.environment.transaction.execute(status -> {
                fixture.controller.updateRole(fixture.patch("rollback"), request); throw new IllegalStateException("Synthetic failure after role write");
            }));
        }
        fixture.environment.assertCounters(3, 7); Assertions.assertEquals("Before", fixture.roles.getObjectById("tenant-role").getRoleName());
        Assertions.assertEquals(11L, fixture.environment.applications.getObjectById("other").getProjectRevision());
    }

    @Test
    void permissionsUseActualTargetAppGenerationAndRuntimeUserRoleDoesNotEnterProjectGate() {
        Fixture fixture = new Fixture(); RolePower power = new RolePower(); power.setRoleCode("tenant-role"); power.setPowerType("M"); power.setOptApiId("module");
        MockHttpServletRequest request = new MockHttpServletRequest(); request.addHeader(ProjectWriteTargetResolver.GENERATION_HEADER, "6");
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class); var logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            Assertions.assertThrows(ObjectException.class, () -> fixture.controller.saveRolePower(power, "tenant", request));
            Assertions.assertThrows(ObjectException.class, () -> fixture.controller.deleteRolePower("tenant-role", "M", "module", request));
            Assertions.assertThrows(ObjectException.class, () -> fixture.controller.syncRoleApiPowers("tenant-role", "app", new RoleApiPowerSyncRequest(), request));
            UserRole runtime = new UserRole(); runtime.setRoleCode("tenant-role"); runtime.setUserCode("runtime");
            fixture.controller.saveUserRole(runtime, request);
        }
        Mockito.verify(fixture.manager, Mockito.never()).getRoleByCode(Mockito.anyString());
        Mockito.verify(fixture.manager).saveUserRole(Mockito.any()); fixture.environment.assertCounters(3, 7);
    }

    @Test
    void roleOwnerLookupSuspendsOuterTransactionAndFrozenTenantMembershipIsRecheckedInsideTheLocks() {
        Fixture fixture = new Fixture();
        ProxyFactory factory = new ProxyFactory(fixture.rawResolver); factory.setProxyTargetClass(true);
        factory.addAdvice(new TransactionInterceptor(fixture.environment.transactions, new AnnotationTransactionAttributeSource()));
        factory.addAdvice((org.aopalliance.intercept.MethodInterceptor) invocation -> {
            if ("roleTarget".equals(invocation.getMethod().getName())) Assertions.assertFalse(TransactionSynchronizationManager.isActualTransactionActive());
            return invocation.proceed();
        });
        var resolver = (ProjectRoleWriteTargetResolver) factory.getProxy();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> fixture.environment.transaction.execute(status -> {
                var target = resolver.roleTarget("tenant-role");
                return fixture.environment.gate.executeShared(Map.of("app", "7", "other", "9", "unused", "13"), fixture.environment.user, () -> {
                    fixture.environment.jdbc.update("update F_APPLICATION_INFO set TOP_UNIT='different' where APPLICATION_ID='unused'");
                    resolver.lockAndAssertRoleTarget("tenant-role", target); return null;
                });
            }));
        }
        Assertions.assertEquals("tenant", fixture.environment.applications.getObjectById("unused").getTopUnit()); fixture.environment.assertCounters(3, 7);
    }

    private static final class Fixture {
        final ProjectWriteGateManagerH2Test.Environment environment = new ProjectWriteGateManagerH2Test.Environment();
        final RoleInfoDao roles = new RoleInfoDao();
        final RolePowerManager manager = Mockito.mock(RolePowerManager.class);
        final ProjectRoleWriteTargetResolver rawResolver = new ProjectRoleWriteTargetResolver();
        final ProjectRoleWriteTargetResolver resolver;
        final RolePowerController controller;
        Fixture() {
            ProjectWriteGateManagerH2Test.schema(environment.jdbc, RoleInfo.class);
            environment.jdbc.execute("create table F_ROLE_POWER (ROLE_CODE varchar,OPT_API_ID varchar,POWER_TYPE varchar,OPT_SCOPE_CODES varchar)");
            environment.jdbc.execute("create table F_MODULE_INFO (MODULE_ID varchar,APPLICATION_ID varchar)");
            environment.jdbc.execute("create table F_OPT_API_DRAFT (OPT_API_ID varchar,APPLICATION_ID varchar)");
            environment.jdbc.execute("create table F_OPT_API_INFO (OPT_API_ID varchar,APPLICATION_ID varchar)");
            environment.jdbc.execute("create table F_FLOW_DEFINE (FLOW_CODE varchar,FLOW_VERSION int,APPLICATION_ID varchar,FLOW_JSON_DESC clob)");
            environment.jdbc.execute("create table F_ONTOLOGY_DEFINE (ONTOLOGY_ID varchar,VERSION int,APPLICATION_ID varchar,DEFINITION_JSON clob)");
            environment.jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values ('other','tenant','T','ZYXWVUTSRQPONMLKJIHGFE',11,9),('unused','tenant','T','1234567890123456789012',17,13)");
            environment.jdbc.update("insert into F_ROLE_INFO (ROLE_CODE,ROLE_NAME,ROLE_TYPE,TOP_UNIT) values ('tenant-role','Before','D','tenant')");
            environment.jdbc.update("insert into F_MODULE_INFO values ('module','app')");
            roles.setDataSource(environment.applications.getDataSource()); RolePowerDao powers = new RolePowerDao(); powers.setDataSource(environment.applications.getDataSource());
            ReflectionTestUtils.setField(rawResolver, "applicationInfoDao", environment.applications);
            ReflectionTestUtils.setField(rawResolver, "roleInfoDao", roles); ReflectionTestUtils.setField(rawResolver, "rolePowerDao", powers);
            resolver = proxy(rawResolver, environment);
            RolePowerController raw = new RolePowerController(); ReflectionTestUtils.setField(raw, "rolePowerManager", manager);
            ReflectionTestUtils.setField(raw, "projectWriteGateManager", environment.gate); ReflectionTestUtils.setField(raw, "projectRoleWriteTargetResolver", resolver);
            ApplicationManager applications = Mockito.mock(ApplicationManager.class);
            Mockito.when(applications.getApplicationInfoById(Mockito.anyString())).thenAnswer(call -> environment.applications.getObjectById(call.getArgument(0)));
            ReflectionTestUtils.setField(raw, "applicationManager", applications);
            Mockito.doAnswer(call -> { RoleInfo role = call.getArgument(0); environment.jdbc.update("update F_ROLE_INFO set ROLE_NAME=? where ROLE_CODE=?", role.getRoleName(), role.getRoleCode()); return null; }).when(manager).updateRole(Mockito.any());
            controller = proxy(raw, environment);
        }
        RoleInfo patch(String name) { RoleInfo value = new RoleInfo(); value.setRoleCode("tenant-role"); value.setRoleName(name); value.setRoleType("D"); value.setTopUnit("tenant"); return value; }
    }
    private static MockHttpServletRequest sharedRequest(String generations) { MockHttpServletRequest request = new MockHttpServletRequest(); if (generations != null) request.addHeader(ProjectWriteTargetResolver.GENERATIONS_HEADER, generations); return request; }
    @SuppressWarnings("unchecked")
    private static <T> T proxy(T target, ProjectWriteGateManagerH2Test.Environment environment) { ProxyFactory factory = new ProxyFactory(target); factory.setProxyTargetClass(true); factory.addAdvice(new TransactionInterceptor(environment.transactions, new AnnotationTransactionAttributeSource())); return (T) factory.getProxy(); }
}
