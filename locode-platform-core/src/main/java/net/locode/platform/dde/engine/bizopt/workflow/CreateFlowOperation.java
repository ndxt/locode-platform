package net.locode.platform.dde.engine.bizopt.workflow;

import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.commons.CreateFlowOptions;
import net.locode.platform.workflow.commons.FlowOptParamOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.service.FlowEngine;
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
    private FlowEngine flowEngine;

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
     * optOptions:{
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
        String flowCode = bizOptNode.getStringParam(varTrans,"flowCode", null);
        String unitCode = bizOptNode.getStringParam(varTrans,"unitCode", null);
        String userCode = bizOptNode.getStringParam(varTrans,"userCode", null);
        String flowOptName = bizOptNode.getStringParam(varTrans,"flowOptName", null);
        String flowOptId = bizOptNode.getStringParam(varTrans,"flowOptId", null);
        String flowOptTag = bizOptNode.getStringParam(varTrans,"flowOptTag", null);

        if (StringUtils.isBlank(flowCode) || StringUtils.isBlank(flowOptId) || StringUtils.isBlank(userCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"flowCode ｜ userCode ｜ flowOptId"}, dataOptContext.getLocale()));
        }
        CreateFlowOptions createFlowOptions = CreateFlowOptions.create();
        createFlowOptions.flow(flowCode).optId(flowOptId).optTag(flowOptTag).unit(unitCode)
                .user(userCode).optName(flowOptName);

        CreateFlowOperation.fillSubmitOptOptions(createFlowOptions, bizOptNode, varTrans, dataOptContext);
        //字段信息
        Map<String, Object> optParams = bizOptNode.getMapParam(varTrans, "optParams");
        createFlowOptions.loadFromMap(optParams);
        FlowInstance instance = flowEngine.createInstance(createFlowOptions);
        if (instance != null) {
            bizModel.putDataSet(bizOptNode.getId(), instance);
        }
        return BizOptUtil.createResponseSuccessData(1);
    }

    public static void fillSubmitOptOptions(FlowOptParamOptions optParamOptions, OptNode bizOptNode,
                                            BizModelJSONTransform varTrans, DataOptContext dataOptContext) {
        optParamOptions.setClientLocale(dataOptContext.getLocale());
        optParamOptions.setSessionUser(dataOptContext.getCurrentUser());
        optParamOptions.setLoginInfo(dataOptContext.getCurrentLoginInfo());

        Map<String, Object> flowVariables = bizOptNode.getMapParam(varTrans, "variables");
        optParamOptions.setVariables(flowVariables);
        Map<String, Object> globalVariables = bizOptNode.getMapParam(varTrans, "globalVariables");
        optParamOptions.setGlobalVariables(globalVariables);

        Map<String, Object> role = bizOptNode.getMapParam(varTrans, "workTeam");
        Map<String, List<String>> flowRoleUsers = new HashMap<>();
        for(Map.Entry<String, Object> entry : role.entrySet()){
            flowRoleUsers.put(entry.getKey(), StringBaseOpt.objectToStringList(entry.getValue()));
        }
        optParamOptions.setFlowRoleUsers(flowRoleUsers);

        Map<String, Object> flowOrganize = bizOptNode.getMapParam(varTrans, "flowOrganize");
        Map<String, List<String>> organize = new HashMap<>();
        for(Map.Entry<String, Object> entry : flowOrganize.entrySet()){
            organize.put(entry.getKey(), StringBaseOpt.objectToStringList(entry.getValue()));
        }
        optParamOptions.setFlowOrganizes(organize);
    }
}
