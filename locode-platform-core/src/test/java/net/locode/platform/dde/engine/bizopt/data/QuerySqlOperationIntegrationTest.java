package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.*;

/**
 * sqlQuery 真实 MySQL 驱动集成测试（工作流 B1）。
 *
 * <p>验证分页批读取、fetchSize、limit 截断、JDBC timeout（用 SLEEP 真实触发）、
 * 首行对象/普通列表/分页信息三模式、结构化 extraFilters、只读 SQL 校验。
 * 对照《phase1-batch §12》与审查报告 §3.2 P1（limit&lt;pageSize 时 totalRows 误判已修复）。
 */
class QuerySqlOperationIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String TABLE = "dde_acc_query";
    private static final String DATABASE_ID = DEFAULT_SERVICE_ID;

    private QuerySqlOperation operation;

    @BeforeEach
    void setUpTable() throws SQLException {
        dropTableIfExists(TABLE);
        executeDdl("CREATE TABLE " + TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50), age INT)");
        seedRows(25);
        operation = inject(new QuerySqlOperation(), "metaDataCache",
            singleTableCache(null, dataService()));
        inject(operation, "messageSource", messageSource());
        // 不注入 dataScopePowerManager：测试不设置 __session_user，translateSql 跳过权限分支
    }

    @AfterEach
    void dropTable() {
        dropTableIfExists(TABLE);
    }

    /** 普通列表查询：命名参数绑定，返回全部行。 */
    @Test
    void plainListQueryBindsNamedParameters() throws Exception {
        OptNode node = queryNode(
            "select id, name, age from " + TABLE + " where age >= :minAge order by id",
            queryParams(10), false, false, false, null, null, null);

        JSONArray rows = runQuery(node);

        assertEquals(16, rows.size(), "age>=10 的行应为 16 行（10..25）");
        assertEquals("u10", rows.getJSONObject(0).get("name"));
    }

    /** 分页查询 + 分页信息：objList 含当前页，pageDesc.totalRows 为总数。 */
    @Test
    void pagedQueryReturnsPageAndTotalRows() throws Exception {
        JSONObject callParams = baseParams(
            "select id, name, age from " + TABLE + " where age >= :minAge order by id",
            queryParams(0));
        callParams.put("isPaging", true);
        callParams.put("isReturnPageInfo", true);
        callParams.put("pageNo", 2);
        callParams.put("pageSize", 10);

        JSONObject result = runQueryAsObject(node("q1", "sqlQuery", callParams));

        JSONArray objList = result.getJSONArray(PageQueryResult.OBJECT_LIST_LABEL);
        PageDesc pageDesc = (PageDesc) result.get(PageQueryResult.PAGE_INFO_LABEL);
        assertEquals(10, objList.size(), "第 2 页应为 10 行");
        assertEquals(25, pageDesc.getTotalRows(), "总行数应为 25");
    }

    /** firstRowAsObject：仅返回首行对象。 */
    @Test
    void firstRowAsObjectReturnsSingleRow() throws Exception {
        JSONObject callParams = baseParams(
            "select id, name, age from " + TABLE + " order by id", null);
        callParams.put("firstRowAsObject", true);

        Object data = runQueryRaw(node("q1", "sqlQuery", callParams));
        assertTrue(data instanceof JSONObject, "首行应为对象");
        assertEquals("u1", ((JSONObject) data).get("name"));
    }

    /** limit 截断：实际行数超过 limit 时仅返回 limit 行。 */
    @Test
    void limitTruncatesResultRows() throws Exception {
        OptNode node = queryNode(
            "select id, name, age from " + TABLE + " order by id",
            null, false, false, false, null, 5, null);

        JSONArray rows = runQuery(node);
        assertEquals(5, rows.size(), "limit=5 应截断为 5 行");
    }

    /**
     * 审查报告 §3.2 P1 修复验证：limit < pageSize 时 totalRows 标记为未知（-1），
     * 而非误判为最后一页。当前页 objList 被截断为 limit 行。
     */
    @Test
    void limitSmallerThanPageSizeMarksTotalRowsUnknown() throws Exception {
        JSONObject callParams = baseParams(
            "select id, name, age from " + TABLE + " order by id", null);
        callParams.put("isPaging", true);
        callParams.put("isReturnPageInfo", true);
        callParams.put("pageNo", 1);
        callParams.put("pageSize", 10);
        callParams.put("limit", 3);

        JSONObject result = runQueryAsObject(node("q1", "sqlQuery", callParams));
        JSONArray objList = result.getJSONArray(PageQueryResult.OBJECT_LIST_LABEL);
        PageDesc pageDesc = (PageDesc) result.get(PageQueryResult.PAGE_INFO_LABEL);

        assertEquals(3, objList.size(), "limit=3 应截断当前页为 3 行");
        assertEquals(-1, pageDesc.getTotalRows(),
            "limit<pageSize 时 totalRows 应标记为未知(-1)，而非误判为最后一页");
    }

    /**
     * timeout 真实触发：SLEEP(5) 慢查询 + timeoutSeconds=1，JDBC setQueryTimeout 真实中断，
     * 耗时应远小于 5 秒。
     */
    @Test
    void timeoutAbortsSlowSleepQuery() throws Exception {
        OptNode node = queryNode("select sleep(5)", null,
            false, false, false, null, null, 1);

        long start = System.currentTimeMillis();
        Exception ex = assertThrows(Exception.class,
            () -> runInScope(operation, new BizModel(), node, context()));
        long elapsed = System.currentTimeMillis() - start;

        assertTrue(elapsed < 3_000,
            "超时应由 setQueryTimeout 在 ~1s 中断，实际 " + elapsed + "ms");
        assertNotNull(ex);
    }

    /** 只读 SQL 校验：DML 被拒绝。 */
    @Test
    void readOnlyValidationRejectsDml() {
        JSONObject callParams = baseParams("insert into " + TABLE + "(name) values('x')", null);
        OptNode node = node("q1", "sqlQuery", callParams);

        assertThrows(Exception.class,
            () -> runInScope(operation, new BizModel(), node, context()));
    }

    /** fetchSize 被接受：配 fetchSize 后查询正常返回正确行数。 */
    @Test
    void fetchSizeAcceptedAndQuerySucceeds() throws Exception {
        OptNode node = queryNode(
            "select id, name, age from " + TABLE + " order by id",
            null, false, false, false, 100, null, null);

        JSONArray rows = runQuery(node);
        assertEquals(25, rows.size(), "fetchSize 不应影响结果正确性");
    }

    /** extraFilters 字段名含非法字符（点号）被拒（审查报告 §3.2 P1：正则收紧）。 */
    @Test
    void extraFiltersRejectIllegalFieldName() {
        JSONObject callParams = baseParams(
            "select id from " + TABLE + " where 1=1 {condition}", null);
        JSONObject filters = new JSONObject();
        filters.put("name.with.dot", ":nameValue");
        callParams.put("extraFilters", filters);

        OptNode node = node("q1", "sqlQuery", callParams);
        assertThrows(Exception.class,
            () -> runInScope(operation, new BizModel(), node, context()));
    }

    /**
     * extraFilters 配置但 querySql 缺少 {condition} 占位符：拒绝执行而不是静默丢弃过滤条件
     * （交叉验证：过滤失效必须 fail-loud）。
     */
    @Test
    void extraFiltersWithoutConditionAnchorIsRejected() {
        JSONObject callParams = baseParams(
            "select id from " + TABLE + " where age >= :minAge", null);
        JSONObject filters = new JSONObject();
        filters.put("name_eq", ":nameValue");
        callParams.put("extraFilters", filters);

        OptNode node = node("q1", "sqlQuery", callParams);
        assertThrows(ObjectException.class,
            () -> runInScope(operation, new BizModel(), node, context()));
    }

    /**
     * logLevel 未配置（null，裸构造上下文）：查询正常执行，不再触发 int == Integer 拆箱 NPE
     * （交叉验证：日志级别判断 null-safe）。
     */
    @Test
    void nullLogLevelDoesNotCauseUnboxingNpe() throws Exception {
        OptNode node = queryNode(
            "select id, name, age from " + TABLE + " order by id",
            null, false, false, false, null, null, null);
        DataOptContext bareContext = new DataOptContext(Locale.CHINA);

        BizModel bizModel = new BizModel();
        ResponseData response = runInScope(operation, bizModel, node, bareContext);

        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "logLevel 为 null 时查询应正常执行: " + response.getMessage());
        assertEquals(25, ((JSONArray) bizModel.getDataSet("q1")).size());
    }

    /** 无效 databaseId：返回数据源未找到错误响应，而不是 fetchConnect 裸 NPE。 */
    @Test
    void unknownDatabaseIdReturnsErrorInsteadOfNpe() throws Exception {
        QuerySqlOperation orphan = inject(new QuerySqlOperation(), "metaDataCache",
            singleTableCache(null, null));
        inject(orphan, "messageSource", messageSource());

        JSONObject callParams = baseParams("select 1", null);
        ResponseData response = runInScope(orphan, new BizModel(),
            node("q1", "sqlQuery", callParams), context());

        assertNotEquals(ResponseData.RESULT_OK, response.getCode(),
            "无效 databaseId 应返回错误");
        assertNotNull(response.getMessage());
    }

    // ======================== 构造辅助 ========================

    private OptNode queryNode(String sql, JSONObject queryParams,
                              Boolean isPaging, Boolean firstRowAsObject,
                              Boolean isReturnPageInfo,
                              Integer fetchSize, Integer limit, Integer timeoutSeconds) {
        JSONObject callParams = baseParams(sql, queryParams);
        if (isPaging != null) callParams.put("isPaging", isPaging);
        if (firstRowAsObject != null) callParams.put("firstRowAsObject", firstRowAsObject);
        if (isReturnPageInfo != null) callParams.put("isReturnPageInfo", isReturnPageInfo);
        if (fetchSize != null) callParams.put("fetchSize", fetchSize);
        if (limit != null) callParams.put("limit", limit);
        if (timeoutSeconds != null) callParams.put("timeoutSeconds", timeoutSeconds);
        return node("q1", "sqlQuery", callParams);
    }

    private JSONObject baseParams(String sql, JSONObject queryParams) {
        JSONObject callParams = new JSONObject();
        callParams.put("databaseId", DATABASE_ID);
        callParams.put("querySql", sql);
        if (queryParams != null) {
            callParams.put("queryParams", queryParams);
        }
        return callParams;
    }

    private static JSONObject queryParams(Object minAge) {
        JSONObject p = new JSONObject();
        p.put("minAge", minAge);
        return p;
    }

    private JSONArray runQuery(OptNode node) throws Exception {
        Object data = runQueryRaw(node);
        assertTrue(data instanceof JSONArray, "结果应为 JSONArray");
        return (JSONArray) data;
    }

    private JSONObject runQueryAsObject(OptNode node) throws Exception {
        Object data = runQueryRaw(node);
        assertTrue(data instanceof JSONObject, "结果应为 JSONObject");
        return (JSONObject) data;
    }

    private Object runQueryRaw(OptNode node) throws Exception {
        BizModel bizModel = new BizModel();
        ResponseData response = runInScope(operation, bizModel, node, context());
        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "查询应成功: " + response.getMessage());
        return bizModel.getDataSet("q1");
    }

    private void seedRows(int count) throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement()) {
            for (int i = 1; i <= count; i++) {
                stmt.addBatch("INSERT INTO " + TABLE + "(name, age) VALUES('u" + i + "', " + i + ")");
            }
            stmt.executeBatch();
            conn.commit();
        }
    }
}
