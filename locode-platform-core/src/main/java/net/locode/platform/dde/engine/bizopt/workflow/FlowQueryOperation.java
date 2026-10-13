package net.locode.platform.dde.engine.bizopt.workflow;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.utils.PageDesc;

import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.workflow.commons.WorkflowDefinitionPolicy;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.service.FlowQueryService;

import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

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
    private FlowQueryService flowQueryService;

    @Autowired
    private MessageSource messageSource;

    @Autowired
    private FlowInfoDao flowInfoDao;

    @Autowired
    private ModuleInfoDao moduleInfoDao;

    /**
     * queryType: "flow | node | definition",
     * definition: queryParams.flowCode 必填，flowVersion=0/省略读取最新正式版本，moduleId 可选精确匹配。
     * includeDefinition=true 额外返回完整原生定义（definition.nodeList/transList/firstNodeId）。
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
        if (!"flow".equals(queryType) && !"node".equals(queryType) && !"definition".equals(queryType)) {
            return makeParameterError("queryType", dataOptContext);
        }

        String topUnit = dataOptContext.fetchTopUnit();
        if (StringUtils.isBlank(topUnit)) {
            return makeFieldBlankError("topUnit", dataOptContext);
        }
        String applicationId = dataOptContext.getOptApiInfo() == null
            ? null : dataOptContext.getOptApiInfo().getApplicationId();

        Map<String, Object> configuredParams =
            OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "queryParams");
        if ("definition".equals(queryType)) {
            return queryPublishedDefinition(bizModel, bizOptNode, dataOptContext, configuredParams, topUnit, applicationId);
        }
        // WorkflowQueryCondition 统一处理 state→instState/nodeState 映射和时间字段，取代 moveStateParam/normalizeFlowTimeParams
        WorkflowQueryCondition condition = WorkflowQueryCondition.fromMap(configuredParams);
        condition.applyTrustTenant(topUnit, applicationId);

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
        condition.setSortField(sortField);
        condition.setSortOrder(sortOrder);

        Number pageNo = OptNodeParamUtil.getNumberParam(bizOptNode, varTrans, "pageNo", 1);
        Number pageSize = OptNodeParamUtil.getNumberParam(bizOptNode, varTrans, "pageSize", 20);
        if (pageNo.intValue() < 1 || pageSize.intValue() < 1 || pageSize.intValue() > 1000) {
            return makeParameterError("pageNo/pageSize", dataOptContext);
        }
        PageDesc pageDesc = new PageDesc(pageNo.intValue(), pageSize.intValue());

        JSONArray result;
        if ("flow".equals(queryType)) {
            result = flowQueryService.listFlowInstance(condition, pageDesc);
        } else {
            result = flowQueryService.listFlowNodeInstances(condition, pageDesc);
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

    /** Published-definition query; caller parameters cannot override API/tenant ownership. */
    private ResponseData queryPublishedDefinition(BizModel model, OptNode node, DataOptContext context,
                                                  Map<String, Object> params, String topUnit, String applicationId) {
        String code = params == null ? null : StringBaseOpt.castObjectToString(params.get("flowCode"));
        if (StringUtils.isBlank(code)) return makeFieldBlankError("flowCode", context);
        Object rawVersion = params == null ? null : params.get("flowVersion");
        String versionText = rawVersion == null ? "0" : String.valueOf(rawVersion);
        if (!versionText.matches("0|[1-9][0-9]*")) return makeParameterError("flowVersion", context);
        int version;
        try { version = Integer.parseInt(versionText); }
        catch (NumberFormatException e) { return makeParameterError("flowVersion", context); }
        Object rawInclude = params == null ? null : params.get("includeDefinition");
        if (!isBooleanOption(rawInclude)) return makeParameterError("includeDefinition", context);
        boolean includeDefinition = Boolean.parseBoolean(String.valueOf(rawInclude));
        // Default summary queries do not load node configuration or runtime graph references.
        FlowInfo flow = version == 0 ? flowInfoDao.getLastVersionFlowByCode(code)
                : flowInfoDao.getFlowDefineById(code, version);
        WorkflowDefinitionPolicy.assertScope(flow, topUnit, applicationId);
        String apiModuleId = context.getOptApiInfo() == null ? null : context.getOptApiInfo().getModuleId();
        ModuleInfo commonModule = StringUtils.equals(flow.getModuleId(), apiModuleId)
                ? null : moduleInfoDao.getCommonModule(applicationId);
        WorkflowDefinitionPolicy.assertGatewayModule(flow, applicationId,
            apiModuleId,
            commonModule == null ? null : commonModule.getModuleId());
        WorkflowDefinitionPolicy.assertStartable(flow);
        String expectedModule = params == null ? null : StringBaseOpt.castObjectToString(params.get("moduleId"));
        if (StringUtils.isNotBlank(expectedModule) && !expectedModule.equals(flow.getModuleId())) {
            return makeParameterError("moduleId", context);
        }
        JSONObject result = JSONObject.of("flowCode", flow.getFlowCode(), "flowVersion", flow.getFlowVersion(),
            "flowName", flow.getFlowName(), "flowState", flow.getFlowState(), "deleted", flow.isDeleted(),
            "applicationId", flow.getApplicationId(), "topUnit", flow.getTopUnit(), "moduleId", flow.getModuleId(),
            "flowPublishTime", flow.getFlowPublishTime());
        if (includeDefinition) {
            FlowInfo definition = flowInfoDao.getFlowDefineWithReferencesById(code, flow.getFlowVersion());
            WorkflowDefinitionPolicy.assertScope(definition, topUnit, applicationId);
            WorkflowDefinitionPolicy.assertGatewayModule(definition, applicationId,
                apiModuleId, commonModule == null ? null : commonModule.getModuleId());
            WorkflowDefinitionPolicy.assertStartable(definition);
            if (!StringUtils.equals(flow.getFlowCode(), definition.getFlowCode())
                    || !flow.getFlowVersion().equals(definition.getFlowVersion())
                    || !StringUtils.equals(flow.getModuleId(), definition.getModuleId())) {
                return makeParameterError("includeDefinition", context);
            }
            // Native normalized entities, not UI flowJsonDesc (which can omit/default fields).
            // Detach the output into JSON so a later script cannot mutate the DAO entities.
            result.put("definition", JSON.parseObject(JSON.toJSONString(JSONObject.of(
                "flowCode", definition.getFlowCode(), "flowVersion", definition.getFlowVersion(),
                "applicationId", definition.getApplicationId(), "topUnit", definition.getTopUnit(),
                "moduleId", definition.getModuleId(), "firstNodeId", definition.getFirstNodeId(),
                "nodeList", definition.getNodeList(), "transList", definition.getTransList()))));
        }
        JSONArray records = new JSONArray();
        records.add(result);
        if (OptNodeParamUtil.getBooleanParam(node, new BizModelJSONTransform(model), "isReturnPageInfo", false)) {
            PageDesc page = new PageDesc(1, 1); page.setTotalRows(1);
            model.putDataSet(node.getId(), PageQueryResult.createJSONArrayResult(records, page));
        } else {
            model.putDataSet(node.getId(), records);
        }
        return BizOptUtil.createResponseSuccessData(1);
    }

    private static boolean isBooleanOption(Object value) {
        return value == null || value instanceof Boolean
            || "true".equalsIgnoreCase(String.valueOf(value))
            || "false".equalsIgnoreCase(String.valueOf(value));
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
