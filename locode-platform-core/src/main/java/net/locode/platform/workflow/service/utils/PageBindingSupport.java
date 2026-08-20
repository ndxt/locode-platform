package net.locode.platform.workflow.service.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.workflow.po.NodeInfo;
import org.apache.commons.lang3.StringUtils;

/**
 * 业务交互节点（C/游离）页面绑定的解析与统一出参组装。
 *
 * <p>格式约定（见 document/workflow/workflow-engine-form-enhance.md §3.1）：
 * {@code NodeInfo.optCode} 存办理页 pageId（权威来源，前端 VFS 页面文件 ID）；
 * {@code optParam} 存 PageBinding JSON——注意 <b>pageId 不在 optParam 内重复存储</b>，
 * 以 optCode 为唯一权威，避免两处不一致：</p>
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
 * <p>兼容降级：optParam 为旧格式 "k=v&k=v2"（URL 参数）时按常量参数解析；
 * 非 JSON 且非 URL 参数格式的视为未绑定参数。D(S) 脚本、D(C) API 参数等
 * 其它节点类型的 optParam 用途不经本类。</p>
 *
 * <p>本类只做字符串契约解析，不依赖页面引擎任何代码（两引擎保持独立，
 * 参数求值与跳转 URL 组装在前端桥接器完成）。</p>
 */
public final class PageBindingSupport {

    private PageBindingSupport() {
    }

    /**
     * 组装节点页面绑定的统一出参（REST nodeList 与 DDE viewFlow 共用）。
     *
     * @param node 节点定义（optCode=办理页 pageId，optParam=PageBinding/旧格式）
     * @return {pageId, viewPageId, mode, params:[{name, from, expr}], applicationId,
     *         moduleId, flowCode}——params 为映射数组（from 供前端桥接器按来源求值），
     *         pageId 为空时返回 null（节点未绑定页面）
     */
    public static JSONObject buildBindingOutput(NodeInfo node) {
        if (node == null || StringUtils.isBlank(node.getOptCode())) {
            return null;
        }
        JSONObject binding = parseOptParam(node.getOptParam());
        JSONObject output = new JSONObject();
        output.put("pageId", node.getOptCode());
        output.put("viewPageId", binding.getString("viewPageId"));
        output.put("mode", binding.getString("mode"));
        output.put("params", binding.getJSONArray("paramMappings"));
        output.put("applicationId", node.getApplicationId());
        output.put("moduleId", node.getModuleId());
        output.put("flowCode", node.getFlowCode());
        return output;
    }

    /**
     * 流程发布时的 C 节点 optParam 格式校验（P2-1）。只做格式校验不做页面存在性——
     * 存在性由前端发布诊断负责，维持工作流后端对页面引擎零依赖。
     *
     * @param optParam 节点 optParam（可为 null / PageBinding JSON / 旧格式 k=v&k=v2）
     * @return 错误描述；null 表示格式合法（空值与旧格式放行，兼容存量）
     */
    public static String validateFormat(String optParam) {
        String trimmed = optParam == null ? "" : optParam.trim();
        if (!trimmed.startsWith("{")) {
            return null;
        }
        try {
            JSONObject binding = JSONObject.parseObject(trimmed);
            if (binding == null) {
                return "不是合法的 JSON 对象";
            }
            JSONArray mappings = binding.getJSONArray("params");
            if (mappings != null) {
                for (int i = 0; i < mappings.size(); i++) {
                    JSONObject mapping = mappings.getJSONObject(i);
                    if (mapping == null || StringUtils.isBlank(mapping.getString("name"))) {
                        return "params[" + i + "] 缺少参数名 name";
                    }
                }
            }
            return null;
        } catch (Exception e) {
            return "不是合法的 JSON（旧格式请使用 k=v&k=v2）";
        }
    }

    /**
     * 解析 optParam 为规范结构：{viewPageId?, mode?, paramMappings: [{name, from, expr}]}。
     * from 缺省视为 const（常量透传）；旧格式 k=v&k=v2 降级为 const 映射。
     *
     * @param optParam 节点 optParam（可为 null / PageBinding JSON / 旧格式 k=v&k=v2）
     * @return 规范结构（paramMappings 恒非 null，可为空数组）
     */
    public static JSONObject parseOptParam(String optParam) {
        JSONObject result = new JSONObject();
        result.put("paramMappings", new JSONArray());
        if (StringUtils.isBlank(optParam)) {
            return result;
        }
        String trimmed = optParam.trim();
        if (trimmed.startsWith("{")) {
            try {
                JSONObject binding = JSONObject.parseObject(trimmed);
                if (binding != null) {
                    if (StringUtils.isNotBlank(binding.getString("viewPageId"))) {
                        result.put("viewPageId", binding.getString("viewPageId"));
                    }
                    if (StringUtils.isNotBlank(binding.getString("mode"))) {
                        result.put("mode", binding.getString("mode"));
                    }
                    JSONArray mappings = binding.getJSONArray("params");
                    if (mappings != null) {
                        JSONArray normalized = new JSONArray();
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
                        result.put("paramMappings", normalized);
                    }
                }
                return result;
            } catch (Exception e) {
                // 非合法 JSON 落入旧格式解析
            }
        }
        // 旧格式降级：k=v&k=v2 按常量参数解析
        JSONArray legacyMappings = new JSONArray();
        for (String pair : trimmed.split("&")) {
            int eq = pair.indexOf('=');
            if (eq > 0 && eq < pair.length() - 1) {
                JSONObject item = new JSONObject();
                item.put("name", pair.substring(0, eq).trim());
                item.put("from", "const");
                item.put("expr", pair.substring(eq + 1).trim());
                legacyMappings.add(item);
            }
        }
        result.put("paramMappings", legacyMappings);
        return result;
    }
}
