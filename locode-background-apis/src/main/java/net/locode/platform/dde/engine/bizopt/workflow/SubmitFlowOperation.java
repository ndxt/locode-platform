package net.locode.platform.dde.engine.bizopt.workflow;

import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.commons.SubmitOptOptions;
import net.locode.platform.workflow.service.FlowEngine;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 提交流程节点
 * @author codefan@sina.com
 */
@Service("submitFlowOperation")
public class SubmitFlowOperation implements BizOperation {

    @Autowired
    private FlowEngine flowEngine;

    /**
     * 提交流程节点
     * nodeInstId : "待提交的流程节点，必填",
     * grantorUser : "授权用户 userCode，非必填",
     * flowOptName: "业务名称，用于显示在待办列表中，非必填"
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
        String nodeInstId = bizOptNode.getStringParam(varTrans,"nodeInstId", null);
        String userCode = bizOptNode.getStringParam(varTrans,"userCode", null);


        if (StringUtils.isBlank(nodeInstId) || StringUtils.isBlank(userCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                dataOptContext.getI18nMessage("error.701.field_is_blank", "nodeInstId ｜ userCode "));
        }
        String unitCode = bizOptNode.getStringParam(varTrans,"unitCode", null);
        String flowOptName = bizOptNode.getStringParam(varTrans,"flowOptName", null);
        String flowOptId = bizOptNode.getStringParam(varTrans,"flowOptId", null);
        String flowOptTag = bizOptNode.getStringParam(varTrans,"flowOptTag", null);
        String grantorUser = bizOptNode.getStringParam(varTrans,"grantorUser", null);
        SubmitOptOptions submitOptOption = SubmitOptOptions.create();
        submitOptOption.nodeInst(nodeInstId).grantor(grantorUser).optId(flowOptId).optTag(flowOptTag).unit(unitCode)
                .user(userCode).optName(flowOptName);

        submitOptOption.setClientLocale(dataOptContext.getLocale());
        submitOptOption.setSessionUser(dataOptContext.getCurrentUser());
        submitOptOption.setLoginInfo(dataOptContext.getCurrentLoginInfo());
        //根据表达式    获取流程变量信息(非必填参数)
        Map<String, Object> flowVariables = bizOptNode.getMapParam(varTrans, "variables");
        submitOptOption.setVariables(flowVariables);
        Map<String, Object> globalVariables = bizOptNode.getMapParam(varTrans, "globalVariables");
        submitOptOption.setGlobalVariables(globalVariables);

        //根据表达式    获取办件角色信息(非必填参数)
        Map<String, Object> role = bizOptNode.getMapParam(varTrans, "workTeam");
        Map<String, List<String>> flowRoleUsers = new HashMap<>();
        for(Map.Entry<String, Object> entry : role.entrySet()){
            flowRoleUsers.put(entry.getKey(), StringBaseOpt.objectToStringList(entry.getValue()));
        }
        submitOptOption.setFlowRoleUsers(flowRoleUsers);
        //根据表达式    获取流程机构
        Map<String, Object> flowOrganize = bizOptNode.getMapParam(varTrans, "flowOrganize");
        Map<String, List<String>> organize = new HashMap<>();
        for(Map.Entry<String, Object> entry : flowOrganize.entrySet()){
            organize.put(entry.getKey(), StringBaseOpt.objectToStringList(entry.getValue()));
        }
        submitOptOption.setFlowOrganizes(organize);

        //字段信息
        Map<String, Object> optParams = bizOptNode.getMapParam(varTrans, "optParams");
        submitOptOption.loadFromMap(optParams);
        List<String> nextNodeInstIds = flowEngine.submitOpt(submitOptOption);
        if (nextNodeInstIds != null) {
            bizModel.putDataSet(bizOptNode.getId(), nextNodeInstIds);
        }
        return BizOptUtil.createResponseSuccessData(1);
    }
}
