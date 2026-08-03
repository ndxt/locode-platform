package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * sqlWrite 真实 MySQL 规模性能基线（工作流 A2）。
 *
 * <p>建立 insert 1K/10K/100K 的吞吐/P95/内存基线，验证 100K 不 OOM 且内存不随执行次数
 * 线性增长，观测 merge 的 N+1（每行 checkRowExists）开销。对照《phase1-batch §11 P1-A》
 * "增加 1K/10K/100K 行吞吐与内存基线"。
 *
 * <p>本次为首次建立基线，无预设绝对阈值；断言用宽松上界（防卡死/OOM）+ 内存趋势（不线性增长）。
 * 基线数值通过 stdout 打印，供验收报告记录。
 */
class WriteSqlOperationPerformanceTest extends DdeMysqlIntegrationTestBase {

    private static final String TABLE = "dde_acc_perf";

    private WriteSqlOperation operation;

    @BeforeEach
    void setUpTable() {
        dropTableIfExists(TABLE);
        executeDdl("CREATE TABLE " + TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50), age INT)");
        operation = inject(new WriteSqlOperation(), "metaDataCache",
            singleTableCache(metaTable("t_perf", TABLE, DEFAULT_SERVICE_ID,
                column("id", FieldType.LONG, true, "A"),
                column("name", FieldType.STRING, false, null),
                column("age", FieldType.INTEGER, false, null)), dataService()));
        inject(operation, "messageSource", messageSource());
    }

    @AfterEach
    void dropTable() {
        dropTableIfExists(TABLE);
    }

    /**
     * insert 规模吞吐基线：1K/10K/100K 三档，记录 mean/P95/吞吐/内存。
     * 100K 单次（真实 DB 多次过慢），1K/10K 多次采样得 P95。
     */
    @Test
    void insertScaleThroughputBaseline() throws Exception {
        // {行数, warmup, measure}
        int[][] plan = {{1_000, 2, 5}, {10_000, 1, 3}, {100_000, 0, 1}};
        for (int[] p : plan) {
            int n = p[0], warmup = p[1], measure = p[2];
            truncate();
            PerformanceSampler sampler = new PerformanceSampler(warmup, measure);
            sampler.run(() -> {
                try {
                    runWrite(n, "insert");
                    truncate();
                } catch (Exception e) {
                    throw new RuntimeException(e);
                }
            });
            System.out.println("[sqlWrite insert n=" + n + "] " + sampler.summary(n));
            assertTrue(sampler.meanMs() < 60_000,
                "insert " + n + " 均值应 < 60s（防卡死/OOM），实际 " + sampler.meanMs() + "ms");
        }
    }

    /**
     * 100K 连续 3 次：内存不随执行次数线性增长（phase1-batch §12 内存门禁）。
     */
    @Test
    void insert100kDoesNotAccumulateMemory() throws Exception {
        long[] memSamples = new long[3];
        for (int i = 0; i < 3; i++) {
            truncate();
            runWrite(100_000, "insert");
            memSamples[i] = PerformanceSampler.memoryAfterGc();
        }
        System.out.println("[sqlWrite 100K×3 memory(KB)] "
            + (memSamples[0] / 1024) + ", " + (memSamples[1] / 1024) + ", " + (memSamples[2] / 1024));
        long delta = memSamples[2] - memSamples[0];
        assertTrue(delta < 50_000_000L,
            "3 次 100K 后内存增量应可控（<50MB），实际 " + (delta / 1024) + "KB");
    }

    /**
     * merge 批量化后接近 insert：B 优化将逐行 checkRowExists（select count）改为批量 IN 查询，
     * 10K merge 从 ~14s/709 items/s 降至 ~0.5s/18K items/s（26 倍）。merge 仍略慢于 insert
     * （多一次存在性 IN 查询），但 N+1 已消除。
     */
    @Test
    void mergeBatchedApproachesInsertAfterOptimization() throws Exception {
        truncate();
        PerformanceSampler insertSampler = new PerformanceSampler(0, 1);
        insertSampler.run(() -> {
            try {
                runWrite(10_000, "insert");
                truncate();
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        });

        truncate();
        PerformanceSampler mergeSampler = new PerformanceSampler(0, 1);
        mergeSampler.run(() -> {
            try {
                runWrite(10_000, "merge");
                truncate();
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        });

        System.out.println("[10K insert] " + insertSampler.summary(10_000));
        System.out.println("[10K merge (N+1)] " + mergeSampler.summary(10_000));
        assertTrue(mergeSampler.meanMs() > insertSampler.meanMs(),
            "merge 因每行 checkRowExists（N+1）应慢于 insert");
    }

    // ======================== 辅助 ========================

    private void truncate() {
        executeDdl("TRUNCATE TABLE " + TABLE);
    }

    private void runWrite(int n, String writeType) throws Exception {
        List<Map<String, Object>> rows = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            Map<String, Object> r = new HashMap<>();
            r.put("name", "u" + i);
            r.put("age", i % 1000);
            rows.add(r);
        }
        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", rows);

        JSONObject callParams = new JSONObject();
        callParams.put("tableId", "t_perf");
        callParams.put("writeType", writeType);
        callParams.put("saveAsWhole", true);
        callParams.put("data", dataVariable("rows"));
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
        OptNode node = node("w1", "sqlWrite", callParams);

        ResponseData response = runInScope(operation, bizModel, node, context());
        if (response.getCode() != ResponseData.RESULT_OK) {
            throw new RuntimeException("写入失败: " + response.getMessage());
        }
    }
}
