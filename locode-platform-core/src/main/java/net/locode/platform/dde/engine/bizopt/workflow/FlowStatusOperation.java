package net.locode.platform.dde.engine.bizopt.workflow;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.service.FlowEngine;
import net.locode.platform.workflow.service.FlowInstManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

@Service("flowStatusOperation")
public class FlowStatusOperation implements BizOperation {

    @Autowired
    private FlowInstManager flowInstManager;

    @Autowired
    private FlowEngine flowEngine;

    @Autowired
    private MessageSource messageSource;

    /**
     * 流程状态管理，流程实例状态管理（包括删除流程），和流程节点状态管理,
     * optType: "stopFlow | suspendFlow | activateFlow | rollbackNode | reclaimNode | resetNode | deleteFlow",
     *
     * stopFlow/suspendFlow/activateFlow:
     * flowInstId: "流程实例ID（必填）",
     * adminDesc: "管理原因说明（可选）",
     *
     * rollbackNode/reclaimNode/resetNode:
     * nodeInstId: "节点实例ID（必填）",
     * managerUser: "用户代码（reclaimNode/deleteFlow可选，默认当前用户）",
     * closeNodeType: "关闭节点类型（resetNode可选，默认A）",
     * userCode: "用户代码（resetNode可选，没有默认值，标识重置节点时同时指定操作人员）",
     *
     * deleteFlow:
     * flowInstId: "流程实例ID（必填）",
     * managerUser: "用户代码（可选，默认当前用户）",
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
        String optType = bizOptNode.getStringParam(varTrans, "optType", null);
        if (StringUtils.isBlank(optType)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"optType"}, dataOptContext.getLocale()));
        }

        return switch (optType) {
            case "stopFlow" -> handleFlowInstStatus(bizOptNode, varTrans, dataOptContext, "stop");
            case "suspendFlow" -> handleFlowInstStatus(bizOptNode, varTrans, dataOptContext, "suspend");
            case "activateFlow" -> handleFlowInstStatus(bizOptNode, varTrans, dataOptContext, "activate");
            case "rollbackNode" -> handleRollbackNode(bizOptNode, varTrans, dataOptContext);
            case "reclaimNode" -> handleReclaimNode(bizOptNode, varTrans, dataOptContext);
            case "resetNode" -> handleResetNode(bizOptNode, varTrans, dataOptContext);
            case "deleteFlow" -> handleDeleteFlow(bizOptNode, varTrans, dataOptContext);
            default -> ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct",
                    new Object[]{"optType"}, dataOptContext.getLocale()));
        };
    }

    private ResponseData handleFlowInstStatus(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                              DataOptContext dataOptContext, String statusType) {
        String flowInstId = bizOptNode.getStringParam(varTrans, "flowInstId", null);
        if (StringUtils.isBlank(flowInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"flowInstId"}, dataOptContext.getLocale()));
        }
        UserInfo managerUser = dataOptContext.getCurrentUser();
        if (managerUser == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"currentUser"}, dataOptContext.getLocale()));
        }
        String adminDesc = bizOptNode.getStringParam(varTrans, "adminDesc", null);
        if (StringUtils.isBlank(adminDesc) && dataOptContext.getOptApiInfo() != null) {
            adminDesc = dataOptContext.getOptApiInfo().getOptApiId();
        }
        if (StringUtils.isBlank(adminDesc)) {
            adminDesc = "api";
        }

        switch (statusType) {
            case "stop" -> flowInstManager.stopInstance(flowInstId, managerUser, adminDesc);
            case "suspend" -> flowInstManager.suspendInstance(flowInstId, managerUser, adminDesc);
            case "activate" -> flowInstManager.activateInstance(flowInstId, managerUser, adminDesc);
            default -> {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("dde.614.parameter_not_correct",
                        new Object[]{"statusType"}, dataOptContext.getLocale()));
            }
        }
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleRollbackNode(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                            DataOptContext dataOptContext) {
        String nodeInstId = bizOptNode.getStringParam(varTrans, "nodeInstId", null);
        if (StringUtils.isBlank(nodeInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"nodeInstId"}, dataOptContext.getLocale()));
        }
        UserInfo managerUser = dataOptContext.getCurrentUser();
        if (managerUser == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"currentUser"}, dataOptContext.getLocale()));
        }
        flowEngine.rollBackNode(nodeInstId, managerUser);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleReclaimNode(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                           DataOptContext dataOptContext) {
        String nodeInstId = bizOptNode.getStringParam(varTrans, "nodeInstId", null);
        if (StringUtils.isBlank(nodeInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"nodeInstId"}, dataOptContext.getLocale()));
        }
        String managerUser = bizOptNode.getStringParam(varTrans, "managerUser", dataOptContext.getCurrentUserCode());
        flowEngine.reclaimNode(nodeInstId, managerUser);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleResetNode(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                         DataOptContext dataOptContext) {
        String nodeInstId = bizOptNode.getStringParam(varTrans, "nodeInstId", null);
        if (StringUtils.isBlank(nodeInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"nodeInstId"}, dataOptContext.getLocale()));
        }
        UserInfo managerUser = dataOptContext.getCurrentUser();
        if (managerUser == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"currentUser"}, dataOptContext.getLocale()));
        }
        String closeNodeType = bizOptNode.getStringParam(varTrans, "closeNodeType", "A");
        flowEngine.resetFlowToThisNode(nodeInstId, closeNodeType, managerUser);
        String userCode = bizOptNode.getStringParam(varTrans, "userCode", null);
        if (StringUtils.isNotBlank(userCode)) {
            flowInstManager.assignNodeTask(nodeInstId, userCode, managerUser, "重置节点时指定");
        }
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleDeleteFlow(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                          DataOptContext dataOptContext) {
        String flowInstId = bizOptNode.getStringParam(varTrans, "flowInstId", null);
        if (StringUtils.isBlank(flowInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"flowInstId"}, dataOptContext.getLocale()));
        }
        String managerUser = bizOptNode.getStringParam(varTrans, "managerUser", dataOptContext.getCurrentUserCode());
        boolean deleted = flowInstManager.deleteFlowInstById(flowInstId, managerUser);
        return BizOptUtil.createResponseSuccessData(deleted ? 1 : 0);
    }
}
