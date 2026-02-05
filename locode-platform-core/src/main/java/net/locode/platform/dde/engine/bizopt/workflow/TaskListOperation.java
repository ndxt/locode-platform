package net.locode.platform.dde.engine.bizopt.workflow;


import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.json.JSONTransformer;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.service.FlowTaskManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.Collection;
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
     *     { "key": "pageNo", "value": 1 },
     *     { "key": "pageSize", "value": 20 }
     *   ]
     * },
     * paramList: [ // 兼容旧格式
     *   { "fieldName": "userCode", "fieldValue": "#{session.userCode}" }
     * ],
     * sortField: "createTime",
     * sortOrder: "desc",
     * isReturnPageInfo: "true|false"
     *
     * taskType 与列表映射：
     * static -> 用户静态待办
     * grantor -> 用户委托待办
     * dynamic -> 用户岗位待办
     * staticGrantor -> 静态 + 委托待办
     * all -> 用户所有待办
     * nodeOperators -> 节点任务列表（nodeInstId 或 flowInstId）
     * unit -> 机构待办列表
     *
     * 必填参数：
     * dynamic/all 需要 userCode
     * nodeOperators 需要 flowInstId 或 nodeInstId
     */
    @Autowired
    private FlowTaskManager flowTaskManager;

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
        Map<String, Object> queryParams = buildQueryParams(bizOptNode, varTrans);
        applySortParams(bizOptNode, varTrans, queryParams);
        PageDesc pageDesc = buildPageDesc(queryParams);

        String topUnit = dataOptContext.fetchTopUnit();
        if (StringUtils.isBlank(topUnit)) {
            topUnit = bizModel.fetchTopUnit();
        }
        if (StringUtils.isNotBlank(topUnit)) {
            queryParams.put("topUnit", topUnit);
        }

        String taskType = bizOptNode.getStringParam(varTrans, "taskType", null);
        if (StringUtils.isBlank(taskType)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new Object[]{"taskType"},
                    dataOptContext.getLocale()));
        }
        boolean isReturnPageInfo = bizOptNode.getBooleanParam(varTrans, "isReturnPageInfo", false);

        return switch (taskType) {
            case "static" -> handleTaskQuery(bizModel, bizOptNode, topUnit,
                flowTaskManager.listUserStaticTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
            case "grantor" -> handleTaskQuery(bizModel, bizOptNode, topUnit,
                flowTaskManager.listUserGrantorTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
            case "dynamic" -> {
                ResponseData error = validateUserCode(queryParams, dataOptContext);
                if (error != null) {
                    yield error;
                }
                yield handleTaskQuery(bizModel, bizOptNode, topUnit,
                    flowTaskManager.listUserDynamicTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
            }
            case "staticGrantor" -> handleTaskQuery(bizModel, bizOptNode, topUnit,
                flowTaskManager.listUserStaticAndGrantorTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
            case "all" -> {
                ResponseData error = validateUserCode(queryParams, dataOptContext);
                if (error != null) {
                    yield error;
                }
                yield handleTaskQuery(bizModel, bizOptNode, topUnit,
                    flowTaskManager.listUserAllTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
            }
            case "nodeOperators" -> handleNodeOperators(bizModel, bizOptNode, topUnit,
                queryParams, pageDesc, isReturnPageInfo, dataOptContext);
            case "unit" -> handleTaskQuery(bizModel, bizOptNode, topUnit,
                flowTaskManager.listUnitTask(queryParams, pageDesc), pageDesc, isReturnPageInfo);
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

        List<UserTask> tasks = StringUtils.isNotBlank(nodeInstId)
            ? flowTaskManager.listNodeOperators(nodeInstId)
            : flowTaskManager.listFlowActiveNodeOperators(flowInstId);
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

    private Map<String, Object> buildQueryParams(OptNode bizOptNode, BizModelJSONTransform varTrans) {
        Map<String, Object> queryParams = new HashMap<>();
        Object paramList = bizOptNode.getParam(varTrans, "paramList");
        mergeParamList(queryParams, paramList, varTrans);

        Map<String, Object> mappedParams = bizOptNode.getMapParam(varTrans, "queryParams");
        if (mappedParams != null) {
            for (Map.Entry<String, Object> entry : mappedParams.entrySet()) {
                String key = StringBaseOpt.castObjectToString(entry.getKey());
                if (StringUtils.isBlank(key)) {
                    continue;
                }
                Object value = JSONTransformer.transformer(entry.getValue(), varTrans);
                if (value instanceof String && StringUtils.isBlank((String) value)) {
                    continue;
                }
                queryParams.put(key, value);
            }
        }
        return queryParams;
    }

    private void mergeParamList(Map<String, Object> queryParams, Object paramList, BizModelJSONTransform varTrans) {
        if (paramList == null) {
            return;
        }
        if (paramList instanceof Map<?, ?> mapParams) {
            if (mapParams.containsKey("fieldName") || mapParams.containsKey("fieldValue")) {
                String fieldName = StringBaseOpt.castObjectToString(mapParams.get("fieldName"));
                if (StringUtils.isBlank(fieldName)) {
                    return;
                }
                Object fieldValue = mapParams.get("fieldValue");
                if (fieldValue == null) {
                    return;
                }
                Object formulaValue = JSONTransformer.transformer(fieldValue, varTrans);
                if (formulaValue instanceof String && StringUtils.isBlank((String) formulaValue)) {
                    return;
                }
                queryParams.put(fieldName, formulaValue);
                return;
            }
            for (Map.Entry<?, ?> entry : mapParams.entrySet()) {
                String key = StringBaseOpt.castObjectToString(entry.getKey());
                if (StringUtils.isBlank(key)) {
                    continue;
                }
                Object value = JSONTransformer.transformer(entry.getValue(), varTrans);
                if (value instanceof String && StringUtils.isBlank((String) value)) {
                    continue;
                }
                queryParams.put(key, value);
            }
            return;
        }
        Collection<?> items = null;
        if (paramList instanceof JSONArray jsonArray) {
            items = jsonArray;
        } else if (paramList instanceof Collection<?> list) {
            items = list;
        }
        if (items == null) {
            return;
        }
        for (Object fieldInfo : items) {
            Map<String, Object> fieldMap = CollectionsOpt.objectToMap(fieldInfo);
            String fieldName = StringBaseOpt.castObjectToString(fieldMap.get("fieldName"));
            if (StringUtils.isBlank(fieldName)) {
                continue;
            }
            Object fieldValue = fieldMap.get("fieldValue");
            if (fieldValue == null) {
                continue;
            }
            Object formulaValue = JSONTransformer.transformer(fieldValue, varTrans);
            if (formulaValue instanceof String && StringUtils.isBlank((String) formulaValue)) {
                continue;
            }
            queryParams.put(fieldName, formulaValue);
        }
    }

    private void applySortParams(OptNode bizOptNode, BizModelJSONTransform varTrans, Map<String, Object> queryParams) {
        String sortField = bizOptNode.getStringParam(varTrans, GeneralJsonObjectDao.TABLE_SORT_FIELD, null);
        if (StringUtils.isBlank(sortField)) {
            sortField = bizOptNode.getStringParam(varTrans, "sortField", null);
        }
        if (StringUtils.isNotBlank(sortField)) {
            queryParams.put(GeneralJsonObjectDao.TABLE_SORT_FIELD, sortField);
        }

        String sortOrder = bizOptNode.getStringParam(varTrans, GeneralJsonObjectDao.TABLE_SORT_ORDER, null);
        if (StringUtils.isBlank(sortOrder)) {
            sortOrder = bizOptNode.getStringParam(varTrans, "sortOrder", null);
        }
        if (StringUtils.isNotBlank(sortOrder)) {
            queryParams.put(GeneralJsonObjectDao.TABLE_SORT_ORDER, sortOrder);
        }
    }

    private PageDesc buildPageDesc(Map<String, Object> queryParams) {
        PageDesc pageDesc = new PageDesc();
        Object pageNo = queryParams.get("pageNo");
        Object pageSize = queryParams.get("pageSize");
        if (pageNo != null) {
            pageDesc.setPageNo(NumberBaseOpt.castObjectToInteger(pageNo));
        }
        if (pageSize != null) {
            pageDesc.setPageSize(NumberBaseOpt.castObjectToInteger(pageSize));
        }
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
