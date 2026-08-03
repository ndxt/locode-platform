package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptExecutionLimits;
import net.locode.platform.dde.model.OptNode;
import org.junit.jupiter.api.Test;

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
}
