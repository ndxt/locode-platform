package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.engine.bizopt.hub.SchemaInspectOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.Statement;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** M1.4 真实 MySQL 验收：探查、受控 DDL、执行后复核。 */
class Stage1SchemaSyncIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String SOURCE_TABLE = "dde_acc_stage1_schema_source";
    private static final String TARGET_TABLE = "dde_acc_stage1_schema_target";
    private static final String TARGET_SERVICE_ID = "dde-acc-stage1-schema-target";

    private DataService targetService;

    @BeforeEach
    void setUpTables() {
        targetService = newDataService(TARGET_SERVICE_ID, 10);
        dataService().setTopUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT);
        targetService.setTopUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT);
        dropTableIfExists(SOURCE_TABLE);
        dropTable(targetService, TARGET_TABLE);
        executeDdl("CREATE TABLE " + SOURCE_TABLE
            + " (id BIGINT PRIMARY KEY, name VARCHAR(80) NOT NULL, amount INT NOT NULL DEFAULT 0)");
        executeDdl(targetService, "CREATE TABLE " + TARGET_TABLE
            + " (id BIGINT PRIMARY KEY, name VARCHAR(80) NOT NULL)");
    }

    @AfterEach
    void tearDownTables() {
        dropTableIfExists(SOURCE_TABLE);
        dropTable(targetService, TARGET_TABLE);
    }

    @Test
    void inspectExecuteAdditiveDdlAndReinspect() throws Exception {
        JSONObject source = inspect(dataService(), DEFAULT_SERVICE_ID);
        JSONObject targetBefore = inspect(targetService, TARGET_SERVICE_ID);
        assertTrue(hasColumn(source, SOURCE_TABLE, "amount"));
        assertFalse(hasColumn(targetBefore, TARGET_TABLE, "amount"));

        RunSqlOperation runSql = inject(new RunSqlOperation(), "metaDataCache",
            singleTableCache(null, targetService));
        inject(runSql, "messageSource", messageSource());
        JSONObject params = new JSONObject();
        params.put("databaseId", TARGET_SERVICE_ID);
        params.put("runSql", "ALTER TABLE " + TARGET_TABLE
            + " ADD COLUMN amount INT NOT NULL DEFAULT 0");
        params.put("runParams", new JSONObject().fluentPut("noop", ""));
        ResponseData ddlResponse = runInScope(runSql, new BizModel(),
            node("ddl", "sqlRun", params), contextWithSystemTenant());
        assertEquals(ResponseData.RESULT_OK, ddlResponse.getCode(), ddlResponse::getMessage);

        JSONObject targetAfter = inspect(targetService, TARGET_SERVICE_ID);
        assertTrue(hasColumn(targetAfter, TARGET_TABLE, "amount"),
            "DDL 后必须重新 schemaInspect，不能仅凭 executeUpdate 返回0确认");
    }

    private JSONObject inspect(DataService service, String databaseId) throws Exception {
        SchemaInspectOperation inspect = new SchemaInspectOperation(
            singleTableCache(null, service), messageSource());
        JSONObject params = new JSONObject();
        params.put("databaseId", databaseId);
        // MySQL 将数据库名作为 catalog，TABLE_SCHEM 通常为 null。
        params.put("catalog", "test");
        params.put("objectTypes", "TABLE");
        params.put("maxObjects", 200);
        params.put("includeColumns", true);
        params.put("includeIndexes", true);
        params.put("includeForeignKeys", true);
        BizModel model = new BizModel();
        ResponseData response = runInScope(inspect, model,
            node("inspect", "schemaInspect", params), contextWithSystemTenant());
        assertEquals(ResponseData.RESULT_OK, response.getCode(), response::getMessage);
        return (JSONObject) model.getDataSet("inspect");
    }

    private static boolean hasColumn(JSONObject result, String tableName, String columnName) {
        JSONArray tables = result.getJSONArray("tables");
        for (Object value : tables) {
            JSONObject table = (JSONObject) value;
            if (!tableName.equalsIgnoreCase(table.getString("name"))) continue;
            JSONArray columns = table.getJSONArray("columns");
            for (Object columnValue : columns) {
                JSONObject column = (JSONObject) columnValue;
                if (columnName.equalsIgnoreCase(column.getString("name"))) return true;
            }
        }
        return false;
    }

    private DataOptContext contextWithSystemTenant() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        IOptApiInfo apiInfo = mock(IOptApiInfo.class);
        when(apiInfo.getTopUnit()).thenReturn(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT);
        context.setOptApiInfo(apiInfo);
        return context;
    }

    private static void dropTable(DataService service, String table) {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(service);
             Statement stmt = conn.createStatement()) {
            stmt.execute("DROP TABLE IF EXISTS " + table);
            conn.commit();
        } catch (Exception e) {
            throw new AssertionError("DROP 失败: " + table, e);
        }
    }

    private static void executeDdl(DataService service, String sql) {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(service);
             Statement stmt = conn.createStatement()) {
            stmt.execute(sql);
            conn.commit();
        } catch (Exception e) {
            throw new AssertionError("DDL 失败: " + sql, e);
        }
    }
}
