package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.support.spring6.http.converter.FastJsonHttpMessageConverter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.dde.controller.OptScopeController;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.OptDataScope;
import net.locode.platform.dde.service.impl.OptDataScopeManagerImpl;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.WrapUpResponseBodyReturnValueHandler;
import net.locode.platform.framework.filter.McpAccessTokenAuthenticationFilter;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.controller.RolePowerController;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import net.locode.platform.system.service.impl.RolePowerManagerImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerAdapter;

import java.util.ArrayList;
import java.util.List;

class McpPermissionAccessControllerH2Test {
    private ProjectWriteGateManagerH2Test.Environment environment;
    private MockMvc mvc;
    private MockedStatic<SecurityMetadata> security;
    private MockedStatic<OperationLogCenter> logs;
    private McpAccessTokenManager tokens;
    private RoleInfoDao roles;
    private OptDataScopeDao scopes;

    @BeforeEach
    void setup() {
        environment = new ProjectWriteGateManagerH2Test.Environment();
        ProjectWriteGateManagerH2Test.schema(environment.jdbc, RoleInfo.class);
        ProjectWriteGateManagerH2Test.schema(environment.jdbc, ModuleInfo.class);
        ProjectWriteGateManagerH2Test.schema(environment.jdbc, OptDataScope.class);
        environment.jdbc.execute("create table F_ROLE_POWER (ROLE_CODE varchar,OPT_API_ID varchar,POWER_TYPE varchar,OPT_SCOPE_CODES varchar,LAST_UPDATOR varchar,LAST_UPDATE_TIME timestamp,primary key(ROLE_CODE,OPT_API_ID,POWER_TYPE))");
        for (String table : List.of("F_OPT_API_DRAFT", "F_OPT_API_INFO"))
            environment.jdbc.execute("create table " + table + " (OPT_API_ID varchar,APPLICATION_ID varchar,MODULE_ID varchar,IS_DELETED varchar,ROUTE_URL varchar)");
        environment.jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION) values ('other','tenant','T','ZYXWVUTSRQPONMLKJIHGFE',11,9),('foreign','tenant-other','T','1234567890123456789012',1,1),('deleted','tenant','F','1111111111111111111111',1,1)");
        environment.jdbc.update("insert into F_MODULE_INFO (MODULE_ID,APPLICATION_ID) values ('module-a','app'),('module-b','app'),('module-other','other'),('module-foreign','foreign')");
        environment.jdbc.update("insert into F_OPT_DATA_SCOPE (OPT_SCOPE_CODE,MODULE_ID) values ('scope-a','module-a'),('scope-b','module-b'),('scope-other','module-other'),('scope-foreign','module-foreign')");
        environment.jdbc.update("insert into F_OPT_API_INFO (OPT_API_ID,APPLICATION_ID,MODULE_ID,IS_DELETED) values ('api-a','app','module-a','F'),('api-b','app','module-b','F')");
        environment.jdbc.update("insert into F_ROLE_INFO (ROLE_CODE,ROLE_TYPE,TOP_UNIT,APPLICATION_ID) values ('current','S','tenant','app'),('another','S','tenant','other'),('wrong-tenant','S','tenant-other','app'),('tenant-null','D','tenant',null),('tenant-empty','D','tenant',''),('bound-general','D','tenant','other'),('foreign-general','D','tenant-other',null),('global-role','G','tenant',null),('virtual-role','I','tenant',null),('public','F','system',null),('anonymous','F','system',''),('logged','F','system',null)");
        roles = new RoleInfoDao(); roles.setDataSource(environment.applications.getDataSource());
        scopes = new OptDataScopeDao(); scopes.setDataSource(environment.applications.getDataSource());
        RolePowerDao powers = new RolePowerDao(); powers.setDataSource(environment.applications.getDataSource());
        RolePowerManagerImpl manager = new RolePowerManagerImpl();
        ReflectionTestUtils.setField(manager, "roleInfoDao", roles);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", environment.applications);
        ReflectionTestUtils.setField(manager, "rolePowerDao", powers);
        ReflectionTestUtils.setField(manager, "optDataScopeDao", scopes);
        ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        Mockito.when(applications.getApplicationInfoById(Mockito.anyString())).thenAnswer(call -> environment.applications.getObjectById(call.getArgument(0)));
        ModuleManager modules = Mockito.mock(ModuleManager.class);
        Mockito.when(modules.listModulesByApp(Mockito.anyString(), Mockito.eq(false))).thenAnswer(call -> {
            List<ModuleInfo> result = new ArrayList<>();
            String applicationId = call.getArgument(0);
            for (String id : environment.jdbc.queryForList("select MODULE_ID from F_MODULE_INFO where APPLICATION_ID=?", String.class, applicationId)) {
                ModuleInfo module = new ModuleInfo(); module.setModuleId(id); module.setApplicationId(applicationId); result.add(module);
            }
            return result;
        });
        OptDataScopeManagerImpl scopeManager = new OptDataScopeManagerImpl();
        ReflectionTestUtils.setField(scopeManager, "optDataScopeDao", scopes);
        ReflectionTestUtils.setField(scopeManager, "moduleManager", modules);
        RolePowerController roleController = new RolePowerController();
        ReflectionTestUtils.setField(roleController, "rolePowerManager", manager);
        ReflectionTestUtils.setField(roleController, "applicationManager", applications);
        ReflectionTestUtils.setField(roleController, "projectWriteGateManager", environment.gate);
        ProxyFactory roleProxy = new ProxyFactory(roleController); roleProxy.setProxyTargetClass(true);
        roleProxy.addAdvice(new TransactionInterceptor(environment.transactions, new AnnotationTransactionAttributeSource()));
        OptScopeController scopeController = new OptScopeController();
        ReflectionTestUtils.setField(scopeController, "applicationManager", applications);
        ReflectionTestUtils.setField(scopeController, "optDataScopeManager", scopeManager);
        security = Mockito.mockStatic(SecurityMetadata.class);
        logs = Mockito.mockStatic(OperationLogCenter.class);
        security.when(() -> SecurityMetadata.assertTenantUser(Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> {
            if (!"tenant".equals(call.getArgument(0)) || !"author".equals(call.getArgument(1))) throw denied();
            return null;
        });
        security.when(() -> SecurityMetadata.assertAdminOrDeveloper(Mockito.anyString(), Mockito.anyString(), Mockito.anyString())).thenAnswer(call -> {
            if (!"tenant".equals(call.getArgument(0)) || !"app".equals(call.getArgument(1)) || !"author".equals(call.getArgument(2))) throw denied();
            return null;
        });
        security.when(() -> SecurityMetadata.isApplicationDeveloper("tenant", "app", "author")).thenReturn(true);
        tokens = Mockito.mock(McpAccessTokenManager.class);
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal(); principal.setUserInfo(environment.user);
        Mockito.when(tokens.authenticate(Mockito.anyString(), Mockito.any())).thenReturn(principal);
        var converter = new FastJsonHttpMessageConverter();
        mvc = MockMvcBuilders.standaloneSetup(roleProxy.getProxy(), scopeController)
                .setMessageConverters(converter).addFilters(new McpAccessTokenAuthenticationFilter(tokens)).build();
        RequestMappingHandlerAdapter adapter = mvc.getDispatcherServlet().getWebApplicationContext().getBean(RequestMappingHandlerAdapter.class);
        var handlers = new ArrayList<>(adapter.getReturnValueHandlers());
        handlers.add(0, new WrapUpResponseBodyReturnValueHandler(converter));
        adapter.setReturnValueHandlers(handlers);
    }

    @AfterEach
    void closeSecurity() { if (logs != null) logs.close(); if (security != null) security.close(); }

    @Test
    void memberCatalogExposesOnlyExclusiveBusinessRolesAndIgnoresSuppliedTenant() throws Exception {
        UserInfo member = new UserInfo();
        member.setUserCode("member");
        LoginInfo login = new LoginInfo();
        login.setTopUnit("login-tenant");
        security.when(() -> SecurityMetadata.assertTenantUser("tenant", "member")).thenAnswer(call -> null);
        environment.jdbc.update("update F_ROLE_INFO set ROLE_NAME='operator' where ROLE_CODE='current'");
        environment.jdbc.update("update F_ROLE_INFO set TOP_UNIT='tenant',APPLICATION_ID='app',ROLE_TYPE='S' "
                + "where ROLE_CODE in ('anonymous','public','logged')");
        environment.jdbc.update("insert into F_ROLE_INFO(ROLE_CODE,TOP_UNIT,APPLICATION_ID,ROLE_TYPE) "
                + "values('forbidden','tenant','app','S')");
        MvcResult result = mvc.perform(MockMvcRequestBuilders.get("/apis/sys/power/appRole/app").contextPath("/apis")
                .sessionAttr("userInfo", member).sessionAttr("loginInfo", login)
                .param("topUnit", "untrusted-tenant")).andReturn();
        JSONArray catalog = list(result);
        Assertions.assertEquals(1, catalog.size());
        JSONObject role = catalog.getJSONObject(0);
        Assertions.assertEquals("current", role.getString("roleCode"));
        Assertions.assertEquals("operator", role.getString("roleName"));
        Assertions.assertEquals("tenant", role.getString("topUnit"));
        Assertions.assertEquals("app", role.getString("applicationId"));
        Assertions.assertEquals("S", role.getString("roleType"));
        security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "member"), Mockito.never());

        for (String applicationId : List.of("foreign", "deleted", "missing")) {
            MvcResult unavailable = mvc.perform(MockMvcRequestBuilders.get("/apis/sys/power/appRole/" + applicationId)
                    .contextPath("/apis").sessionAttr("userInfo", member).sessionAttr("loginInfo", login)
                    .param("topUnit", "tenant")).andReturn();
            JSONObject response = JSON.parseObject(unavailable.getResponse().getContentAsString());
            Assertions.assertEquals("foreign".equals(applicationId) ? ResponseData.ERROR_FORBIDDEN : ResponseData.ERROR_NOT_FOUND,
                    response.getIntValue("code"), applicationId);
            Assertions.assertFalse(response.get("data") instanceof JSONArray, applicationId);
        }
        MvcResult anonymous = mvc.perform(MockMvcRequestBuilders.get("/apis/sys/power/appRole/app")
                .contextPath("/apis")).andReturn();
        Assertions.assertEquals(401, anonymous.getResponse().getStatus());
        Assertions.assertEquals(403, get("/sys/power/appRole/app").getResponse().getStatus());
    }

    @Test
    void patCatalogReturnsOnlyActualAssignableRowsAndScopesStayWithinTheApplication() throws Exception {
        JSONArray catalog = list(get("/sys/power/application/app/roles"));
        Assertions.assertEquals(List.of("anonymous", "bound-general", "current", "public", "tenant-empty", "tenant-null"),
                catalog.toJavaList(RoleInfo.class).stream().map(RoleInfo::getRoleCode).toList());
        RoleInfo publicRole = catalog.toJavaList(RoleInfo.class).stream().filter(role -> "public".equals(role.getRoleCode())).findFirst().orElseThrow();
        Assertions.assertEquals("system", publicRole.getTopUnit()); Assertions.assertEquals("F", publicRole.getRoleType());
        Assertions.assertNull(publicRole.getApplicationId());
        Assertions.assertEquals(List.of("scope-a", "scope-b"), list(get("/dde/optScope/application/app")).toJavaList(OptDataScope.class).stream().map(OptDataScope::getOptScopeCode).toList());
        Assertions.assertTrue(scopes.isScopeInApplication("scope-b", "app"));
        Assertions.assertFalse(scopes.isScopeInApplication("scope-other", "app"));
        Assertions.assertFalse(scopes.isScopeInApplication("scope-foreign", "app"));
    }

    @Test
    void authenticatedPatDoesNotGrantDevelopmentAccessToAnotherTenantApplicationOrDeletedApplication() throws Exception {
        for (String application : List.of("other", "foreign", "deleted", "missing")) {
            for (String path : List.of("/sys/power/application/" + application + "/roles", "/dde/optScope/application/" + application)) {
                Assertions.assertNotEquals(0, JSON.parseObject(get(path).getResponse().getContentAsString()).getIntValue("code"), path);
            }
        }
        Mockito.when(tokens.authenticate(Mockito.anyString(), Mockito.any())).thenReturn(null);
        Assertions.assertEquals(401, get("/sys/power/application/app/roles").getResponse().getStatus());
    }

    @Test
    void actualGeneralAndBuiltInRolesRetainAtomicNullAndAllScopeBehavior() throws Exception {
        for (String role : List.of("tenant-null", "tenant-empty", "bound-general", "public", "anonymous")) {
            JSONObject request = JSONObject.of("expectedFingerprint", data(get("/sys/power/rolePower/" + role + "/application/app")).getString("fingerprint"),
                    "managedApiIds", List.of("api-a"), "powers", List.of(JSONObject.of("optApiId", "api-a", "powerType", "A", "optScopeCodes", "public".equals(role) ? "all" : null)));
            Assertions.assertEquals(0, JSON.parseObject(put(role, request, "7").getResponse().getContentAsString()).getIntValue("code"), role);
            Assertions.assertEquals("public".equals(role) ? "all" : null,
                    environment.jdbc.queryForObject("select OPT_SCOPE_CODES from F_ROLE_POWER where ROLE_CODE=?", String.class, role));
        }
        environment.assertCounters(8, 7);
        environment.jdbc.update("update F_ROLE_INFO set ROLE_TYPE='D',TOP_UNIT='tenant',APPLICATION_ID='' where ROLE_CODE='public'");
        Assertions.assertTrue(roles.listAssignableRolesByApplication("app", "tenant").stream().noneMatch(role -> "public".equals(role.getRoleCode())));
    }

    @Test
    void patAtomicGrantPreservesGenerationFingerprintRoleAndScopeFencesBeforeWriting() throws Exception {
        JSONObject snapshot = data(get("/sys/power/rolePower/current/application/app"));
        String fingerprint = snapshot.getString("fingerprint");
        JSONObject request = JSONObject.of("expectedFingerprint", fingerprint, "managedApiIds", List.of("api-a", "api-b"),
                "powers", List.of(JSONObject.of("optApiId", "api-a", "powerType", "A", "optScopeCodes", "scope-b")));
        MvcResult success = put("current", request, "7");
        Assertions.assertEquals(0, JSON.parseObject(success.getResponse().getContentAsString()).getIntValue("code"));
        Assertions.assertEquals("scope-b", environment.jdbc.queryForObject("select OPT_SCOPE_CODES from F_ROLE_POWER where ROLE_CODE='current' and OPT_API_ID='api-a'", String.class));
        environment.assertCounters(4, 7);
        Assertions.assertNotEquals(0, JSON.parseObject(put("current", request, "7").getResponse().getContentAsString()).getIntValue("code"), "stale fingerprint");
        request.put("expectedFingerprint", data(get("/sys/power/rolePower/current/application/app")).getString("fingerprint"));
        Assertions.assertNotEquals(0, JSON.parseObject(put("current", request, "6").getResponse().getContentAsString()).getIntValue("code"), "stale generation");
        for (String scope : List.of("scope-other", "scope-foreign")) {
            request.put("powers", List.of(JSONObject.of("optApiId", "api-b", "powerType", "A", "optScopeCodes", scope)));
            Assertions.assertNotEquals(0, JSON.parseObject(put("current", request, "7").getResponse().getContentAsString()).getIntValue("code"));
            Assertions.assertEquals(1, environment.jdbc.queryForObject("select count(*) from F_ROLE_POWER", Integer.class));
            Assertions.assertEquals("scope-b", environment.jdbc.queryForObject("select OPT_SCOPE_CODES from F_ROLE_POWER where ROLE_CODE='current'", String.class));
            environment.assertCounters(4, 7);
        }
        for (String role : List.of("another", "wrong-tenant", "foreign-general", "global-role", "virtual-role", "logged")) {
            Assertions.assertNotEquals(0, JSON.parseObject(get("/sys/power/rolePower/" + role + "/application/app").getResponse().getContentAsString()).getIntValue("code"), role);
            Assertions.assertNotEquals(0, JSON.parseObject(put(role, request, "7").getResponse().getContentAsString()).getIntValue("code"), role);
        }
        environment.jdbc.update("update F_ROLE_INFO set TOP_UNIT='tenant' where ROLE_CODE='public'");
        Assertions.assertNotEquals(0, JSON.parseObject(put("public", request, "7").getResponse().getContentAsString()).getIntValue("code"));
        Assertions.assertTrue(roles.listAssignableRolesByApplication("app", "tenant").stream().noneMatch(role -> "public".equals(role.getRoleCode())));
        environment.assertCounters(4, 7);
    }

    private MvcResult get(String path) throws Exception {
        MvcResult result = mvc.perform(MockMvcRequestBuilders.get("/apis" + path).contextPath("/apis")
                .header("Authorization", "Bearer loc_pat_test.permission_contract")).andReturn();
        Assertions.assertNull(result.getRequest().getSession(false)); return result;
    }

    private MvcResult put(String role, JSONObject body, String generation) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.put("/apis/sys/power/rolePower/" + role + "/application/app").contextPath("/apis")
                .header("Authorization", "Bearer loc_pat_test.permission_contract")
                .header(ProjectWriteTargetResolver.GENERATION_HEADER, generation)
                .contentType(MediaType.APPLICATION_JSON).content(body.toJSONString())).andReturn();
    }

    private static JSONObject data(MvcResult result) throws Exception {
        JSONObject body = JSON.parseObject(result.getResponse().getContentAsString());
        Assertions.assertEquals(0, body.getIntValue("code")); return body.getJSONObject("data");
    }

    private static JSONArray list(MvcResult result) throws Exception {
        JSONObject body = JSON.parseObject(result.getResponse().getContentAsString());
        Assertions.assertEquals(0, body.getIntValue("code"));
        Object payload = body.get("data");
        return payload instanceof JSONArray array ? array : ((JSONObject) payload).getJSONArray("objList");
    }

    private static ObjectException denied() { return new ObjectException(ResponseData.ERROR_FORBIDDEN, "Test development access denied"); }
}
