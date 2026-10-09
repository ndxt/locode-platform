package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;

import jakarta.persistence.Basic;
import jakarta.persistence.Column;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectRestoreApplyManager.Change;
import net.locode.platform.application.service.ProjectRestoreApplyManager.Decision;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.system.po.UserInfo;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Real native draft DAOs preserve current runtime receipts without accepting archived runtime. */
class ProjectRestoreDraftWriterH2Test {
    @Test
    void applicationRestoreReplacesTheCompleteSetupAndPreservesExplicitNulls() {
        Environment env = new Environment(); env.application.setAppName("Current app"); env.application.setProjectRevision(7L);
        env.application.setGeneration(2L); env.application.setGitConfigRevision(1L);
        env.applications.saveNewObject(env.application);
        JSONObject protectedSetup = JSONObject.of("groupId", "preserved-group", "nestedNull", null,
                "array", JSONArray.of(JSONObject.of("leaf", null), null));
        env.jdbc.update("update F_APPLICATION_INFO set APP_SET_UP=? where APPLICATION_ID='B'",
                com.alibaba.fastjson2.JSON.toJSONString(JSONObject.of("loginPage", JSONObject.of("source", "builtin", "id", "login-default"), "im", protectedSetup),
                        com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
        JSONObject body = JSONObject.of("applicationId", "B", "topUnit", "tenant", "appName", "Historical app", "appType", "D",
                "applicationDesc", null, "logoFileId", null, "appSetUp", JSONObject.of("loginPage", JSONObject.of("source", "builtin", "id", "login-default"), "heartbeat", null));
        env.writer.write(env.application, new ProjectImportDefinition(net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey.of("application",
                JSONObject.of("applicationId", "B")), "CURRENT", null, "PROJECT", null,
                new String(ProjectArchiveSupport.canonicalBytes(body), StandardCharsets.UTF_8)), env.user);
        ApplicationInfo actual = env.applications.getObjectById("B");
        Assertions.assertEquals("Historical app", actual.getAppName()); Assertions.assertEquals(body.getJSONObject("appSetUp"), actual.getAppSetUp());
        Assertions.assertFalse(actual.getAppSetUp().containsKey("im"));
        for (String field : List.of("heartbeat")) {
            Assertions.assertTrue(actual.getAppSetUp().containsKey(field)); Assertions.assertNull(actual.getAppSetUp().get(field));
        }
        Assertions.assertEquals("login-default", actual.getAppSetUp().getJSONObject("loginPage").getString("id"));
        Assertions.assertEquals(7L, actual.getProjectRevision()); Assertions.assertEquals(2L, actual.getGeneration());
        Assertions.assertEquals(1L, actual.getGitConfigRevision()); env.assertFormalPreserved();
    }

    @Test
    void applicationRestoreKeepsUnknownFieldsAndOldJsonTypesWithoutRunningRuntimeValidation() {
        Environment env = new Environment(); env.applications.saveNewObject(env.application);
        JSONObject setup = JSONObject.of("loginPage", "old-login-string", "i18n", true,
                "heartbeat", "old-string", "customExtension", JSONObject.of("enabled", false, "nullable", null,
                        "nested", JSONArray.of(JSONObject.of("value", null), null)));
        JSONObject body = ProjectRestoreDraftWriter.applicationBody(env.application); body.put("appSetUp", setup);
        env.writer.write(env.application, new ProjectImportDefinition(net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey.of("application",
                JSONObject.of("applicationId", "B")), "CURRENT", null, "PROJECT", null,
                new String(ProjectArchiveSupport.canonicalBytes(body), StandardCharsets.UTF_8)), env.user);
        Assertions.assertEquals(setup, env.applications.getObjectById("B").getAppSetUp());
        Assertions.assertEquals(setup, JSON.parseObject(env.jdbc.queryForObject("select APP_SET_UP from F_APPLICATION_INFO where APPLICATION_ID='B'", String.class)));
        env.assertFormalPreserved();
    }

    @Test
    void applicationRestoreDistinguishesNullSetupFromAnEmptyObject() {
        Environment env = new Environment(); env.application.setAppSetUp(JSONObject.of("currentOnly", true));
        env.applications.saveNewObject(env.application);
        JSONObject body = ProjectRestoreDraftWriter.applicationBody(env.application);
        body.put("appSetUp", null);
        env.writer.write(env.application, new ProjectImportDefinition(net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey.of("application",
                JSONObject.of("applicationId", "B")), "CURRENT", null, "PROJECT", null,
                new String(ProjectArchiveSupport.canonicalBytes(body), StandardCharsets.UTF_8)), env.user);
        Assertions.assertNull(env.applications.getObjectById("B").getAppSetUp());
        Assertions.assertNull(env.jdbc.queryForObject("select APP_SET_UP from F_APPLICATION_INFO where APPLICATION_ID='B'", String.class));
        body.put("appSetUp", new JSONObject());
        env.writer.write(env.application, new ProjectImportDefinition(net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey.of("application",
                JSONObject.of("applicationId", "B")), "CURRENT", null, "PROJECT", null,
                new String(ProjectArchiveSupport.canonicalBytes(body), StandardCharsets.UTF_8)), env.user);
        Assertions.assertEquals(new JSONObject(), env.applications.getObjectById("B").getAppSetUp());
        Assertions.assertEquals("{}", env.jdbc.queryForObject("select APP_SET_UP from F_APPLICATION_INFO where APPLICATION_ID='B'", String.class));
        env.assertFormalPreserved();
    }

    @Test
    void apiUpdateRestoresExplicitNullPublicationAndLazyDesignFields() {
        Environment env = new Environment(); Date last = new Date(1700000001000L), next = new Date(1700000061000L);
        env.insertApi("original-api", last, next);
        OptApiDraft current = env.apis.getObjectById("original-api");
        current.setPublishTime(new Date(1700000080000L)); current.setExtProps(JSONObject.of("current", true));
        current.setSchemaProps(JSONObject.of("current", true)); current.setFakeData("Current fake data");
        env.apis.updateObject(current);
        JSONObject body = env.apiBody("original-api");
        body.put("publishTime", null); body.put("optDesc", null); body.put("extProps", null); body.put("fakeData", null);
        body.put("schemaProps", JSONObject.of("historical", true));
        body.put("dataOptDescJson", JSONObject.of("nativeScript", "return '" + "historical正文".repeat(500) + "';"));
        env.writeApi(body);
        OptApiDraft actual = env.apis.getObjectById("original-api");
        Assertions.assertNull(actual.getPublishTime()); Assertions.assertNull(actual.getOptDesc());
        Assertions.assertNull(actual.getExtProps()); Assertions.assertNull(actual.getFakeData());
        Assertions.assertEquals(body.getJSONObject("schemaProps"), actual.getSchemaProps());
        Assertions.assertEquals(body.getJSONObject("dataOptDescJson"), actual.getDataOptDescJson());
        Assertions.assertNull(env.jdbc.queryForObject("select PUBLISH_TIME from F_OPT_API_DRAFT where OPT_API_ID=?", Date.class, "original-api"));
        env.assertRuntime("original-api", last, next); env.assertFormalPreserved();
    }

    @Test
    void pageUpdateRestoresExplicitNullPublicationAndLazyDesignFields() {
        Environment env = new Environment(); env.insertPage("original-page");
        JSONObject body = env.pageBody("original-page");
        body.put("publishTime", null); body.put("modelComment", null);
        body.put("appPageDefinition", null); body.put("dataStructure", null);
        body.put("pageDefinition", JSONObject.of("nativeText", "historical正文".repeat(500)));
        env.writePage(body);
        PageDraft actual = env.pages.getObjectById("original-page");
        Assertions.assertNull(actual.getPublishTime()); Assertions.assertNull(actual.getModelComment());
        Assertions.assertNull(actual.getAppPageDefinition()); Assertions.assertNull(actual.getDataStructure());
        Assertions.assertEquals(body.getJSONObject("pageDefinition"), actual.getPageDefinition());
        Assertions.assertEquals("original-page", actual.getPageId()); Assertions.assertEquals("B", actual.getApplicationId());
        Assertions.assertEquals("original-module", actual.getModuleId()); Assertions.assertEquals("tenant", actual.getTopUnit());
        Assertions.assertEquals("developer", actual.getLastUpdator());
        Assertions.assertNull(env.jdbc.queryForObject("select PUBLISH_TIME from F_PAGE_DRAFT where PAGE_ID=?", Date.class, "original-page"));
        env.assertFormalPreserved();
    }

    @Test
    void pageCreateAndUpdatePersistAllObjectFieldsWithNestedNullsAndExactReactText() {
        Environment env = new Environment();
        String source = "export default () => <div>historical正文</div>;\r\n";
        JSONObject desktop = JSONObject.of("config", JSONObject.of("type", "react-page", "source", source,
                "modules", JSONObject.of("./main.tsx", "export const value = null;\r\n")), "nullable", null);
        JSONObject mobile = JSONObject.of("body", JSONArray.of(JSONObject.of("text", "移动正文", "nullable", null)));
        JSONObject structure = JSONObject.of("state", JSONObject.of("initial", null), "script", "return null;\r\n");
        JSONObject body = env.pageBody("new-page"); body.put("pageDefinition", desktop);
        body.put("appPageDefinition", mobile); body.put("dataStructure", structure);
        for (int pass = 0; pass < 2; pass++) {
            env.writePage(body);
            PageDraft actual = env.pages.getObjectById("new-page");
            Assertions.assertEquals(desktop, actual.getPageDefinition());
            Assertions.assertEquals(mobile, actual.getAppPageDefinition());
            Assertions.assertEquals(structure, actual.getDataStructure());
            Assertions.assertEquals(source, actual.getPageDefinition().getJSONObject("config").getString("source"));
            Assertions.assertTrue(actual.getPageDefinition().containsKey("nullable"));
            Assertions.assertTrue(actual.getAppPageDefinition().getJSONArray("body").getJSONObject(0).containsKey("nullable"));
            Assertions.assertTrue(actual.getDataStructure().getJSONObject("state").containsKey("initial"));
            Assertions.assertEquals(desktop, JSON.parseObject(env.jdbc.queryForObject("select PAGE_DEFINITION from F_PAGE_DRAFT where PAGE_ID='new-page'", String.class)));
            Assertions.assertEquals(mobile, JSON.parseObject(env.jdbc.queryForObject("select APP_PAGE_DEFINITION from F_PAGE_DRAFT where PAGE_ID='new-page'", String.class)));
            Assertions.assertEquals(structure, JSON.parseObject(env.jdbc.queryForObject("select DATA_STRUCTURE from F_PAGE_DRAFT where PAGE_ID='new-page'", String.class)));
            if (pass == 0) desktop.put("updated", true);
        }
        env.assertFormalPreserved();
    }

    @Test
    void omittedNativeFieldsDoNotBecomeNullOrConstructorDefaultsDuringRestore() {
        Environment env = new Environment(); Date published = new Date(1700000080000L);
        env.insertApi("original-api", null, null); env.insertPage("original-page");
        OptApiDraft current = env.apis.getObjectById("original-api");
        current.setPublishTime(published); current.setOptStatus("F"); current.setLogLevel(7); current.setBufferFreshPeriod(15);
        current.setDataOptDescJson(JSONObject.of("preserved", true)); env.apis.updateObject(current);
        JSONObject api = JSONObject.of("optApiId", "original-api", "optName", "Restored name", "unmappedArchiveField", null);
        env.writeApi(api);
        OptApiDraft actualApi = env.apis.getObjectById("original-api");
        Assertions.assertEquals("Restored name", actualApi.getOptName()); Assertions.assertEquals(published, actualApi.getPublishTime());
        Assertions.assertEquals("F", actualApi.getOptStatus()); Assertions.assertEquals(7, actualApi.getLogLevel());
        Assertions.assertEquals(15, actualApi.getBufferFreshPeriod());
        Assertions.assertEquals(JSONObject.of("preserved", true), actualApi.getDataOptDescJson());
        Assertions.assertEquals("B", actualApi.getApplicationId()); Assertions.assertEquals("original-module", actualApi.getModuleId());
        JSONObject page = JSONObject.of("pageId", "original-page", "pageName", "Restored name");
        env.writePage(page);
        PageDraft actualPage = env.pages.getObjectById("original-page");
        Assertions.assertEquals("Restored name", actualPage.getPageName()); Assertions.assertEquals(published, actualPage.getPublishTime());
        Assertions.assertEquals(JSONObject.of("text", "Current page body"), actualPage.getPageDefinition());
        Assertions.assertEquals(JSONObject.of("text", "Current mobile body"), actualPage.getAppPageDefinition());
        Assertions.assertEquals(JSONObject.of("text", "Current structure"), actualPage.getDataStructure());
        Assertions.assertEquals("B", actualPage.getApplicationId()); Assertions.assertEquals("original-module", actualPage.getModuleId());
        env.assertFormalPreserved();
    }

    @Test
    void apiCreatePreservesConstructorDefaultsOnlyForOmittedFieldsAndKeepsNestedJsonNulls() {
        Environment env = new Environment();
        env.jdbc.execute("alter table F_OPT_API_DRAFT alter column OPT_STATUS set default 'fallback'");
        env.jdbc.execute("alter table F_OPT_API_DRAFT alter column IS_DELETED set default true");
        JSONObject defaults = env.apiBody("defaults-api"); defaults.remove("deleted"); env.writeApi(defaults);
        OptApiDraft defaultRow = env.apis.getObjectById("defaults-api");
        Assertions.assertEquals("N", defaultRow.getOptStatus()); Assertions.assertEquals(1, defaultRow.getLogLevel());
        Assertions.assertEquals(-1, defaultRow.getBufferFreshPeriodType()); Assertions.assertFalse(defaultRow.isDeleted());
        JSONObject explicit = env.apiBody("explicit-api");
        explicit.put("optStatus", null); explicit.put("deleted", null); explicit.put("publishTime", null);
        explicit.put("extProps", JSONObject.of("nestedNull", null, "nestedMap", JSONObject.of("leaf", null),
                "array", JSONArray.of(JSONObject.of("leaf", null), null)));
        env.writer.write(env.application, env.definition("api", "optApiId", explicit), env.user);
        OptApiDraft actual = env.apis.getObjectById("explicit-api");
        Assertions.assertNull(actual.getOptStatus()); Assertions.assertNull(actual.getPublishTime());
        Assertions.assertNull(env.jdbc.queryForObject("select IS_DELETED from F_OPT_API_DRAFT where OPT_API_ID=?", Boolean.class, "explicit-api"));
        Assertions.assertEquals(explicit.getJSONObject("extProps"), actual.getExtProps());
        env.assertRuntime("explicit-api", null, null); env.assertFormalPreserved();
    }

    @Test
    void apiUpdateRestoresDesignWhilePreservingBothExistingRuntimeReceipts() {
        Environment env = new Environment(); Date last = new Date(1700000001000L), next = new Date(1700000061000L);
        env.insertApi("original-api", last, next);
        JSONObject body = env.apiBody("original-api");
        env.writeApi(body);
        env.assertRuntime("original-api", last, next);
        OptApiDraft actual = env.apis.getObjectById("original-api");
        Assertions.assertEquals("Historical design", actual.getOptDesc());
        Assertions.assertEquals(body.getJSONObject("dataOptDescJson"), actual.getDataOptDescJson());
        Assertions.assertEquals("0 0 8 * * ?", actual.getTaskCron());
        Assertions.assertEquals("T", actual.getTaskType());
        Assertions.assertEquals("developer", actual.getLastUpdator());
        Assertions.assertFalse(body.containsKey("lastRunTime")); Assertions.assertFalse(body.containsKey("nextRunTime"));
        env.assertFormalPreserved();
    }

    @Test
    void forgedArchiveReceiptsCannotOverwriteExistingNonNullOrNullRuntime() {
        Environment env = new Environment(); Date last = new Date(1700000002000L);
        env.insertApi("original-api", last, null);
        JSONObject body = env.apiBody("original-api");
        body.put("lastRunTime", new Date(1800000000000L)); body.put("nextRunTime", new Date(1800000060000L));
        env.writeApi(body);
        env.assertRuntime("original-api", last, null);
        Assertions.assertEquals("Historical design", env.apis.getObjectById("original-api").getOptDesc());
        Assertions.assertEquals(new Date(1800000000000L), body.getDate("lastRunTime"), "The caller's original archive body remains intact");
        env.assertFormalPreserved();
    }

    @Test
    void apiUpdatePreservesTwoNullReceiptsInsteadOfImportingArchivedRuntime() {
        Environment env = new Environment(); env.insertApi("original-api", null, null);
        JSONObject body = env.apiBody("original-api");
        body.put("lastRunTime", new Date(1800000001000L)); body.put("nextRunTime", new Date(1800000061000L));
        env.writeApi(body);
        env.assertRuntime("original-api", null, null);
        env.assertFormalPreserved();
    }

    @Test
    void apiCreateKeepsSchedulingDesignButNeverRestoresRuntimeReceipts() {
        Environment env = new Environment(); JSONObject body = env.apiBody("new-api");
        body.put("lastRunTime", new Date(1800000002000L)); body.put("nextRunTime", new Date(1800000062000L));
        env.writeApi(body);
        env.assertRuntime("new-api", null, null);
        OptApiDraft created = env.apis.getObjectById("new-api");
        Assertions.assertEquals("T", created.getTaskType()); Assertions.assertEquals("0 0 8 * * ?", created.getTaskCron());
        Assertions.assertEquals("Historical design", created.getOptDesc()); Assertions.assertEquals("new-api", created.getOptApiId());
        Assertions.assertEquals(body.getJSONObject("dataOptDescJson"), created.getDataOptDescJson());
        env.assertFormalPreserved();
    }

    @Test
    void otherDomainUpsertStillUpdatesTheNativeDtoWithoutChangingAnyApiRow() {
        Environment env = new Environment(); Date last = new Date(1700000003000L), next = new Date(1700000063000L);
        env.insertApi("original-api", last, next);
        Map<String, Object> before = env.jdbc.queryForMap("select * from F_OPT_API_DRAFT where OPT_API_ID='original-api'");
        ModuleInfo module = new ModuleInfo(); module.setModuleId("original-module"); module.setApplicationId("B");
        module.setModuleType("O"); module.setModuleName("Current module"); env.modules.saveNewObject(module);
        JSONObject body = ProjectSnapshotDatabaseLoader.entity(module); body.put("moduleName", "Historical module");
        env.writer.write(env.application, ProjectImportDefinition.of("module", JSONObject.of("moduleId", "original-module"),
                "CURRENT", null, "PROJECT", null, body), env.user);
        Assertions.assertEquals("Historical module", env.modules.getObjectById("original-module").getModuleName());
        Assertions.assertEquals("developer", env.modules.getObjectById("original-module").getLastUpdator());
        Assertions.assertEquals(before, env.jdbc.queryForMap("select * from F_OPT_API_DRAFT where OPT_API_ID='original-api'"));
        env.assertFormalPreserved();
    }

    @Test
    void tableDraftRestorePreservesHistoricalNamePublishStatusAndJsonWithoutChangingFormalTables() {
        for (String archivedStatus : new String[]{"S", null}) {
            Environment env = new Environment();
            TableStructDao tables = env.dao(new TableStructDao(), TableStruct.class);
            ApplicationResourcesDao resources = env.dao(new ApplicationResourcesDao(), ApplicationResources.class);
            ApplicationResourcesManager permissions = Mockito.mock(ApplicationResourcesManager.class);
            ReflectionTestUtils.setField(env.writer, "tables", tables);
            ReflectionTestUtils.setField(env.writer, "resources", resources);
            ReflectionTestUtils.setField(env.writer, "resourcePermissions", permissions);
            ApplicationResources binding = new ApplicationResources();
            binding.setApplicationId("B"); binding.setTopUnit("tenant"); binding.setResourceId("original-service");
            binding.setResourceType(ApplicationResources.RES_TYPE_DATA_SERVICE); binding.setAssociationType("W");
            resources.saveNewObject(binding);
            ApplicationResources currentBinding = new ApplicationResources(); currentBinding.setApplicationId("B"); currentBinding.setTopUnit("tenant");
            currentBinding.setResourceId("current-service"); currentBinding.setResourceType(ApplicationResources.RES_TYPE_DATA_SERVICE); currentBinding.setAssociationType("W"); resources.saveNewObject(currentBinding);
            TableStruct current = new TableStruct(); current.setTableId("original-table");
            current.setServiceId("current-service"); current.setTableName("CURRENT_TABLE");
            current.setPublishStatus("W"); current.setMetadataJson(JSONObject.of("current", true));
            tables.saveNewObject(current);
            TableStruct sameName = new TableStruct(); sameName.setTableId("other-draft-table"); sameName.setServiceId("original-service"); sameName.setTableName("HISTORICAL_TABLE"); sameName.setPublishStatus("N"); tables.saveNewObject(sameName);
            schema(env.jdbc, MetaTable.class);
            env.jdbc.update("insert into F_META_TABLE(TABLE_ID,SERVICE_ID,TABLE_NAME,TABLE_STATE,TABLE_COMMENT) values(?,?,?,?,?)",
                    "original-table", "original-service", "CURRENT_TABLE", "S", "Preserved formal metadata");
            env.jdbc.update("insert into F_META_TABLE(TABLE_ID,SERVICE_ID,TABLE_NAME,TABLE_STATE,TABLE_COMMENT) values(?,?,?,?,?)",
                    "other-formal-table", "original-service", "HISTORICAL_TABLE", "S", "Preserved second formal metadata");
            List<Map<String, Object>> formalBefore = env.jdbc.queryForList("select * from F_META_TABLE order by TABLE_ID");
            JSONObject metadata = JSONObject.of("oldExtension", JSONObject.of("nullable", null),
                    "columns", JSONArray.of(JSONObject.of("columnName", "old_MixedName", "fieldType", "historical-type", "defaultValue", null)));
            JSONObject body = JSONObject.of("tableId", "original-table", "serviceId", "original-service",
                    "tableName", "HISTORICAL_TABLE", "publishStatus", archivedStatus, "tableType", "T",
                    "metadataJson", metadata, "tableComment", null, "sourceId", "original-source");
            ProjectImportDefinition desired = env.definition("table", "tableId", body);
            TypedKey key = desired.sourceKey();
            Change change = new Change(key, Decision.UPDATE, "0".repeat(64));
            for (boolean lock : List.of(false, true)) {
                env.writer.assertSafeChanges(env.application, List.of(change), Map.of(key, desired), env.user, lock);
            }
            env.writer.write(env.application, desired, env.user);
            TableStruct actual = tables.getObjectById("original-table");
            Assertions.assertEquals("original-table", actual.getTableId());
            Assertions.assertEquals("original-service", actual.getServiceId());
            Assertions.assertEquals("HISTORICAL_TABLE", actual.getTableName());
            Assertions.assertEquals(archivedStatus, actual.getPublishStatus());
            Assertions.assertEquals("original-source", actual.getSourceId());
            Assertions.assertNull(actual.getTableComment());
            Assertions.assertEquals(metadata, actual.getMetadataJson());
            Assertions.assertEquals(metadata, JSON.parseObject(env.jdbc.queryForObject(
                    "select COLUMN_FIELD_JSON from F_TABLE_STRUCT where TABLE_ID='original-table'", String.class)));
            Assertions.assertEquals(archivedStatus, env.jdbc.queryForObject(
                    "select PUBLISH_STATUS from F_TABLE_STRUCT where TABLE_ID='original-table'", String.class));
            Assertions.assertEquals(formalBefore, env.jdbc.queryForList("select * from F_META_TABLE order by TABLE_ID"));
            Mockito.verify(permissions, Mockito.times(2)).assertDataServicePower("original-service", "developer");
            Mockito.verify(permissions, Mockito.times(2)).assertDataServicePower("current-service", "developer");
            env.assertFormalPreserved();
        }
    }

    private static class Environment {
        final DriverManagerDataSource data = new DriverManagerDataSource("jdbc:h2:mem:restore_writer_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", "");
        final JdbcTemplate jdbc = new JdbcTemplate(data);
        final ApplicationInfoDao applications = dao(new ApplicationInfoDao(), ApplicationInfo.class);
        final OptApiDraftDao apis = dao(new OptApiDraftDao(), OptApiDraft.class);
        final PageDraftDao pages = dao(new PageDraftDao(), PageDraft.class);
        final ModuleInfoDao modules = dao(new ModuleInfoDao(), ModuleInfo.class);
        final ProjectRestoreDraftWriter writer = new ProjectRestoreDraftWriter();
        final ProjectWriteGateManager gate = Mockito.mock(ProjectWriteGateManager.class);
        final ApplicationInfo application = new ApplicationInfo(); final UserInfo user = new UserInfo();
        final List<Map<String, Object>> formalBefore;
        final List<Map<String, Object>> formalPagesBefore;

        Environment() {
            schema(jdbc, OptApiInfo.class);
            jdbc.update("insert into F_OPT_API_INFO(OPT_API_ID,OPT_NAME,LAST_RUN_TIME,NEXT_RUN_TIME) values(?,?,?,?)",
                    "formal-api", "Preserved formal API", new Date(1600000000000L), new Date(1600000060000L));
            formalBefore = jdbc.queryForList("select * from F_OPT_API_INFO order by OPT_API_ID");
            schema(jdbc, PageDefine.class);
            jdbc.update("insert into F_PAGE_DEFINE(PAGE_ID,PAGE_NAME,PUBLISH_TIME) values(?,?,?)",
                    "formal-page", "Preserved formal page", new Date(1600000000000L));
            formalPagesBefore = jdbc.queryForList("select * from F_PAGE_DEFINE order by PAGE_ID");
            application.setApplicationId("B"); application.setTopUnit("tenant"); user.setUserCode("developer");
            ReflectionTestUtils.setField(writer, "apis", apis); ReflectionTestUtils.setField(writer, "pages", pages);
            ReflectionTestUtils.setField(writer, "applications", applications);
            ReflectionTestUtils.setField(writer, "modules", modules);
            ReflectionTestUtils.setField(writer, "gate", gate);
        }

        void insertApi(String id, Date last, Date next) {
            OptApiDraft row = apiBody(id).toJavaObject(OptApiDraft.class); row.setOptDesc("Current design");
            row.setLastRunTime(last); row.setNextRunTime(next); apis.saveNewObject(row);
        }

        JSONObject apiBody(String id) {
            return JSONObject.of("optApiId", id, "applicationId", "B", "topUnit", "tenant", "moduleId", "original-module",
                    "optName", "Restore scheduling draft", "optDesc", "Historical design", "taskType", "T", "taskCron", "0 0 8 * * ?",
                    "dataOptDescJson", JSONObject.of("nativeScript", "return 'source-id is ordinary text';", "nodes", new JSONArray()),
                    "sourceId", id, "deleted", false, "asyncRun", false);
        }

        void insertPage(String id) { pages.saveNewObject(pageBody(id).toJavaObject(PageDraft.class)); }

        JSONObject pageBody(String id) {
            return JSONObject.of("pageId", id, "pageName", "Restore page draft", "applicationId", "B", "topUnit", "tenant",
                    "moduleId", "original-module", "publishTime", new Date(1700000080000L), "modelComment", "Current comment",
                    "pageDefinition", JSONObject.of("text", "Current page body"), "appPageDefinition", JSONObject.of("text", "Current mobile body"), "dataStructure", JSONObject.of("text", "Current structure"),
                    "sourceId", id, "deleted", false);
        }

        void writePage(JSONObject body) {
            writer.write(application, definition("page", "pageId", body), user);
        }

        void writeApi(JSONObject body) {
            writer.write(application, definition("api", "optApiId", body), user);
            Mockito.verify(gate).requireScope("B", ProjectWriteGateManager.WriteMode.VERSION);
        }

        ProjectImportDefinition definition(String kind, String field, JSONObject body) {
            return new ProjectImportDefinition(net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey.of(kind,
                    JSONObject.of(field, body.getString(field))), "DRAFT", "0", "PROJECT", kind,
                    new String(ProjectArchiveSupport.canonicalBytes(body), StandardCharsets.UTF_8));
        }

        void assertRuntime(String id, Date last, Date next) {
            OptApiDraft actual = apis.getObjectById(id);
            Assertions.assertEquals(last, actual.getLastRunTime()); Assertions.assertEquals(next, actual.getNextRunTime());
            Map<String, Object> actualRow = jdbc.queryForMap("select LAST_RUN_TIME,NEXT_RUN_TIME from F_OPT_API_DRAFT where OPT_API_ID=?", id);
            Assertions.assertEquals(last, actualRow.get("LAST_RUN_TIME")); Assertions.assertEquals(next, actualRow.get("NEXT_RUN_TIME"));
        }

        void assertFormalPreserved() {
            Assertions.assertEquals(formalBefore, jdbc.queryForList("select * from F_OPT_API_INFO order by OPT_API_ID"));
            Assertions.assertEquals(formalPagesBefore, jdbc.queryForList("select * from F_PAGE_DEFINE order by PAGE_ID"));
        }

        <T extends BaseDaoImpl<?, ?>> T dao(T dao, Class<?> type) { schema(jdbc, type); dao.setDataSource(data); return dao; }
    }

    private static void schema(JdbcTemplate jdbc, Class<?> type) {
        List<String> columns = new ArrayList<>(), keys = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            Class<?> javaType = field.getType();
            Basic basic = field.getAnnotation(Basic.class);
            String sqlType = javaType == JSONObject.class || javaType == JSONArray.class
                    || javaType == String.class && basic != null && basic.fetch() == FetchType.LAZY ? "clob"
                    : Date.class.isAssignableFrom(javaType) ? "timestamp" : javaType == Long.class || javaType == long.class ? "bigint"
                    : javaType == Integer.class || javaType == int.class ? "integer"
                    : javaType == Boolean.class || javaType == boolean.class ? "boolean" : "varchar(2000)";
            columns.add(column.name() + " " + sqlType); if (field.isAnnotationPresent(Id.class)) keys.add(column.name());
        }
        if (!keys.isEmpty()) columns.add("primary key(" + String.join(",", keys) + ")");
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + " (" + String.join(",", columns) + ")");
    }
}
