package net.locode.platform.dde.engine.bizopt.workflow;


import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.RoleRelegate;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.service.FlowQueryService;
import net.locode.platform.workflow.service.FlowTaskDelegationService;
import net.locode.platform.workflow.service.FlowTaskTransferService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.*;

@Service("taskManagerOperation")
public class TaskManagerOperation implements BizOperation {

    @Autowired
    private FlowTaskDelegationService flowTaskDelegationService;

    @Autowired
    private FlowTaskTransferService flowTaskTransferService;

    @Autowired
    private FlowQueryService flowQueryService;

    @Autowired
    private MessageSource messageSource;

    /**
     * 待办管理：任务委托（新建、修改、回收）、任务转移（按照不同纬度筛选转移）
     * taskType: "moveTask | createRelegate | listGrantee | listGrantor | deleteRelegate",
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
            case "listGrantee" -> handleListRelegate(bizModel, bizOptNode, varTrans, dataOptContext, true);
            case "listGrantor" -> handleListRelegate(bizModel, bizOptNode, varTrans, dataOptContext, false);
            case "deleteRelegate" -> handleDeleteRelegate(bizOptNode, varTrans, dataOptContext);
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
            if (StringUtils.isNotBlank(topUnit)) {
                flowFilters.put("topUnit", topUnit);
            }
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
            JSONArray flowInstList = flowQueryService.listFlowInstance(condition, PageDesc.createNotPaging());
            List<String> flowInstIds = new ArrayList<>();
            if (flowInstList != null) {
                for (int i = 0; i < flowInstList.size(); i++) {
                    String fInstId = flowInstList.getJSONObject(i).getString("flowInstId");
                    if (StringUtils.isNotBlank(fInstId)) {
                        flowInstIds.add(fInstId);
                    }
                }
            }
            if (flowInstIds.isEmpty()) {
                return BizOptUtil.createResponseSuccessData(0);
            }
            nodeFilters.put("flowInstIds_in", flowInstIds.toArray(String[]::new));
        }

        int movedCount = flowTaskTransferService.moveUserTaskTo(nodeFilters, fromUserCode, toUserCode, managerUser, "api");
        return BizOptUtil.createResponseSuccessData(movedCount);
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
        roleRelegate.setRelegateStatus("T");
        String topUnit = WorkflowDdeTenantGuard.requireTopUnit(dataOptContext);
        roleRelegate.setTopUnit(topUnit);
        roleRelegate.setApplicationId(dataOptContext.getOptApiInfo().getApplicationId());
        String moduleId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "moduleId", dataOptContext.getOptApiInfo().getModuleId());
        roleRelegate.setModuleId(moduleId);
        flowTaskDelegationService.saveRelegate(roleRelegate);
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
        JSONArray relegateList = flowTaskDelegationService.listRelegateListByUser(filterMap, new PageDesc(pageNo, pageSize));
        if (relegateList == null) {
            relegateList = new JSONArray();
        }
        bizModel.putDataSet(bizOptNode.getId(), relegateList);
        return BizOptUtil.createResponseSuccessData(relegateList == null ? 0 : relegateList.size());
    }

    private ResponseData handleDeleteRelegate(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                              DataOptContext dataOptContext) {
        String relegateId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "relegateId", null);
        if (StringUtils.isNotBlank(relegateId)) {
            RoleRelegate roleRelegate = flowTaskDelegationService.getRoleRelegateById(relegateId);
            if (roleRelegate == null) {
                return BizOptUtil.createResponseSuccessData(0);
            }
            String topUnit = WorkflowDdeTenantGuard.requireTopUnit(dataOptContext);
            if (!StringUtils.equals(topUnit, roleRelegate.getTopUnit())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "委托记录不属于当前租户");
            }
            flowTaskDelegationService.deleteRoleRelegate(topUnit, relegateId);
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
        List<RoleRelegate> relegateList = flowTaskDelegationService.listRoleRelegates(filterMap, PageDesc.createNotPaging());
        if (relegateList != null) {
            for (RoleRelegate roleRelegate : relegateList) {
                flowTaskDelegationService.deleteRoleRelegate(topUnit, roleRelegate.getRelegateId());
            }
        }
        return BizOptUtil.createResponseSuccessData(1);
    }
}
