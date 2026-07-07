package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.dde.service.impl.ApiMetaDataServiceImpl;
import net.locode.platform.dde.utils.McpToolBuilder;
import net.locode.platform.dde.vo.ApiDocView;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * DDE 接口信息管理 用于接口文档 和 AI的MCP服务
 * <p>
 * - GET /dde/meta/user-tools：用户权限内业务 API 的 MCP Tool 描述（个人助理场景）
 * - GET /dde/meta/user-tools/{optApiId}：单个工具完整详情
 * - GET /dde/meta/user-tools/applications：用户可访问应用目录（供 Agent 选过滤条件）
 */
@Tag(name = "DDE 接口信息管理", description = "用于接口文档 和 AI的MCP服务")
@Controller
@RequestMapping("/dde/meta")
public class ApiMetaController extends BaseController {

    @Autowired
    private ApiMetaDataServiceImpl apiMetaDataService;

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

        JSONArray apis = apiMetaDataService.listUserApis(topUnit, userCode,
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
    public JSONObject getUserTool(@PathVariable String optApiId,
                                            @RequestParam(defaultValue = "full") String detail) {
        JSONObject apiRow = apiMetaDataService.getApiById(optApiId);
        if (apiRow == null) {
            return JSONObject.of("tool", null);
        }
        // 简单返回单个 tool（summary 或 full）
        return  "summary".equalsIgnoreCase(detail)
            ? McpToolBuilder.buildSummary(apiRow) : McpToolBuilder.buildFull(apiRow);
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

    @Operation(summary = "获取接口文档", description = "返回 ApiDocView：参数/请求体/响应/试调地址/校验告警")
    @GetMapping("/{optApiId}")
    @WrapUpResponseBody
    public ApiDocView getApiDocument(
            @Parameter(description = "接口ID", required = true)
            @PathVariable String optApiId) {
        return apiMetaDataService.getApiDocument(optApiId);
    }

    @Operation(summary = "应用接口文档（按模块分组）", description = "聚合应用下已发布接口，按 ModuleInfo 分组")
    @GetMapping("/applications/{applicationId}/doc")
    @WrapUpResponseBody
    public JSONObject getAppDoc(
            @Parameter(description = "应用ID", required = true)
            @PathVariable String applicationId) {
        return apiMetaDataService.getAppDoc(applicationId);
    }

    @Operation(summary = "模块接口文档", description = "应用内单模块的接口文档")
    @GetMapping("/applications/{applicationId}/modules/{moduleId}/doc")
    @WrapUpResponseBody
    public JSONObject getModuleDoc(
            @Parameter(description = "应用ID", required = true)
            @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true)
            @PathVariable String moduleId) {
        return apiMetaDataService.getModuleDoc(applicationId, moduleId);
    }

    @Operation(summary = "导出接口 Postman Collection（v2.1）", description = "单接口 Postman 导出，接口展示页按钮用")
    @GetMapping("/{optApiId}/postman")
    @WrapUpResponseBody
    public JSONObject exportPostman(
            @Parameter(description = "接口ID", required = true)
            @PathVariable String optApiId) {
        return apiMetaDataService.exportPostman(optApiId);
    }

    @Operation(summary = "保存接口文档(extProps + fakeData)", description = "整体保存 extProps，返回校验 warnings")
    @PutMapping("/{optApiId}")
    @WrapUpResponseBody
    public List<String> updateApiDocument(
            @Parameter(description = "接口ID", required = true)
            @PathVariable String optApiId,
            @Parameter(description = "接口文档内容: {extProps:{...}, fakeData:\"...\"}", required = true)
            @RequestBody JSONObject payload) {
        JSONObject extProps = payload.getJSONObject("extProps");
        Object fakeData = payload.get("fakeData");
        return apiMetaDataService.updateApiDocument(optApiId, extProps, fakeData);
    }

}
