package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.utils.McpToolBuilder;
import net.locode.platform.framework.certification.SecurityMetadata;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.UUID;

/** Real catalog SQL against an isolated database; only the existing identity/role provider is stubbed. */
class ApiMetaDataServiceImplTest {
    private SingleConnectionDataSource source;
    private JdbcTemplate jdbc;
    private ApiMetaDataServiceImpl service;
    private MockedStatic<SecurityMetadata> security;

    @BeforeEach
    void setUp() {
        source = new SingleConnectionDataSource("jdbc:h2:mem:tools_" + UUID.randomUUID()
            + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        jdbc = new JdbcTemplate(source);
        jdbc.execute("create table f_opt_api_info (opt_api_id varchar(32) primary key, opt_name varchar(100), "
            + "opt_desc varchar(200), route_url varchar(100), task_type varchar(1), api_tag varchar(100), "
            + "top_unit varchar(32), application_id varchar(32), module_id varchar(32), ext_props varchar(4000), "
            + "is_deleted varchar(1), opt_status varchar(1), publish_time timestamp)");
        jdbc.execute("create table f_role_power (role_code varchar(32), opt_api_id varchar(32), power_type varchar(1))");
        OptApiInfoDao dao = new OptApiInfoDao();
        dao.setDataSource(source);
        service = new ApiMetaDataServiceImpl();
        ReflectionTestUtils.setField(service, "optApiInfoDao", dao);
        ReflectionTestUtils.setField(service, "applicationInfoDao", Mockito.mock(ApplicationInfoDao.class));
        ReflectionTestUtils.setField(service, "moduleInfoDao", Mockito.mock(ModuleInfoDao.class));
        security = Mockito.mockStatic(SecurityMetadata.class);
        security.when(() -> SecurityMetadata.getUserRolesByTopUnit("tenant", "applicant"))
            .thenReturn(List.of("reader", "duplicate"));
        security.when(() -> SecurityMetadata.getUserRolesByTopUnit("tenant", "outsider")).thenReturn(List.of());
        for (String id : List.of("a01", "a02", "a03", "unpublished", "disabled", "deleted", "menu-only", "ungranted", "foreign-tenant", "foreign-app")) {
            jdbc.update("insert into f_opt_api_info values (?, ?, '', '/query', 'G', 'pilot', 'tenant', 'app', 'module', '{}', 'F', 'N', current_timestamp)", id, id);
            if (!"ungranted".equals(id)) jdbc.update("insert into f_role_power values ('reader', ?, ?)", id, "menu-only".equals(id) ? "M" : "A");
        }
        jdbc.update("insert into f_role_power values ('duplicate','a01','A')");
        jdbc.update("update f_opt_api_info set publish_time = null where opt_api_id='unpublished'");
        jdbc.update("update f_opt_api_info set opt_status = 'D' where opt_api_id='disabled'");
        jdbc.update("update f_opt_api_info set is_deleted = 'T' where opt_api_id='deleted'");
        jdbc.update("update f_opt_api_info set top_unit = 'other' where opt_api_id='foreign-tenant'");
        jdbc.update("update f_opt_api_info set application_id = 'other-app' where opt_api_id='foreign-app'");
        for (String field : List.of("data_opt_desc_json", "schema_props", "exit_when_error",
            "buffer_fresh_period", "buffer_fresh_period_type", "async_run", "request_body_type",
            "fall_back_level", "fake_data")) {
            jdbc.execute("alter table f_opt_api_info add " + field + " varchar(4000)");
        }
    }

    @AfterEach
    void tearDown() {
        if (security != null) security.close();
        if (source != null) source.destroy();
    }

    private JSONObject page(String user, String cursor, int limit) {
        return service.listUserApis("tenant", user, "app", "module", null, null, null, cursor, limit);
    }

    @Test
    void nativeAsyncModeSurvivesCatalogProjectionAndChangesTheDigest() {
        JSONObject sync = service.getUserApiById("tenant", "applicant", "app", "a01");
        jdbc.update("update f_opt_api_info set async_run='T' where opt_api_id='a01'");
        JSONObject async = service.getUserApiById("tenant", "applicant", "app", "a01");
        Assertions.assertNotEquals(sync.getString("definitionDigest"), async.getString("definitionDigest"));
        Assertions.assertTrue(McpToolBuilder.buildFull(async).getJSONObject("_meta").getBooleanValue("asyncRun"));
        JSONObject summaryRow = page("applicant", null, 50).getJSONArray("apis").getJSONObject(0);
        Assertions.assertTrue(McpToolBuilder.buildSummary(summaryRow).getJSONObject("_meta").getBooleanValue("asyncRun"));
        Assertions.assertFalse(async.containsKey("dataOptDescJson"));
        Assertions.assertFalse(async.containsKey("schemaProps"));
    }

    @Test
    void listAndDetailShareAllAuthorizationAndPublicationFilters() {
        JSONArray rows = page("applicant", null, 50).getJSONArray("apis");
        Assertions.assertEquals(List.of("a01", "a02", "a03"), rows.stream().map(v -> ((JSONObject) v).getString("optApiId")).toList());
        for (String id : List.of("unpublished", "disabled", "deleted", "menu-only", "ungranted", "foreign-tenant", "foreign-app")) {
            Assertions.assertNull(service.getUserApiById("tenant", "applicant", "app", id), id);
        }
        Assertions.assertEquals("a01", service.getUserApiById("tenant", "applicant", "app", "a01").getString("optApiId"));
        Assertions.assertNull(service.getUserApiById("tenant", "applicant", "wrong-app", "a01"));
        Assertions.assertNull(service.getUserApiById("tenant", "outsider", "app", "a01"));
        Assertions.assertEquals(0, page("outsider", null, 50).getJSONArray("apis").size());
    }

    @Test
    void digestTracksPublishedGraphAndContractWithoutExposingGraph() {
        JSONObject before = service.getUserApiById("tenant", "applicant", "app", "a01");
        String digest = before.getString("definitionDigest");
        Assertions.assertTrue(digest.matches("[0-9a-f]{64}"));
        jdbc.update("update f_opt_api_info set data_opt_desc_json = ? where opt_api_id='a01'", "{\"sql\":\"select 1\"}");
        JSONObject after = service.getUserApiById("tenant", "applicant", "app", "a01");
        Assertions.assertNotEquals(digest, after.getString("definitionDigest"));
        Assertions.assertFalse(after.containsKey("dataOptDescJson"));
        jdbc.update("update f_opt_api_info set ext_props = ? where opt_api_id='a01'", "{\"params\":[]}");
        Assertions.assertNotEquals(after.getString("definitionDigest"),
            service.getUserApiById("tenant", "applicant", "app", "a01").getString("definitionDigest"));
    }

    @Test
    void cursorIsBoundedAndTotalCountDoesNotShrinkOnLaterPages() {
        JSONObject first = page("applicant", null, 2);
        Assertions.assertEquals(3, first.getIntValue("totalCount"));
        Assertions.assertEquals(2, first.getIntValue("returnedCount"));
        Assertions.assertEquals("a02", first.getString("nextCursor"));
        JSONObject last = page("applicant", first.getString("nextCursor"), 2);
        Assertions.assertEquals(3, last.getIntValue("totalCount"));
        Assertions.assertEquals(1, last.getIntValue("returnedCount"));
        Assertions.assertFalse(last.containsKey("nextCursor"));
        JSONObject exhausted = page("applicant", "a03", 2);
        Assertions.assertEquals(0, exhausted.getIntValue("returnedCount"));
        Assertions.assertFalse(exhausted.containsKey("nextCursor"));
        Assertions.assertEquals(1, page("applicant", null, -1).getIntValue("limit"));
    }

    @Test
    void hardLimitAppliesAtDatabasePageBoundary() {
        for (int i = 0; i < 220; i++) {
            String id = String.format("z%03d", i);
            jdbc.update("insert into f_opt_api_info (opt_api_id,opt_name,opt_desc,route_url,task_type,api_tag,top_unit,application_id,module_id,ext_props,is_deleted,opt_status,publish_time) values (?, ?, '', '/q', 'G', '', 'tenant', 'app', 'module', '{}', 'F', 'N', current_timestamp)", id, id);
            jdbc.update("insert into f_role_power values ('reader',?,'A')", id);
        }
        JSONObject page = page("applicant", null, 10000);
        Assertions.assertEquals(200, page.getJSONArray("apis").size());
        Assertions.assertEquals(223, page.getIntValue("totalCount"));
        Assertions.assertNotNull(page.getString("nextCursor"));
    }

    @Test
    void tenantMembershipFailureStopsBothListAndDetail() {
        security.when(() -> SecurityMetadata.assertTenantUser("tenant", "foreign-user"))
            .thenThrow(new ObjectException(403, "denied"));
        Assertions.assertThrows(ObjectException.class, () -> page("foreign-user", null, 50));
        Assertions.assertThrows(ObjectException.class, () -> service.getUserApiById("tenant", "foreign-user", "app", "a01"));
        Assertions.assertThrows(ObjectException.class, () -> service.listUserApplications("tenant", "foreign-user"));
        Assertions.assertThrows(ObjectException.class, () -> service.getUserApiById(null, "applicant", "app", "a01"));
    }

    @Test
    void queryFailuresCannotMasqueradeAsNoTools() {
        jdbc.execute("drop table f_role_power");
        Assertions.assertThrows(ObjectException.class, () -> page("applicant", null, 50));
        Assertions.assertThrows(ObjectException.class, () -> service.getUserApiById("tenant", "applicant", "app", "a01"));
    }

    @Test
    void applicationCountsUseTheSamePublishedApiVisibility() {
        JSONArray apps = service.listUserApplications("tenant", "applicant");
        Assertions.assertEquals(2, apps.size());
        Assertions.assertEquals("app", apps.getJSONObject(0).getString("applicationId"));
        Assertions.assertEquals(3, apps.getJSONObject(0).getIntValue("apiCount"));
        Assertions.assertEquals(1, apps.getJSONObject(1).getIntValue("apiCount"));
    }

    @Test
    void publishedApisWithoutAModuleStillHaveAuthorizedDetails() {
        jdbc.update("update f_opt_api_info set module_id = null where opt_api_id = 'a01'");
        Assertions.assertEquals("a01", service.getUserApiById("tenant", "applicant", "app", "a01").getString("optApiId"));
    }
}
