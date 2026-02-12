package net.locode.platform.workflow.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.service.FlowDefine;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.Set;

/**
 * 流程定义接口，包括：流程业务定义，流程绘制定义，流程变量定义，流程角色定义，流程权限定义
 */
@Tag(name = "流程定义接口", description = "流程定义接口，包括：流程业务定义，流程绘制定义，流程变量定义，流程角色定义，流程权限定义")
@Controller
@RequestMapping("/flow/define")
public class FlowDefineController extends BaseController {

    @Autowired
    private FlowDefine flowDefine;

    @Autowired
    private ModuleManager moduleManager;

    @Autowired
    private ApplicationManager applicationManager;

    private ApplicationInfo assertApplication(String applicationId, HttpServletRequest request) {
        if (StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "缺少 applicationId");
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "应用不存在");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        return applicationInfo;
    }

    private ApplicationInfo assertApplicationTenant(String applicationId, HttpServletRequest request) {
        if (StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "缺少 applicationId");
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "应用不存在");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantUser(applicationInfo.getTopUnit(), currentUser.getUserCode());
        return applicationInfo;
    }

    private ModuleInfo assertModule(String moduleId, HttpServletRequest request) {
        ModuleInfo moduleInfo = moduleManager.getModuleById(moduleId);
        if (moduleInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "模块不存在");
        }
        ApplicationInfo applicationInfo = assertApplication(moduleInfo.getApplicationId(), request);
        if (StringUtils.isBlank(moduleInfo.getApplicationId())) {
            moduleInfo.setApplicationId(applicationInfo.getApplicationId());
        }
        return moduleInfo;
    }

    private void assertModuleTenant(String moduleId, HttpServletRequest request) {
        ModuleInfo moduleInfo = moduleManager.getModuleById(moduleId);
        if (moduleInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "模块不存在");
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(moduleInfo.getApplicationId());
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "应用不存在");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantUser(applicationInfo.getTopUnit(), currentUser.getUserCode());
        if (StringUtils.isBlank(moduleInfo.getApplicationId())) {
            moduleInfo.setApplicationId(applicationInfo.getApplicationId());
        }
    }

    private FlowInfo assertFlow(String flowCode, HttpServletRequest request) {
        FlowInfo flowInfo = flowDefine.getFlowInfo(flowCode, 0);
        if (flowInfo == null) {
            flowInfo = flowDefine.getLastVersionFlowInfo(flowCode);
        }
        if (flowInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "流程不存在");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAdminOrDeveloper(flowInfo.getTopUnit(), flowInfo.getApplicationId(), currentUser.getUserCode());
        return flowInfo;
    }

    private void assertFlowTenant(String flowCode, HttpServletRequest request) {
        FlowInfo flowInfo = flowDefine.getFlowInfo(flowCode, 0);
        if (flowInfo == null) {
            flowInfo = flowDefine.getLastVersionFlowInfo(flowCode);
        }
        if (flowInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "流程不存在");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantUser(flowInfo.getTopUnit(), currentUser.getUserCode());
    }

    @Operation(summary = "模块流程列表")
    @GetMapping("/module/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<Object> listFlowByModule(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        assertModuleTenant(moduleId, request);
        JSONArray listObjects = flowDefine.listFlowByModule(moduleId, pageDesc);
        return PageQueryResult.createJSONArrayResult(listObjects, pageDesc);
    }

    @Operation(summary = "模块流程下拉列表(含通用模块)")
    @GetMapping("/module/{moduleId}/map")
    @WrapUpResponseBody
    public JSONArray listFlowForSelectedByModule(@PathVariable String moduleId, HttpServletRequest request) {
        assertModuleTenant(moduleId, request);
        return flowDefine.listFlowForSelectedByModule(moduleId);
    }

    @Operation(summary = "流程版本列表")
    @GetMapping("/versions/{flowCode}")
    @WrapUpResponseBody
    public PageQueryResult<FlowInfo> listFlowVersions(
            @PathVariable String flowCode, PageDesc pageDesc, HttpServletRequest request) {
        assertFlowTenant(flowCode, request);
        return PageQueryResult.createResult(flowDefine.listFlowsByCode(flowCode, pageDesc), pageDesc);
    }

    @Operation(summary = "流程草稿")
    @GetMapping("/draft/{flowCode}")
    @WrapUpResponseBody
    public FlowInfo getFlowDraft(@PathVariable String flowCode, HttpServletRequest request) {
        assertFlowTenant(flowCode, request);
        return flowDefine.getFlowInfo(flowCode, 0);
    }

    @Operation(summary = "流程最新版本")
    @GetMapping("/last/{flowCode}")
    @WrapUpResponseBody
    public FlowInfo getLastFlow(@PathVariable String flowCode, HttpServletRequest request) {
        assertFlowTenant(flowCode, request);
        return flowDefine.getLastVersionFlowInfo(flowCode);
    }

    @Operation(summary = "流程指定版本信息")
    @GetMapping("/detail/{flowCode}/{version}")
    @WrapUpResponseBody
    public FlowInfo getFlowInfo(@PathVariable String flowCode, @PathVariable int version, HttpServletRequest request) {
        assertFlowTenant(flowCode, request);
        return flowDefine.getFlowInfo(flowCode, version);
    }

    @Operation(summary = "新增流程定义")
    @PostMapping
    @WrapUpResponseBody
    /*@CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP,
            topUnit = "flowInfo.topUnit", projectId = "flowInfo.applicationId")*/
    public ResponseData createFlowDefine(@RequestBody FlowInfo flowInfo, HttpServletRequest request) {
        if (StringUtils.isNotBlank(flowInfo.getModuleId())) {
            ModuleInfo moduleInfo = assertModule(flowInfo.getModuleId(), request);
            flowInfo.setApplicationId(moduleInfo.getApplicationId());
            ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(moduleInfo.getApplicationId());
            if (applicationInfo != null) {
                flowInfo.setTopUnit(applicationInfo.getTopUnit());
            }
        } else {
            ApplicationInfo applicationInfo = assertApplication(flowInfo.getApplicationId(), request);
            if (StringUtils.isBlank(flowInfo.getTopUnit())) {
                flowInfo.setTopUnit(applicationInfo.getTopUnit());
            }
        }
        flowDefine.saveNewFlowDefine(flowInfo);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "更新流程定义基本信息")
    @PutMapping("/{flowCode}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP,
            topUnit = "flowInfo.topUnit", projectId = "flowInfo.applicationId")
    public ResponseData updateFlowDefine(
            @PathVariable String flowCode, @RequestBody FlowInfo flowInfo, HttpServletRequest request) {
        FlowInfo dbFlow = assertFlow(flowCode, request);
        flowInfo.setFlowCode(flowCode);
        flowInfo.setFlowVersion(0);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInfo.setLastUpdator(currentUser.getUserCode());
        flowInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        if (StringUtils.isBlank(flowInfo.getApplicationId())) {
            flowInfo.setApplicationId(dbFlow.getApplicationId());
        }
        if (StringUtils.isBlank(flowInfo.getTopUnit())) {
            flowInfo.setTopUnit(dbFlow.getTopUnit());
        }
        flowDefine.updateFlowDefine(flowInfo);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "保存流程草稿图")
    @PutMapping("/draftJson/{flowCode}")
    @WrapUpResponseBody
    public ResponseData saveDraftFlowDefJson(
            @PathVariable String flowCode, @RequestBody JSONObject flowDefJson, HttpServletRequest request) {
        assertFlow(flowCode, request);
        flowDefine.saveDraftFlowDefJson(flowCode, flowDefJson);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "获取流程图JSON")
    @GetMapping("/json/{flowCode}/{version}")
    @WrapUpResponseBody
    public JSONObject getFlowDefJson(
            @PathVariable String flowCode, @PathVariable int version, HttpServletRequest request) {
        assertFlowTenant(flowCode, request);
        return flowDefine.getFlowDefJson(flowCode, version);
    }

    @Operation(summary = "发布流程")
    @PostMapping("/publish/{flowCode}")
    @WrapUpResponseBody
    public ResponseData publishFlow(@PathVariable String flowCode, HttpServletRequest request) {
        assertFlow(flowCode, request);
        int version = flowDefine.publishFlowDef(flowCode);
        return ResponseData.makeResponseData(version);
    }

    @Operation(summary = "禁用流程")
    @PutMapping("/disable/{flowCode}")
    @WrapUpResponseBody
    public ResponseData disableFlow(@PathVariable String flowCode, HttpServletRequest request) {
        assertFlow(flowCode, request);
        flowDefine.disableFlow(flowCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "启用流程")
    @PutMapping("/enable/{flowCode}")
    @WrapUpResponseBody
    public ResponseData enableFlow(@PathVariable String flowCode, HttpServletRequest request) {
        assertFlow(flowCode, request);
        flowDefine.enableFlow(flowCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "移入回收站")
    @PutMapping("/recycle/{flowCode}")
    @WrapUpResponseBody
    public ResponseData moveToRecycleBin(@PathVariable String flowCode, HttpServletRequest request) {
        assertFlow(flowCode, request);
        flowDefine.moveToRecycleBin(flowCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "恢复流程")
    @PutMapping("/recover/{flowCode}")
    @WrapUpResponseBody
    public ResponseData recoverFromRecycleBin(@PathVariable String flowCode, HttpServletRequest request) {
        assertFlow(flowCode, request);
        flowDefine.recoverFromRecycleBin(flowCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "清空回收站")
    @DeleteMapping("/recycle")
    @WrapUpResponseBody
    public ResponseData deleteFromRecycleBin(@RequestBody JSONObject params, HttpServletRequest request) {
        String applicationId = params.getString("applicationId");
        assertApplication(applicationId, request);
        JSONArray flowCodeArray = params.getJSONArray("flowCodes");
        Set<String> flowCodes = flowCodeArray == null ? Set.of() : Set.copyOf(flowCodeArray.toJavaList(String.class));
        flowDefine.deleteFromRecycleBin(applicationId, flowCodes);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "复制流程")
    @PostMapping("/copy")
    @WrapUpResponseBody
    public ResponseData copyWorkFlow(@RequestBody JSONObject params, HttpServletRequest request) {
        String flowCode = params.getString("flowCode");
        assertFlow(flowCode, request);
        String newFlowCode = flowDefine.copyWorkFlow(params);
        if (StringUtils.isBlank(newFlowCode)) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION, "流程不存在");
        }
        JSONObject result = new JSONObject();
        result.put("flowCode", newFlowCode);
        return ResponseData.makeResponseData(result);
    }

    @Operation(summary = "节点操作类别")
    @GetMapping("/optTypes")
    @WrapUpResponseBody
    public Map<String, String> listAllOptType(String applicationId, HttpServletRequest request) {
        assertApplicationTenant(applicationId, request);
        return flowDefine.listAllOptType();
    }

    @Operation(summary = "节点类别")
    @GetMapping("/nodeTypes")
    @WrapUpResponseBody
    public Map<String, String> listAllNodeType(String applicationId, HttpServletRequest request) {
        assertApplicationTenant(applicationId, request);
        return flowDefine.listAllNoteType();
    }

    @Operation(summary = "角色类型")
    @GetMapping("/roleTypes")
    @WrapUpResponseBody
    public Map<String, String> listRoleType(String applicationId, HttpServletRequest request) {
        assertApplicationTenant(applicationId, request);
        return flowDefine.listRoleType();
    }

    @Operation(summary = "角色列表")
    @GetMapping("/roles")
    @WrapUpResponseBody
    public Map<String, Map<String, String>> listAllRole(String applicationId, HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        return flowDefine.listAllRole(applicationInfo.getTopUnit());
    }

    @Operation(summary = "角色分类列表")
    @GetMapping("/roles/{roleType}")
    @WrapUpResponseBody
    public Map<String, String> listRoleByType(
            @PathVariable String roleType, String applicationId, HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        return flowDefine.listRoleByType(roleType, applicationInfo.getTopUnit());
    }

    @Operation(summary = "内置流程机构表达式")
    @GetMapping("/insideUnitExp")
    @WrapUpResponseBody
    public Map<String, String> listInsideUnitExp(String applicationId, HttpServletRequest request) {
        assertApplicationTenant(applicationId, request);
        return flowDefine.listInsideUnitExp();
    }

    @Operation(summary = "获取流程业务节点")
    @GetMapping("/flowNodes/{flowCode}")
    @WrapUpResponseBody
    public JSONArray getFlowNodes(@PathVariable String flowCode, HttpServletRequest request) {
        assertFlowTenant(flowCode, request);
        JSONObject flowJson = flowDefine.getFlowDefJson(flowCode, 0);
        if (flowJson == null) {
            return null;
        }
        JSONArray nodeList = flowJson.getJSONArray("nodeList");
        JSONArray nodes = new JSONArray();
        if (nodeList == null) {
            return nodes;
        }
        for (Object nodeObj : nodeList) {
            if (!(nodeObj instanceof JSONObject nodeJson)) {
                continue;
            }
            String nodeType = nodeJson.getString("nodeType");
            String nodeCode = nodeJson.getString("nodeCode");
            if (NodeInfo.NODE_TYPE_OPT.equals(nodeType) && StringUtils.isNotBlank(nodeCode)) {
                nodes.add(nodeJson);
            }
        }
        return nodes;
    }

    @Operation(summary = "检查表达式")
    @GetMapping("/checkFormula")
    @WrapUpResponseBody
    public Integer checkFormula(String applicationId, String formula, HttpServletRequest request) {
        assertApplicationTenant(applicationId, request);
        return VariableFormula.checkFormula(formula);
    }
}
