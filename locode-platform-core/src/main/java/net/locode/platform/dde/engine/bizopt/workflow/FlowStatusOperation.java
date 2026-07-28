package net.locode.platform.dde.engine.bizopt.workflow;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowInstanceMaintenanceService;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.FlowStateService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

@Service("flowStatusOperation")
public class FlowStatusOperation implements BizOperation {

    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;

    @Autowired
    private FlowStateService flowStateService;

    @Autowired
    private FlowInstanceMaintenanceService flowInstanceMaintenanceService;

    @Autowired
    private MessageSource messageSource;

    /**
     * 流程状态管理，流程实例状态管理（包括删除流程），和流程节点状态管理,
     * optType: "stopFlow | suspendFlow | activateFlow | deleteFlow | suspendNode | activateNode | updateNodeState",
     *
     * stopFlow/suspendFlow/activateFlow:
     * flowInstId: "流程实例ID（必填）",
     * adminDesc: "管理原因说明（可选）",
     *
     * suspendNode/activateNode/updateNodeState:
     * nodeInstId: "节点实例ID（必填）",
     * newState: "节点状态（updateNodeState必填）",
     *
     * deleteFlow:
     * flowInstId: "流程实例ID（必填）",
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String optType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optType", null);
        if (StringUtils.isBlank(optType)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"optType"}, dataOptContext.getLocale()));
        }

        return switch (optType) {
            case "stopFlow" -> handleFlowInstStatus(bizOptNode, varTrans, dataOptContext, "stop");
            case "suspendFlow" -> handleFlowInstStatus(bizOptNode, varTrans, dataOptContext, "suspend");
            case "activateFlow" -> handleFlowInstStatus(bizOptNode, varTrans, dataOptContext, "activate");
            case "deleteFlow" -> handleDeleteFlow(bizOptNode, varTrans, dataOptContext);
            case "suspendNode" -> handleSuspendNode(bizOptNode, varTrans, dataOptContext);
            case "activateNode" -> handleActivateNode(bizOptNode, varTrans, dataOptContext);
            case "updateNodeState" -> handleUpdateNodeState(bizOptNode, varTrans, dataOptContext);
            default -> ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct",
                    new Object[]{"optType"}, dataOptContext.getLocale()));
        };
    }

    private ResponseData handleFlowInstStatus(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                              DataOptContext dataOptContext, String statusType) {
        String flowInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "flowInstId", null);
        if (StringUtils.isBlank(flowInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"flowInstId"}, dataOptContext.getLocale()));
        }
        FlowInstance flowInstance = flowRuntimeQueryService.getFlowInstById(flowInstId);
        if (flowInstance == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
        }
        WorkflowDdeTenantGuard.assertFlow(dataOptContext, flowInstance);
        UserInfo managerUser = dataOptContext.getCurrentUser();
        if (managerUser == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"currentUser"}, dataOptContext.getLocale()));
        }
        String adminDesc = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "adminDesc", null);
        if (StringUtils.isBlank(adminDesc) && dataOptContext.getOptApiInfo() != null) {
            adminDesc = dataOptContext.getOptApiInfo().getOptApiId();
        }
        switch (statusType) {
            case "stop" -> flowStateService.stopInstance(flowInstId, managerUser, adminDesc);
            case "suspend" -> flowStateService.suspendInstance(flowInstId, managerUser, adminDesc);
            case "activate" -> flowStateService.activateInstance(flowInstId, managerUser, adminDesc);
            default -> {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("dde.614.parameter_not_correct",
                        new Object[]{"statusType"}, dataOptContext.getLocale()));
            }
        }
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleSuspendNode(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                           DataOptContext dataOptContext) {
        String nodeInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "nodeInstId", null);
        if (StringUtils.isBlank(nodeInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"nodeInstId"}, dataOptContext.getLocale()));
        }
        NodeInstance nodeInstance = flowRuntimeQueryService.getNodeInstById(nodeInstId);
        FlowInstance flowInstance = nodeInstance == null ? null : flowRuntimeQueryService.getFlowInstById(nodeInstance.getFlowInstId());
        if (nodeInstance == null || flowInstance == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
        }
        WorkflowDdeTenantGuard.assertNode(dataOptContext, flowInstance, nodeInstance);
        UserInfo managerUser = dataOptContext.getCurrentUser();
        if (managerUser == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"currentUser"}, dataOptContext.getLocale()));
        }
        flowStateService.suspendNodeInstance(nodeInstId, managerUser);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleActivateNode(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                            DataOptContext dataOptContext) {
        String nodeInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "nodeInstId", null);
        if (StringUtils.isBlank(nodeInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"nodeInstId"}, dataOptContext.getLocale()));
        }
        NodeInstance nodeInstance = flowRuntimeQueryService.getNodeInstById(nodeInstId);
        FlowInstance flowInstance = nodeInstance == null ? null : flowRuntimeQueryService.getFlowInstById(nodeInstance.getFlowInstId());
        if (nodeInstance == null || flowInstance == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
        }
        WorkflowDdeTenantGuard.assertNode(dataOptContext, flowInstance, nodeInstance);
        UserInfo managerUser = dataOptContext.getCurrentUser();
        if (managerUser == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"currentUser"}, dataOptContext.getLocale()));
        }
        flowStateService.activizeNodeInstance(nodeInstId, managerUser);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleUpdateNodeState(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                               DataOptContext dataOptContext) {
        String nodeInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "nodeInstId", null);
        if (StringUtils.isBlank(nodeInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"nodeInstId"}, dataOptContext.getLocale()));
        }
        NodeInstance nodeInstance = flowRuntimeQueryService.getNodeInstById(nodeInstId);
        FlowInstance flowInstance = nodeInstance == null ? null : flowRuntimeQueryService.getFlowInstById(nodeInstance.getFlowInstId());
        if (nodeInstance == null || flowInstance == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
        }
        WorkflowDdeTenantGuard.assertNode(dataOptContext, flowInstance, nodeInstance);
        String newState = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "newState", null);
        if (StringUtils.isBlank(newState)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"newState"}, dataOptContext.getLocale()));
        }
        UserInfo managerUser = dataOptContext.getCurrentUser();
        if (managerUser == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"currentUser"}, dataOptContext.getLocale()));
        }
        flowStateService.updateNodeState(nodeInstId, newState, managerUser);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleDeleteFlow(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                          DataOptContext dataOptContext) {
        String flowInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "flowInstId", null);
        if (StringUtils.isBlank(flowInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"flowInstId"}, dataOptContext.getLocale()));
        }
        FlowInstance flowInstance = flowRuntimeQueryService.getFlowInstById(flowInstId);
        if (flowInstance == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
        }
        WorkflowDdeTenantGuard.assertFlow(dataOptContext, flowInstance);
        UserInfo managerUser = dataOptContext.getCurrentUser();
        if (managerUser == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank",
                            new Object[]{"currentUser"}, dataOptContext.getLocale()));
        }
        boolean deleted = flowInstanceMaintenanceService.deleteFlowInstById(flowInstId, managerUser.getUserCode());
        return BizOptUtil.createResponseSuccessData(deleted ? 1 : 0);
    }
}
