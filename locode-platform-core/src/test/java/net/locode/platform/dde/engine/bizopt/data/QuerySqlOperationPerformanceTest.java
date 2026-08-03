package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * sqlQuery 真实 MySQL 性能基线（工作流 B2）。
 *
 * <p>建立分页批读取吞吐、单页 P95、离线文件流式输出的真实数据库基线。复用
 * {@link PerformanceSampler}。对照《phase1-batch §11 P1-A》。
 */
class QuerySqlOperationPerformanceTest extends DdeMysqlIntegrationTestBase {

    private static final String TABLE = "dde_acc_qperf";
    private static final String DATABASE_ID = DEFAULT_SERVICE_ID;
    private static final int TOTAL_ROWS = 100_000;

    private QuerySqlOperation operation;

    @BeforeEach
    void setUp() throws SQLException {
        dropTableIfExists(TABLE);
        executeDdl("CREATE TABLE " + TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50), age INT)");
        seedRows(TOTAL_ROWS);
        operation = inject(new QuerySqlOperation(), "metaDataCache",
            singleTableCache(null, dataService()));
        inject(operation, "messageSource", messageSource());
    }

    @AfterEach
    void tearDown() {
        dropTableIfExists(TABLE);
    }

    /** 分页批读取吞吐：pageSize=1000 扫完 100K（100 页），记录总耗时与吞吐。 */
    @Test
    void pagedFullScanThroughputOn100k() throws Exception {
        PerformanceSampler sampler = new PerformanceSampler(1, 2);
        sampler.run(() -> {
            try {
                int collected = 0;
                for (int pageNo = 1; pageNo <= 100; pageNo++) {
                    collected += queryPageRowCount(pageNo, 1000);
                }
                if (collected != TOTAL_ROWS) {
                    throw new RuntimeException("分页扫到的行数不对: " + collected);
                }
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        });
        System.out.println("[sqlQuery paged scan 100K (100×1000)] " + sampler.summary(TOTAL_ROWS));
        assertTrue(sampler.meanMs() < 30_000,
            "100K 分页扫应 < 30s，实际 " + sampler.meanMs() + "ms");
    }

    /** 单页查询 P95：pageSize=100 多次采样。 */
    @Test
    void singlePageQueryP95Baseline() throws Exception {
        PerformanceSampler sampler = new PerformanceSampler(5, 20);
        sampler.run(() -> {
            try {
                queryPageRowCount(1, 100);
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        });
        System.out.println("[sqlQuery single page pageSize=100] " + sampler.summary(100));
        assertTrue(sampler.p95Ms() < 5_000,
            "单页 P95 应 < 5s，实际 " + sampler.p95Ms() + "ms");
    }

    /** 离线 CSV 流式输出 100K：成功返回文件信息，不把全量载入内存。 */
    @Test
    void offlineCsvExports100kRowsAsStream() throws Exception {
        JSONObject callParams = baseQueryParams(
            "select id, name, age from " + TABLE + " order by id");
        callParams.put("offlineFile", true);
        callParams.put("offlineFileFormat", "csv");

        BizModel bizModel = new BizModel();
        ResponseData response = runInScope(operation, bizModel,
            node("q", "sqlQuery", callParams), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "离线导出应成功: " + response.getMessage());
        Object data = bizModel.getDataSet("q");
        assertNotNull(data, "离线流式导出应返回文件信息（文件名/大小），而非把 100K 行载入内存");
    }

    // ======================== 辅助 ========================

    private int queryPageRowCount(int pageNo, int pageSize) throws Exception {
        JSONObject callParams = baseQueryParams(
            "select id, name, age from " + TABLE + " order by id");
        callParams.put("isPaging", true);
        callParams.put("pageNo", pageNo);
        callParams.put("pageSize", pageSize);

        BizModel bizModel = new BizModel();
        ResponseData response = runInScope(operation, bizModel,
            node("q", "sqlQuery", callParams), context());
        if (response.getCode() != ResponseData.RESULT_OK) {
            throw new RuntimeException("查询失败: " + response.getMessage());
        }
        Object data = bizModel.getDataSet("q");
        if (data instanceof JSONArray arr) {
            return arr.size();
        }
        if (data instanceof JSONObject obj) {
            return obj.getJSONArray("objList").size();
        }
        throw new RuntimeException("意外的结果类型: " + data);
    }

    private JSONObject baseQueryParams(String sql) {
        JSONObject callParams = new JSONObject();
        callParams.put("databaseId", DATABASE_ID);
        callParams.put("querySql", sql);
        return callParams;
    }

    private void seedRows(int count) throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement()) {
            StringBuilder batch = new StringBuilder();
            int flush = 0;
            for (int i = 1; i <= count; i++) {
                if (batch.length() == 0) {
                    batch.append("INSERT INTO ").append(TABLE)
                        .append("(name, age) VALUES('u").append(i).append("', ").append(i % 1000).append(")");
                } else {
                    batch.append(",('u").append(i).append("', ").append(i % 1000).append(")");
                }
                if (++flush >= 1000) {
                    stmt.execute(batch.toString());
                    batch.setLength(0);
                    flush = 0;
                }
            }
            if (batch.length() > 0) {
                stmt.execute(batch.toString());
            }
            conn.commit();
        }
    }
}
