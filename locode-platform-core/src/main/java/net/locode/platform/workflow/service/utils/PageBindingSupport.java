package net.locode.platform.workflow.service.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.workflow.po.NodeInfo;
import org.apache.commons.lang3.StringUtils;

/**
 * 业务交互节点（C）页面绑定的解析与统一出参组装。
 *
 * <p>格式约定（见 document/workflow/workflow-engine-form-enhance.md §3.1）：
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
 *   ]                                                        //      flow 流程实例字段 / var 流程变量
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
        output.put("applicationId", node.getApplicationId());
        output.put("moduleId", node.getModuleId());
        output.put("flowCode", node.getFlowCode());
        output.put("optCode", node.getOptCode());
        return output;
    }

    /**
     * 流程发布时的 C 节点 optParam 格式校验（P2-1）。只做格式校验不做页面存在性——
     * 存在性由前端发布诊断负责，维持工作流后端对页面引擎零依赖。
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
