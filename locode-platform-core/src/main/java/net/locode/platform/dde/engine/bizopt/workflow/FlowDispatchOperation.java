package net.locode.platform.dde.engine.bizopt.workflow;


import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowEngine;
import net.locode.platform.workflow.service.FlowInstManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

@Service("flowDispatchOperation")
public class FlowDispatchOperation implements BizOperation {

    @Autowired
    private FlowInstManager flowInstManager;

    @Autowired
    private FlowEngine flowEngine;

    @Autowired
    private MessageSource messageSource;

    /**
     * 流程调度管理：回退、回收、从某节点重新运行（可以指定人员）、添加前置节点
     * optType: "rollbackNode | reclaimNode | resetNode | addPreNode",
     *
     * rollbackNode:
     * nodeInstId: "节点实例ID（必填）",
     *
     * reclaimNode:
     * nodeInstId: "节点实例ID（必填）",
     * managerUser: "用户代码（可选，默认当前用户）",
     *
     * resetNode:
     * nodeInstId: "节点实例ID（必填）",
     * closeNodeType: "关闭节点类型（可选，默认A）",
     * userCode: "用户代码（可选，重置节点时同时指定操作人员）",
     *
     * addPreNode:
     * flowInstId: "流程实例ID（必填）",
     * nodeInstId: "当前节点实例ID（必填）",
     * nodeCode: "加签节点代码（必填）",
     * createUser: "创建人代码（可选，默认当前用户）",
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
        String optType = bizOptNode.getStringParam(varTrans, "optType", null);
        if (StringUtils.isBlank(optType)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"optType"}, dataOptContext.getLocale()));
        }

        return switch (optType) {
            case "rollbackNode" -> handleRollbackNode(bizOptNode, varTrans, dataOptContext);
            case "reclaimNode" -> handleReclaimNode(bizOptNode, varTrans, dataOptContext);
            case "resetNode" -> handleResetNode(bizOptNode, varTrans, dataOptContext);
            case "addPreNode" -> handleAddPreNode(bizModel, bizOptNode, varTrans, dataOptContext);
            default -> ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct",
                    new Object[]{"optType"}, dataOptContext.getLocale()));
        };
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
        if (StringUtils.isBlank(managerUser)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"managerUser"}, dataOptContext.getLocale()));
        }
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

    private ResponseData handleAddPreNode(BizModel bizModel, OptNode bizOptNode, BizModelJSONTransform varTrans,
                                       DataOptContext dataOptContext) {
        String flowInstId = bizOptNode.getStringParam(varTrans, "flowInstId", null);
        String nodeInstId = bizOptNode.getStringParam(varTrans, "nodeInstId", null);
        String nodeCode = bizOptNode.getStringParam(varTrans, "nodeCode", null);
        String userCode = bizOptNode.getStringParam(varTrans, "userCode", null);
        if (StringUtils.isBlank(flowInstId) || StringUtils.isBlank(nodeInstId)
            || StringUtils.isBlank(nodeCode) || StringUtils.isBlank(userCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"flowInstId | nodeInstId | nodeCode | userCode"}, dataOptContext.getLocale()));
        }
        String createUser = bizOptNode.getStringParam(varTrans, "createUser", dataOptContext.getCurrentUserCode());
        if (StringUtils.isBlank(createUser)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"createUser"}, dataOptContext.getLocale()));
        }
        String unitCode = bizOptNode.getStringParam(varTrans, "unitCode", null);
        NodeInstance nodeInst = flowEngine.createPrepNodeInst(flowInstId, nodeInstId, nodeCode,
            createUser, userCode, unitCode);
        if (nodeInst != null) {
            bizModel.putDataSet(bizOptNode.getId(), nodeInst);
            return BizOptUtil.createResponseSuccessData(1);
        }
        return BizOptUtil.createResponseSuccessData(0);
    }
}
