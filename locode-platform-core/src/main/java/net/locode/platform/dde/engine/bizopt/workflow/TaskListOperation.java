package net.locode.platform.dde.engine.bizopt.workflow;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.FlowTaskQueryService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service("taskListOperation")
public class TaskListOperation implements BizOperation {

    /**
     * 待办查询列表
     * type: taskList
     * 配置格式：
     * taskType: "static | grantor | dynamic | staticGrantor | all | nodeOperators | unit",
     * queryParams: {
     *   "__type__": "list-as-map",
     *   "value": [
     *     { "key": "userCode", "value": "#{session.userCode}" },
     *     { "key": "flowInstId", "value": "#{flowInstId}" },
     *   ]
     * },
     * sortField: "createTime",
     * sortOrder: "desc",
     * pageNo: 1,
     * pageSize: 10
     * isReturnPageInfo: "true|false"
     * taskType 与列表映射：
     * static -> 用户静态待办
     * grantor -> 用户委托待办
     * dynamic -> 用户岗位待办
     * staticGrantor -> 静态 + 委托待办
     * all -> 用户所有待办
     * nodeOperators -> 节点任务列表（nodeInstId 或 flowInstId）
     * unit -> 机构待办列表
     * 必填参数：
     * dynamic/all 需要 userCode
     * nodeOperators 需要 flowInstId 或 nodeInstId
     */
    @Autowired
    private FlowTaskQueryService flowTaskQueryService;

    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;

    @Autowired
    private MessageSource messageSource;

    /**
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 待办列表
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Map<String, Object> queryParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "queryParams");
        if(queryParams==null){
            queryParams = new HashMap<>();
        }
        applySortParams(bizOptNode, varTrans, queryParams);
        PageDesc pageDesc = buildPageDesc(varTrans, bizOptNode);

        String topUnit = WorkflowDdeTenantGuard.requireTopUnit(dataOptContext);
        queryParams.put("topUnit", topUnit);

        String taskType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "taskType", null);
        if (StringUtils.isBlank(taskType)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new Object[]{"taskType"},
                    dataOptContext.getLocale()));
        }
        boolean isReturnPageInfo = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isReturnPageInfo", false);

        return switch (taskType) {
            case "static" -> handleTaskQuery(bizModel, bizOptNode, topUnit,
                flowTaskQueryService.listUserStaticTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
            case "grantor" -> handleTaskQuery(bizModel, bizOptNode, topUnit,
                flowTaskQueryService.listUserGrantorTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
            case "dynamic" -> {
                ResponseData error = validateUserCode(queryParams, dataOptContext);
                if (error != null) {
                    yield error;
                }
                yield handleTaskQuery(bizModel, bizOptNode, topUnit,
                    flowTaskQueryService.listUserDynamicTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
            }
            case "staticGrantor" -> handleTaskQuery(bizModel, bizOptNode, topUnit,
                flowTaskQueryService.listUserStaticAndGrantorTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
            case "all" -> {
                ResponseData error = validateUserCode(queryParams, dataOptContext);
                if (error != null) {
                    yield error;
                }
                yield handleTaskQuery(bizModel, bizOptNode, topUnit,
                    flowTaskQueryService.listUserAllTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
            }
            case "nodeOperators" -> handleNodeOperators(bizModel, bizOptNode, topUnit,
                queryParams, pageDesc, isReturnPageInfo, dataOptContext);
            case "unit" -> handleTaskQuery(bizModel, bizOptNode, topUnit,
                    flowTaskQueryService.listUnitTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
            default -> ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct", new Object[]{"taskType"},
                    dataOptContext.getLocale()));
        };
    }

    private ResponseData handleNodeOperators(BizModel bizModel, OptNode bizOptNode, String topUnit,
                                             Map<String, Object> queryParams, PageDesc pageDesc,
                                             boolean isReturnPageInfo, DataOptContext dataOptContext) {
        String nodeInstId = StringBaseOpt.castObjectToString(queryParams.get("nodeInstId"));
        String flowInstId = StringBaseOpt.castObjectToString(queryParams.get("flowInstId"));
        if (StringUtils.isBlank(nodeInstId) && StringUtils.isBlank(flowInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new Object[]{"flowInstId | nodeInstId"},
                    dataOptContext.getLocale()));
        }

        if (StringUtils.isNotBlank(nodeInstId)) {
            NodeInstance nodeInstance = flowRuntimeQueryService.getNodeInstById(nodeInstId);
            FlowInstance flowInstance = nodeInstance == null ? null
                : flowRuntimeQueryService.getFlowInstById(nodeInstance.getFlowInstId());
            if (nodeInstance == null || flowInstance == null) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
            }
            WorkflowDdeTenantGuard.assertNode(dataOptContext, flowInstance, nodeInstance);
        } else {
            FlowInstance flowInstance = flowRuntimeQueryService.getFlowInstById(flowInstId);
            if (flowInstance == null) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.604.data_not_found", null, dataOptContext.getLocale()));
            }
            WorkflowDdeTenantGuard.assertFlow(dataOptContext, flowInstance);
        }

        List<UserTask> tasks = StringUtils.isNotBlank(nodeInstId)
            ? flowTaskQueryService.listNodeOperators(nodeInstId)
            : flowTaskQueryService.listFlowActiveNodeOperators(flowInstId);
        return handleTaskQuery(bizModel, bizOptNode, topUnit, tasks, pageDesc, isReturnPageInfo);
    }

    private ResponseData handleTaskQuery(BizModel bizModel, OptNode bizOptNode, String topUnit,
                                         List<UserTask> tasks, PageDesc pageDesc, boolean isReturnPageInfo) {
        List<UserTask> taskList = tasks == null ? Collections.emptyList() : tasks;
        JSONArray taskArray = DictionaryMapUtils.objectsToJSONArray(topUnit, taskList);
        if (isReturnPageInfo) {
            bizModel.putDataSet(bizOptNode.getId(), PageQueryResult.createJSONArrayResult(taskArray, pageDesc));
        } else {
            bizModel.putDataSet(bizOptNode.getId(), taskArray);
        }
        return BizOptUtil.createResponseSuccessData(taskList.size());
    }

    private void applySortParams(OptNode bizOptNode, BizModelJSONTransform varTrans, Map<String, Object> queryParams) {
        String sortField = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, GeneralJsonObjectDao.TABLE_SORT_FIELD, null);
        if (StringUtils.isBlank(sortField)) {
            sortField = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "sortField", null);
        }
        if (StringUtils.isNotBlank(sortField)) {
            queryParams.put(GeneralJsonObjectDao.TABLE_SORT_FIELD, sortField);
        }

        String sortOrder = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, GeneralJsonObjectDao.TABLE_SORT_ORDER, null);
        if (StringUtils.isBlank(sortOrder)) {
            sortOrder = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "sortOrder", null);
        }
        if (StringUtils.isNotBlank(sortOrder)) {
            queryParams.put(GeneralJsonObjectDao.TABLE_SORT_ORDER, sortOrder);
        }
    }

    private PageDesc buildPageDesc(BizModelJSONTransform varTrans, OptNode bizOptNode) {
        PageDesc pageDesc = new PageDesc();
        Number pageNo = OptNodeParamUtil.getNumberParam(bizOptNode, varTrans, "pageNo", 1);
        Number pageSize = OptNodeParamUtil.getNumberParam(bizOptNode, varTrans, "pageSize", 20);
        if (pageNo.intValue() < 1 || pageSize.intValue() < 1 || pageSize.intValue() > 1000) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "pageNo/pageSize 参数不合法");
        }
        pageDesc.setPageNo(pageNo.intValue());
        pageDesc.setPageSize(pageSize.intValue());
        return pageDesc;
    }

    private ResponseData validateUserCode(Map<String, Object> queryParams, DataOptContext dataOptContext) {
        String userCode = StringBaseOpt.castObjectToString(queryParams.get("userCode"));
        if (StringUtils.isBlank(userCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new Object[]{"userCode"},
                    dataOptContext.getLocale()));
        }
        return null;
    }
}
