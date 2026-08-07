package net.locode.platform.dde.engine.bizopt.hub;

import net.locode.platform.dde.model.DataOptResult;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * 质量 Demo 流程级集成测试：defineData(业务数据) → check(运行时规则) → map(失败明细→issue) → sqlWrite 问题台账。
 */
class QualityDemoTest extends Phase3DemoFlowTestBase {

    @Test
    void qualityFlowChecksAndWritesIssues() throws Exception {
        executeDdl("CREATE TABLE project_issue (issue_id VARCHAR(64) NOT NULL, rule_id VARCHAR(64), "
            + "biz_key VARCHAR(128), fault_message VARCHAR(255), PRIMARY KEY (issue_id))");
        try {
            DataOptResult result = runDemo("quality-demo.json");
            assertFalse(result.hasErrors(), () -> "质量 Demo 流程不应有错误: " + result);
            // O2 违反"金额非负"、O3 违反"状态有效" → check 输出 2 条失败明细 → 写入 2 条 issue
            assertEquals(2, countRows("project_issue"), "两条违规记录应产生 2 条 issue");
        } finally {
            dropTableIfExists("project_issue");
        }
    }
}
