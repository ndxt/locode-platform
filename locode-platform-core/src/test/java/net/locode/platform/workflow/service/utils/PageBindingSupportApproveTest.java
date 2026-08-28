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
    void validateApproveFormat_rejectsNonPositiveDailyLimit() {
        String error = PageBindingSupport.validateApproveFormat(JSONObject.parseObject(
                "{\"mode\":\"S\",\"urge\":{\"dailyLimit\":0}}"));
        assertNotNull(error, "dailyLimit 非正数应报错");
        assertTrue(error.contains("dailyLimit"), "错误信息应指向 dailyLimit：" + error);
        assertNull(PageBindingSupport.validateApproveFormat(JSONObject.parseObject(
                "{\"mode\":\"S\",\"urge\":{\"dailyLimit\":3}}")), "正整数合法");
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
            // W 必须带票决参数；L 必须带人员列表变量名；F 必须带首审人（A3-4 串行链头配置来源）
            String param = switch (mode) {
                case "W" -> "\"param\":\"2\"";
                case "L" -> "\"param\":\"approverList\"";
                case "F" -> "\"param\":\"u1\"";
                default -> "";
            };
            String error = PageBindingSupport.validateApproveFormat(JSONObject.parseObject(
                    "{\"mode\":\"" + mode + "\"" + (param.isEmpty() ? "" : "," + param) + "}"));
            assertNull(error, "合法模式 " + mode + " 不应报错");
        }
    }

    @Test
    void validateApproveFormat_serialModesRequireParam() {
        // A3-4：L param 为人员列表变量名、F param 为首审人，串行模式链头必须有配置来源
        assertNotNull(PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"L\"}")));
        assertNotNull(PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"F\"}")), "F 缺首审人应报错");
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
        // 十进制口径（与前端 mjs/面板对齐）：0x 十六进制 isCreatable 认、parseDouble 炸，须整体拒绝
        assertNotNull(PageBindingSupport.validateApproveFormat(
                JSONObject.parseObject("{\"mode\":\"W\",\"param\":\"0x10\"}")),
                "十六进制应按非数字拒绝，而不是抛 NumberFormatException");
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
