package net.locode.platform.dde.engine.bizopt.analysis;

import net.locode.platform.dde.model.DataOptResult;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 目录 Demo 流程级集成测试：schemaInspect 探查源库 → map 展平 tables 为资产清单 → 返回。
 * 真实 MySQL（test 库）。test 库跨多个 catalog 存在同名表，Demo 返回展平结果（落库策略见 README）。
 */
class DirectoryDemoTest extends Phase3DemoFlowTestBase {

    @Test
    @SuppressWarnings("unchecked")
    void directoryFlowInspectsAndMapsSourceTables() throws Exception {
        DataOptResult result = runDemo("directory-demo.json");

        assertFalse(result.hasErrors(), () -> "目录 Demo 流程不应有错误: " + result);
        List<Map<String, Object>> mapped = (List<Map<String, Object>>) result.getResultData();
        assertNotNull(mapped, "schemaInspect → map 应输出资产清单");
        assertFalse(mapped.isEmpty(), "应展平探查到的表为资产记录");
        Map<String, Object> first = mapped.get(0);
        assertNotNull(first.get("table_name"), "资产记录应包含 table_name");
        assertEquals("TABLE", String.valueOf(first.get("table_type")), "table_type 应来自结构探查");
    }
}
