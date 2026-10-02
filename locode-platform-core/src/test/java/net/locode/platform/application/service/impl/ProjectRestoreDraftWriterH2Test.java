package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;

import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.system.po.UserInfo;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Real native draft DAOs preserve current runtime receipts without accepting archived runtime. */
class ProjectRestoreDraftWriterH2Test {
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

    private static class Environment {
        final DriverManagerDataSource data = new DriverManagerDataSource("jdbc:h2:mem:restore_writer_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", "");
        final JdbcTemplate jdbc = new JdbcTemplate(data);
        final OptApiDraftDao apis = dao(new OptApiDraftDao(), OptApiDraft.class);
        final ModuleInfoDao modules = dao(new ModuleInfoDao(), ModuleInfo.class);
        final ProjectRestoreDraftWriter writer = new ProjectRestoreDraftWriter();
        final ProjectWriteGateManager gate = Mockito.mock(ProjectWriteGateManager.class);
        final ApplicationInfo application = new ApplicationInfo(); final UserInfo user = new UserInfo();
        final List<Map<String, Object>> formalBefore;

        Environment() {
            schema(jdbc, OptApiInfo.class);
            jdbc.update("insert into F_OPT_API_INFO(OPT_API_ID,OPT_NAME,LAST_RUN_TIME,NEXT_RUN_TIME) values(?,?,?,?)",
                    "formal-api", "Preserved formal API", new Date(1600000000000L), new Date(1600000060000L));
            formalBefore = jdbc.queryForList("select * from F_OPT_API_INFO order by OPT_API_ID");
            application.setApplicationId("B"); application.setTopUnit("tenant"); user.setUserCode("developer");
            ReflectionTestUtils.setField(writer, "apis", apis); ReflectionTestUtils.setField(writer, "modules", modules);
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

        void writeApi(JSONObject body) {
            writer.write(application, ProjectImportDefinition.of("api", JSONObject.of("optApiId", body.getString("optApiId")),
                    "DRAFT", "0", "PROJECT", "api", body), user);
            Mockito.verify(gate).requireScope("B", ProjectWriteGateManager.WriteMode.VERSION);
        }

        void assertRuntime(String id, Date last, Date next) {
            OptApiDraft actual = apis.getObjectById(id);
            Assertions.assertEquals(last, actual.getLastRunTime()); Assertions.assertEquals(next, actual.getNextRunTime());
            Map<String, Object> actualRow = jdbc.queryForMap("select LAST_RUN_TIME,NEXT_RUN_TIME from F_OPT_API_DRAFT where OPT_API_ID=?", id);
            Assertions.assertEquals(last, actualRow.get("LAST_RUN_TIME")); Assertions.assertEquals(next, actualRow.get("NEXT_RUN_TIME"));
        }

        void assertFormalPreserved() { Assertions.assertEquals(formalBefore, jdbc.queryForList("select * from F_OPT_API_INFO order by OPT_API_ID")); }

        <T extends BaseDaoImpl<?, ?>> T dao(T dao, Class<?> type) { schema(jdbc, type); dao.setDataSource(data); return dao; }
    }

    private static void schema(JdbcTemplate jdbc, Class<?> type) {
        List<String> columns = new ArrayList<>(), keys = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            Class<?> javaType = field.getType();
            String sqlType = javaType == JSONObject.class || javaType == JSONArray.class ? "clob"
                    : Date.class.isAssignableFrom(javaType) ? "timestamp" : javaType == Long.class || javaType == long.class ? "bigint"
                    : javaType == Integer.class || javaType == int.class ? "integer"
                    : javaType == Boolean.class || javaType == boolean.class ? "boolean" : "varchar(2000)";
            columns.add(column.name() + " " + sqlType); if (field.isAnnotationPresent(Id.class)) keys.add(column.name());
        }
        if (!keys.isEmpty()) columns.add("primary key(" + String.join(",", keys) + ")");
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + " (" + String.join(",", columns) + ")");
    }
}
