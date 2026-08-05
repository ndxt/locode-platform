package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.bizopt.analysis.RecordMatchOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptExecutionLimits;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Test;
import org.springframework.context.MessageSource;
import org.springframework.context.support.ResourceBundleMessageSource;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.*;

class DdeOperatorSafetyContractTest {

    @Test
    void appendValidatesAllRowsBeforeApplyingAnyDerivedField() {
        BizModel model = new BizModel();
        JSONObject first = new JSONObject();
        first.put("name", "ok");
        List<Object> rows = new ArrayList<>();
        rows.add(first);
        rows.add("not-an-object");
        model.putDataSet("rows", rows);

        JSONObject params = new JSONObject();
        params.put("targetData", "rows");
        params.put("fieldMap", JSONObject.of("derived", "1"));
        AppendFieldOperation operation = new AppendFieldOperation();

        assertThrows(RuntimeException.class,
            () -> operation.runOpt(model, node("append", params), context()));
        assertFalse(first.containsKey("derived"), "失败不应留下第一行的部分修改");
    }

    @Test
    void desensitizeRejectsUnknownRuleBeforeApplyingEarlierRows() {
        BizModel model = new BizModel();
        JSONObject first = new JSONObject();
        first.put("name", "张三");
        JSONArray rows = new JSONArray();
        rows.add(first);
        model.putDataSet("rows", rows);

        JSONObject fields = new JSONObject();
        fields.put("name", "not-a-rule");
        JSONObject params = new JSONObject();
        params.put("targetData", "rows");
        params.put("desensitizeFields", fields);

        assertThrows(RuntimeException.class,
            () -> new DesensitizeOperation().runOpt(model, node("desensitize", params), context()));
        assertEquals("张三", first.getString("name"));
    }

    @Test
    void desensitizeKeepsLegacyFieldMapContract() throws Exception {
        BizModel model = new BizModel();
        JSONObject row = JSONObject.of("phone", "13800138000");
        model.putDataSet("rows", JSONArray.of(row));

        JSONObject legacyFields = new JSONObject();
        legacyFields.put("__type__", "list-as-map");
        legacyFields.put("value", JSONArray.of(
            JSONObject.of("key", "phone", "value", "phone")));
        JSONObject params = new JSONObject();
        params.put("targetData", "rows");
        params.put("desensitizeFields", legacyFields);

        new DesensitizeOperation().runOpt(model, node("desensitize", params), context());

        assertNotEquals("13800138000", row.getString("phone"));
    }

    @Test
    void desensitizeAcceptsRuntimeFieldMapUnderLegacyParameterName() throws Exception {
        BizModel model = new BizModel();
        JSONObject row = JSONObject.of("phone", "13800138000");
        model.putDataSet("rows", JSONArray.of(row));
        model.putDataSet("runtimeRules", JSONObject.of("phone", "phone"));

        JSONObject runtimeFields = new JSONObject();
        runtimeFields.put("__type__", "variable");
        runtimeFields.put("value", "runtimeRules");
        JSONObject params = new JSONObject();
        params.put("targetData", "rows");
        params.put("desensitizeFields", runtimeFields);

        new DesensitizeOperation().runOpt(model, node("desensitize", params), context());

        assertNotEquals("13800138000", row.getString("phone"));
    }

    @Test
    void desensitizeAcceptsRuntimeRuleRowsUnderLegacyParameterName() throws Exception {
        BizModel model = new BizModel();
        JSONObject row = JSONObject.of("phone", "13800138000");
        model.putDataSet("rows", JSONArray.of(row));
        model.putDataSet("runtimeRules", JSONArray.of(
            JSONObject.of("field", "phone", "rule", "phone")));

        JSONObject runtimeFields = new JSONObject();
        runtimeFields.put("__type__", "variable");
        runtimeFields.put("value", "runtimeRules");
        JSONObject params = new JSONObject();
        params.put("targetData", "rows");
        params.put("desensitizeFields", runtimeFields);

        new DesensitizeOperation().runOpt(model, node("desensitize", params), context());

        assertNotEquals("13800138000", row.getString("phone"));
    }

    @Test
    void desensitizeRejectsDuplicateRuntimeRulesBeforeChangingTarget() {
        BizModel model = new BizModel();
        JSONObject row = JSONObject.of("phone", "13800138000");
        model.putDataSet("rows", JSONArray.of(row));
        model.putDataSet("runtimeRules", JSONArray.of(
            JSONObject.of("field", "phone", "rule", "phone"),
            JSONObject.of("field", "phone", "rule", "account")));

        JSONObject runtimeFields = new JSONObject();
        runtimeFields.put("__type__", "variable");
        runtimeFields.put("value", "runtimeRules");
        JSONObject params = new JSONObject();
        params.put("targetData", "rows");
        params.put("desensitizeFields", runtimeFields);

        assertThrows(RuntimeException.class,
            () -> new DesensitizeOperation().runOpt(model, node("desensitize", params), context()));
        assertEquals("13800138000", row.getString("phone"));
    }

    @Test
    void checkInlineRuleDoesNotPublishTheFullSourceRowInErrorDetails() throws Exception {
        BizModel model = new BizModel();
        JSONObject row = JSONObject.of("amount", -1, "secret", "do-not-publish");
        model.putDataSet("rows", JSONArray.of(row));
        JSONObject params = new JSONObject();
        params.put("targetData", "rows");
        params.put("checkRules", JSONArray.of(JSONObject.of(
            "checkField", "amount",
            "ruleKey", "nonNegative",
            "ruleName", "非负数",
            "ruleFormula", "checkValue >= 0",
            "faultMessage", "金额 {checkValue} 必须为非负数")));

        new CheckRuleOperation().runOpt(model, node("check", params), context());

        Object result = model.getDataSet("check-node");
        assertTrue(result instanceof JSONArray);
        JSONObject detail = ((JSONArray) result).getJSONObject(0);
        assertFalse(detail.containsKey("data"));
        assertFalse(detail.containsKey("checkValue"));
        assertFalse(detail.toJSONString().contains("do-not-publish"));
        assertFalse(detail.toJSONString().contains("-1"));
    }

    @Test
    void checkReportsEachFailingRuleIndependently() throws Exception {
        // 一条记录：字段 a 违反非负规则，字段 b 满足非负规则。
        // 修复前用累计布尔判定时，b 规则也会被误记为失败、错误消息指向 a 规则。
        BizModel model = new BizModel();
        model.putDataSet("rows", JSONArray.of(JSONObject.of("a", -1, "b", 5)));
        JSONObject params = new JSONObject();
        params.put("targetData", "rows");
        params.put("checkRules", JSONArray.of(
            JSONObject.of("checkField", "a", "ruleKey", "nonNegA", "ruleName", "A非负",
                "ruleFormula", "checkValue >= 0", "faultMessage", "A必须非负"),
            JSONObject.of("checkField", "b", "ruleKey", "nonNegB", "ruleName", "B非负",
                "ruleFormula", "checkValue >= 0", "faultMessage", "B必须非负")));

        new CheckRuleOperation().runOpt(model, node("check", params), context());

        JSONArray details = (JSONArray) model.getDataSet("check-node");
        assertEquals(1, details.size(), "通过的规则不应被累计布尔误判为失败");
        assertEquals("A非负", details.getJSONObject(0).getString("ruleName"));
        assertEquals("nonNegA", details.getJSONObject(0).getString("ruleId"));
    }

    @Test
    void toTreeOutputLimitCountsAllNodesNotJustRoots() {
        // 显式配置足够大的 maxNodes，使 build 内的节点数检查不先拦截；
        // 此时输出限额必须按总节点数（4）而非根节点数（1）校验。
        BizModel model = new BizModel();
        JSONArray rows = new JSONArray();
        rows.add(JSONObject.of("id", 1, "pid", null));
        rows.add(JSONObject.of("id", 2, "pid", 1));
        rows.add(JSONObject.of("id", 3, "pid", 1));
        rows.add(JSONObject.of("id", 4, "pid", 1));
        model.putDataSet("rows", rows);
        JSONObject params = new JSONObject();
        params.put("data", JSONObject.of("__type__", "variable", "value", "rows"));
        params.put("parentExpress", "id");
        params.put("childExpress", "pid");
        params.put("maxNodes", 100);
        DataOptContext context = context();
        DataOptExecutionLimits limits = DataOptExecutionLimits.defaults();
        limits.setMaxOutputRows(3);
        context.setExecutionLimits(limits);

        assertThrows(RuntimeException.class,
            () -> new ToTreeOperation().runOpt(model, node("toTree", params), context));
    }

    @Test
    void assignmentOutputLimitFailsBeforeInPlaceAppend() {
        BizModel model = new BizModel();
        JSONArray rows = new JSONArray();
        rows.add(JSONObject.of("id", 1));
        model.putDataSet("rows", rows);
        JSONObject params = new JSONObject();
        params.put("assignType", "append");
        params.put("targetData", "rows");
        params.put("data", JSONArray.of(JSONObject.of("id", 2)));

        DataOptContext context = context();
        DataOptExecutionLimits limits = DataOptExecutionLimits.defaults();
        limits.setMaxOutputRows(1);
        context.setExecutionLimits(limits);

        assertThrows(RuntimeException.class,
            () -> new AssignmentOperation().runOpt(model, node("assignment", params), context));
        assertEquals(1, rows.size(), "超限输出不能发布或修改原数组");
    }

    @Test
    void recordMatchBlockingFieldsReduceCandidateExamination() throws Exception {
        BizModel model = new BizModel();
        model.putDataSet("left", JSONArray.of(
            JSONObject.of("id", "L1", "region", "北", "name", "张三"),
            JSONObject.of("id", "L2", "region", "南", "name", "李四")));
        model.putDataSet("right", JSONArray.of(
            JSONObject.of("id", "R1", "region", "北", "name", "张三"),
            JSONObject.of("id", "R2", "region", "北", "name", "张叁"),
            JSONObject.of("id", "R3", "region", "南", "name", "李四"),
            JSONObject.of("id", "R4", "region", "南", "name", "李肆")));
        JSONObject params = new JSONObject();
        params.put("leftData", JSONObject.of("__type__", "variable", "value", "left"));
        params.put("rightData", JSONObject.of("__type__", "variable", "value", "right"));
        params.put("matchFields", JSONArray.of(JSONObject.of(
            "leftField", "name", "rightField", "name", "algorithm", "levenshtein")));
        params.put("blockingFields", JSONArray.of(JSONObject.of(
            "leftField", "region", "rightField", "region", "algorithm", "exact")));
        params.put("threshold", 0.5);

        new RecordMatchOperation(ddeMessageSource()).runOpt(model, node("recordMatch", params), context());

        JSONObject result = (JSONObject) model.getDataSet("recordMatch-node");
        JSONObject summary = result.getJSONObject("summary");
        assertTrue(summary.getBooleanValue("blockingUsed"), "应启用阻断");
        // 阻断后每个左记录只比较同 region 的 2 条：2 左 × 2 = 4 次（全笛卡尔为 2×4=8）
        assertEquals(4, summary.getIntValue("candidateExamined"));
        assertEquals("record-similarity-v1", result.getString("similarityAlgorithmVersion"));
        assertEquals("hit", result.getJSONArray("matched").getJSONObject(0).getString("candidateStatus"));
    }

    @Test
    void recordMatchBlockingAlgorithmRestrictedToExactAndNormalized() throws Exception {
        BizModel model = new BizModel();
        model.putDataSet("left", JSONArray.of(JSONObject.of("id", "L1", "name", "a")));
        model.putDataSet("right", JSONArray.of(JSONObject.of("id", "R1", "name", "a")));
        JSONObject params = new JSONObject();
        params.put("leftData", JSONObject.of("__type__", "variable", "value", "left"));
        params.put("rightData", JSONObject.of("__type__", "variable", "value", "right"));
        params.put("matchFields", JSONArray.of(JSONObject.of("leftField", "name", "rightField", "name")));
        params.put("blockingFields", JSONArray.of(JSONObject.of(
            "leftField", "name", "rightField", "name", "algorithm", "levenshtein")));

        ResponseData rd = new RecordMatchOperation(ddeMessageSource())
            .runOpt(model, node("recordMatch", params), context());
        assertNotEquals(0, rd.getCode(), "阻断算法只支持 exact/normalized");
    }

    @Test
    void recordMatchDedupeModeRequiresSameDataset() throws Exception {
        BizModel model = new BizModel();
        model.putDataSet("left", JSONArray.of(JSONObject.of("id", 1)));
        model.putDataSet("right", JSONArray.of(JSONObject.of("id", 2)));
        JSONObject params = new JSONObject();
        params.put("leftData", JSONObject.of("__type__", "variable", "value", "left"));
        params.put("rightData", JSONObject.of("__type__", "variable", "value", "right"));
        params.put("matchFields", JSONArray.of(JSONObject.of("leftField", "id", "rightField", "id")));
        params.put("dedupeMode", true);

        ResponseData rd = new RecordMatchOperation(ddeMessageSource())
            .runOpt(model, node("recordMatch", params), context());
        assertNotEquals(0, rd.getCode(), "dedupeMode=true 时 leftData 必须与 rightData 同一");
    }

    @Test
    void recordMatchRejectsUnboundedCartesianCandidateSet() {
        BizModel model = new BizModel();
        model.putDataSet("left", JSONArray.of(
            JSONObject.of("id", "L1", "name", "same"),
            JSONObject.of("id", "L2", "name", "same")));
        model.putDataSet("right", JSONArray.of(
            JSONObject.of("id", "R1", "name", "same"),
            JSONObject.of("id", "R2", "name", "same")));
        JSONObject params = new JSONObject();
        params.put("leftData", JSONObject.of("__type__", "variable", "value", "left"));
        params.put("rightData", JSONObject.of("__type__", "variable", "value", "right"));
        params.put("matchFields", JSONArray.of(JSONObject.of(
            "leftField", "name", "rightField", "name", "algorithm", "exact")));
        params.put("maxCandidatePairs", 3);

        assertThrows(RuntimeException.class,
            () -> new RecordMatchOperation(ddeMessageSource()).runOpt(model, node("recordMatch", params), context()));
    }

    @Test
    void recordMatchReturnsStableKeysWithoutSourceRecordsByDefault() throws Exception {
        BizModel model = new BizModel();
        model.putDataSet("left", JSONArray.of(JSONObject.of("id", "L1", "name", "张三")));
        model.putDataSet("right", JSONArray.of(JSONObject.of("id", "R1", "name", "张三")));
        JSONObject params = new JSONObject();
        params.put("leftData", JSONObject.of("__type__", "variable", "value", "left"));
        params.put("rightData", JSONObject.of("__type__", "variable", "value", "right"));
        params.put("matchFields", JSONArray.of(JSONObject.of(
            "leftField", "name", "rightField", "name", "algorithm", "exact")));

        new RecordMatchOperation(ddeMessageSource()).runOpt(model, node("recordMatch", params), context());

        JSONObject result = (JSONObject) model.getDataSet("recordMatch-node");
        JSONObject pair = result.getJSONArray("matched").getJSONObject(0);
        assertEquals("L1", pair.getString("leftKey"));
        assertEquals("R1", pair.getString("rightKey"));
        assertTrue(pair.getBooleanValue("keyStable"));
        assertFalse(pair.containsKey("left"));
        assertFalse(pair.containsKey("right"));
    }

    @Test
    void explicitMaxBytesIsSerializedAtMostOnceAndDisabledPathNeverSerializes() {
        DataOptContext unlimited = context();
        JSONObject value = JSONObject.of("value", "small");
        unlimited.checkOutputForPublication(value, 1);
        unlimited.checkOutputForPublication(value, 1);
        assertEquals(0, unlimited.getCurrentOutputSerializationCount());

        DataOptContext limited = context();
        DataOptExecutionLimits limits = DataOptExecutionLimits.defaults();
        limits.setMaxBytes(1024);
        limited.setExecutionLimits(limits);
        limited.checkOutputForPublication(value, 1);
        limited.checkOutputForPublication(value, 1);
        assertEquals(1, limited.getCurrentOutputSerializationCount());
    }

    private static DataOptContext context() {
        return new DataOptContext(Locale.CHINA);
    }

    private static OptNode node(String type, JSONObject callParams) {
        JSONObject node = new JSONObject();
        node.put("id", type + "-node");
        node.put("type", type);
        node.put("name", type);
        node.put("exceptionAsError", true);
        node.put("callParams", callParams);
        return new OptNode(node);
    }

    private static MessageSource ddeMessageSource() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("i18n/dde");
        source.setDefaultEncoding("UTF-8");
        return source;
    }
}
