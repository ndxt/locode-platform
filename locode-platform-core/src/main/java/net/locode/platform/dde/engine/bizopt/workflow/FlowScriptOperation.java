package net.locode.platform.dde.engine.bizopt.workflow;


import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.commons.FlowOptParamOptions;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowVariableDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowOrganizeService;
import net.locode.platform.workflow.service.FlowScriptRunTime;
import net.locode.platform.workflow.service.FlowTeamService;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.Map;

@Service("flowScriptOperation")
public class FlowScriptOperation implements BizOperation {

    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;

    @Autowired
    private FlowScriptRunTime flowScriptRunTime;

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private FlowVariableDao flowVariableDao;

    @Autowired
    private FlowOrganizeService flowOrganizeService;

    @Autowired
    private FlowTeamService flowTeamService;

    @Autowired
    private MessageSource messageSource;

    /**
     * 运行流程脚本
     * script: "流程脚本内容（字符串），支持 setValue/saveValue/saveGlobalValue/saveSuperValue/saveParentValue/"
     *          "setNextOptUser/closeNodes/closeAllIsolatedNodes/closeAllOtherNodes/"
     *          "deleteFlowWorkTeam/assignFlowWorkTeam/deleteFlowOrganize/assignFlowOrganize/runIf",
     * flowInstId: "流程实例ID（必填）",
     * nodeInstId: "节点实例ID（必填）",
     * userCode: "操作用户代码（必填）",
     * unitCode: "操作用户机构（可选）",
     * variables:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  "key": "流程变量名",
     *        "value": "流程变量值"
     *      }
     *    ]
     * },
     * globalVariables:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  "key": "流程全局变量名",
     *        "value": "流程全局变量值"
     *      }
     *    ]
     * },
     * workTeam:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  "key": "办件角色代码 roleCode",
     *        "value": "办件人员，可以是数组"
     *      }
     *    ]
     * },
     * flowOrganize:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  "key": "流程机构角色代码 roleCode",
     *        "value": "流程机构，可以是数组"
     *      }
     *    ]
     * },
     * optParams:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  "key": "其他运行参数名称",
     *        "value": "参数值"
     *      }
     *    ]
     * }
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 待办列表
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String script = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "script", null);
        if (StringUtils.isBlank(script)) {
            return BizOptUtil.createResponseSuccessData(0);
        }

        String flowInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "flowInstId", null);
        String nodeInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "nodeInstId", null);
        String userCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "userCode", dataOptContext.getCurrentUserCode());
        if (StringUtils.isBlank(flowInstId) || StringUtils.isBlank(nodeInstId) || StringUtils.isBlank(userCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"flowInstId | nodeInstId | userCode"}, dataOptContext.getLocale()));
        }

        FlowInstance flowInst = flowRuntimeQueryService.getFlowInstById(flowInstId);
        if (flowInst == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
        }
        NodeInstance nodeInst = flowRuntimeQueryService.getNodeInstById(nodeInstId);
        if (nodeInst == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
        }
        WorkflowDdeTenantGuard.assertNode(dataOptContext, flowInst, nodeInst);

        String unitCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "unitCode", null);
        if (StringUtils.isBlank(unitCode)) {
            unitCode = nodeInst.getUnitCode();
        }
        if (StringUtils.isBlank(unitCode)) {
            unitCode = flowInst.getUnitCode();
        }

        FlowOptParamOptions options = FlowOptParamOptions.create();
        options.user(userCode).unit(unitCode);
        String topUnit = WorkflowDdeTenantGuard.requireTopUnit(dataOptContext);
        options.tenant(topUnit);
        options.optId(flowInst.getFlowOptId());
        options.optTag(flowInst.getFlowOptTag());
        options.optName(flowInst.getFlowOptName());

        CreateFlowOperation.fillSubmitOptOptions(options, bizOptNode, varTrans, dataOptContext);
        Map<String, Object> optParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "optParams");
        if (optParams != null && !optParams.isEmpty()) {
            options.loadFromMap(optParams);
        }

        FlowVariableTranslate flowVarTrans = FlowOptUtils.createVariableTranslate(
            nodeInst, flowInstanceDao, flowInst, flowVariableDao,
            flowOrganizeService, flowTeamService, options);
        Map<String, Object> result = flowScriptRunTime.runFlowScript(script, flowInst, nodeInst, flowVarTrans, options);
        if (result != null) {
            bizModel.putDataSet(bizOptNode.getId(), result);
            return BizOptUtil.createResponseSuccessData(result.size());
        }
        return BizOptUtil.createResponseSuccessData(0);
    }
}
