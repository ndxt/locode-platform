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
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** M1.3 项目水位模板真实库验收：窗口、重叠和目标 merge 幂等。 */
class Stage1WatermarkCompositionIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String SOURCE_TABLE = "dde_acc_stage1_wm_source";
    private static final String TARGET_TABLE = "dde_acc_stage1_wm_target";
    private static final String CHECKPOINT_TABLE = "dde_acc_stage1_wm_checkpoint";
    private static final String TARGET_TABLE_ID = "dde_acc_stage1_wm_target_meta";
    private static final String TARGET_SERVICE_ID = "dde-acc-stage1-wm-target";
    private static final String PIPELINE = "stage1-watermark";

    private DataService targetService;
    private QuerySqlOperation queryOperation;
    private WriteSqlOperation writeOperation;

    @BeforeEach
    void setUpTables() throws SQLException {
        targetService = newDataService(TARGET_SERVICE_ID, 20);
        dropTableIfExists(SOURCE_TABLE);
        dropTableIfExists(CHECKPOINT_TABLE);
        dropTable(targetService, TARGET_TABLE);
        executeDdl("CREATE TABLE " + SOURCE_TABLE
            + " (id BIGINT PRIMARY KEY, name VARCHAR(80) NOT NULL, updated_at DATETIME NOT NULL)");
        executeDdl("CREATE TABLE " + CHECKPOINT_TABLE
            + " (pipeline_key VARCHAR(128) PRIMARY KEY, last_watermark DATETIME NULL, expected_version BIGINT NOT NULL)");
        executeDdl(targetService, "CREATE TABLE " + TARGET_TABLE
            + " (id BIGINT PRIMARY KEY, name VARCHAR(80) NOT NULL, updated_at DATETIME NOT NULL)");

        Timestamp t0 = timestamp("2026-08-07T01:00:00Z");
        insertSource(1, "first", t0);
        insertSource(2, "second", Timestamp.from(t0.toInstant().plus(10, ChronoUnit.MINUTES)));
        insertCheckpoint(t0Instant().minus(1, ChronoUnit.HOURS), 0L);

        queryOperation = inject(new QuerySqlOperation(), "metaDataCache",
            singleTableCache(null, dataService()));
        inject(queryOperation, "messageSource", messageSource());
        MetaTable targetMeta = metaTable(TARGET_TABLE_ID, TARGET_TABLE, TARGET_SERVICE_ID,
            column("id", FieldType.LONG, true, null),
            column("name", FieldType.STRING, false, null),
            column("updated_at", FieldType.DATETIME, false, null));
        writeOperation = inject(new WriteSqlOperation(), "metaDataCache",
            singleTableCache(targetMeta, targetService));
        inject(writeOperation, "messageSource", messageSource());
    }

    @AfterEach
    void tearDownTables() {
        dropTableIfExists(SOURCE_TABLE);
        dropTableIfExists(CHECKPOINT_TABLE);
        dropTable(targetService, TARGET_TABLE);
    }

    @Test
    void overlapWindowCapturesLateRowWithoutDuplicateBusinessKeys() throws Exception {
        Timestamp firstUpper = timestamp("2026-08-07T01:20:00Z");
        runWindow(readCheckpoint().lastWatermark, firstUpper, 0);
        assertEquals(2, countRows(targetService, TARGET_TABLE));

        // 迟到行的更新时间早于上次上界；下一次使用重叠窗口仍应捕获它。
        insertSource(3, "late", timestamp("2026-08-07T01:15:00Z"));
        Checkpoint checkpoint = readCheckpoint();
        Timestamp overlapLower = new Timestamp(checkpoint.lastWatermark.getTime() - 30 * 60_000L);
        Timestamp secondUpper = timestamp("2026-08-07T02:00:00Z");
        runWindow(overlapLower, secondUpper, checkpoint.expectedVersion);

        assertEquals(3, countRows(targetService, TARGET_TABLE), "重叠窗口 + merge 应捕获迟到行且不重复");
        assertEquals(0, casCheckpoint(secondUpper, checkpoint.expectedVersion - 1),
            "错误版本推进水位必须失败");
    }

    private void runWindow(Timestamp lower, Timestamp upper, long expectedVersion) throws Exception {
        JSONObject params = new JSONObject();
        params.put("databaseId", DEFAULT_SERVICE_ID);
        params.put("querySql", "select id, name, updated_at from " + SOURCE_TABLE
            + " where updated_at > :lowerWatermark and updated_at <= :upperWatermark order by updated_at, id");
        JSONObject queryParams = new JSONObject();
        queryParams.put("lowerWatermark", lower);
        queryParams.put("upperWatermark", upper);
        params.put("queryParams", queryParams);
        params.put("isPaging", true);
        params.put("isReturnPageInfo", true);
        params.put("pageNo", 1);
        params.put("pageSize", 100);

        BizModel queryModel = new BizModel();
        ResponseData queryResponse = runInScope(queryOperation, queryModel,
            node("q", "sqlQuery", params), context());
        assertEquals(ResponseData.RESULT_OK, queryResponse.getCode(), queryResponse::getMessage);
        JSONObject page = (JSONObject) queryModel.getDataSet("q");
        JSONArray values = page.getJSONArray(PageQueryResult.OBJECT_LIST_LABEL);
        List<Map<String, Object>> rows = new ArrayList<>();
        if (values != null) {
            for (Object value : values) {
                rows.add(new HashMap<>((Map<String, Object>) value));
            }
        }
        BizModel writeModel = new BizModel();
        writeModel.putDataSet("rows", rows);
        ResponseData writeResponse = runInScope(writeOperation, writeModel, mergeNode(), context());
        assertEquals(ResponseData.RESULT_OK, writeResponse.getCode(), writeResponse::getMessage);
        assertEquals(1, casCheckpoint(upper, expectedVersion), "目标成功后水位应使用 CAS 推进");
    }

    private OptNode mergeNode() {
        JSONObject params = new JSONObject();
        params.put("tableId", TARGET_TABLE_ID);
        params.put("writeType", "merge");
        params.put("saveAsWhole", true);
        params.put("data", dataVariable("rows"));
        params.put("fieldMap", listAsMap(
            new String[]{"id", "id"},
            new String[]{"name", "name"},
            new String[]{"updated_at", "updatedAt"}));
        return node("w", "sqlWrite", params);
    }

    private Checkpoint readCheckpoint() throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             PreparedStatement statement = conn.prepareStatement(
                 "select last_watermark, expected_version from " + CHECKPOINT_TABLE + " where pipeline_key=?")) {
            statement.setString(1, PIPELINE);
            try (ResultSet result = statement.executeQuery()) {
                result.next();
                return new Checkpoint(result.getTimestamp(1), result.getLong(2));
            }
        }
    }

    private int casCheckpoint(Timestamp watermark, long expectedVersion) throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             PreparedStatement statement = conn.prepareStatement(
                 "update " + CHECKPOINT_TABLE
                     + " set last_watermark=?, expected_version=expected_version+1 where pipeline_key=? and expected_version=?")) {
            statement.setTimestamp(1, watermark);
            statement.setString(2, PIPELINE);
            statement.setLong(3, expectedVersion);
            int count = statement.executeUpdate();
            conn.commit();
            return count;
        }
    }

    private void insertCheckpoint(Instant watermark, long version) throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             PreparedStatement statement = conn.prepareStatement(
                 "insert into " + CHECKPOINT_TABLE + "(pipeline_key,last_watermark,expected_version) values(?,?,?)")) {
            statement.setString(1, PIPELINE);
            statement.setTimestamp(2, Timestamp.from(watermark));
            statement.setLong(3, version);
            statement.executeUpdate();
            conn.commit();
        }
    }

    private void insertSource(long id, String name, Timestamp updatedAt) throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             PreparedStatement statement = conn.prepareStatement(
                 "insert into " + SOURCE_TABLE + "(id,name,updated_at) values(?,?,?)")) {
            statement.setLong(1, id);
            statement.setString(2, name);
            statement.setTimestamp(3, updatedAt);
            statement.executeUpdate();
            conn.commit();
        }
    }

    private Instant t0Instant() {
        return timestamp("2026-08-07T01:00:00Z").toInstant();
    }

    private static Timestamp timestamp(String value) {
        return Timestamp.from(Instant.parse(value));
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
             ResultSet result = stmt.executeQuery("select count(*) from " + table)) {
            result.next();
            return result.getInt(1);
        } catch (SQLException e) {
            throw new AssertionError("COUNT 失败: " + table, e);
        }
    }

    private record Checkpoint(Timestamp lastWatermark, long expectedVersion) { }
}
