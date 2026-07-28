package net.locode.platform.dde.engine.bizopt.workflow;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.commons.SubmitOptOptions;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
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
     * unitCode: "业务所属机构、单位，非必填",
     * userCode: "创建人员，必填",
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
        NodeInstance nodeInstance = flowRuntimeQueryService.getNodeInstById(nodeInstId);
        FlowInstance flowInstance = nodeInstance == null ? null : flowRuntimeQueryService.getFlowInstById(nodeInstance.getFlowInstId());
        if (nodeInstance == null || flowInstance == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
        }
        WorkflowDdeTenantGuard.assertNode(dataOptContext, flowInstance, nodeInstance);
        String unitCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"unitCode", null);
        String flowOptName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"flowOptName", null);
        String flowOptTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"flowOptTag", null);
        String grantorUser = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"grantorUser", null);
        String nodeOptTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"nodeOptTag", null);
        String nodeOptDesc = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"nodeOptDesc", null);

        SubmitOptOptions submitOptOption = SubmitOptOptions.create();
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
        if (nextNodeInstIds != null) {
            bizModel.putDataSet(bizOptNode.getId(), nextNodeInstIds);
        }
        return BizOptUtil.createResponseSuccessData(1);
    }

}
