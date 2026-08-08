package net.locode.platform.dde.engine.bizopt.hub;

import net.locode.platform.dde.model.DataOptResult;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * 血缘 Demo 流程级集成测试：defineData(SQL定义) → cycle forEach 逐条 → sqlAnalyze → map(血缘边) → sqlWrite。
 */
class LineageDemoTest extends Phase3DemoFlowTestBase {

    @Test
    void lineageFlowAnalyzesAndWritesEdges() throws Exception {
        executeDdl("CREATE TABLE project_lineage (edge_id VARCHAR(64) NOT NULL, source_obj VARCHAR(128), "
            + "target_obj VARCHAR(128), def_id VARCHAR(64), edge_type VARCHAR(32), PRIMARY KEY (edge_id))");
        try {
            DataOptResult result = runDemo("lineage-demo.json");
            assertFalse(result.hasErrors(), () -> "血缘 Demo 流程不应有错误: " + result);
            // 2 条 SQL 定义，cycle 逐条分析，每条写一行血缘边
            assertEquals(2, countRows("project_lineage"), "2 条 SQL 定义应产生 2 条血缘边");
        } finally {
            dropTableIfExists("project_lineage");
        }
    }
}
