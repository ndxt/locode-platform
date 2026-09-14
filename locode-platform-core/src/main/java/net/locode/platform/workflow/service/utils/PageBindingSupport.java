package net.locode.platform.workflow.service.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.workflow.dto.ApproveRule;
import net.locode.platform.workflow.po.NodeInfo;
import org.apache.commons.lang3.StringUtils;

/**
 * 业务交互节点（C）页面绑定的解析与统一出参组装。
 *
 * <p>格式约定（见 document/workflow/Description/workflow-engine-form-enhance.md §3.1）：
 * {@code NodeInfo.optCode} 存办理页 pageId（权威来源，前端 VFS 页面文件 ID）；
 * {@code optParam}（JSONObject，centit-persistence JSON_OBJECT 字段）存 PageBinding
 * 对象——注意 <b>pageId 不在 optParam 内重复存储</b>，以 optCode 为唯一权威：</p>
 *
 * <pre>{@code
 * {
 *   "viewPageId": "P...",        // 查看页（可选，已办/只读场景）
 *   "mode": "form",              // form 办理 / view 查看，默认 form
 *   "params": [                  // 目标页入参绑定（页面 paramsSchema 的逐项映射）
 *     {"name": "amount", "from": "const", "expr": "1000"}   // from: const 常量 / task 任务上下文 /
 *   ],                                                       //      flow 流程实例字段 / var 流程变量
 *   "approve": {                 // 审批收敛规则（A2，可选；无此键 = 非审批节点）
 *     "mode": "S",               // S 会签 / O 或签 / W 票决 / L 逐层 / F 自由链
 *     "param": "2",              // W 票决阈值 / L 人员列表变量名 / F 首审人
 *     "reject": "end"            // 拒绝策略 end/toStart/toPrev/route，缺省 end
 *   }
 * }
 * }</pre>
 *
 * <p>optParam 已是结构化 JSONObject（框架读取即 parse），本类无需字符串解析与
 * 旧格式降级逻辑（2026-08-26 optParam JSONObject 化重构后大幅简化）。</p>
 *
 * <p>本类只做数据契约组装，不依赖页面引擎任何代码（两引擎保持独立，
 * 参数求值与跳转 URL 组装在前端桥接器完成）。</p>
 */
public final class PageBindingSupport {

    private PageBindingSupport() {
    }

    /**
     * 组装节点页面绑定的统一出参（REST nodeList 与 DDE viewFlow 共用）。
     *
     * @param node 节点定义（optCode=办理页 pageId，optParam=PageBinding 对象）
     * @return {pageId, viewPageId, mode, params:[{name, from, expr}], applicationId,
     *         moduleId, flowCode}——params 为映射数组（from 供前端桥接器按来源求值），
     *         pageId 为空时返回 null（节点未绑定页面）
     */
    public static JSONObject buildBindingOutput(NodeInfo node) {
        if (node == null || StringUtils.isBlank(node.getOptCode())) {
            return null;
        }
        JSONObject binding = node.getOptParam();
        JSONObject output = new JSONObject();
        output.put("pageId", node.getOptCode());
        output.put("viewPageId", binding == null ? null : binding.getString("viewPageId"));
        output.put("mode", binding == null ? null : binding.getString("mode"));
        output.put("params", binding == null ? new JSONArray() : normalizeParams(binding.getJSONArray("params")));
        output.put("approve", binding == null ? null : binding.getJSONObject("approve"));
        output.put("applicationId", node.getApplicationId());
        output.put("moduleId", node.getModuleId());
        output.put("flowCode", node.getFlowCode());
        output.put("optCode", node.getOptCode());
        return output;
    }

    /**
     * 流程发布时的 C 节点 optParam 格式校验（P2-1）。只做格式校验不做页面存在性——
     * 存在性由前端发布诊断负责，维持工作流后端对页面引擎零依赖。
     * approve 键（A2-1）同步校验枚举合法性与 W 模式参数形态，发布期拦截坏配置。
     *
     * @param optParam 节点 optParam（可为 null）
     * @return 错误描述；null 表示格式合法（params 项缺 name 报错）
     */
    public static String validateFormat(JSONObject optParam) {
        if (optParam == null) {
            return null;
        }
        JSONArray mappings = optParam.getJSONArray("params");
        if (mappings != null) {
            for (int i = 0; i < mappings.size(); i++) {
                JSONObject mapping = mappings.getJSONObject(i);
                if (mapping == null || StringUtils.isBlank(mapping.getString("name"))) {
                    return "params[" + i + "] 缺少参数名 name";
                }
            }
        }
        return validateApproveFormat(optParam.getJSONObject("approve"));
    }

    /**
     * 解析 optParam 的 approve 键为类型化审批规则（A2-1，workflow-approve-mode-plan §4.3）。
     *
     * @param optParam 节点 optParam（可为 null）
     * @return 审批规则；无 approve 键或非对象时返回 null（非审批节点）
     */
    public static ApproveRule parseApproveRule(JSONObject optParam) {
        if (optParam == null) {
            return null;
        }
        JSONObject approve = optParam.getJSONObject("approve");
        if (approve == null || approve.isEmpty()) {
            return null;
        }
        ApproveRule rule = new ApproveRule();
        rule.setMode(StringUtils.trimToNull(approve.getString("mode")));
        rule.setParam(StringUtils.trimToNull(approve.getString("param")));
        rule.setReject(StringUtils.defaultString(StringUtils.trimToNull(approve.getString("reject")),
                ApproveRule.REJECT_END));
        Integer maxChainLength = approve.getInteger("maxChainLength");
        rule.setMaxChainLength(maxChainLength == null || maxChainLength <= 0 ? null : maxChainLength);
        // E1 同人自动沿用开关（缺省 true，显式 false 关闭去重）
        rule.setDedup(approve.getBoolean("dedup"));
        // R5/E2 提交约束：无结论提交放行（缺省禁）、拒绝必填意见（缺省免）
        rule.setAllowBlankSubmit(approve.getBoolean("allowBlankSubmit"));
        rule.setOpinionRequired(approve.getBoolean("opinionRequired"));
        // A5-2 催办限次：approve.urge.dailyLimit（可选，缺省不限次）
        JSONObject urge = approve.getJSONObject("urge");
        if (urge != null) {
            Integer dailyLimit = urge.getInteger("dailyLimit");
            rule.setUrgeDailyLimit(dailyLimit == null || dailyLimit <= 0 ? null : dailyLimit);
        }
        return rule;
    }

    /**
     * approve 键的发布期格式校验：mode 枚举（S/O/W/L/F）、reject 枚举
     * （end/toStart/toPrev/route）、W 模式 param 必须为整数票数或 0-1 比率，
     * L/F 串行模式 param 必填（L 为人员列表变量名、F 为首审人）。
     *
     * @param approve approve 键（可为 null）
     * @return 错误描述；null 表示合法或未配置
     */
    public static String validateApproveFormat(JSONObject approve) {
        if (approve == null) {
            return null;
        }
        String mode = StringUtils.trimToNull(approve.getString("mode"));
        if (mode == null) {
            return "approve.mode 不能为空";
        }
        if (!StringUtils.equalsAny(mode, ApproveRule.MODE_COUNTERSIGN, ApproveRule.MODE_OR_SIGN,
                ApproveRule.MODE_VOTE, ApproveRule.MODE_LAYER, ApproveRule.MODE_FREE_CHAIN)) {
            return "approve.mode 非法：" + mode + "（合法值 S/O/W/L/F）";
        }
        String reject = approve.getString("reject");
        if (reject != null && !StringUtils.equalsAny(StringUtils.trim(reject),
                ApproveRule.REJECT_END, ApproveRule.REJECT_TO_PREV,
                ApproveRule.REJECT_TO_START, ApproveRule.REJECT_ROUTE)) {
            return "approve.reject 非法：" + reject + "（合法值 end/toStart/toPrev/route）";
        }
        if (ApproveRule.MODE_VOTE.equals(mode)) {
            String param = StringUtils.trimToNull(approve.getString("param"));
            if (param == null) {
                return "approve.mode=W 时 param 不能为空（整数票数或 0-1 比率）";
            }
            // 十进制口径（与前端 mjs/面板校验对齐）：isCreatable 认 0x 十六进制
            // 而 parseDouble 不认，'0x10' 会先过检后炸——统一 try-catch 安全解析
            double value;
            try {
                value = Double.parseDouble(param);
            } catch (NumberFormatException e) {
                return "approve.param 非数字：" + param;
            }
            if (value <= 0 || value > 1 && value != Math.floor(value)) {
                return "approve.param 非法：" + param + "（应为正整数票数或 0-1 之间的比率）";
            }
        }
        if (ApproveRule.MODE_LAYER.equals(mode) || ApproveRule.MODE_FREE_CHAIN.equals(mode)) {
            // A3-4：L 逐层 param 为人员列表变量名（有序数组），F 自由链 param 为首审人
            //（人员/表达式/变量名）——串行模式链头必须有配置来源
            if (StringUtils.trimToNull(approve.getString("param")) == null) {
                return "approve.mode=" + mode + " 时 param 不能为空"
                        + (ApproveRule.MODE_LAYER.equals(mode) ? "（人员列表变量名）" : "（首审人）");
            }
        }
        Integer maxChainLength = approve.getInteger("maxChainLength");
        if (maxChainLength != null && maxChainLength <= 0) {
            return "approve.maxChainLength 必须为正整数";
        }
        // A5-2：催办限次 urge.dailyLimit 可选，配了必须为正整数
        JSONObject urge = approve.getJSONObject("urge");
        if (urge != null) {
            Integer dailyLimit = urge.getInteger("dailyLimit");
            if (dailyLimit != null && dailyLimit <= 0) {
                return "approve.urge.dailyLimit 必须为正整数";
            }
        }
        return null;
    }

    /**
     * 归一化 params 映射数组：过滤无名项，from 缺省视为 const（常量透传）。
     */
    private static JSONArray normalizeParams(JSONArray mappings) {
        JSONArray normalized = new JSONArray();
        if (mappings == null) {
            return normalized;
        }
        for (int i = 0; i < mappings.size(); i++) {
            JSONObject mapping = mappings.getJSONObject(i);
            if (mapping == null || StringUtils.isBlank(mapping.getString("name"))) {
                continue;
            }
            JSONObject item = new JSONObject();
            item.put("name", mapping.getString("name"));
            item.put("from", StringUtils.defaultIfBlank(mapping.getString("from"), "const"));
            item.put("expr", mapping.getString("expr"));
            normalized.add(item);
        }
        return normalized;
    }
}
