package net.locode.platform.workflow.service.utils;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.workflow.dto.ApproveRule;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * PageBindingSupport approve 键解析与发布校验单测（A2-1）：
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
    void validateApproveFormat_legalModesPass() {
        for (String mode : new String[]{"S", "O", "W", "L", "F"}) {
            // W 模式必须带 param，其余模式无参数要求
            String error = PageBindingSupport.validateApproveFormat(JSONObject.parseObject(
                    "W".equals(mode) ? "{\"mode\":\"W\",\"param\":\"2\"}" : "{\"mode\":\"" + mode + "\"}"));
            assertNull(error, "合法模式 " + mode + " 不应报错");
        }
    }

    @Test
    void validateApproveFormat_invalidModeRejected() {
        String error = PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"X\"}"));
        assertNotNull(error);
        assertTrue(error.contains("approve.mode 非法"), "错误信息应指向 mode 枚举：" + error);
    }

    @Test
    void validateApproveFormat_missingModeRejected() {
        assertNotNull(PageBindingSupport.validateApproveFormat(new JSONObject()));
    }

    @Test
    void validateApproveFormat_invalidRejectRejected() {
        String error = PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"S\",\"reject\":\"delete\"}"));
        assertNotNull(error);
        assertTrue(error.contains("approve.reject 非法"), "错误信息应指向 reject 枚举：" + error);
    }

    @Test
    void validateApproveFormat_voteParamMustBeNumber() {
        assertNotNull(PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"W\",\"param\":\"abc\"}")));
        assertNotNull(PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"W\"}")), "W 模式缺 param 应报错");
    }

    @Test
    void validateApproveFormat_voteParamRatioAndIntegerRanges() {
        assertNull(PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"W\",\"param\":\"0.5\"}")));
        assertNull(PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"W\",\"param\":\"1\"}")));
        assertNull(PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"W\",\"param\":\"3\"}")));
        // 1-2 之间的小数既非比率也非整数票数，应报错
        assertNotNull(PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"W\",\"param\":\"1.5\"}")));
        assertNotNull(PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"W\",\"param\":\"0\"}")));
    }

    @Test
    void validateFormat_checksApproveKeyToo() {
        String error = PageBindingSupport.validateFormat(
                JSONObject.parseObject("{\"params\":[],\"approve\":{\"mode\":\"bad\"}}"));
        assertNotNull(error, "validateFormat 应同步校验 approve 键");
        assertNull(PageBindingSupport.validateFormat(
                JSONObject.parseObject("{\"params\":[],\"approve\":{\"mode\":\"S\"}}")));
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
