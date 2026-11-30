package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.support.spring6.http.converter.FastJsonHttpMessageConverter;
import jakarta.persistence.Column;
import jakarta.persistence.Table;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ResourceIdentityManager;
import net.locode.platform.application.service.impl.ApplicationManagerImpl;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.impl.ApiMetaDataServiceImpl;
import net.locode.platform.dde.service.impl.OptApiInfoManagerImpl;
import net.locode.platform.dde.utils.ApiDefinitionDigest;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.controller.WrapUpResponseBodyReturnValueHandler;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.filter.McpAccessTokenAuthenticationFilter;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.CachedDataSupplier;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerAdapter;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;

class PublishedApiContractControllerH2Test {
    private static final String APP = "contract-app";
    private static final String TENANT = "contract-tenant";
    private static final String API = "native-published-api";
    private SingleConnectionDataSource source;
    private JdbcTemplate jdbc;
    private MockMvc mvc;
    private OptApiDraftDao drafts;
    private OptApiInfoDao published;
    private CachedDataSupplier previousSupplier;
    private MockedStatic<CodeRepositoryUtil> dictionary;
    private McpAccessTokenManager tokens;
    private UserInfo user;
    private boolean tenantMember = true;
    private String groupRole = ConstValueRepo.GROUP_ROLE_MEMBER;
    private boolean tenantRole;
    private JSONObject publishedContract;
    private JSONObject draftContract;

    @BeforeEach
    void setup() {
        source = new SingleConnectionDataSource("jdbc:h2:mem:published_contract_" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        jdbc = new JdbcTemplate(source);
        schema(ApplicationInfo.class);
        schema(OptApiInfo.class);
        schema(OptApiDraft.class);
        jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS) values (?,?,'T')", APP, TENANT);
        jdbc.update("insert into F_APPLICATION_INFO (APPLICATION_ID,TOP_UNIT,APP_STATUS) values ('another-app',?,'T'),('foreign-app','foreign-tenant','T'),('deleted-app',?,'F')", TENANT, TENANT);
        publishedContract = JSONObject.of("params", JSONArray.of(JSONObject.of("paramName", "publishedQuery", "paramIn", "query")),
                "requestBody", JSONObject.of("type", "object", "required", List.of("publishedAmount"), "properties", JSONObject.of("publishedAmount", JSONObject.of("type", "integer"))),
                "responses", JSONArray.of(JSONObject.of("statusCode", "200", "schema", JSONObject.of("type", "object"))),
                "x-agent", JSONObject.of("execution", JSONObject.of("effect", "write")));
        draftContract = JSONObject.of("requestBody", JSONObject.of("type", "object", "required", List.of("draftAmount"),
                "properties", JSONObject.of("draftAmount", JSONObject.of("type", "string"))));
        jdbc.update("insert into F_OPT_API_INFO (OPT_API_ID,APPLICATION_ID,TOP_UNIT,IS_DELETED,TASK_TYPE,EXT_PROPS,DATA_OPT_DESC_JSON) values (?,?,?,'F','P',?,?)",
                API, APP, TENANT, publishedContract.toJSONString(), JSONObject.of("steps", List.of("published-step")).toJSONString());
        jdbc.update("insert into F_OPT_API_DRAFT (OPT_API_ID,APPLICATION_ID,TOP_UNIT,IS_DELETED,TASK_TYPE,EXT_PROPS) values (?,?,?,'F','P',?)", API, APP, TENANT, draftContract.toJSONString());
        drafts = Mockito.spy(new OptApiDraftDao()); drafts.setDataSource(source);
        published = Mockito.spy(new OptApiInfoDao()); published.setDataSource(source);
        OptApiInfoManagerImpl manager = new OptApiInfoManagerImpl();
        ReflectionTestUtils.setField(manager, "optApiInfoDao", published);
        ReflectionTestUtils.setField(manager, "optApiDraftDao", drafts);
        ApplicationInfoDao applications = new ApplicationInfoDao(); applications.setDataSource(source);
        ApplicationManagerImpl applicationManager = new ApplicationManagerImpl();
        ReflectionTestUtils.setField(applicationManager, "applicationInfoDao", applications);
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        Mockito.when(documents.getDocumentJson(APP, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null)).thenReturn(
                JSONObject.of("fileTree", JSONObject.of("nodes", JSONArray.of(
                        JSONObject.of("id", "api-node", "remoteId", API, "type", "file", "docType", "api"),
                        JSONObject.of("id", "page-node", "remoteId", API, "type", "file", "docType", "page"),
                        JSONObject.of("id", "foreign-node", "remoteId", "foreign-api", "type", "file", "docType", "api")))));
        ResourceIdentityManager identities = new ResourceIdentityManager();
        ReflectionTestUtils.setField(identities, "documentManager", documents);
        OptApiInfoController controller = new OptApiInfoController();
        ReflectionTestUtils.setField(controller, "optApiInfoManager", manager);
        ReflectionTestUtils.setField(controller, "applicationManager", applicationManager);
        ReflectionTestUtils.setField(controller, "resourceIdentityManager", identities);

        user = new UserInfo(); user.setUserCode("contract-reader-" + UUID.randomUUID());
        previousSupplier = SecurityMetadata.cachedDataSupplier;
        CachedDataSupplier supplier = Mockito.mock(CachedDataSupplier.class);
        Mockito.when(supplier.listUserRolesByTenant(Mockito.anyString(), Mockito.eq(user.getUserCode())))
                .thenReturn(JSONArray.of(JSONObject.of("roleCode", "business-applicant", "roleType", "S", "applicationId", APP)));
        Mockito.when(supplier.listUserGroupsByTenant(Mockito.anyString(), Mockito.eq(user.getUserCode()))).thenAnswer(call -> {
            if (!TENANT.equals(call.getArgument(0)) || groupRole == null) return List.of();
            WorkGroup group = new WorkGroup(); group.setGroupId(tenantRole ? TENANT : APP); group.setRoleCode(groupRole);
            return List.of(group);
        });
        SecurityMetadata.setCachedDataSupplier(supplier);
        dictionary = Mockito.mockStatic(CodeRepositoryUtil.class);
        dictionary.when(() -> CodeRepositoryUtil.listUserUnits(Mockito.anyString(), Mockito.eq(user.getUserCode())))
                .thenAnswer(call -> TENANT.equals(call.getArgument(0)) && tenantMember ? List.of(new UserUnit()) : List.of());
        tokens = Mockito.mock(McpAccessTokenManager.class);
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal(); principal.setUserInfo(user);
        Mockito.when(tokens.authenticate(Mockito.anyString(), Mockito.any())).thenReturn(principal);
        var converter = new FastJsonHttpMessageConverter();
        mvc = MockMvcBuilders.standaloneSetup(controller).setMessageConverters(converter)
                .addFilters(new McpAccessTokenAuthenticationFilter(tokens)).build();
        RequestMappingHandlerAdapter adapter = mvc.getDispatcherServlet().getWebApplicationContext().getBean(RequestMappingHandlerAdapter.class);
        var handlers = new ArrayList<>(adapter.getReturnValueHandlers());
        handlers.add(0, new WrapUpResponseBodyReturnValueHandler(converter)); adapter.setReturnValueHandlers(handlers);
    }

    @AfterEach
    void close() {
        if (dictionary != null) dictionary.close();
        if (user != null) SecurityMetadata.evictUserPowerInfo(user.getUserCode());
        SecurityMetadata.setCachedDataSupplier(previousSupplier);
        if (source != null) source.destroy();
    }

    @Test
    void patReturnsTheActualPublishedNativeContractAndNeverBorrowsTheDifferentDraft() throws Exception {
        JSONObject contract = data(get(API, APP, "resource"));
        Assertions.assertEquals(API, contract.getString("optApiId"));
        Assertions.assertEquals(APP, contract.getString("applicationId"));
        Assertions.assertEquals(TENANT, contract.getString("topUnit"));
        Assertions.assertEquals("P", contract.getString("taskType"));
        Assertions.assertEquals(publishedContract, contract.getJSONObject("extProps"));
        Assertions.assertEquals(List.of("published-step"), contract.getJSONObject("dataOptDescJson").getJSONArray("steps").toJavaList(String.class));
        Mockito.verify(published).getObjectById(API);
        Mockito.verify(drafts, Mockito.never()).getObjectById(Mockito.anyString());
        JSONObject draft = data(mvc.perform(MockMvcRequestBuilders.get("/apis/dde/info/draft/" + API).contextPath("/apis")
                .header("Authorization", "Bearer loc_pat_test.published_contract")).andReturn());
        Assertions.assertEquals(draftContract, draft.getJSONObject("extProps"));
        Assertions.assertNotEquals(contract.getJSONObject("extProps"), draft.getJSONObject("extProps"));
    }

    @Test
    void authorizedCatalogAndDdeExecutorHashTheSameDatabaseDefinition() {
        jdbc.execute("create table f_role_power(role_code varchar(32), opt_api_id varchar(32), power_type varchar(1))");
        jdbc.update("insert into f_role_power values ('reader', ?, 'A')", API);
        jdbc.update("update F_OPT_API_INFO set OPT_STATUS='N', TASK_TYPE='G', EXIT_WHEN_ERROR='T', ASYNC_RUN='F',"
                + " BUFFER_FRESH_PERIOD=15, BUFFER_FRESH_PERIOD_TYPE=1, PUBLISH_TIME=current_timestamp,"
                + " FAKE_DATA=?, EXT_PROPS=?, SCHEMA_PROPS=? where OPT_API_ID=?",
            "{\"value\":null}", "{\"x-agent\":{\"execution\":{\"effect\":\"read\"}}}", "{\"kind\":\"query\"}", API);
        ApiMetaDataServiceImpl metadata = new ApiMetaDataServiceImpl();
        ReflectionTestUtils.setField(metadata, "optApiInfoDao", published);
        ApplicationInfoDao apps = new ApplicationInfoDao();
        apps.setDataSource(source);
        ReflectionTestUtils.setField(metadata, "applicationInfoDao", apps);
        try (MockedStatic<SecurityMetadata> roles = Mockito.mockStatic(SecurityMetadata.class)) {
            roles.when(() -> SecurityMetadata.getUserRolesByTopUnit(TENANT, "business")).thenReturn(List.of("reader"));
            JSONObject catalog = metadata.getUserApiById(TENANT, "business", APP, API);
            OptApiInfo snapshot = published.getObjectById(API);
            Assertions.assertTrue(snapshot.canRunAsPublishedReadQuery());
            Assertions.assertEquals(catalog.getString("definitionDigest"), ApiDefinitionDigest.compute(snapshot));
        }
    }

    @Test
    void browserSessionAndPatReadTheSameNativePublishedBody() throws Exception {
        JSONObject pat = data(get(API, null, null));
        JSONObject browser = data(mvc.perform(MockMvcRequestBuilders.get("/apis/dde/info/published/" + API).contextPath("/apis")
                .sessionAttr("userInfo", user)).andReturn());
        Assertions.assertEquals(pat, browser);
        Mockito.verify(tokens, Mockito.times(1)).authenticate(Mockito.anyString(), Mockito.any());
    }

    @Test
    void nodeReferencesResolveOnlyInTheirApplicationAndMustNameAnApi() throws Exception {
        Assertions.assertEquals(API, data(get("api-node", APP, "node")).getString("optApiId"));
        for (String reference : List.of("page-node", "missing-node")) assertDenied(get(reference, APP, "node"));
        assertDenied(get("api-node", "another-app", "node"));
        assertDenied(get("api-node", null, "node"));
        assertDenied(get(API, APP, "guess"));
        Mockito.verify(published, Mockito.never()).getObjectById("page-node");
        Mockito.verify(published, Mockito.never()).getObjectById("missing-node");
        Mockito.verify(published, Mockito.never()).getObjectById("api-node");
    }

    @Test
    void resourceAndResolvedNodeCannotClaimAnotherApplicationForTheActualPublishedOwner() throws Exception {
        assertDenied(get(API, "another-app", "resource"));
        jdbc.update("insert into F_OPT_API_INFO (OPT_API_ID,APPLICATION_ID,TOP_UNIT,IS_DELETED) values ('foreign-api','foreign-app','foreign-tenant','F')");
        assertDenied(get("foreign-node", APP, "node"));
        assertDenied(get("foreign-api", APP, "resource"));
        assertDenied(get("foreign-api", null, null));
    }

    @Test
    void anAuthenticatedTenantBusinessRoleDoesNotGrantPublishedDevelopmentContractAccess() throws Exception {
        groupRole = null; SecurityMetadata.evictUserPowerInfo(user.getUserCode());
        Assertions.assertEquals(403, body(get(API, APP, "resource")).getIntValue("code"));
        Assertions.assertFalse(SecurityMetadata.isApplicationDeveloper(TENANT, APP, user.getUserCode()));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void bothApplicationDeveloperAndActualTenantAdministratorMustBeTenantMembers(boolean administrator) throws Exception {
        tenantRole = administrator;
        groupRole = administrator ? ConstValueRepo.GROUP_ROLE_TENANT_ADMIN : ConstValueRepo.GROUP_ROLE_MEMBER;
        SecurityMetadata.evictUserPowerInfo(user.getUserCode());
        Assertions.assertEquals(API, data(get(API, APP, "resource")).getString("optApiId"));
        tenantMember = false;
        Assertions.assertEquals(403, body(get(API, APP, "resource")).getIntValue("code"));
    }

    @Test
    void currentApplicationDevelopmentPermissionDoesNotAuthorizeAnotherApplicationContract() throws Exception {
        jdbc.update("update F_OPT_API_INFO set APPLICATION_ID='another-app' where OPT_API_ID=?", API);
        Assertions.assertEquals(403, body(get(API, null, null)).getIntValue("code"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"missing", "deleted", "missing-app", "deleted-app", "missing-owner", "missing-tenant", "wrong-tenant"})
    void unpublishedDeletedOrUnprovedPublishedOwnershipFailsWithoutUsingTheDraft(String state) throws Exception {
        switch (state) {
            case "missing" -> jdbc.update("delete from F_OPT_API_INFO where OPT_API_ID=?", API);
            case "deleted" -> jdbc.update("update F_OPT_API_INFO set IS_DELETED='T' where OPT_API_ID=?", API);
            case "missing-app" -> jdbc.update("update F_OPT_API_INFO set APPLICATION_ID='nonexistent-app' where OPT_API_ID=?", API);
            case "deleted-app" -> jdbc.update("update F_OPT_API_INFO set APPLICATION_ID='deleted-app' where OPT_API_ID=?", API);
            case "missing-owner" -> jdbc.update("update F_OPT_API_INFO set APPLICATION_ID=null where OPT_API_ID=?", API);
            case "missing-tenant" -> jdbc.update("update F_OPT_API_INFO set TOP_UNIT=null where OPT_API_ID=?", API);
            case "wrong-tenant" -> jdbc.update("update F_OPT_API_INFO set TOP_UNIT='claimed-tenant' where OPT_API_ID=?", API);
            default -> throw new AssertionError(state);
        }
        JSONObject denied = body(get(API, null, null));
        Assertions.assertNotEquals(0, denied.getIntValue("code"));
        Assertions.assertTrue(denied.getString("message").contains("error.api.published_unavailable"));
        Mockito.verify(drafts, Mockito.never()).getObjectById(Mockito.anyString());
    }

    @Test
    void invalidPatNeverReachesThePublishedDatabaseRead() throws Exception {
        Mockito.when(tokens.authenticate(Mockito.anyString(), Mockito.any())).thenReturn(null);
        Assertions.assertEquals(401, get(API, APP, "resource").getResponse().getStatus());
        Mockito.verify(published, Mockito.never()).getObjectById(Mockito.anyString());
    }

    private MvcResult get(String reference, String applicationId, String kind) throws Exception {
        var request = MockMvcRequestBuilders.get("/apis/dde/info/published/" + reference).contextPath("/apis")
                .header("Authorization", "Bearer loc_pat_test.published_contract");
        if (applicationId != null) request.header(ResourceIdentityManager.APPLICATION_HEADER, applicationId);
        if (kind != null) request.header(ResourceIdentityManager.KIND_HEADER, kind);
        MvcResult result = mvc.perform(request).andReturn();
        Assertions.assertNull(result.getRequest().getSession(false));
        return result;
    }

    private static JSONObject body(MvcResult result) throws Exception {
        JSONObject body = JSON.parseObject(result.getResponse().getContentAsString());
        Assertions.assertNotNull(body); Assertions.assertTrue(body.containsKey("code"));
        return body;
    }

    private static JSONObject data(MvcResult result) throws Exception {
        JSONObject body = body(result); Assertions.assertEquals(0, body.getIntValue("code"), body.toJSONString());
        return body.getJSONObject("data");
    }

    private static void assertDenied(MvcResult result) throws Exception {
        JSONObject body = body(result); Assertions.assertNotEquals(0, body.getIntValue("code"));
        Assertions.assertFalse(body.containsKey("extProps"));
        JSONObject errorData = body.getJSONObject("data");
        if (errorData != null) {
            Assertions.assertFalse(errorData.containsKey("optApiId"));
            Assertions.assertFalse(errorData.containsKey("extProps"));
        }
    }

    private void schema(Class<?> entity) {
        List<String> columns = new ArrayList<>();
        for (Field field : entity.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class);
            if (column == null) continue;
            Class<?> type = field.getType();
            String sqlType = Date.class.isAssignableFrom(type) ? "timestamp"
                    : (type == int.class || type == Long.class) ? "bigint" : "varchar(10000)";
            columns.add(column.name() + " " + sqlType);
        }
        jdbc.execute("create table " + entity.getAnnotation(Table.class).name() + " (" + String.join(",", columns) + ")");
    }
}
