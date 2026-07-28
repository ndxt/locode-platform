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
import net.locode.platform.workflow.service.FlowNodeDispatchService;
import net.locode.platform.workflow.service.FlowNodeMaintenanceService;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

@Service("flowDispatchOperation")
public class FlowDispatchOperation implements BizOperation {

    @Autowired
    private FlowNodeMaintenanceService flowNodeMaintenanceService;

    @Autowired
    private FlowNodeDispatchService flowNodeDispatchService;

    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;

    @Autowired
    private MessageSource messageSource;

    /**
     * 流程调度管理：回退、回收、从某节点重新运行（可以指定人员）、添加前置节点
     * optType: "rollbackNode | reclaimNode | resetNode | addPreNode",
     *
     * 通用属性:
     * nodeInstId: "节点实例ID（必填）",

     * resetNode:
     * closeNodeType: "关闭节点类型（可选，默认A）",

     * addPreNode:
     * flowInstId: "流程实例ID（必填）",
     * nodeInstId: "当前节点实例ID（必填）",
     * nodeCode: "加签节点代码（必填）",
     * userCode: "加签节点处理人代码（必填）",
     * unitCode: "加签节点处理机构（可选）",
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
        return switch (optType) {
            case "rollbackNode" -> handleRollbackNode(nodeInstId, managerUser);
            case "reclaimNode" -> handleReclaimNode(nodeInstId, managerUser);
            case "resetNode" -> handleResetNode(bizOptNode, varTrans, nodeInstId, managerUser);
            case "addPreNode" -> handleAddPreNode(bizModel, bizOptNode, varTrans,  nodeInstId, managerUser, dataOptContext);
            default -> ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct",
                    new Object[]{"optType"}, dataOptContext.getLocale()));
        };
    }

    private ResponseData handleRollbackNode(String nodeInstId, UserInfo managerUser) {
        flowNodeDispatchService.rollBackNode(nodeInstId, managerUser);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleReclaimNode(String nodeInstId, UserInfo managerUser) {
        flowNodeDispatchService.reclaimNode(nodeInstId, managerUser.getUserCode());
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleResetNode(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                         String nodeInstId, UserInfo managerUser) {

        String closeNodeType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "closeNodeType", "A");
        flowNodeDispatchService.resetFlowToThisNode(nodeInstId, closeNodeType, managerUser);
        String userCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "userCode", null);
        if (StringUtils.isNotBlank(userCode)) {
            flowNodeMaintenanceService.assignNodeTask(nodeInstId, userCode, managerUser, "重置节点时指定");
        }
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleAddPreNode(BizModel bizModel, OptNode bizOptNode, BizModelJSONTransform varTrans,
                                          String nodeInstId, UserInfo managerUser, DataOptContext dataOptContext) {
        String flowInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "flowInstId", null);
        String nodeCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "nodeCode", null);
        String userCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "userCode", null);
        if (StringUtils.isBlank(flowInstId) || StringUtils.isBlank(nodeInstId)
            || StringUtils.isBlank(nodeCode) || StringUtils.isBlank(userCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"flowInstId | nodeInstId | nodeCode | userCode"}, dataOptContext.getLocale()));
        }

        FlowInstance flowInstance = flowRuntimeQueryService.getFlowInstById(flowInstId);
        NodeInstance currentNode = flowRuntimeQueryService.getNodeInstById(nodeInstId);
        if (flowInstance == null || currentNode == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
        }
        WorkflowDdeTenantGuard.assertNode(dataOptContext, flowInstance, currentNode);

        String unitCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "unitCode", null);
        NodeInstance nodeInst = flowNodeDispatchService.createPrepNodeInst(flowInstId, nodeInstId, nodeCode,
                managerUser.getUserCode(), userCode, unitCode);
        if (nodeInst != null) {
            bizModel.putDataSet(bizOptNode.getId(), nodeInst);
            return BizOptUtil.createResponseSuccessData(1);
        }
        return BizOptUtil.createResponseSuccessData(0);
    }
}
