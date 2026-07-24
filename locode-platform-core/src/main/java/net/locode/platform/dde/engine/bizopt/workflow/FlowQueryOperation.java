package net.locode.platform.dde.engine.bizopt.workflow;

import com.alibaba.fastjson2.JSONArray;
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
import net.locode.platform.workflow.service.FlowInstManager;

import org.apache.commons.lang3.StringUtils;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/**
 * 流程实例和流程节点查询组件。
 */
@Service("flowQueryOperation")
public class FlowQueryOperation implements BizOperation {

    private static final Set<String> FLOW_SORT_FIELDS = Set.of(
        "flowInstId", "flowCode", "flowOptName", "flowOptId", "createTime",
        "lastUpdateTime", "instState", "unitCode", "userCode", "applicationId", "moduleId");

    private static final Set<String> NODE_SORT_FIELDS = Set.of(
        "nodeInstId", "flowInstId", "flowCode", "flowOptName", "nodeCode", "nodeName",
        "createTime", "lastUpdateTime", "nodeState", "unitCode", "userCode", "applicationId");

    @Autowired
    private FlowInstManager flowInstManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * queryType: "flow | node",
     * queryParams: 查询条件，topUnit 由运行上下文强制写入，
     * sortField: 排序字段，默认 createTime，
     * sortOrder: "asc | desc"，默认 desc，
     * pageNo: 页码，默认 1，
     * pageSize: 每页数量，默认 20，
     * isReturnPageInfo: 是否返回分页信息，默认 false。
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 流程实例或流程节点列表
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode,
                               DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String queryType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "queryType", null);
        if (StringUtils.isBlank(queryType)) {
            return makeFieldBlankError("queryType", dataOptContext);
        }
        if (!"flow".equals(queryType) && !"node".equals(queryType)) {
            return makeParameterError("queryType", dataOptContext);
        }

        String topUnit = dataOptContext.getOptApiInfo() == null
            ? null : dataOptContext.fetchTopUnit();
        if (StringUtils.isBlank(topUnit)) {
            return makeFieldBlankError("topUnit", dataOptContext);
        }

        Map<String, Object> configuredParams =
            OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "queryParams");
        Map<String, Object> queryParams = configuredParams == null
            ? new HashMap<>() : new HashMap<>(configuredParams);
        queryParams.put("topUnit", topUnit);
        queryParams.remove(GeneralJsonObjectDao.SELF_ORDER_BY);
        queryParams.remove(GeneralJsonObjectDao.SELF_ORDER_BY2);

        String sortField = OptNodeParamUtil.getStringParam(
            bizOptNode, varTrans, "sortField", "createTime");
        Set<String> allowedSortFields = "flow".equals(queryType)
            ? FLOW_SORT_FIELDS : NODE_SORT_FIELDS;
        if (!allowedSortFields.contains(sortField)) {
            return makeParameterError("sortField", dataOptContext);
        }
        String sortOrder = OptNodeParamUtil.getStringParam(
            bizOptNode, varTrans, "sortOrder", "desc");
        if (!"asc".equalsIgnoreCase(sortOrder) && !"desc".equalsIgnoreCase(sortOrder)) {
            return makeParameterError("sortOrder", dataOptContext);
        }
        queryParams.put(GeneralJsonObjectDao.TABLE_SORT_FIELD, sortField);
        queryParams.put(GeneralJsonObjectDao.TABLE_SORT_ORDER, sortOrder);

        Number pageNo = OptNodeParamUtil.getNumberParam(bizOptNode, varTrans, "pageNo", 1);
        Number pageSize = OptNodeParamUtil.getNumberParam(bizOptNode, varTrans, "pageSize", 20);
        if (pageNo.intValue() < 1 || pageSize.intValue() < 1 || pageSize.intValue() > 1000) {
            return makeParameterError("pageNo/pageSize", dataOptContext);
        }
        PageDesc pageDesc = new PageDesc(pageNo.intValue(), pageSize.intValue());

        JSONArray result;
        if ("flow".equals(queryType)) {
            normalizeFlowTimeParams(queryParams);
            moveStateParam(queryParams, "instState");
            result = flowInstManager.listFlowInstance(queryParams, pageDesc);
        } else {
            moveStateParam(queryParams, "nodeState");
            result = flowInstManager.listFlowNodeInstances(queryParams, pageDesc);
        }
        if (result == null) {
            result = new JSONArray();
        }

        boolean isReturnPageInfo = OptNodeParamUtil.getBooleanParam(
            bizOptNode, varTrans, "isReturnPageInfo", false);
        if (isReturnPageInfo) {
            bizModel.putDataSet(bizOptNode.getId(),
                PageQueryResult.createJSONArrayResult(result, pageDesc));
        } else {
            bizModel.putDataSet(bizOptNode.getId(), result);
        }
        return BizOptUtil.createResponseSuccessData(result.size());
    }

    private void normalizeFlowTimeParams(Map<String, Object> queryParams) {
        Object beginTime = queryParams.remove("beginTime");
        if (beginTime != null) {
            queryParams.putIfAbsent("createTimeBeg", beginTime);
        }
        Object endTime = queryParams.remove("endTime");
        if (endTime != null) {
            queryParams.putIfAbsent("createTimeEnd", endTime);
        }
    }

    private void moveStateParam(Map<String, Object> queryParams, String targetKey) {
        Object state = queryParams.remove("state");
        if (state != null) {
            queryParams.putIfAbsent(targetKey, state);
        }
    }

    private ResponseData makeFieldBlankError(String fieldName, DataOptContext dataOptContext) {
        return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
            messageSource.getMessage("error.701.field_is_blank",
                new Object[]{fieldName}, dataOptContext.getLocale()));
    }

    private ResponseData makeParameterError(String fieldName, DataOptContext dataOptContext) {
        return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
            messageSource.getMessage("dde.614.parameter_not_correct",
                new Object[]{fieldName}, dataOptContext.getLocale()));
    }
}
