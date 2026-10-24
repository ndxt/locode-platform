package net.locode.platform.workflow.service.utils;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.workflow.dto.ApproveRule;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * PageBindingSupport approve 键解析与出参组装单测（A2-1）：
 * 合法/非法枚举、W 模式参数形态、缺省值归一。
 */
class PageBindingSupportApproveTest {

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
