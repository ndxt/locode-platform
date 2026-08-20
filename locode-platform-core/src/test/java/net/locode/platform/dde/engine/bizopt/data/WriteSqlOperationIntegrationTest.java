package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.MetaTable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.sql.SQLException;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

/**
 * sqlWrite 真实 MySQL 集成测试（工作流 A1）。
 *
 * <p>验证四写类型、generated keys 回填、batch 事务边界（{@code batch+continue} 批边界回滚后继续、
 * {@code flow+continue} 非法）、batchSize 配置、逐行结果标记、输入同形输出。
 * 对照《phase1-batch §12》验收标准。
 */
class WriteSqlOperationIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String TABLE = "dde_fix_write";
    private static final String TABLE_ID = "t_user_acc";
    private static final String RESULT_TAG = "__rmdb_writer_result";
    private static final String RESULT_MSG_TAG = "__rmdb_writer_result_msg";

    private WriteSqlOperation operation;
    private MetaTable table;

    @BeforeEach
    void setUpTable() {
        dropTableIfExists(TABLE);
        executeDdl("CREATE TABLE " + TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50) UNIQUE, age INT)");
        table = metaTable(TABLE_ID, TABLE, DEFAULT_SERVICE_ID,
            column("id", FieldType.LONG, true, "A"),
            column("name", FieldType.STRING, false, null),
            column("age", FieldType.INTEGER, false, null));
        operation = inject(new WriteSqlOperation(), "metaDataCache",
            singleTableCache(table, dataService()));
        inject(operation, "messageSource", messageSource());
    }

    @AfterEach
    void dropTable() {
        dropTableIfExists(TABLE);
    }

    /**
     * 连通性与 generated keys 冒烟：insert 整体提交 1000 行，
     * 物理表行数正确，自增主键回填到原输入对象且全部唯一（对照 MySQL Connector/J 真实驱动行为）。
     */
    @Test
    void insertBatchWritesRowsAndFillsGeneratedKeys() throws Exception {
        int rowCount = 1_000;
        List<Map<String, Object>> rows = newRowList(rowCount);

        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", rows);

        ResponseData response = runInScope(operation, bizModel,
            sqlWriteNode("insert", true, null, null, null), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "写入应成功: " + response.getMessage());
        assertEquals(rowCount, countRows(TABLE), "物理表行数应等于输入行数");

        // generated keys 回填：每行 id 非空且全部唯一
        Set<Object> generatedIds = new HashSet<>();
        for (int i = 0; i < rowCount; i++) {
            Object id = rows.get(i).get("id");
            assertNotNull(id, "第 " + i + " 行自增主键应回填到原对象");
            assertTrue(generatedIds.add(id), "回填主键应唯一，第 " + i + " 行重复");
        }
        assertEquals(rowCount, generatedIds.size(), "回填主键数量应与输入行数一致");
    }

    /**
     * merge：已存在主键则更新，不存在则插入。
     * 先 insert 一行（id 自增为 1），再 merge 更新 id=1 + 新增一行。
     */
    @Test
    void mergeUpdatesExistingRowAndInsertsNewRow() throws Exception {
        runInsert(List.of(row("name", "u0", "age", 0)));
        assertEquals(1, countRows(TABLE));

        List<Map<String, Object>> mergeRows = new ArrayList<>();
        Map<String, Object> updateExisting = row("name", "u0_updated", "age", 100);
        updateExisting.put("id", 1L);
        mergeRows.add(updateExisting);
        mergeRows.add(row("name", "new1", "age", 1)); // 无 id → insert

        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", mergeRows);

        ResponseData response = runInScope(operation, bizModel,
            sqlWriteNode("merge", true, null, null, null), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "merge 应成功: " + response.getMessage());
        assertEquals(2, countRows(TABLE), "merge 后应为 2 行（1 更新 + 1 新增）");
        assertEquals(100, asInt(findRowByName("u0_updated").get("age")));
        assertNotNull(findRowByName("new1"), "新增行应存在");
    }

    /**
     * update：按主键修改已存在行。
     */
    @Test
    void updateModifiesExistingRowByPk() throws Exception {
        runInsert(List.of(row("name", "u0", "age", 0)));
        long existingId = (long) queryAll(TABLE).get(0).get("id");

        Map<String, Object> updateRow = row("name", "u0_updated", "age", 42);
        updateRow.put("id", existingId);

        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", List.of(updateRow));

        ResponseData response = runInScope(operation, bizModel,
            sqlWriteNode("update", true, null, null, null), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "update 应成功: " + response.getMessage());
        assertEquals(1, countRows(TABLE));
        Map<String, Object> updated = findRowByName("u0_updated");
        assertNotNull(updated, "更新后的行应存在");
        assertEquals(42, asInt(updated.get("age")));
        assertNull(findRowByName("u0"), "旧值不应再存在");
    }

    /**
     * insertIgnore：主键已存在则跳过，不存在则插入。
     */
    @Test
    void insertIgnoreSkipsDuplicateAndInsertsNew() throws Exception {
        // 第一条 insertIgnore 建立 id=1
        Map<String, Object> first = row("name", "orig", "age", 0);
        first.put("id", 1L);
        BizModel bm1 = new BizModel();
        bm1.putDataSet("rows", List.of(first));
        runInScope(operation, bm1, sqlWriteNode("insertIgnore", true, null, null, null), context());
        assertEquals(1, countRows(TABLE));

        // 第二批：id=1 重复（跳过）+ id=2 新增
        List<Map<String, Object>> batch = new ArrayList<>();
        Map<String, Object> dup = row("name", "dup", "age", 9);
        dup.put("id", 1L);
        batch.add(dup);
        Map<String, Object> fresh = row("name", "fresh", "age", 2);
        fresh.put("id", 2L);
        batch.add(fresh);

        BizModel bm2 = new BizModel();
        bm2.putDataSet("rows", batch);
        ResponseData response = runInScope(operation, bm2,
            sqlWriteNode("insertIgnore", true, null, null, null), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "insertIgnore 应成功: " + response.getMessage());
        assertEquals(2, countRows(TABLE), "应为 2 行（重复跳过 + 1 新增）");
        assertNotNull(findRowByName("orig"), "原始行应保留（重复被跳过，未覆盖）");
        assertNotNull(findRowByName("fresh"));
        assertNull(findRowByName("dup"), "重复主键的行不应写入");
    }

    /**
     * fieldMap 使用数据库 snake_case，而元数据主键属性是 camelCase 时，批量 merge/insertIgnore
     * 仍必须识别已存在主键。这是项目表最常见的映射方式，不能把主键错误绑定成 NULL。
     */
    @Test
    void insertIgnoreRecognizesSnakeCasePrimaryKeyMapping() throws Exception {
        dropTableIfExists(TABLE);
        executeDdl("CREATE TABLE " + TABLE
            + " (snapshot_id VARCHAR(64) PRIMARY KEY, name VARCHAR(50))");
        table = metaTable(TABLE_ID, TABLE, DEFAULT_SERVICE_ID,
            column("snapshot_id", FieldType.STRING, true, null),
            column("name", FieldType.STRING, false, null));
        operation = inject(new WriteSqlOperation(), "metaDataCache",
            singleTableCache(table, dataService()));
        inject(operation, "messageSource", messageSource());

        Map<String, Object> first = row("snapshotId", "S1", "name", "original");
        BizModel firstModel = new BizModel();
        firstModel.putDataSet("rows", List.of(first));
        runInScope(operation, firstModel, snakeCaseInsertIgnoreNode(), context());

        Map<String, Object> duplicate = row("snapshotId", "S1", "name", "duplicate");
        BizModel secondModel = new BizModel();
        secondModel.putDataSet("rows", List.of(duplicate));
        ResponseData response = runInScope(operation, secondModel,
            snakeCaseInsertIgnoreNode(), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode());
        assertEquals(1, countRows(TABLE));
        assertEquals("original", queryAll(TABLE).get(0).get("name"));
    }

    /**
     * flow + continue 非法组合：在访问数据库前即返回参数错误（契约：flow 事务不允许 continue）。
     */
    @Test
    void flowPlusContinueIsRejectedBeforeAnyWrite() throws Exception {
        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", newRowList(1));

        ResponseData response = runInScope(operation, bizModel,
            sqlWriteNode("insert", true, "flow", "continue", null), context());

        assertNotEquals(ResponseData.RESULT_OK, response.getCode(),
            "flow + continue 应被拒绝");
        assertEquals(0, countRows(TABLE), "参数错误不应产生任何写入");
    }

    /**
     * batch + continue：失败批回滚，已提交批保留。
     * batchSize=2，4 行中批1 含重复主键（冲突回滚），批2 正常提交。
     */
    @Test
    void batchContinueRollsBackFailedBatchAndKeepsCommitted() throws Exception {
        List<Map<String, Object>> rows = new ArrayList<>();
        rows.add(rowWithId(1L, "a"));
        rows.add(rowWithId(1L, "b")); // 与上一行主键冲突 → 批1 失败回滚
        rows.add(rowWithId(2L, "c"));
        rows.add(rowWithId(3L, "d")); // 批2 正常提交

        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", rows);

        // insert + transactionMode=batch + errorPolicy=continue + 含主键 fieldMap + batchSize=2
        JSONObject callParams = new JSONObject();
        callParams.put("tableId", TABLE_ID);
        callParams.put("writeType", "insert");
        callParams.put("transactionMode", "batch");
        callParams.put("errorPolicy", "continue");
        callParams.put("batchSize", 2);
        callParams.put("data", dataVariable("rows"));
        callParams.put("fieldMap", listAsMap(
            new String[]{"id", "id"},
            new String[]{"name", "name"},
            new String[]{"age", "age"}));
        OptNode node = node("w1", "sqlWrite", callParams);

        ResponseData response = runInScope(operation, bizModel, node, context());

        // 已提交批（id=2,3）保留，失败批（id=1,1）回滚
        assertEquals(2, countRows(TABLE), "失败批回滚，已提交批保留，应为 2 行");
        assertNotNull(findRowByName("c"));
        assertNotNull(findRowByName("d"));
        assertNull(findRowByName("a"), "失败批的行不应保留");
        // partial 结果携带错误信息
        assertNotNull(response.getMessage());
        Map<?, ?> responseData = assertInstanceOf(Map.class, response.getData());
        assertEquals("PARTIALLY_COMMITTED", responseData.get("transactionStatus"));
        assertEquals(List.of("rows:2-3"), responseData.get("committedSegments"));
    }

    /**
     * saveAsWhole=false 逐行提交：每行追加 {@code __rmdb_writer_result=T} 标记。
     */
    @Test
    void oneByOneModeMarksEachRowResult() throws Exception {
        List<Map<String, Object>> rows = newRowList(3);

        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", rows);

        ResponseData response = runInScope(operation, bizModel,
            sqlWriteNode("insert", false, null, null, null), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode());
        assertEquals(3, countRows(TABLE));
        for (int i = 0; i < rows.size(); i++) {
            assertEquals("T", rows.get(i).get(RESULT_TAG), "第 " + i + " 行应标记成功");
            assertEquals("OK", rows.get(i).get(RESULT_MSG_TAG));
        }
    }

    /**
     * 逐行写失败必须先 rollback，随后行应从干净事务继续执行。
     * 唯一键冲突只影响第二行，第一行和第三行均应提交。
     */
    @Test
    void oneByOneFailureRollsBackBeforeContinuing() throws Exception {
        executeDdl("INSERT INTO " + TABLE + " (name, age) VALUES ('dup', 0)");
        List<Map<String, Object>> rows = List.of(
            row("name", "first", "age", 1),
            row("name", "dup", "age", 2),
            row("name", "third", "age", 3));

        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", rows);
        ResponseData response = runInScope(operation, bizModel,
            sqlWriteNode("insert", false, null, null, null), context());

        assertEquals(ResponseData.ERROR_PROCESS_ERROR, response.getCode());
        assertEquals(3, countRows(TABLE), "失败行回滚后后续行仍应执行");
        assertNotNull(findRowByName("first"));
        assertNotNull(findRowByName("third"));
        assertEquals("F", rows.get(1).get(RESULT_TAG));
        assertEquals("T", rows.get(2).get(RESULT_TAG));
        assertNotNull(response.getMessage());
        Map<?, ?> responseData = assertInstanceOf(Map.class, response.getData());
        assertEquals("PARTIALLY_COMMITTED", responseData.get("transactionStatus"));
        assertEquals(List.of("row:0", "row:2"), responseData.get("committedSegments"));
    }

    /**
     * batchSize 超出上限（10000）被拒绝。
     */
    @Test
    void batchSizeOverLimitIsRejected() throws Exception {
        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", newRowList(1));

        ResponseData response = runInScope(operation, bizModel,
            sqlWriteNode("insert", true, null, null, 100_000), context());

        assertNotEquals(ResponseData.RESULT_OK, response.getCode(), "batchSize 超限应被拒绝");
        assertEquals(0, countRows(TABLE));
    }

    /**
     * 批量整体提交失败时，抛出的 SQLException 消息应携带失败批次的全局行号区间（只含行号不含行数据）：
     * batchSize=2、5 行、第 3 行唯一键冲突 → 第 2 批（覆盖全局第 3–4 条）失败。
     */
    @Test
    void insertBatchFailureReportsRowRange() throws Exception {
        executeDdl("INSERT INTO " + TABLE + " (name, age) VALUES ('dup', 0)");
        List<Map<String, Object>> rows = new ArrayList<>();
        for (int i = 1; i <= 5; i++) {
            rows.add(i == 3 ? row("name", "dup", "age", 3) : row("name", "u" + i, "age", i));
        }

        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", rows);
        SQLException exception = assertThrows(SQLException.class,
            () -> runInScope(operation, bizModel, sqlWriteNode("insert", true, null, null, 2), context()));

        String message = exception.getMessage();
        assertNotNull(message);
        assertTrue(message.contains("\"failedRows\":\"3-4\""), "消息应含失败批次行号区间: " + message);
        assertTrue(message.contains("\"totalRows\":5"), "消息应含总行数: " + message);
        assertEquals(1, countRows(TABLE), "整体提交失败后仅预置的冲突行存在，已执行批次应回滚");
    }

    /**
     * merge 批量失败时，抛出的 SQLException 消息应区分失败语句类型并携带其覆盖的全局行号区间：
     * batchSize=2，第 1 行走 update（主键已存在），第 2、3 行走 insert 且第 3 行唯一键冲突
     * → 第 1 个 insert 批次（覆盖全局第 2–3 行）失败。
     */
    @Test
    void mergeBatchFailureReportsStmtTypeAndRowRange() throws Exception {
        executeDdl("INSERT INTO " + TABLE + " (name, age) VALUES ('u0', 0), ('dup', 0)");
        Map<String, Object> updateRow = row("name", "u0_updated", "age", 100);
        updateRow.put("id", 1L);
        List<Map<String, Object>> rows = new ArrayList<>();
        rows.add(updateRow);                     // 全局第 1 行：update
        rows.add(row("name", "new1", "age", 1)); // 全局第 2 行：insert
        rows.add(row("name", "dup", "age", 3));  // 全局第 3 行：insert，唯一键冲突

        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", rows);
        SQLException exception = assertThrows(SQLException.class,
            () -> runInScope(operation, bizModel, sqlWriteNode("merge", true, null, null, 2), context()));

        String message = exception.getMessage();
        assertNotNull(message);
        assertTrue(message.contains("\"failedStmt\":\"insert\""), "消息应含失败语句类型: " + message);
        assertTrue(message.contains("\"failedRows\":\"2-3\""), "消息应含失败批次覆盖的行号区间: " + message);
        assertEquals(2, countRows(TABLE), "失败后仅预置的 2 行存在，未提交的更新与插入应全部回滚");
    }

    // ======================== callParams / 数据构造辅助 ========================

    private OptNode sqlWriteNode(String writeType, Boolean saveAsWhole,
                                 String transactionMode, String errorPolicy,
                                 Integer batchSize) {
        JSONObject callParams = new JSONObject();
        callParams.put("tableId", TABLE_ID);
        callParams.put("writeType", writeType);
        if (saveAsWhole != null) {
            callParams.put("saveAsWhole", saveAsWhole);
        }
        if (transactionMode != null) {
            callParams.put("transactionMode", transactionMode);
        }
        if (errorPolicy != null) {
            callParams.put("errorPolicy", errorPolicy);
        }
        if (batchSize != null) {
            callParams.put("batchSize", batchSize);
        }
        callParams.put("data", dataVariable("rows"));
        // insert 不需要主键（自增）；merge/update/insertIgnore 需要主键用于存在性判断与 where 条件
        if ("insert".equals(writeType)) {
            callParams.put("fieldMap", listAsMap(
                new String[]{"name", "name"},
                new String[]{"age", "age"}));
        } else {
            callParams.put("fieldMap", listAsMap(
                new String[]{"id", "id"},
                new String[]{"name", "name"},
                new String[]{"age", "age"}));
        }
        return node("w1", "sqlWrite", callParams);
    }

    private OptNode snakeCaseInsertIgnoreNode() {
        JSONObject callParams = new JSONObject();
        callParams.put("tableId", TABLE_ID);
        callParams.put("writeType", "insertIgnore");
        callParams.put("saveAsWhole", true);
        callParams.put("data", dataVariable("rows"));
        callParams.put("fieldMap", listAsMap(
            new String[]{"snapshot_id", "snapshotId"},
            new String[]{"name", "name"}));
        return node("w-snake-pk", "sqlWrite", callParams);
    }

    private ResponseData runInsert(List<Map<String, Object>> rows) throws Exception {
        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", rows);
        return runInScope(operation, bizModel, sqlWriteNode("insert", true, null, null, null), context());
    }

    private List<Map<String, Object>> newRowList(int rowCount) {
        List<Map<String, Object>> rows = new ArrayList<>(rowCount);
        for (int i = 0; i < rowCount; i++) {
            rows.add(row("name", "u" + i, "age", i));
        }
        return rows;
    }

    private static Map<String, Object> rowWithId(long id, String name) {
        Map<String, Object> r = row("name", name, "age", (int) id);
        r.put("id", id);
        return r;
    }

    private Map<String, Object> findRowByName(String name) {
        return queryAll(TABLE).stream()
            .filter(r -> name.equals(String.valueOf(r.get("name"))))
            .findFirst().orElse(null);
    }

    private static int asInt(Object value) {
        return ((Number) value).intValue();
    }

    /** 按 key,value,key,value,... 构建行 Map。 */
    private static Map<String, Object> row(Object... keyValuePairs) {
        Map<String, Object> r = new HashMap<>();
        for (int i = 0; i < keyValuePairs.length; i += 2) {
            r.put((String) keyValuePairs[i], keyValuePairs[i + 1]);
        }
        return r;
    }
}
