package net.locode.platform.dde.engine.bizopt.workflow;

import com.alibaba.fastjson2.JSONArray;

import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowStatsCondition;
import net.locode.platform.workflow.service.FlowQueryService;

import org.apache.commons.lang3.StringUtils;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 流程实例和流程节点分组统计组件。
 */
@Service("flowStatsOperation")
public class FlowStatsOperation implements BizOperation {

    private static final Set<String> FLOW_GROUP_FIELDS = Set.of(
        "flowCode", "flowOptTag", "applicationId", "moduleId", "unitCode", "state",
        "createYear", "createMonth", "createDay");

    private static final Set<String> NODE_GROUP_FIELDS = Set.of(
        "flowCode", "flowOptTag", "applicationId", "moduleId", "unitCode", "state",
        "nodeCode", "nodeName", "createYear", "createMonth", "createDay");

    @Autowired
    private FlowQueryService flowQueryService;

    @Autowired
    private MessageSource messageSource;

    /**
     * statsType: "flow | node",
     * queryParams: 统计过滤条件，topUnit 由运行上下文强制写入，
     * groupBy: 业务、应用、部门、状态、节点或时间分组字段。
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 流程实例或流程节点统计结果
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode,
                               DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String statsType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "statsType", null);
        if (StringUtils.isBlank(statsType)) {
            return makeFieldBlankError("statsType", dataOptContext);
        }
        if (!"flow".equals(statsType) && !"node".equals(statsType)) {
            return makeParameterError("statsType", dataOptContext);
        }

        String topUnit = dataOptContext.getOptApiInfo() == null
            ? null : dataOptContext.fetchTopUnit();
        if (StringUtils.isBlank(topUnit)) {
            return makeFieldBlankError("topUnit", dataOptContext);
        }

        List<String> configuredGroupBy =
            OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "groupBy");
        List<String> groupBy = configuredGroupBy == null
            ? new ArrayList<>() : new ArrayList<>(new LinkedHashSet<>(configuredGroupBy));
        Set<String> allowedGroupFields = "flow".equals(statsType)
            ? FLOW_GROUP_FIELDS : NODE_GROUP_FIELDS;
        for (String field : groupBy) {
            if (!allowedGroupFields.contains(field)) {
                return makeParameterError("groupBy", dataOptContext);
            }
        }

        Map<String, Object> configuredParams =
            OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "queryParams");
        String applicationId = dataOptContext.getOptApiInfo() == null
            ? null : dataOptContext.getOptApiInfo().getApplicationId();
        // WorkflowStatsCondition 统一处理 state 映射、分组白名单和租户派生
        WorkflowStatsCondition condition = new WorkflowStatsCondition();
        condition.setQuery(WorkflowQueryCondition.fromMap(configuredParams));
        condition.setGroupBy(groupBy);
        condition.applyTrustTenant(topUnit, applicationId);

        JSONArray result = "flow".equals(statsType)
            ? flowQueryService.statFlowInstances(condition)
            : flowQueryService.statFlowNodeInstances(condition);
        if (result == null) {
            result = new JSONArray();
        }
        bizModel.putDataSet(bizOptNode.getId(), result);
        return BizOptUtil.createResponseSuccessData(result.size());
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
