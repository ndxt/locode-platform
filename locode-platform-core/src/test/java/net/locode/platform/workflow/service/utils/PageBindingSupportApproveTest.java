package net.locode.platform.workflow.service.utils;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.workflow.dto.ApproveRule;
import net.locode.platform.workflow.po.NodeInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * PageBindingSupport approve 键解析与出参组装单测（A2-1）：
 * 合法/非法枚举、W 模式参数形态、缺省值归一。
 */
class PageBindingSupportApproveTest {

    @Test
    void bindingOutputPreservesConfigurationWithoutBusinessPageAndUsesAuthoritativeIdentity() {
        for (String operation : new String[]{null, "", "NO"}) {
            NodeInfo node = new NodeInfo();
            node.setOptCode(operation);
            node.setApplicationId("app");
            node.setModuleId("module");
            node.setFlowCode("flow");
            JSONObject original = JSONObject.parseObject("""
                {"pageId":"wrong","optCode":"wrong","applicationId":"wrong",
                 "moduleId":"wrong","flowCode":"wrong","mode":"view","viewPageId":"view-page",
                 "extension":{"nullable":null,"empty":""},
                 "params":[{"name":"","from":"const","expr":"","extension":{"hint":null}},
                           {"name":"empty","from":"const","expr":""},null]}
                """);
            node.setOptParam(original);

            JSONObject output = PageBindingSupport.buildBindingOutput(node);

            Assertions.assertEquals(operation, output.get("pageId"));
            Assertions.assertEquals(operation, output.get("optCode"));
            Assertions.assertEquals("app", output.get("applicationId"));
            Assertions.assertEquals("module", output.get("moduleId"));
            Assertions.assertEquals("flow", output.get("flowCode"));
            Assertions.assertEquals(original.get("params"), output.get("params"));
            Assertions.assertEquals(original.get("extension"), output.get("extension"));
            Assertions.assertTrue(output.getJSONObject("extension").containsKey("nullable"));
            Assertions.assertEquals("view-page", output.get("viewPageId"));
            output.getJSONObject("extension").put("empty", "changed");
            output.getJSONArray("params").getJSONObject(0).getJSONObject("extension").put("hint", "changed");
            Assertions.assertEquals("", original.getJSONObject("extension").get("empty"));
            Assertions.assertNull(original.getJSONArray("params").getJSONObject(0)
                    .getJSONObject("extension").get("hint"));
            Assertions.assertEquals("wrong", original.get("pageId"));
        }
    }

    @Test
    void bindingOutputKeepsExplicitNullAndEmptyParameterValues() {
        NodeInfo node = new NodeInfo();
        node.setOptParam(JSONObject.parseObject("{\"params\":null,\"extension\":null,\"empty\":\"\"}"));

        JSONObject output = PageBindingSupport.buildBindingOutput(node);

        Assertions.assertTrue(output.containsKey("params"));
        Assertions.assertNull(output.get("params"));
        Assertions.assertTrue(output.containsKey("extension"));
        Assertions.assertTrue(output.toJSONString(JSONWriter.Feature.WriteNulls).contains("\"extension\":null"));
        Assertions.assertEquals("", output.get("empty"));
    }

    @Test
    void blankApprovalModeDoesNotEnableApproval() {
        for (String value : new String[]{"{}", "{\"mode\":null}", "{\"mode\":\"\"}", "{\"mode\":\"  \"}"}) {
            Assertions.assertNull(PageBindingSupport.parseApproveRule(
                    JSONObject.of("approve", JSONObject.parseObject(value))));
        }
    }

    @Test
    void parseApproveRule_nullOrMissingKeyReturnsNull() {
        assertNull(PageBindingSupport.parseApproveRule(null));
        assertNull(PageBindingSupport.parseApproveRule(new JSONObject()));
        JSONObject pageOnly = JSONObject.parseObject("{\"viewPageId\":\"P1\",\"params\":[]}");
        assertNull(PageBindingSupport.parseApproveRule(pageOnly), "无 approve 键 = 非审批节点");
    }

    @Test
    void parseApproveRule_parsesAllFields() {
        JSONObject optParam = JSONObject.parseObject(
                "{\"approve\":{\"mode\":\"W\",\"param\":\"0.6\",\"reject\":\"toPrev\",\"maxChainLength\":8}}");
        ApproveRule rule = PageBindingSupport.parseApproveRule(optParam);
        assertNotNull(rule);
        assertEquals("W", rule.getMode());
        assertEquals("0.6", rule.getParam());
        assertEquals("toPrev", rule.getReject());
        assertEquals(8, rule.getMaxChainLength());
    }

    @Test
    void parseApproveRule_parsesUrgeDailyLimit() {
        // A5-2：approve.urge.dailyLimit 按日限次；非正数视为未配置（不限次）
        ApproveRule rule = PageBindingSupport.parseApproveRule(JSONObject.parseObject(
                "{\"approve\":{\"mode\":\"S\",\"urge\":{\"dailyLimit\":2}}}"));
        assertNotNull(rule);
        assertEquals(2, rule.getUrgeDailyLimit());
        assertNull(PageBindingSupport.parseApproveRule(JSONObject.parseObject(
                        "{\"approve\":{\"mode\":\"S\"}}")).getUrgeDailyLimit(),
                "未配 urge 不限次");
        assertNull(PageBindingSupport.parseApproveRule(JSONObject.parseObject(
                        "{\"approve\":{\"mode\":\"S\",\"urge\":{}}}")).getUrgeDailyLimit(),
                "urge 空对象不限次");
        assertNull(PageBindingSupport.parseApproveRule(JSONObject.parseObject(
                        "{\"approve\":{\"mode\":\"S\",\"urge\":{\"dailyLimit\":0}}}")).getUrgeDailyLimit(),
                "dailyLimit=0 归一为不限次");
        assertNull(PageBindingSupport.parseApproveRule(JSONObject.parseObject(
                        "{\"approve\":{\"mode\":\"S\",\"urge\":{\"dailyLimit\":-1}}}")).getUrgeDailyLimit(),
                "负数归一为不限次");
    }


    @Test
    void parseApproveRule_rejectDefaultsToEnd() {
        ApproveRule rule = PageBindingSupport.parseApproveRule(
                JSONObject.parseObject("{\"approve\":{\"mode\":\"S\"}}"));
        assertNotNull(rule);
        assertEquals("end", rule.rejectStrategy(), "reject 缺省按 end 处理");
    }

    @Test
    void parseApproveRule_blankOrNullParamsNormalized() {
        ApproveRule rule = PageBindingSupport.parseApproveRule(
                JSONObject.parseObject("{\"approve\":{\"mode\":\"S\",\"param\":\"  \"}}"));
        assertNotNull(rule);
        assertNull(rule.getParam(), "空白参数归一为 null");
    }









    @Test
    void buildBindingOutput_carriesApproveKeyThrough() {
        net.locode.platform.workflow.po.NodeInfo node = new net.locode.platform.workflow.po.NodeInfo();
        node.setOptCode("P1");
        node.setOptParam(JSONObject.parseObject("{\"approve\":{\"mode\":\"S\"}}"));
        JSONObject output = PageBindingSupport.buildBindingOutput(node);
        assertNotNull(output);
        assertEquals("S", output.getJSONObject("approve").getString("mode"),
                "nodeList 出参应透传 approve 规则");
    }
}
