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
 * sqlWrite 真实 MySQL 内存门禁：连续 3 次 100K insert 后内存不随执行次数线性增长，
 * 防护批量写入路径的内存泄漏（phase1-batch §12 内存门禁）。
 *
 * <p>仅保留内存不变量断言；先前的吞吐/P95 基线与 "merge 慢于 insert" 计时比较在共享 MySQL 上
 * 不可重复（单样本计时噪声大、断言的不是真实不变量），已移除。依赖专用 MySQL
 * （{@link DdeMysqlIntegrationTestBase}）。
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
     * 100K 连续 3 次：内存不随执行次数线性增长（内存门禁）。断言的是内存泄漏不变量，
     * 非计时；50MB 宽松上界容忍 GC 噪声。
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
