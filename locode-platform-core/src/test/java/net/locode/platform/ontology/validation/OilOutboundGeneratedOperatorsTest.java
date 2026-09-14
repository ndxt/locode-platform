package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.bizopt.logic.CheckRuleOperation;
import net.locode.platform.dde.engine.bizopt.logic.AssignmentOperation;
import net.locode.platform.dde.engine.bizopt.logic.MapDataOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;

/** Runs the generated Check/Map operators, not a Java reimplementation of their business rules. */
class OilOutboundGeneratedOperatorsTest {
    private JSONObject document() throws Exception {
        try (var stream = getClass().getResourceAsStream("/ontology/oil-outbound-save-backend.json")) {
            return JSONObject.parseObject(new String(java.util.Objects.requireNonNull(stream).readAllBytes(), StandardCharsets.UTF_8));
        }
    }

    private OptNode node(String id) throws Exception {
        return new OptNode(document().getJSONArray("nodes").toJavaList(JSONObject.class).stream()
                .filter(item -> id.equals(item.getString("id"))).findFirst().orElseThrow());
    }

    private BizModel request(Object quantity) throws Exception {
        BizModel model = new BizModel();
        model.putStackData("__session_user", JSONObject.of("userCode", "actual-applicant"));
        model.putStackData("__request_body", JSONObject.of("collector", "测试取货人", "department", "测试部门",
                "applicantId", "forged-applicant", "reviewState", "approved", "__session_user", JSONObject.of("userCode", "forged-session"),
                "requestLines", JSONArray.of(JSONObject.of("lineId", "forged-line", "requestId", "other-request",
                        "productName", "测试油料", "specification", "手填规格", "quantity", quantity, "unit", "吨"))));
        new AssignmentOperation().runOpt(model, node("copyInput"), new DataOptContext(Locale.CHINA));
        return model;
    }

    private boolean check(BizModel model, String id) throws Exception {
        new CheckRuleOperation().runOpt(model, node(id), new DataOptContext(Locale.CHINA));
        return Boolean.TRUE.equals(new BizModelJSONTransform(model).attainExpressionValue("isempty(" + id + ")"));
    }

    @Test
    void validPayloadUsesSessionIdentityAndFixedUnitAndIgnoresForgedStateAndKeys() throws Exception {
        BizModel model = request(12.34);
        Assertions.assertTrue(check(model, "checkHeader"));
        Assertions.assertTrue(check(model, "checkLines"));
        for (String id : new String[]{"mapLines", "mapHeader"}) {
            new MapDataOperation().runOpt(model, node(id), new DataOptContext(Locale.CHINA));
        }
        Map<?, ?> header = (Map<?, ?>) model.getDataSet("mapHeader");
        Assertions.assertEquals("actual-applicant", header.get("applicantId"));
        Assertions.assertEquals("draft", header.get("reviewState"));
        Assertions.assertNotNull(header.get("requestedAt"));
        Assertions.assertTrue(header.get("requestNo").toString().matches("[0-9a-fA-F]{32}"));
        Map<?, ?> line = (Map<?, ?>) ((java.util.List<?>) header.get("requestLines")).get(0);
        Assertions.assertEquals("升", line.get("unit"));
        Assertions.assertNotEquals("forged-line", line.get("lineId"));
        Assertions.assertFalse(line.containsKey("requestId"));
        Assertions.assertEquals(12.34, ((Number) line.get("quantity")).doubleValue());
    }

    @Test
    void zeroNegativeAndExcessPrecisionProduceDiagnosticsAndDoNotPassTheGate() throws Exception {
        for (double quantity : new double[]{0, -1, 1.234}) {
            BizModel model = request(quantity);
            Assertions.assertFalse(check(model, "checkLines"), "非法数量不能经过成功分支：" + quantity);
            Assertions.assertFalse(((JSONArray) model.getDataSet("checkLines")).isEmpty());
        }
    }

    @Test
    void emptyLinesAndMissingRequiredHeaderAreRejected() throws Exception {
        BizModel model = request(1);
        JSONObject payload = (JSONObject) model.getStackData("__request_body");
        payload.put("requestLines", new JSONArray());
        Assertions.assertFalse(check(model, "checkHeader"));
        payload.put("collector", "");
        Assertions.assertFalse(check(model, "checkHeader"));
    }

    @Test
    void generatedErrorExitsCarryExplicitBusinessErrorCodes() throws Exception {
        for (String id : new String[]{"headerError", "lineError"}) {
            JSONObject params = node(id).getCallParams();
            Assertions.assertEquals("error", params.getString("resultType"));
            Assertions.assertEquals(701, params.getJSONObject("returnData").getIntValue("code"));
        }
    }
}
