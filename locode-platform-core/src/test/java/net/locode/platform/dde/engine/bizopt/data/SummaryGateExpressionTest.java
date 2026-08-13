package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 摘要字节门（P1-4）核心表达式的纯逻辑验证，不依赖 MySQL。
 * 隔离 size(JSONArray) 与 if(cond, null, array) 的截断分支语义，
 * 在远程库不可用时仍能回归 lineage flow 摘要门表达式的正确性。
 *
 * @author codefan
 */
class SummaryGateExpressionTest {

    private BizModel modelWith(int sourceCount, int targetCount, int columnCount) {
        JSONObject analyze = new JSONObject();
        analyze.put("sourceTables", fillArray(sourceCount, "t"));
        analyze.put("targetTables", fillArray(targetCount, "tgt"));
        analyze.put("columns", fillArray(columnCount, "c"));
        BizModel bm = new BizModel();
        bm.putDataSet("analyze", analyze);
        return bm;
    }

    private JSONArray fillArray(int n, String prefix) {
        JSONArray arr = new JSONArray();
        for (int i = 0; i < n; i++) {
            JSONObject o = new JSONObject();
            o.put("name", prefix + i);
            arr.add(o);
        }
        return arr;
    }

    @Test
    void sizeOfArrayReturnsElementCount() {
        BizModelJSONTransform t = new BizModelJSONTransform(modelWith(1, 1, 3));
        assertEquals(1, ((Number) t.attainExpressionValue("size(analyze.sourceTables)")).intValue());
        assertEquals(3, ((Number) t.attainExpressionValue("size(analyze.columns)")).intValue());
    }

    @Test
    void ifNotOverLimitReturnsArrayNotNull() {
        // size(sourceTables)=1, 阈值 maxSummaryObjects=1：1>1=false → 返回 sourceTables 数组
        BizModelJSONTransform t = new BizModelJSONTransform(modelWith(1, 1, 0));
        Object result = t.attainExpressionValue(
            "if(size(analyze.sourceTables) > 1, null, analyze.sourceTables)");
        assertNotNull(result, "未超限应返回 sourceTables 数组而非 null");
        assertTrue(result instanceof JSONArray, "返回值应为 JSONArray, 实际: " + result.getClass());
    }

    @Test
    void ifOverLimitReturnsNull() {
        // size=2 > 阈值 1 → 截断分支返回 null
        BizModelJSONTransform t = new BizModelJSONTransform(modelWith(2, 1, 0));
        Object result = t.attainExpressionValue(
            "if(size(analyze.sourceTables) > 1, null, analyze.sourceTables)");
        assertNull(result, "超限应返回 null");
    }

    @Test
    void truncatedFlagIsZeroWhenAllUnderLimits() {
        // 1 source, 1 target, 0 column；阈值 maxSummaryObjects=1, maxSummaryColumns=200 → 不截断
        BizModelJSONTransform t = new BizModelJSONTransform(modelWith(1, 1, 0));
        Object flag = t.attainExpressionValue(
            "if((size(analyze.sourceTables) > 1) || (size(analyze.targetTables) > 1) "
                + "|| (size(analyze.columns) > 200), 1, 0)");
        assertEquals(0, ((Number) flag).intValue(), "全部未超限应返回 0");
    }

    @Test
    void truncatedFlagIsOneWhenSourceOverLimit() {
        BizModelJSONTransform t = new BizModelJSONTransform(modelWith(2, 1, 0));
        Object flag = t.attainExpressionValue(
            "if((size(analyze.sourceTables) > 1) || (size(analyze.targetTables) > 1) "
                + "|| (size(analyze.columns) > 200), 1, 0)");
        assertEquals(1, ((Number) flag).intValue(), "source 超限应返回 1");
    }

    @Test
    void fullSummaryCheckJsonValueTransformTest() {
        // 完整复现 summaryCheck defineData 的 jsonValue 经 JSONTransformer 处理：
        // 验证 defineData 节点对 =size(...) / =if(...,null,array) 字段的求值结果。
        JSONObject jsonValue = new JSONObject();
        jsonValue.put("source_count", "=size(analyze.sourceTables)");
        jsonValue.put("source_objects_json", "=if(size(analyze.sourceTables) > 1, null, analyze.sourceTables)");
        Object transformed = com.centit.support.json.JSONTransformer.transformer(
            jsonValue, new BizModelJSONTransform(modelWith(1, 1, 0)));
        assertNotNull(transformed, "summaryCheck 整体不应为 null");
        assertTrue(transformed instanceof JSONObject, "应为 JSONObject");
        JSONObject obj = (JSONObject) transformed;
        assertEquals(1, ((Number) obj.get("source_count")).intValue());
        Object srcJson = obj.get("source_objects_json");
        assertNotNull(srcJson, "经 transformer 处理后 source_objects_json 不应为 null");
        assertTrue(srcJson instanceof JSONArray, "source_objects_json 应为 JSONArray");
    }
}
