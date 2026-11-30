package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.dde.dto.ApiDocView;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.service.impl.ApiMetaDataServiceImpl;
import net.locode.platform.dde.utils.McpToolBuilder;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * DDE 接口信息管理 用于接口文档 和 AI的MCP服务
 * <p>
 * - GET /dde/meta/mcp-tools：用户权限内业务 API 的 MCP Tool 描述（个人助理场景）
 * - GET /dde/meta/mcp-tools/{optApiId}：单个工具完整详情
 * - GET /dde/meta/mcp-tools/applications：用户可访问应用目录（供 Agent 选过滤条件）
 */
@Tag(name = "DDE 接口信息管理", description = "用于接口文档 和 AI的MCP服务")
@Controller
@RequestMapping("/dde/meta")
public class ApiMetaController extends BaseController {

    @Autowired
    private ApiMetaDataServiceImpl apiMetaDataService;

    @Autowired
    private OptApiInfoManager optApiInfoManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private ModuleManager moduleManager;
    @Operation(summary = "获取当前用户权限内业务 API 的 MCP Tool 描述")
    @GetMapping("/mcp-tools")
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
            @RequestParam(required = false) String cursor,
            @RequestParam(defaultValue = "50") int limit,
            HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
        String userCode = SessionDataUtils.assertGetSessionUserCode(request);
        JSONObject page = apiMetaDataService.listUserApis(topUnit, userCode,
            applicationId, moduleId, apiTag, taskType, keyword, cursor, limit);
        JSONArray apis = page.getJSONArray("apis");
        List<JSONObject> tools = new ArrayList<>(apis.size());
        for (Object row : apis) {
            tools.add(McpToolBuilder.buildByDetail((JSONObject) row, detail));
        }

        Map<String, Object> result = new java.util.LinkedHashMap<>(page);
        result.remove("apis");
        result.put("tools", tools);
        return result;
    }

    @Operation(summary = "获取单个 API 的完整 MCP Tool 描述")
    @GetMapping("/mcp-tools/{optApiId}")
    @WrapUpResponseBody
    @CertificateFilter
    public JSONObject getUserTool(@PathVariable String optApiId,
            @RequestParam(defaultValue = "full") String detail,
            @RequestParam(required = false) String topUnit,
            @RequestParam(required = false) String applicationId,
            HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
        String userCode = SessionDataUtils.assertGetSessionUserCode(request);
        if (StringUtils.isBlank(topUnit)) {
            OptApiInfo target = optApiInfoManager.getOptApiInfo(optApiId);
            if (target == null || StringUtils.isBlank(target.getTopUnit())) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("dde.403.tool_not_available"));
            }
            topUnit = target.getTopUnit();
        }
        JSONObject apiRow = apiMetaDataService.getUserApiById(topUnit, userCode, applicationId, optApiId);
        if (apiRow == null) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("dde.403.tool_not_available"));
        }
        return McpToolBuilder.buildByDetail(apiRow, detail);
    }

    @Operation(summary = "获取当前用户可访问的应用目录", description = "关联应用名 + 可见接口数")
    @GetMapping("/mcp-tools/applications")
    @WrapUpResponseBody
    @CertificateFilter
    public JSONArray listUserApplications(
            @Parameter(description = "租户", required = true) @RequestParam String topUnit,
            HttpServletRequest request) {
        String userCode = SessionDataUtils.assertGetSessionUserCode(request);
        return apiMetaDataService.listUserApplications(topUnit, userCode);
    }

    /**
     * 接口文档访问权限（见需求）：
     * 1. 已登录 且 与文档所属 topUnit 相同 → 放行；
     * 2. 否则要求所属应用 {@code isPublicApiDoc=true} → 放行；
     * 3. 均不满足 → 抛 403。
     */
    private void checkApiDocPermission(String topUnit, String appId, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.getSessionUser(request);
        if (userInfo != null && SecurityMetadata.isTenantUser(topUnit, userInfo.getUserCode())){
            return ;
        }
        ApplicationInfo app = applicationManager.getApplicationInfoById(appId);
        if (app != null && app.isPublicApiDoc()) {
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("dde.403.api_doc_access_denied"));
    }

    @Operation(summary = "获取接口文档", description = "返回 ApiDocView：参数/请求体/响应/试调地址/校验告警。"
            + "权限：登录且同租户放行，否则要求应用 isPublicApiDoc=true")
    @GetMapping("/{optApiId}")
    @WrapUpResponseBody
    public ApiDocView getApiDocument(
            @Parameter(description = "接口ID", required = true)
            @PathVariable String optApiId,
            HttpServletRequest request) {
        OptApiInfo apiInfo = optApiInfoManager.getOptApiInfo(optApiId);
        if(apiInfo == null){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("dde.604.api_not_found", optApiId));
        }
        checkApiDocPermission(apiInfo.getTopUnit(), apiInfo.getApplicationId(), request);
        return apiMetaDataService.getApiDocument(apiInfo);
    }

    @Operation(summary = "应用接口文档（按模块分组）", description = "聚合应用下已发布接口，按 ModuleInfo 分组。"
            + "权限：登录且同租户放行，否则要求应用 isPublicApiDoc=true")
    @GetMapping("/applications/{applicationId}/doc")
    @WrapUpResponseBody
    public JSONObject getAppDoc(
            @Parameter(description = "应用ID", required = true)
            @PathVariable String applicationId,
            HttpServletRequest request) {
        ApplicationInfo app = applicationManager.getApplicationInfoById(applicationId);
        if (app == null) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("dde.604.application_not_found", applicationId));
        }
        checkApiDocPermission(app.getTopUnit(), app.getApplicationId(), request);
        return apiMetaDataService.getAppDoc(app);
    }

    @Operation(summary = "模块接口文档", description = "应用内单模块的接口文档。"
            + "权限：登录且同租户放行，否则要求应用 isPublicApiDoc=true")
    @GetMapping("/modules/{moduleId}/doc")
    @WrapUpResponseBody
    public JSONObject getModuleDoc(
            @Parameter(description = "模块ID", required = true)
            @PathVariable String moduleId,
            HttpServletRequest request) {
        ModuleInfo moduleInfo = moduleManager.getModuleById(moduleId);
        if (moduleInfo == null) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("dde.604.module_not_found", moduleId));
        }
        ApplicationInfo app = applicationManager.getApplicationInfoById(moduleInfo.getApplicationId());
        if (app == null) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("dde.604.application_not_found", moduleInfo.getApplicationId()));
        }
        checkApiDocPermission(app.getTopUnit(), app.getApplicationId(), request);
        return apiMetaDataService.getModuleDoc(moduleInfo);
    }

    @Operation(summary = "导出接口 Postman Collection（v2.1）", description = "单接口 Postman 导出，接口展示页按钮用。"
            + "权限：登录且同租户放行，否则要求应用 isPublicApiDoc=true")
    @GetMapping("/{optApiId}/postman")
    @WrapUpResponseBody
    public JSONObject exportPostman(
            @Parameter(description = "接口ID", required = true)
            @PathVariable String optApiId,
            HttpServletRequest request) {
        OptApiInfo apiInfo = optApiInfoManager.getOptApiInfo(optApiId);
        if(apiInfo == null){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("dde.604.api_not_found", optApiId));
        }
        checkApiDocPermission(apiInfo.getTopUnit(), apiInfo.getApplicationId(), request);
        return apiMetaDataService.exportPostman(apiInfo);
    }

    @Operation(summary = "保存接口文档(extProps + fakeData)", description = "整体保存 extProps，返回校验 warnings")
    @PutMapping("/{optApiId}")
    @WrapUpResponseBody
    public List<String> updateApiDocument(
            @Parameter(description = "接口ID", required = true)
            @PathVariable String optApiId,
            @Parameter(description = "接口文档内容: {extProps:{...}, fakeData:\"...\"}", required = true)
            @RequestBody JSONObject payload,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        JSONObject extProps = payload.getJSONObject("extProps");
        Object fakeData = payload.get("fakeData");
        OptApiInfo apiInfo = optApiInfoManager.getOptApiInfo(optApiId);
        if(apiInfo == null){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("dde.604.api_not_found", optApiId));
        }
        SecurityMetadata.assertAdminOrDeveloper(apiInfo.getTopUnit(), apiInfo.getApplicationId(), userInfo.getUserCode());
        return apiMetaDataService.updateApiDocument(optApiId, extProps, fakeData);
    }

}
