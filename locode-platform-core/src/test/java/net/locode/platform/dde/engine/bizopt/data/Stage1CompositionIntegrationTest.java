package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * M1.2 组合模板真实 MySQL 验收：sqlQuery 页批 → sqlWrite merge。
 * 测试不注册 dataSync 节点，证明阶段1首期可以用现有算子完成可重跑全量同步。
 */
@Tag("middle-platform")
class Stage1CompositionIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String SOURCE_TABLE = "dde_acc_stage1_source";
    private static final String TARGET_TABLE = "dde_acc_stage1_target";
    private static final String TARGET_TABLE_ID = "dde_acc_stage1_target_meta";
    private static final String TARGET_SERVICE_ID = "dde-acc-stage1-target";

    private DataService targetService;
    private QuerySqlOperation queryOperation;
    private WriteSqlOperation writeOperation;

    @BeforeEach
    void setUpTables() throws SQLException {
        targetService = newDataService(TARGET_SERVICE_ID, 20);
        dropTableIfExists(SOURCE_TABLE);
        dropTable(targetService, TARGET_TABLE);
        executeDdl("CREATE TABLE " + SOURCE_TABLE
            + " (id BIGINT PRIMARY KEY, name VARCHAR(80) NOT NULL, amount INT NOT NULL)");
        executeDdl(targetService, "CREATE TABLE " + TARGET_TABLE
            + " (id BIGINT PRIMARY KEY, name VARCHAR(80) NOT NULL, amount INT NOT NULL)");
        seedSource(100);

        queryOperation = inject(new QuerySqlOperation(), "metaDataCache",
            singleTableCache(null, dataService()));
        inject(queryOperation, "messageSource", messageSource());

        MetaTable targetMeta = metaTable(TARGET_TABLE_ID, TARGET_TABLE, TARGET_SERVICE_ID,
            column("id", FieldType.LONG, true, null),
            column("name", FieldType.STRING, false, null),
            column("amount", FieldType.INTEGER, false, null));
        writeOperation = inject(new WriteSqlOperation(), "metaDataCache",
            singleTableCache(targetMeta, targetService));
        inject(writeOperation, "messageSource", messageSource());
    }

    @AfterEach
    void tearDownTables() {
        dropTableIfExists(SOURCE_TABLE);
        dropTable(targetService, TARGET_TABLE);
    }

    @Test
    void pagedQueryAndMergeWriteAreRepeatable() throws Exception {
        runSync("select id, name, amount from " + SOURCE_TABLE + " order by id", 25);
        assertEquals(100, countRows(targetService, TARGET_TABLE));

        executeDdl("UPDATE " + SOURCE_TABLE + " SET name='changed-42' WHERE id=42");
        runSync("select id, name, amount from " + SOURCE_TABLE + " order by id", 25);

        assertEquals(100, countRows(targetService, TARGET_TABLE),
            "重复同步必须保持目标业务键唯一");
        assertEquals("changed-42", findTargetName(42L));
    }

    private void runSync(String sql, int pageSize) throws Exception {
        for (int pageNo = 1; ; pageNo++) {
            JSONObject params = new JSONObject();
            params.put("databaseId", DEFAULT_SERVICE_ID);
            params.put("querySql", sql);
            params.put("isPaging", true);
            params.put("isReturnPageInfo", true);
            params.put("pageNo", pageNo);
            params.put("pageSize", pageSize);

            BizModel queryModel = new BizModel();
            ResponseData queryResponse = runInScope(queryOperation, queryModel,
                node("q", "sqlQuery", params), context());
            assertEquals(ResponseData.RESULT_OK, queryResponse.getCode(), queryResponse::getMessage);
            JSONObject page = (JSONObject) queryModel.getDataSet("q");
            JSONArray values = page.getJSONArray(PageQueryResult.OBJECT_LIST_LABEL);
            if (values == null || values.isEmpty()) {
                return;
            }

            List<Map<String, Object>> rows = new ArrayList<>(values.size());
            for (Object value : values) {
                rows.add(new HashMap<>((Map<String, Object>) value));
            }
            BizModel writeModel = new BizModel();
            writeModel.putDataSet("rows", rows);
            ResponseData writeResponse = runInScope(writeOperation, writeModel,
                mergeNode(), context());
            assertEquals(ResponseData.RESULT_OK, writeResponse.getCode(), writeResponse::getMessage);
        }
    }

    private OptNode mergeNode() {
        JSONObject params = new JSONObject();
        params.put("tableId", TARGET_TABLE_ID);
        params.put("writeType", "merge");
        params.put("saveAsWhole", true);
        params.put("batchSize", 25);
        params.put("data", dataVariable("rows"));
        params.put("fieldMap", listAsMap(
            new String[]{"id", "id"},
            new String[]{"name", "name"},
            new String[]{"amount", "amount"}));
        return node("w", "sqlWrite", params);
    }

    private void seedSource(int count) throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement()) {
            for (int i = 1; i <= count; i++) {
                stmt.addBatch("INSERT INTO " + SOURCE_TABLE + "(id,name,amount) VALUES ("
                    + i + ",'item-" + i + "'," + (i * 10) + ")");
            }
            stmt.executeBatch();
            conn.commit();
        }
    }

    private String findTargetName(long id) throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(targetService);
             java.sql.PreparedStatement statement = conn.prepareStatement(
                 "select name from " + TARGET_TABLE + " where id=?")) {
            statement.setLong(1, id);
            try (java.sql.ResultSet result = statement.executeQuery()) {
                assertNotNull(result);
                result.next();
                return result.getString(1);
            }
        }
    }

    private static void dropTable(DataService service, String table) {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(service);
             Statement stmt = conn.createStatement()) {
            stmt.execute("DROP TABLE IF EXISTS " + table);
            conn.commit();
        } catch (SQLException e) {
            throw new AssertionError("DROP 失败: " + table, e);
        }
    }

    private static void executeDdl(DataService service, String sql) {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(service);
             Statement stmt = conn.createStatement()) {
            stmt.execute(sql);
            conn.commit();
        } catch (SQLException e) {
            throw new AssertionError("DDL 执行失败: " + sql, e);
        }
    }

    private static int countRows(DataService service, String table) {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(service);
             Statement stmt = conn.createStatement();
             java.sql.ResultSet result = stmt.executeQuery("select count(*) from " + table)) {
            result.next();
            return result.getInt(1);
        } catch (SQLException e) {
            throw new AssertionError("COUNT 失败: " + table, e);
        }
    }
}
