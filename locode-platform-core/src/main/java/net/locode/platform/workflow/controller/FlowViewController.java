package net.locode.platform.workflow.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.service.FlowDefine;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.FlowViewService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;

import java.util.Map;

@Tag(name = "统计、查询流程实例信息")
@Controller
@RequestMapping("/flow/view")
public class FlowViewController extends BaseController {

    @Autowired
    private FlowViewService flowViewService;

    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;

    @Autowired
    private FlowDefine flowDefine;

    @Autowired
    private ApplicationManager applicationManager;

    @Operation(summary = "获取流程实例业务节点信息")
    @GetMapping("/nodes/{flowInstId}")
    @WrapUpResponseBody
    public JSONArray viewFlowNodes(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowViewService.viewFlowNodes(flowInstId);
    }

    @Operation(summary = "查看流程实例节点图")
    @GetMapping("/flowGraph/{flowInstId}")
    @WrapUpResponseBody
    public JSONObject viewFlowNodeInstance(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowViewService.viewFlowNodeInstance(flowInstId);
    }

    @Operation(summary = "查看空流程图")
    @GetMapping("/blankFlowGraph/{flowCode}")
    @WrapUpResponseBody
    @CertificateFilter
    public JSONObject viewBlankFlowGraph(@PathVariable String flowCode) {
        FlowInfo flowInfo = flowDefine.getLastVersionFlowInfo(flowCode);
        JSONObject viewDoc = new JSONObject();
        if(flowInfo!=null) {
            viewDoc.put("flow", flowInfo.getFlowJsonDesc());
        }
        return viewDoc;
    }

    @Operation(summary = "节点实例统计")
    @GetMapping("/nodeStats")
    @WrapUpResponseBody
    public ResponseData queryNodeInstancesByType(PageDesc pageDesc, HttpServletRequest request) {
        Map<String, Object> searchColumn = collectRequestParameters(request);
        String flowInstId = String.valueOf(searchColumn.getOrDefault("flowInstId", ""));
        String flowCode = String.valueOf(searchColumn.getOrDefault("flowCode", ""));
        String applicationId = String.valueOf(searchColumn.getOrDefault("applicationId", ""));
        if (StringUtils.isNotBlank(flowInstId) && !"null".equalsIgnoreCase(flowInstId)) {
            FlowInstance flowInst = FlowOptAuthUtil.assertFlowInstance(
                flowRuntimeQueryService, flowInstId, request, false);
            searchColumn.put("topUnit", flowInst.getTopUnit());
            return wrapNodeStats(flowViewService.queryNodeInstancesByType(searchColumn, pageDesc), pageDesc);
        }
        if (StringUtils.isNotBlank(flowCode) && !"null".equalsIgnoreCase(flowCode)) {
            FlowInfo flowInfo = FlowOptAuthUtil.assertFlow(
                flowDefine, flowCode, request, false, "流程定义不存在");
            searchColumn.put("topUnit", flowInfo.getTopUnit());
            return wrapNodeStats(flowViewService.queryNodeInstancesByType(searchColumn, pageDesc), pageDesc);
        }
        if (StringUtils.isNotBlank(applicationId) && !"null".equalsIgnoreCase(applicationId)) {
            ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
                applicationManager, applicationId, request, false);
            searchColumn.put("topUnit", applicationInfo.getTopUnit());
            return wrapNodeStats(flowViewService.queryNodeInstancesByType(searchColumn, pageDesc), pageDesc);
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("workflow.611.flow_query_params_required"));
    }

    /**
     * Service 层已改为返回纯数据（分页信息经 pageDesc 回写），
     * HTTP 响应包装统一在 Controller 完成，保持 /flow/view/nodeStats 响应结构不变。
     */
    private ResponseData wrapNodeStats(JSONArray result, PageDesc pageDesc) {
        return PageQueryResult.createJSONArrayResult(result, pageDesc).toResponseData();
    }
}
