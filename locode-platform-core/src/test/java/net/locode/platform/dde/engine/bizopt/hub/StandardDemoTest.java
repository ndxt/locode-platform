package net.locode.platform.dde.engine.bizopt.hub;

import net.locode.platform.dde.model.DataOptResult;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * 标准 Demo 流程级集成测试：defineData(码表)+defineData(源数据) → map(normalize) → join(码表) → map(matched) → sqlWrite。
 */
class StandardDemoTest extends Phase3DemoFlowTestBase {

    @Test
    void standardFlowNormalizesAndWritesResults() throws Exception {
        executeDdl("CREATE TABLE standard_result (rec_id VARCHAR(64) NOT NULL, std_code VARCHAR(64), "
            + "std_name VARCHAR(128), matched TINYINT, PRIMARY KEY (rec_id))");
        try {
            DataOptResult result = runDemo("standard-demo.json");
            System.out.println(">>> DIAG joinCode=" + result.getResultData());
            assertFalse(result.hasErrors(), () -> "标准 Demo 流程不应有错误: " + result);
            assertEquals(3, countRows("standard_result"), "3 条源数据应写入 3 行标准化结果");
            long unmatched = queryAll("standard_result").stream()
                .filter(r -> r.get("std_code") == null || "".equals(String.valueOf(r.get("std_code"))))
                .count();
            assertEquals(1, unmatched, "R3(X) 未匹配，std_code 为空应有 1 行");
        } finally {
            dropTableIfExists("standard_result");
        }
    }
}
