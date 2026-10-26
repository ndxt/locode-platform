package net.locode.platform.dde.engine.bizopt.workflow;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.service.FlowExecutionService;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

/**
 * type: submitFlow
     * 提交流程节点
 * @author codefan@sina.com
 */
@Service("submitFlowOperation")
public class SubmitFlowOperation implements BizOperation {

    @Autowired
    private FlowExecutionService flowExecutionService;

    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;

    @Autowired
    private MessageSource messageSource;

    /**
     * 提交流程节点
     * nodeInstId : "待提交的流程节点，必填",
     * grantorUser : "授权用户 userCode，非必填",
     * flowOptTag: "业务标签，用于查询，非必填, 如有变化可以填写"
     * flowOptName: "业务名称，用于显示在待办列表中，非必填, 如有变化可以填写"
     * nodeOptTag: "节点操作标签，非必填，仅用于待办查询"
     * nodeOptDesc: "节点操作描述，非必填, 仅用于待办查询"
     * approvalResult: "审批结果（agree 同意 / agree2 有条件同意 / reject 拒绝），非必填；非空时校验枚举并映射到 nodeOptTag"
     * approvalOpinion: "审批意见，非必填；非空时映射到 nodeOptDesc（显式 nodeOptDesc 存在且不同则拼接）"
     * nextApprover: "自由链（approve.mode=F）后加签的下一审批人，非必填；与 approvalResult=agree 同提交流转语义为同意并转审"
     * rejectAction: "驳回动作，非必填；approvalResult=reject 时传 toStart 覆盖节点拒绝策略，直接驳回到发起人重回首节点"
     * unitCode: "业务所属机构、单位，非必填",
     * userCode: "本次提交的实际办理人员，必填；不是固定的流程创建人",
     * 当前登录人员由 DataOptContext 提供，不由 userCode 或 grantorUser 参数改变；
     * 委托办理权限仍依据原生已有授权关系，传入 grantorUser 不会创建授权。
     * variables:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "流程变量名"，
     *        value: "流程变量值",
     *      }
     *    ]
     * },
     * globalVariables:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "流程全局变量名"，
     *        value: "流程全局变量名值",
     *      }
     *    ]
     * },
     * workTeam:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "办件角色代码：roleCode"，
     *        value: "办件人员，可以是数组",
     *      }
     *    ]
     * },
     * flowOrganize:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "流程机构角色代码：roleCode"，
     *        value: "流程机构，可以是数组",
     *      }
     *    ]
     * },
     * optParams:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "其他操作参数名称"，
     *        value: "参数值",
     *      }
     *    ]
     * }
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 流程实例信息
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String nodeInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"nodeInstId", null);
        String userCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"userCode", null);


        if (StringUtils.isBlank(nodeInstId) || StringUtils.isBlank(userCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"nodeInstId ｜ userCode "}, dataOptContext.getLocale()));
        }
        var nodeContext = WorkflowDdeTenantGuard.prepareNodeOperation(
            dataOptContext, flowRuntimeQueryService, nodeInstId, false);
        if (nodeContext.error() != null) {
            return nodeContext.error();
        }
        String unitCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"unitCode", null);
        String flowOptName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"flowOptName", null);
        String flowOptTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"flowOptTag", null);
        String grantorUser = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"grantorUser", null);
        String nodeOptTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"nodeOptTag", null);
        String nodeOptDesc = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"nodeOptDesc", null);
        String approvalResult = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"approvalResult", null);
        String approvalOpinion = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"approvalOpinion", null);
        String nextApprover = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"nextApprover", null);
        String rejectAction = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"rejectAction", null);

        SubmitOptOptions submitOptOption = SubmitOptOptions.create();
        submitOptOption.approvalResult(approvalResult).approvalOpinion(approvalOpinion)
                .nextApprover(nextApprover).rejectAction(rejectAction);
        submitOptOption.nodeInst(nodeInstId).nodeDesc(nodeOptDesc).nodeTag(nodeOptTag).
                grantor(grantorUser).optTag(flowOptTag).unit(unitCode)
                .user(userCode).optName(flowOptName).currentUser(dataOptContext.getCurrentUser())
                .loginDetail(dataOptContext.getCurrentLoginInfo());

        CreateFlowOperation.fillSubmitOptOptions(submitOptOption, bizOptNode, varTrans, dataOptContext);
        //字段信息
        Map<String, Object> optParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "optParams");
        submitOptOption.loadFromMap(optParams);
        List<String> nextNodeInstIds = flowExecutionService.submitOpt(submitOptOption,
            WorkflowExecutionContext.fromDataOptContext(dataOptContext));
        if (nextNodeInstIds == null) {
            // 提交未产生结果（如提交被守卫拦截返回 null）：如实返回 0，不放入数据集
            return BizOptUtil.createResponseSuccessData(0);
        }
        bizModel.putDataSet(bizOptNode.getId(), nextNodeInstIds);
        return BizOptUtil.createResponseSuccessData(1);
    }

}
