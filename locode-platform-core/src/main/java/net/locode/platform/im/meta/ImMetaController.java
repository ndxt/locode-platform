package net.locode.platform.im.meta;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.im.meta.dao.ImUserToolDao;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * IM 智能助手元数据接口——供 Agent 消费
 * <p>
 * - GET /im/meta/user-tools：用户权限内业务 API 的 MCP Tool 描述（个人助理场景）
 * - GET /im/meta/user-tools/{optApiId}：单个工具完整详情
 * - GET /im/meta/user-tools/applications：用户可访问应用目录（供 Agent 选过滤条件）
 */
@Tag(name = "即时通讯消息管理", description = "IM 智能助手元数据接口")
@Controller
@RequestMapping("/im/meta")
public class ImMetaController extends BaseController {

    @Autowired
    private ImUserToolDao imUserToolDao;

    @Operation(summary = "获取当前用户权限内业务 API 的 MCP Tool 描述")
    @GetMapping("/user-tools")
    @WrapUpResponseBody
    @CertificateFilter
    public Map<String, Object> listUserTools(
            @Parameter(description = "租户", required = true) @RequestParam String topUnit,
            @RequestParam(required = false) String applicationId,
            @RequestParam(required = false) String moduleId,
            @RequestParam(required = false) String apiTag,
            @RequestParam(required = false) String taskType,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "summary") String detail,
            @RequestParam(defaultValue = "50") int limit,
            HttpServletRequest request) {
        String userCode = SessionDataUtils.assertGetSessionUserCode(request);
        boolean full = "full".equalsIgnoreCase(detail);

        JSONArray apis = imUserToolDao.listUserApis(topUnit, userCode,
            applicationId, moduleId, apiTag, taskType, keyword, limit);

        List<JSONObject> tools = new ArrayList<>(apis.size());
        for (Object row : apis) {
            JSONObject apiRow = (JSONObject) row;
            tools.add(full ? McpToolBuilder.buildFull(apiRow) : McpToolBuilder.buildSummary(apiRow));
        }

        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("tools", tools);
        result.put("totalCount", tools.size());
        result.put("truncated", limit > 0 && tools.size() >= limit);
        return result;
    }

    @Operation(summary = "获取单个 API 的完整 MCP Tool 描述")
    @GetMapping("/user-tools/{optApiId}")
    @WrapUpResponseBody
    @CertificateFilter
    public Map<String, Object> getUserTool(@PathVariable String optApiId,
                                            @RequestParam(defaultValue = "full") String detail,
                                            HttpServletRequest request) {
        JSONArray apis = imUserToolDao.getApiById(optApiId);
        if (apis.isEmpty()) {
            return java.util.Collections.singletonMap("tool", null);
        }
        JSONObject apiRow = (JSONObject) apis.get(0);
        // 简单返回单个 tool（summary 或 full）
        JSONObject tool = "summary".equalsIgnoreCase(detail)
            ? McpToolBuilder.buildSummary(apiRow) : McpToolBuilder.buildFull(apiRow);
        return java.util.Collections.singletonMap("tool", tool);
    }

    @Operation(summary = "获取当前用户可访问的应用目录（供 Agent 选过滤条件）")
    @GetMapping("/user-tools/applications")
    @WrapUpResponseBody
    @CertificateFilter
    public List<Map<String, String>> listUserApplications(
            @Parameter(description = "租户", required = true) @RequestParam String topUnit,
            HttpServletRequest request) {
        String userCode = SessionDataUtils.assertGetSessionUserCode(request);
        Set<String> appIds = SecurityMetadata.getUserAppsByTopUnit(topUnit, userCode);
        List<Map<String, String>> apps = new ArrayList<>(appIds.size());
        for (String appId : appIds) {
            Map<String, String> app = new java.util.LinkedHashMap<>();
            app.put("applicationId", appId);
            app.put("applicationName", appId);
            apps.add(app);
        }
        return apps;
    }
}
