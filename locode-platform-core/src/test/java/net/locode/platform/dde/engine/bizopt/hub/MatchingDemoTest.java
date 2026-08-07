package net.locode.platform.dde.engine.bizopt.hub;

import net.locode.platform.dde.model.DataOptResult;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * 匹配 Demo 流程级集成测试：defineData(双源) → recordMatch(cert_no 阻断+加权) → map(matched 展平) → sqlWrite 候选表。
 */
class MatchingDemoTest extends Phase3DemoFlowTestBase {

    @Test
    void matchingFlowMatchesAndWritesCandidates() throws Exception {
        executeDdl("CREATE TABLE match_candidate (candidate_id VARCHAR(64) NOT NULL, left_key VARCHAR(64), "
            + "right_key VARCHAR(64), total_score DECIMAL(6,4), field_scores TEXT, status VARCHAR(32), "
            + "PRIMARY KEY (candidate_id))");
        try {
            DataOptResult result = runDemo("matching-demo.json");

            assertFalse(result.hasErrors(), () -> "匹配 Demo 流程不应有错误: " + result);
            // A1-B1：cert_no 同→阻断命中，姓名 levenshtein=1 + cert exact=1 → total=1.0≥0.7；
            // A2/B2 cert_no 不同被阻断排除 → 仅 1 条候选
            assertEquals(1, countRows("match_candidate"), "应产出 1 条匹配候选");
        } finally {
            dropTableIfExists("match_candidate");
        }
    }
}
