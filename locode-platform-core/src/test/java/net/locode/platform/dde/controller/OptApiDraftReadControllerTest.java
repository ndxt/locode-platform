package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.support.spring6.http.converter.FastJsonHttpMessageConverter;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.utils.McpToolBuilder;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.WrapUpResponseBodyReturnValueHandler;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.CachedDataSupplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerAdapter;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

class OptApiDraftReadControllerTest {
    private static final String API = "draft-read-api";
    private static final String APP = "draft-read-app";
    private static final String TENANT = "draft-read-tenant";
    private OptApiInfoManager manager;
    private CachedDataSupplier supplier;
    private CachedDataSupplier previousSupplier;
    private MockMvc mvc;
    private UserInfo user;
    private boolean developer = true;

    @BeforeEach
    void setup() {
        OptApiInfoController controller = new OptApiInfoController();
        manager = Mockito.mock(OptApiInfoManager.class);
        ReflectionTestUtils.setField(controller, "optApiInfoManager", manager);
        user = new UserInfo();
        user.setUserCode("draft-reader-" + UUID.randomUUID());
        previousSupplier = SecurityMetadata.cachedDataSupplier;
        supplier = Mockito.mock(CachedDataSupplier.class);
        Mockito.when(supplier.listUserRolesByTenant(Mockito.anyString(), Mockito.eq(user.getUserCode())))
                .thenReturn(JSONArray.of(JSONObject.of("roleCode", "business-reader", "roleType", "S", "applicationId", APP)));
        Mockito.when(supplier.listUserGroupsByTenant(Mockito.anyString(), Mockito.eq(user.getUserCode())))
                .thenAnswer(call -> {
                    if (!developer || !TENANT.equals(call.getArgument(0))) return List.of();
                    WorkGroup group = new WorkGroup();
                    group.setGroupId(APP);
                    group.setRoleCode(ConstValueRepo.GROUP_ROLE_MEMBER);
                    return List.of(group);
                });
        SecurityMetadata.setCachedDataSupplier(supplier);
        FastJsonHttpMessageConverter converter = new FastJsonHttpMessageConverter();
        mvc = MockMvcBuilders.standaloneSetup(controller).setMessageConverters(converter).build();
        RequestMappingHandlerAdapter adapter = mvc.getDispatcherServlet().getWebApplicationContext()
                .getBean(RequestMappingHandlerAdapter.class);
        var handlers = new ArrayList<>(adapter.getReturnValueHandlers());
        handlers.add(0, new WrapUpResponseBodyReturnValueHandler(converter));
        adapter.setReturnValueHandlers(handlers);
    }

    @AfterEach
    void close() {
        SecurityMetadata.evictUserPowerInfo(user.getUserCode());
        SecurityMetadata.setCachedDataSupplier(previousSupplier);
    }

    @Test
    void missingDraftUsesTheNativeNotFoundEnvelopeWithoutAnInternalError() throws Exception {
        MvcResult result = get();
        JSONObject body = body(result);

        Assertions.assertEquals(200, result.getResponse().getStatus());
        Assertions.assertEquals(ResponseData.HTTP_NOT_FOUND, body.getIntValue("code"));
        Assertions.assertEquals(I18nSupport.getMessage("dde.604.api_not_found", API), body.getString("message"));
        Assertions.assertFalse(body.toJSONString().contains("NullPointerException"));
        Mockito.verify(manager).getOptApiDraft(API);
        Mockito.verifyNoInteractions(supplier);
    }

    @Test
    void anonymousRequestsCannotProbeWhetherTheDraftExists() throws Exception {
        MvcResult result = mvc.perform(MockMvcRequestBuilders.get("/dde/info/draft/" + API)).andReturn();

        Assertions.assertEquals(401, result.getResponse().getStatus());
        Mockito.verifyNoInteractions(manager, supplier);
    }

    @Test
    void authorizedDeveloperReadsTheExistingNativeDraftUsingItsStoredScope() throws Exception {
        OptApiDraft draft = draft();
        Mockito.when(manager.getOptApiDraft(API)).thenReturn(draft);

        JSONObject body = body(get());

        Assertions.assertEquals(0, body.getIntValue("code"));
        Assertions.assertEquals(API, body.getJSONObject("data").getString("optApiId"));
        Assertions.assertEquals(APP, body.getJSONObject("data").getString("applicationId"));
        Assertions.assertEquals(TENANT, body.getJSONObject("data").getString("topUnit"));
        Assertions.assertEquals(draft.getExtProps(), body.getJSONObject("data").getJSONObject("extProps"));
        Mockito.verify(supplier).listUserGroupsByTenant(TENANT, user.getUserCode());
        Mockito.verify(supplier, Mockito.never()).listUserGroupsByTenant("spoofed-tenant", user.getUserCode());
    }

    @Test
    void draftInspectionUsesThePublishedInputShapeForParametersAndConstrainedBodies() throws Exception {
        OptApiDraft draft = draft();
        JSONObject bodySchema = JSONObject.of("type", "object", "properties",
                JSONObject.of("reference", JSONObject.of("type", "string", "pattern", "^[A-Z]+$")));
        draft.setExtProps(JSONObject.of(
                "params", JSONArray.of(JSONObject.of("paramName", "id", "paramIn", "path"),
                        JSONObject.of("paramName", "session", "paramIn", "header")),
                "requestBody", JSONObject.of("required", true, "schema", bodySchema)));
        Mockito.when(manager.getOptApiDraft(API)).thenReturn(draft);
        JSONObject result = body(inspect()).getJSONObject("data");
        JSONObject schema = result.getJSONObject("agentInputSchema");
        Assertions.assertEquals(McpToolBuilder.buildFull(result.getJSONObject("draft")).getJSONObject("inputSchema"), schema);
        Assertions.assertEquals(JSONArray.of("id", "body"), schema.getJSONArray("required"));
        Assertions.assertFalse(schema.getJSONObject("properties").containsKey("session"));
        Assertions.assertEquals(bodySchema, schema.getJSONObject("properties").getJSONObject("body"));
        Assertions.assertFalse(body(get()).getJSONObject("data").containsKey("agentInputSchema"));

        developer = false;
        SecurityMetadata.evictUserPowerInfo(user.getUserCode());
        assertForbidden(inspect());
    }

    @Test
    void conflictingBodyNameReturnsTheDraftAndAnAdvisory() throws Exception {
        OptApiDraft draft = draft();
        draft.setExtProps(JSONObject.of("params", JSONArray.of(JSONObject.of("paramName", "body")),
                "requestBody", JSONObject.of("schema", JSONObject.of("type", "string"))));
        Mockito.when(manager.getOptApiDraft(API)).thenReturn(draft);
        JSONObject result = body(inspect()).getJSONObject("data");
        Assertions.assertEquals(draft.getExtProps(), result.getJSONObject("draft").getJSONObject("extProps"));
        Assertions.assertEquals("$.body", result.getJSONObject("agentInputSchemaError").getString("path"));
        Assertions.assertFalse(result.containsKey("agentInputSchema"));
    }

    @Test
    void draftInspectionPreservesTheNormalDraftResponseForStoredParameterMaps() throws Exception {
        OptApiDraft draft = draft();
        draft.setExtProps(JSONObject.of("params", JSONObject.of("code", "ABC")));
        Mockito.when(manager.getOptApiDraft(API)).thenReturn(draft);
        JSONObject result = body(inspect()).getJSONObject("data");
        Assertions.assertEquals(draft.getExtProps(), result.getJSONObject("draft").getJSONObject("extProps"));
        Assertions.assertEquals("string", result.getJSONObject("agentInputSchema")
                .getJSONObject("properties").getJSONObject("code").getString("type"));
        Assertions.assertEquals(body(get()).getJSONObject("data"), result.getJSONObject("draft"));
    }

    private MvcResult inspect() throws Exception {
        return mvc.perform(MockMvcRequestBuilders.get("/dde/info/draft/" + API)
                .param("include", "agent-input-schema").sessionAttr("userInfo", user)).andReturn();
    }

    @Test
    void businessRoleWithoutDeveloperPermissionCannotReadTheExistingDraft() throws Exception {
        developer = false;
        Mockito.when(manager.getOptApiDraft(API)).thenReturn(draft());

        assertForbidden(get());
        Mockito.verify(supplier).listUserGroupsByTenant(TENANT, user.getUserCode());
    }

    @Test
    void developerPermissionInAnotherTenantCannotBeBorrowedForTheNativeDraft() throws Exception {
        OptApiDraft draft = draft();
        draft.setTopUnit("foreign-tenant");
        Mockito.when(manager.getOptApiDraft(API)).thenReturn(draft);

        assertForbidden(get());
        Mockito.verify(supplier).listUserGroupsByTenant("foreign-tenant", user.getUserCode());
    }

    @Test
    void authorizedReadPreservesTheRecycledDraftAndItsDeletedFlag() throws Exception {
        OptApiDraft draft = draft();
        draft.setDeleted(true);
        Mockito.when(manager.getOptApiDraft(API)).thenReturn(draft);

        JSONObject body = body(get());

        Assertions.assertEquals(0, body.getIntValue("code"));
        Assertions.assertEquals(API, body.getJSONObject("data").getString("optApiId"));
        Assertions.assertTrue(body.getJSONObject("data").getBooleanValue("deleted"));
        Mockito.verify(supplier).listUserGroupsByTenant(TENANT, user.getUserCode());
    }

    private MvcResult get() throws Exception {
        return mvc.perform(MockMvcRequestBuilders.get("/dde/info/draft/" + API)
                .sessionAttr("userInfo", user)
                .header("x-top-unit", "spoofed-tenant")
                .header("x-application-id", "spoofed-app")).andReturn();
    }

    private static OptApiDraft draft() {
        OptApiDraft draft = new OptApiDraft();
        draft.setOptApiId(API);
        draft.setApplicationId(APP);
        draft.setTopUnit(TENANT);
        draft.setOptName("Draft read fixture");
        draft.setExtProps(JSONObject.of("params", JSONArray.of(JSONObject.of("paramName", "amount"))));
        return draft;
    }

    private static JSONObject body(MvcResult result) throws Exception {
        JSONObject body = JSON.parseObject(result.getResponse().getContentAsString());
        Assertions.assertNotNull(body);
        return body;
    }

    private static void assertForbidden(MvcResult result) throws Exception {
        JSONObject body = body(result);
        Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, body.getIntValue("code"));
        Assertions.assertFalse(body.toJSONString().contains("\"optApiId\""));
        Assertions.assertFalse(body.toJSONString().contains("\"extProps\""));
    }
}
