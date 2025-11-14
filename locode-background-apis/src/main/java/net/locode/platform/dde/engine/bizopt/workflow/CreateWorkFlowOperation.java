package net.locode.platform.dde.engine.bizopt.workflow;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.commons.CreateFlowOptions;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.service.FlowEngine;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 创建工作流节点
 */
@Service("createWorkFlowOperation")
public class CreateWorkFlowOperation implements BizOperation {

    @Autowired
    private FlowEngine flowEngine;

    /**
     * 创建业务流程
     * TODO 接口参数需要重新 调整
     * targetData : {
     *     "__type__": "rightValue",
     *     "value": "变量表达式.通常指向一个数据集"
     * },
     * fieldMap:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "fieldName"，
     *        value: "express-string; 表达式字符串",
     *      }
     *    ]
     *}
     * 脱敏操作
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 脱敏后的数据集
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

        if (StringUtils.isBlank(flowCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                dataOptContext.getI18nMessage("error.701.field_is_blank", "flowCode"));
        }
        if (StringUtils.isBlank(unitCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                dataOptContext.getI18nMessage("error.701.field_is_blank", "unitCode"));
        }
        if (StringUtils.isBlank(userCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                dataOptContext.getI18nMessage("error.701.field_is_blank", "userCode"));
        }
        if (StringUtils.isBlank(flowOptName)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                dataOptContext.getI18nMessage("error.701.field_is_blank", "flowOptName"));
        }
        if (StringUtils.isBlank(flowOptId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                dataOptContext.getI18nMessage("error.701.field_is_blank", "flowOptId"));
        }
        CreateFlowOptions createFlowOptions = CreateFlowOptions.create();
        createFlowOptions.flow(flowCode).optId(flowOptId).optTag(flowOptTag).unit(unitCode)
                .user(userCode).optName(flowOptName);

        createFlowOptions.setClientLocale(dataOptContext.getLocale());
        createFlowOptions.setLoginIp(dataOptContext.getLoginIp());
        //根据表达式    获取流程变量信息(非必填参数)
        Map<String, Object> flowVariables = bizOptNode.getMapParam(varTrans, "flowVariables");
        createFlowOptions.setVariables(flowVariables);
        Map<String, Object> globalVariables = bizOptNode.getMapParam(varTrans, "globalVariables");
        createFlowOptions.setGlobalVariables(globalVariables);

        //根据表达式    获取办件角色信息(非必填参数)
        Map<String, Object> role = bizOptNode.getMapParam(varTrans, "role");
        Map<String, List<String>> flowRoleUsers = new HashMap<>();
        for(Map.Entry<String, Object> entry : role.entrySet()){
            flowRoleUsers.put(entry.getKey(), StringBaseOpt.objectToStringList(entry.getValue()));
        }
        createFlowOptions.setFlowRoleUsers(flowRoleUsers);

        //字段信息
        Map<String, Object> optParams = bizOptNode.getMapParam(varTrans, "optParams");
        for(Map.Entry<String, Object> entry : optParams.entrySet()){
            switch (entry.getKey()) {
                case "modelId":
                    createFlowOptions.setModuleId(StringBaseOpt.castObjectToString(entry.getValue()));
                    break;
                case "flowVersion":
                    createFlowOptions.setFlowVersion(NumberBaseOpt.castObjectToLong(entry.getValue()));
                    break;
                case "parentNodeInstId":
                    createFlowOptions.setParentNodeInstId(StringBaseOpt.castObjectToString(entry.getValue()));
                    break;
                case "parentFlowInstId":
                    createFlowOptions.setParentFlowInstId(StringBaseOpt.castObjectToString(entry.getValue()));
                    break;
                case "flowGroupId":
                    createFlowOptions.setFlowGroupId(StringBaseOpt.castObjectToString(entry.getValue()));
                    break;
                case "timeLimitStr":
                    createFlowOptions.setTimeLimitStr(StringBaseOpt.castObjectToString(entry.getValue()));
                    break;
                case "skipFirstNode":
                    createFlowOptions.setSkipFirstNode(BooleanBaseOpt.castObjectToBoolean(entry.getValue()));
                    break;
                case "lockOptUser":
                    createFlowOptions.setLockOptUser(BooleanBaseOpt.castObjectToBoolean(entry.getValue()));
                    break;
                case "workUserCode":
                    createFlowOptions.setWorkUserCode(StringBaseOpt.castObjectToString(entry.getValue()));
                    break;
                case "flowOrganizes": {
                    Map<String, List<String>> flowOrganizes = CollectionsOpt.translateMapType(
                        CollectionsOpt.objectToMap(entry.getValue()),
                        StringBaseOpt::objectToString,
                        StringBaseOpt::objectToStringList);
                    createFlowOptions.setFlowOrganizes(flowOrganizes);
                }
                break;
                case "nodeUnits": {
                    Map<String, String> nodeUnits = CollectionsOpt.objectMapToStringMap(
                        CollectionsOpt.objectToMap(entry.getValue()));
                    createFlowOptions.setNodeUnits(nodeUnits);
                }
                break;
                case "nodeOptUsers": {
                    Map<String, Set<String>> nodeOptUsers = CollectionsOpt.translateMapType(
                        CollectionsOpt.objectToMap(entry.getValue()),
                        StringBaseOpt::objectToString,
                        StringBaseOpt::objectToStringSet);
                    createFlowOptions.setNodeOptUsers(nodeOptUsers);
                }
                break;
                default:
                    break;
            }
        }
        FlowInstance instance = flowEngine.createInstance(createFlowOptions);
        if (instance != null) {
            bizModel.putDataSet(bizOptNode.getId(), instance);
        }
        return BizOptUtil.createResponseSuccessData(1);
    }
}
