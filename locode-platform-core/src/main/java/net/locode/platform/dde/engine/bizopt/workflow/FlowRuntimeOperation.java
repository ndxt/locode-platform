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
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowOrganizeService;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.FlowTeamService;
import net.locode.platform.workflow.service.FlowVariableService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.lang.reflect.Array;
import java.util.*;

@Service("flowRuntimeOperation")
public class FlowRuntimeOperation implements BizOperation {

    @Autowired
    private FlowVariableService flowVariableService;

    @Autowired
    private FlowTeamService flowTeamService;

    @Autowired
    private FlowOrganizeService flowOrganizeService;

    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;

    @Autowired
    private MessageSource messageSource;


    /**
     * 流程运行时管理：流程变量管理、流程角色管理、流程机构管理
     * setType: "byFlow | byNode",
     * flowInstId: "流程实例ID（setType=byFlow必填）",
     * nodeInstId: "节点实例ID（setType=byNode必填）",
     * flowVariable: {
     *   "__type__": "list-as-map",
     *   "value": [
     *     { "key": "变量名", "value": "变量值或者数组" }
     *   ]
     * },
     * flowTeam: {
     *   "__type__": "list-as-map",
     *   "value": [
     *     { "key": "角色代码", "value": "人员代码或数组" }
     *   ]
     * },
     * flowOrganize: {
     *   "__type__": "list-as-map",
     *   "value": [
     *     { "key": "机构角色", "value": "机构代码或者数组" }
     *   ]
     * },
     * value 为空（null 或 blank）时删除对应的变量、角色或机构。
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
        String setType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "setType", "byFlow");
        String flowInstId;
        String runToken;
        NodeInstance nodeInst = null;
        if ("byNode".equalsIgnoreCase(setType)) {
            String nodeInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "nodeInstId", null);
            if (StringUtils.isBlank(nodeInstId)) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank",
                        new Object[]{"nodeInstId"}, dataOptContext.getLocale()));
            }
            nodeInst = flowRuntimeQueryService.getNodeInstById(nodeInstId);
            if (nodeInst == null) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
            }
            flowInstId = nodeInst.getFlowInstId();
            runToken = nodeInst.getRunToken();
        } else {
            flowInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "flowInstId", null);
            if (StringUtils.isBlank(flowInstId)) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank",
                        new Object[]{"flowInstId"}, dataOptContext.getLocale()));
            }
            runToken = NodeInstance.RUN_TOKEN_GLOBAL;
        }

        FlowInstance flowInst = flowRuntimeQueryService.getFlowInstById(flowInstId);
        if (flowInst == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
        }
        if (nodeInst == null) {
            WorkflowDdeTenantGuard.assertFlow(dataOptContext, flowInst);
        } else {
            WorkflowDdeTenantGuard.assertNode(dataOptContext, flowInst, nodeInst);
        }

        int optCount = 0;

        Map<String, Object> flowVariable = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "flowVariable");
        if (flowVariable != null) {
            for (Map.Entry<String, Object> entry : flowVariable.entrySet()) {
                String varName = StringBaseOpt.objectToString(entry.getKey());
                if (StringUtils.isBlank(varName)) {
                    continue;
                }
                Object value = entry.getValue();
                if (isBlankValue(value)) {
                    flowVariableService.deleteFlowVariable(flowInstId, runToken, varName);
                } else {
                    flowVariableService.saveFlowNodeVariable(flowInstId, runToken, varName, value);
                }
                optCount++;
            }
        }

        Map<String, Object> flowTeam = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "flowTeam");
        if (flowTeam != null) {
            for (Map.Entry<String, Object> entry : flowTeam.entrySet()) {
                String roleCode = StringBaseOpt.objectToString(entry.getKey());
                if (StringUtils.isBlank(roleCode)) {
                    continue;
                }
                List<String> users = normalizeStringList(entry.getValue());
                if (users == null || users.isEmpty()) {
                    flowTeamService.assignFlowWorkTeam(flowInstId, roleCode, runToken, Collections.emptyList());
                } else {
                    flowTeamService.assignFlowWorkTeam(flowInstId, roleCode, runToken, users);
                }
                optCount++;
            }
        }

        Map<String, Object> flowOrganize = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "flowOrganize");
        if (flowOrganize != null) {
            for (Map.Entry<String, Object> entry : flowOrganize.entrySet()) {
                String roleCode = StringBaseOpt.objectToString(entry.getKey());
                if (StringUtils.isBlank(roleCode)) {
                    continue;
                }
                List<String> unitCodes = normalizeStringList(entry.getValue());
                if (unitCodes == null || unitCodes.isEmpty()) {
                    flowOrganizeService.deleteFlowOrganize(flowInstId, roleCode);
                } else {
                    flowOrganizeService.assignFlowOrganize(flowInstId, roleCode, unitCodes);
                }
                optCount++;
            }
        }
        return BizOptUtil.createResponseSuccessData(optCount);
    }

    private static boolean isBlankValue(Object value) {
        if (value == null) {
            return true;
        }
        if (value instanceof CharSequence) {
            return StringUtils.isBlank(value.toString());
        }
        if (value instanceof Map<?, ?> map) {
            return map.isEmpty();
        }
        if (value instanceof Collection<?> collection) {
            return collection.isEmpty();
        }
        if (value.getClass().isArray()) {
            return Array.getLength(value) == 0;
        }
        return false;
    }

    private static List<String> normalizeStringList(Object value) {
        List<String> list = StringBaseOpt.objectToStringList(value);
        if (list == null) {
            return null;
        }
        List<String> result = new ArrayList<>(list.size());
        for (String item : list) {
            if (StringUtils.isNotBlank(item)) {
                result.add(item);
            }
        }
        return result;
    }
}
