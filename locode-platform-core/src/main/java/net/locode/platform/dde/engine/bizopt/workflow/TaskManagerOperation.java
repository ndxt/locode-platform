package net.locode.platform.dde.engine.bizopt.workflow;


import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.po.RoleRelegate;
import net.locode.platform.workflow.service.FlowQueryService;
import net.locode.platform.workflow.service.FlowNodeMaintenanceService;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.FlowTaskTransferService;
import net.locode.platform.workflow.service.RoleRelegateService;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.*;

@Service("taskManagerOperation")
public class TaskManagerOperation implements BizOperation {

    /**
     * 任务迁移按流程实例 ID 分批执行的单批大小：既限制 IN 子句长度，也避免一次性加载全量流程实例。
     */
    private static final int MOVE_TASK_BATCH_SIZE = 500;

    @Autowired
    private RoleRelegateService roleRelegateService;

    @Autowired
    private FlowTaskTransferService flowTaskTransferService;

    @Autowired
    private FlowQueryService flowQueryService;

    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;

    @Autowired
    private FlowNodeMaintenanceService flowNodeMaintenanceService;

    @Autowired
    private MessageSource messageSource;

    /**
     * 待办管理：任务委托（新建、修改、状态启停、回收、按模块批量）、任务转移（按照不同纬度筛选转移）
     * taskType: "moveTask | createRelegate | updateRelegate | changeRelegateValid | batchRelegateByModule
     *            | listGrantee | listGrantor | listRelegates | deleteRelegate | urge",
     *
     * urge（A5-2 催办）:
     * nodeInstId: "待办节点实例 ID（必填）",
     * urgeUserCode: "催办人代码（可选，默认当前用户；系统编排场景可显式指定）",
     *
     * moveTask:
     * fromUserCode: "原任务处理人代码（必填）",
     * toUserCode: "新任务处理人代码（必填）",
     * isAllApp: "是否包含所有应用，默认false",
     * unitCode: "机构代码过滤（可选）",
     * flowCode: "流程代码过滤（可选）",
     * flowOptId: "流程业务主键过滤（可选）",
     * flowOptTag: "流程业务标签过滤（可选）",
     * applicationId: "应用ID过滤（可选，isAllApp=false时默认当前应用）",
     *
     * createRelegate:
     * grantor: "委托人代码（必填）",
     * grantee: "受委托人代码（必填）",
     * expireTime: "委托过期时间（可选）",
     * unitCode: "机构代码（可选）",
     * roleType: "角色类型（可选）",
     * roleCode: "角色代码（可选）",
     * moduleId: "业务模块ID（可选）",
     * relegateStatus: "委托状态（可选，T 生效 / F 失效，默认 T）",
     * grantDesc: "委托描述（可选）",
     *
     * listGrantee/listGrantor:
     * grantee: "委托人代码（listGrantee必填）",
     * grantor: "受委托人代码（listGrantor必填）",
     * queryParams: {
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  "key": "pageNo",
     *        "value": 1
     *      },
     *     {  "key": "pageSize",
     *        "value": 20
     *      }
     *    ]
     * },
     *
     * updateRelegate:
     * relegateId: "委托ID（必填）",
     * 其余字段同 createRelegate（可选，仅覆盖提供的字段）,
     *
     * changeRelegateValid:
     * relegateId: "委托ID（必填）",
     * relegateStatus: "目标状态（必填，T 生效 / F 失效）",
     *
     * batchRelegateByModule:
     * grantor/grantee 必填，其余同 createRelegate,
     * relateType: "关联类型 all=应用全部模块 / module=指定模块（默认module）",
     * moduleIds: "模块ID列表（relateType=module 时必填）",
     *
     * listRelegates:
     * 委托管理列表查询（租户内全量，可经 queryParams 过滤）,
     *
     * deleteRelegate:
     * relegateId: "委托ID（优先）",
     * grantor: "委托人代码（可选）",
     * grantee: "受委托人代码（可选）",
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 待办列表
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String taskType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "taskType", null);
        if (StringUtils.isBlank(taskType)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"taskType"}, dataOptContext.getLocale()));
        }
        return switch (taskType) {
            case "moveTask" -> handleMoveTask(bizOptNode, varTrans, dataOptContext);
            case "createRelegate" -> handleCreateRelegate(bizOptNode, varTrans, dataOptContext);
            case "updateRelegate" -> handleUpdateRelegate(bizOptNode, varTrans, dataOptContext);
            case "changeRelegateValid" -> handleChangeRelegateValid(bizOptNode, varTrans, dataOptContext);
            case "batchRelegateByModule" -> handleBatchRelegateByModule(bizOptNode, varTrans, dataOptContext);
            case "listGrantee" -> handleListRelegate(bizModel, bizOptNode, varTrans, dataOptContext, true);
            case "listGrantor" -> handleListRelegate(bizModel, bizOptNode, varTrans, dataOptContext, false);
            case "listRelegates" -> handleListAllRelegates(bizModel, bizOptNode, varTrans, dataOptContext);
            case "deleteRelegate" -> handleDeleteRelegate(bizOptNode, varTrans, dataOptContext);
            case "urge" -> handleUrge(bizOptNode, varTrans, dataOptContext);
            default -> ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct",
                    new Object[]{"taskType"}, dataOptContext.getLocale()));
        };
    }

    private ResponseData handleMoveTask(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                        DataOptContext dataOptContext) {
        String fromUserCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fromUserCode", null);
        String toUserCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "toUserCode", null);
        if (StringUtils.isBlank(fromUserCode) || StringUtils.isBlank(toUserCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"fromUserCode | toUserCode"}, dataOptContext.getLocale()));
        }

        UserInfo managerUser = dataOptContext.getCurrentUser();
        if (managerUser == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"currentUser"}, dataOptContext.getLocale()));
        }

        boolean isAllApp = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isAllApp", false);
        String unitCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "unitCode", null);
        String flowCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "flowCode", null);
        String flowOptId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "flowOptId", null);
        String flowOptTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "flowOptTag", null);
        String flowInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "flowInstId", null);
        String applicationId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "applicationId",
            dataOptContext.getOptApiInfo() == null ? null : dataOptContext.getOptApiInfo().getApplicationId());
        String topUnit = WorkflowDdeTenantGuard.requireTopUnit(dataOptContext);

        Map<String, Object> nodeFilters = new HashMap<>();
        nodeFilters.put("topUnit", topUnit);
        if (StringUtils.isNotBlank(unitCode)) {
            nodeFilters.put("unitCode", unitCode);
        }
        if (StringUtils.isNotBlank(flowInstId)) {
            nodeFilters.put("flowInstId", flowInstId);
        }

        boolean needFlowFilter = StringUtils.isNotBlank(flowCode) || StringUtils.isNotBlank(flowOptId)
            || StringUtils.isNotBlank(flowOptTag) || (!isAllApp && StringUtils.isNotBlank(applicationId));
        if (needFlowFilter) {
            Map<String, Object> flowFilters = new HashMap<>();
            // topUnit 来自 requireTopUnit，必非空
            flowFilters.put("topUnit", topUnit);
            if (!isAllApp && StringUtils.isNotBlank(applicationId)) {
                flowFilters.put("applicationId", applicationId);
            }
            if (StringUtils.isNotBlank(flowCode)) {
                flowFilters.put("flowCode", flowCode);
            }
            if (StringUtils.isNotBlank(flowOptId)) {
                flowFilters.put("flowOptId", flowOptId);
            }
            if (StringUtils.isNotBlank(flowOptTag)) {
                flowFilters.put("flowOptTag", flowOptTag);
            }
            WorkflowQueryCondition condition = WorkflowQueryCondition.fromMap(flowFilters);
            condition.applyTrustTenant(topUnit, isAllApp ? null : applicationId);
            // 分页迭代收集流程实例 ID，避免一次性加载全量实例列表（大租户内存风险）
            List<String> flowInstIds = listFlowInstIds(condition);
            if (flowInstIds.isEmpty()) {
                return BizOptUtil.createResponseSuccessData(0);
            }
            // 按批迁移：限制 IN 子句长度；迁移操作幂等（按 fromUserCode 过滤），
            // 中途失败时已提交批次保留，重跑只会继续迁移剩余任务
            return BizOptUtil.createResponseSuccessData(
                transferInBatches(nodeFilters, flowInstIds, fromUserCode, toUserCode, managerUser));
        }

        int movedCount = flowTaskTransferService.moveUserTaskTo(nodeFilters, fromUserCode, toUserCode, managerUser, "api");
        return BizOptUtil.createResponseSuccessData(movedCount);
    }

    /**
     * 分页迭代查询流程实例，仅收集 flowInstId，避免一次加载完整实例 JSON 列表。
     */
    private List<String> listFlowInstIds(WorkflowQueryCondition condition) {
        List<String> flowInstIds = new ArrayList<>();
        PageDesc pageDesc = new PageDesc(1, MOVE_TASK_BATCH_SIZE);
        while (true) {
            JSONArray pageList = flowQueryService.listFlowInstance(condition, pageDesc);
            if (pageList == null || pageList.isEmpty()) {
                break;
            }
            for (int i = 0; i < pageList.size(); i++) {
                String fInstId = pageList.getJSONObject(i).getString("flowInstId");
                if (StringUtils.isNotBlank(fInstId)) {
                    flowInstIds.add(fInstId);
                }
            }
            if (pageList.size() < MOVE_TASK_BATCH_SIZE) {
                break;
            }
            pageDesc.setPageNo(pageDesc.getPageNo() + 1);
        }
        return flowInstIds;
    }

    /**
     * 按流程实例 ID 分批执行任务迁移并累计实际迁移数。
     */
    private int transferInBatches(Map<String, Object> nodeFilters, List<String> flowInstIds,
                                  String fromUserCode, String toUserCode, UserInfo managerUser) {
        int movedCount = 0;
        for (int i = 0; i < flowInstIds.size(); i += MOVE_TASK_BATCH_SIZE) {
            List<String> batch = flowInstIds.subList(i, Math.min(i + MOVE_TASK_BATCH_SIZE, flowInstIds.size()));
            Map<String, Object> batchFilters = new HashMap<>(nodeFilters);
            batchFilters.put("flowInstIds_in", batch.toArray(String[]::new));
            movedCount += flowTaskTransferService.moveUserTaskTo(
                batchFilters, fromUserCode, toUserCode, managerUser, "api");
        }
        return movedCount;
    }

    private ResponseData handleCreateRelegate(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                              DataOptContext dataOptContext) {
        String grantor = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantor", null);
        String grantee = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantee", null);
        if (StringUtils.isBlank(grantor) || StringUtils.isBlank(grantee)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"grantor | grantee"}, dataOptContext.getLocale()));
        }

        RoleRelegate roleRelegate = new RoleRelegate();
        roleRelegate.setGrantor(grantor);
        roleRelegate.setGrantee(grantee);
        Date expireTime = DatetimeOpt.castObjectToDate(OptNodeParamUtil.getParam(bizOptNode, varTrans, "expireTime"));
        if (expireTime != null) {
            roleRelegate.setExpireTime(expireTime);
        }
        roleRelegate.setUnitCode(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "unitCode", null));
        roleRelegate.setRoleType(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "roleType", null));
        roleRelegate.setRoleCode(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "roleCode", null));
        roleRelegate.setGrantDesc(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantDesc", null));
        // 委托状态可配置：T 生效 / F 失效，缺省 T
        String relegateStatus = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "relegateStatus", "T");
        if (!"T".equals(relegateStatus) && !"F".equals(relegateStatus)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct",
                    new Object[]{"relegateStatus"}, dataOptContext.getLocale()));
        }
        roleRelegate.setRelegateStatus(relegateStatus);
        String topUnit = WorkflowDdeTenantGuard.requireTopUnit(dataOptContext);
        roleRelegate.setTopUnit(topUnit);
        IOptApiInfo optApiInfo = dataOptContext.getOptApiInfo();
        roleRelegate.setApplicationId(optApiInfo == null ? null : optApiInfo.getApplicationId());
        String moduleId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "moduleId",
            optApiInfo == null ? null : optApiInfo.getModuleId());
        roleRelegate.setModuleId(moduleId);
        roleRelegateService.saveRelegate(roleRelegate);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleListRelegate(BizModel bizModel, OptNode bizOptNode,
                                            BizModelJSONTransform varTrans, DataOptContext dataOptContext,
                                            boolean isGrantee) {
        Map<String, Object> filterMap = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "queryParams");
        if (filterMap == null) {
            filterMap = new HashMap<>();
        }
        String topUnit = WorkflowDdeTenantGuard.requireTopUnit(dataOptContext);
        filterMap.put("topUnit", topUnit);
        if (isGrantee) {
            String grantee = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantee", null);
            if (StringUtils.isBlank(grantee)) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank",
                        new Object[]{"grantee"}, dataOptContext.getLocale()));
            }
            filterMap.put("grantee", grantee);
        } else {
            String grantor = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantor", null);
            if (StringUtils.isBlank(grantor)) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank",
                        new Object[]{"grantor"}, dataOptContext.getLocale()));
            }
            filterMap.put("grantor", grantor);
        }

        int pageNo = NumberBaseOpt.castObjectToInteger(filterMap.get("pageNo"), 1);
        int pageSize = NumberBaseOpt.castObjectToInteger(filterMap.get("pageSize"), 20);
        if (pageNo < 1 || pageSize < 1 || pageSize > 1000) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct",
                    new Object[]{"pageNo/pageSize"}, dataOptContext.getLocale()));
        }
        JSONArray relegateList = roleRelegateService.listRelegateListByUser(filterMap, new PageDesc(pageNo, pageSize));
        if (relegateList == null) {
            relegateList = new JSONArray();
        }
        bizModel.putDataSet(bizOptNode.getId(), relegateList);
        return BizOptUtil.createResponseSuccessData(relegateList.size());
    }

    private RoleRelegate requireRelegateInTenant(DataOptContext dataOptContext, String relegateId) {
        RoleRelegate existing = roleRelegateService.getRoleRelegateById(relegateId);
        if (existing == null) {
            return null;
        }
        String topUnit = WorkflowDdeTenantGuard.requireTopUnit(dataOptContext);
        if (!Strings.CS.equals(topUnit, existing.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                messageSource.getMessage("workflow.403.relegate_not_belong_to_tenant",
                    null, dataOptContext.getLocale()));
        }
        return existing;
    }

    private ResponseData handleUpdateRelegate(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                              DataOptContext dataOptContext) {
        String relegateId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "relegateId", null);
        if (StringUtils.isBlank(relegateId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"relegateId"}, dataOptContext.getLocale()));
        }
        RoleRelegate existing = requireRelegateInTenant(dataOptContext, relegateId);
        if (existing == null) {
            return BizOptUtil.createResponseSuccessData(0);
        }
        // 仅覆盖提供的字段（null 不覆盖），保持未提供字段的原值
        String grantee = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantee", null);
        if (StringUtils.isNotBlank(grantee)) {
            existing.setGrantee(grantee);
        }
        Date expireTime = DatetimeOpt.castObjectToDate(OptNodeParamUtil.getParam(bizOptNode, varTrans, "expireTime"));
        if (expireTime != null) {
            existing.setExpireTime(expireTime);
        }
        String unitCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "unitCode", null);
        if (StringUtils.isNotBlank(unitCode)) {
            existing.setUnitCode(unitCode);
        }
        String roleType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "roleType", null);
        if (StringUtils.isNotBlank(roleType)) {
            existing.setRoleType(roleType);
        }
        String roleCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "roleCode", null);
        if (StringUtils.isNotBlank(roleCode)) {
            existing.setRoleCode(roleCode);
        }
        String grantDesc = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantDesc", null);
        if (StringUtils.isNotBlank(grantDesc)) {
            existing.setGrantDesc(grantDesc);
        }
        String relegateStatus = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "relegateStatus", null);
        if (StringUtils.isNotBlank(relegateStatus)) {
            existing.setRelegateStatus(relegateStatus);
        }
        roleRelegateService.updateRelegate(existing);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleChangeRelegateValid(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                                   DataOptContext dataOptContext) {
        String relegateId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "relegateId", null);
        String relegateStatus = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "relegateStatus", null);
        if (StringUtils.isBlank(relegateId) || StringUtils.isBlank(relegateStatus)
                || (!"T".equals(relegateStatus) && !"F".equals(relegateStatus))) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct",
                    new Object[]{"relegateId | relegateStatus"}, dataOptContext.getLocale()));
        }
        RoleRelegate existing = requireRelegateInTenant(dataOptContext, relegateId);
        if (existing == null) {
            return BizOptUtil.createResponseSuccessData(0);
        }
        RoleRelegate change = new RoleRelegate();
        change.setRelegateId(relegateId);
        change.setRelegateStatus(relegateStatus);
        change.setTopUnit(existing.getTopUnit());
        roleRelegateService.changeRelegateValid(change);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleBatchRelegateByModule(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                                     DataOptContext dataOptContext) {
        String grantor = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantor", null);
        String grantee = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantee", null);
        if (StringUtils.isBlank(grantor) || StringUtils.isBlank(grantee)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"grantor | grantee"}, dataOptContext.getLocale()));
        }
        String relateType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "relateType", "module");
        List<String> moduleIds = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "moduleIds");
        if (!"all".equals(relateType) && (moduleIds == null || moduleIds.isEmpty())) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"moduleIds"}, dataOptContext.getLocale()));
        }

        RoleRelegate roleRelegate = new RoleRelegate();
        roleRelegate.setGrantor(grantor);
        roleRelegate.setGrantee(grantee);
        Date expireTime = DatetimeOpt.castObjectToDate(OptNodeParamUtil.getParam(bizOptNode, varTrans, "expireTime"));
        if (expireTime != null) {
            roleRelegate.setExpireTime(expireTime);
        }
        roleRelegate.setUnitCode(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "unitCode", null));
        roleRelegate.setRoleType(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "roleType", null));
        roleRelegate.setRoleCode(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "roleCode", null));
        roleRelegate.setGrantDesc(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantDesc", null));
        String relegateStatus = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "relegateStatus", "T");
        if (!"T".equals(relegateStatus) && !"F".equals(relegateStatus)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct",
                    new Object[]{"relegateStatus"}, dataOptContext.getLocale()));
        }
        roleRelegate.setRelegateStatus(relegateStatus);
        roleRelegate.setTopUnit(WorkflowDdeTenantGuard.requireTopUnit(dataOptContext));
        IOptApiInfo optApiInfo = dataOptContext.getOptApiInfo();
        roleRelegate.setApplicationId(optApiInfo == null ? null : optApiInfo.getApplicationId());

        roleRelegateService.batchRelegateByModule(roleRelegate, relateType,
            moduleIds == null ? List.of() : moduleIds);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleListAllRelegates(BizModel bizModel, OptNode bizOptNode,
                                                BizModelJSONTransform varTrans, DataOptContext dataOptContext) {
        Map<String, Object> filterMap = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "queryParams");
        if (filterMap == null) {
            filterMap = new HashMap<>();
        }
        String topUnit = WorkflowDdeTenantGuard.requireTopUnit(dataOptContext);
        filterMap.put("topUnit", topUnit);
        int pageNo = NumberBaseOpt.castObjectToInteger(filterMap.get("pageNo"), 1);
        int pageSize = NumberBaseOpt.castObjectToInteger(filterMap.get("pageSize"), 20);
        if (pageNo < 1 || pageSize < 1 || pageSize > 1000) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("dde.614.parameter_not_correct",
                    new Object[]{"pageNo/pageSize"}, dataOptContext.getLocale()));
        }
        List<RoleRelegate> relegates = roleRelegateService.listRoleRelegates(filterMap, new PageDesc(pageNo, pageSize));
        JSONArray relegateArray = relegates == null ? new JSONArray() : new JSONArray(relegates);
        bizModel.putDataSet(bizOptNode.getId(), relegateArray);
        return BizOptUtil.createResponseSuccessData(relegateArray.size());
    }

    private ResponseData handleDeleteRelegate(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                              DataOptContext dataOptContext) {
        String relegateId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "relegateId", null);
        if (StringUtils.isNotBlank(relegateId)) {
            RoleRelegate roleRelegate = roleRelegateService.getRoleRelegateById(relegateId);
            if (roleRelegate == null) {
                return BizOptUtil.createResponseSuccessData(0);
            }
            String topUnit = WorkflowDdeTenantGuard.requireTopUnit(dataOptContext);
            if (!Strings.CS.equals(topUnit, roleRelegate.getTopUnit())) {
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("workflow.403.relegate_not_belong_to_tenant",
                        null, dataOptContext.getLocale()));
            }
            roleRelegateService.deleteRoleRelegate(topUnit, relegateId);
            return BizOptUtil.createResponseSuccessData(1);
        }

        String grantor = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantor", null);
        String grantee = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "grantee", null);
        if (StringUtils.isBlank(grantor) || StringUtils.isBlank(grantee)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"relegateId | grantor | grantee"}, dataOptContext.getLocale()));
        }

        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("grantor", grantor);
        filterMap.put("grantee", grantee);
        String topUnit = WorkflowDdeTenantGuard.requireTopUnit(dataOptContext);
        filterMap.put("topUnit", topUnit);
        List<RoleRelegate> relegateList = roleRelegateService.listRoleRelegates(filterMap, PageDesc.createNotPaging());
        int deletedCount = 0;
        if (relegateList != null) {
            for (RoleRelegate roleRelegate : relegateList) {
                roleRelegateService.deleteRoleRelegate(topUnit, roleRelegate.getRelegateId());
                deletedCount++;
            }
        }
        return BizOptUtil.createResponseSuccessData(deletedCount);
    }

    /**
     * 催办节点待办（A5-2，workflow-approve-mode-plan §4.7）：对指定活动待办发
     * NotificationCenter 提醒并记操作日志；审批节点 approve.urge.dailyLimit
     * 配置时按日限次（超限抛 666 ObjectException，由引擎按普通业务异常处理）。
     */
    private ResponseData handleUrge(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                    DataOptContext dataOptContext) {
        String nodeInstId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "nodeInstId", null);
        if (StringUtils.isBlank(nodeInstId)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank",
                    new Object[]{"nodeInstId"}, dataOptContext.getLocale()));
        }
        var nodeContext = WorkflowDdeTenantGuard.prepareNodeOperation(
            dataOptContext, flowRuntimeQueryService, nodeInstId, true);
        if (nodeContext.error() != null) {
            return nodeContext.error();
        }
        // 催办人：缺省当前用户，系统编排场景可显式指定
        String urgeUserCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "urgeUserCode", null);
        UserInfo urgeUser = new UserInfo();
        urgeUser.setUserCode(StringUtils.defaultIfBlank(urgeUserCode,
            nodeContext.currentUser().getUserCode()));
        flowNodeMaintenanceService.urgeNodeTask(nodeInstId, urgeUser);
        return BizOptUtil.createResponseSuccessData(1);
    }
}
