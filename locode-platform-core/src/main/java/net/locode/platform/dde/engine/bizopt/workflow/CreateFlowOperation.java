package net.locode.platform.dde.engine.bizopt.workflow;

import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.service.FlowExecutionService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * type: createFlow
     * 创建业务流程
 * @author codefan@sina.com
 */
@Service("createFlowOperation")
public class CreateFlowOperation implements BizOperation {

    @Autowired
    private FlowExecutionService flowExecutionService;

    @Autowired
    private MessageSource messageSource;

    /**
     * 创建业务流程
     * flowCode : "要创建的流程代码，必填",
     * flowOptName: "业务名称，用于显示在待办列表中，非必填"
     * flowOptId: "业务主键，必填",
     * flowOptTag: "业务标签，用于查询，非必填"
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
        String flowCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"flowCode", null);
        String unitCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"unitCode", null);
        String userCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"userCode", null);
        String flowOptName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"flowOptName", null);
        String flowOptId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"flowOptId", null);
        String flowOptTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"flowOptTag", null);

        if (StringUtils.isBlank(flowCode) || StringUtils.isBlank(flowOptId) || StringUtils.isBlank(userCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"flowCode ｜ userCode ｜ flowOptId"}, dataOptContext.getLocale()));
        }
        String topUnit = dataOptContext.fetchTopUnit();
        if (StringUtils.isBlank(topUnit)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"topUnit"}, dataOptContext.getLocale()));
        }
        // A Gateway must have a trusted owner module; absence must not bypass the native module guard.
        if (dataOptContext.getOptApiInfo() == null
                || StringUtils.isBlank(dataOptContext.getOptApiInfo().getModuleId())) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"moduleId"}, dataOptContext.getLocale()));
        }
        CreateFlowOptions createFlowOptions = CreateFlowOptions.create();
        createFlowOptions.flow(flowCode).optId(flowOptId).optTag(flowOptTag).unit(unitCode)
                .user(userCode).optName(flowOptName).tenant(topUnit).currentUser(dataOptContext.getCurrentUser())
                .loginDetail(dataOptContext.getCurrentLoginInfo());

        CreateFlowOperation.fillSubmitOptOptions(createFlowOptions, bizOptNode, varTrans, dataOptContext);
        //字段信息
        Map<String, Object> optParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "optParams");
        createFlowOptions.loadFromMap(optParams);
        FlowInstance instance = flowExecutionService.createInstance(createFlowOptions,
            WorkflowExecutionContext.fromDataOptContext(dataOptContext));
        if (instance == null) {
            // 未创建实例（重复创建守卫命中或创建被跳过）：如实返回 0，不放入数据集
            return BizOptUtil.createResponseSuccessData(0);
        }
        bizModel.putDataSet(bizOptNode.getId(), instance);
        return BizOptUtil.createResponseSuccessData(1);
    }

    public static void fillSubmitOptOptions(FlowOptParamOptions optParamOptions, OptNode bizOptNode,
                                            BizModelJSONTransform varTrans, DataOptContext dataOptContext) {
        optParamOptions.setClientLocale(dataOptContext.getLocale());
        optParamOptions.setSessionUser(dataOptContext.getCurrentUser());
        optParamOptions.setLoginInfo(dataOptContext.getCurrentLoginInfo());
        optParamOptions.setTopUnit(dataOptContext.fetchTopUnit());

        Map<String, Object> flowVariables = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "variables");
        optParamOptions.setVariables(flowVariables);
        Map<String, Object> globalVariables = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "globalVariables");
        optParamOptions.setGlobalVariables(globalVariables);

        Map<String, Object> role = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "workTeam");
        Map<String, List<String>> flowRoleUsers = new HashMap<>();
        if (role != null) {
            for(Map.Entry<String, Object> entry : role.entrySet()){
                flowRoleUsers.put(entry.getKey(), StringBaseOpt.objectToStringList(entry.getValue()));
            }
        }
        optParamOptions.setFlowRoleUsers(flowRoleUsers);

        Map<String, Object> flowOrganize = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "flowOrganize");
        Map<String, List<String>> organize = new HashMap<>();
        if (flowOrganize != null) {
            for(Map.Entry<String, Object> entry : flowOrganize.entrySet()){
                organize.put(entry.getKey(), StringBaseOpt.objectToStringList(entry.getValue()));
            }
        }
        optParamOptions.setFlowOrganizes(organize);
    }
}
