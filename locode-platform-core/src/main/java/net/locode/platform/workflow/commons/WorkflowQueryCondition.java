package net.locode.platform.workflow.commons;

import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import lombok.Data;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 工作流实例/节点查询条件。
 *
 * <p>Map 只在 DDE/HTTP 边界解析和 DAO 适配时出现，查询业务使用此类型表达。</p>
 */
@Data
public class WorkflowQueryCondition {

    private String topUnit;
    private String flowInstId;
    private List<String> flowInstIds;
    private String flowCode;
    private String flowOptId;
    private String flowOptName;
    private String flowOptTag;
    private String state;
    private String flowState;
    private String nodeState;
    /** 含归档数据开关（R-D2）：默认 false——终态归档实例从常规列表/统计/已办中排除 */
    private boolean includeArchived;
    private String applicationId;
    private String moduleId;
    private String nodeInstId;
    private String nodeId;
    private String nodeCode;
    private String nodeName;
    private List<String> nodeCodes;
    private List<String> nodeNames;
    private String nodeOptTag;
    private String stageCode;
    private String unitCode;
    private String userCode;
    private String roleType;
    private String roleCode;
    private String taskAssigned;
    private String timerStatus;
    private Date beginTime;
    private Date endTime;
    private Date createTimeBeg;
    private Date createTimeEnd;
    private String sortField;
    private String sortOrder;

    public static WorkflowQueryCondition fromMap(Map<String, Object> source) {
        WorkflowQueryCondition condition = new WorkflowQueryCondition();
        if (source == null || source.isEmpty()) {
            return condition;
        }
        condition.topUnit = string(source, "topUnit");
        condition.flowInstId = string(source, "flowInstId");
        condition.flowInstIds = strings(source.get("flowInstIds"));
        condition.flowCode = string(source, "flowCode");
        condition.flowOptId = string(source, "flowOptId");
        condition.flowOptName = string(source, "flowOptName");
        condition.flowOptTag = string(source, "flowOptTag");
        condition.state = string(source, "state");
        condition.flowState = string(source, "flowState");
        condition.nodeState = string(source, "nodeState");
        condition.applicationId = string(source, "applicationId");
        condition.moduleId = string(source, "moduleId");
        condition.nodeInstId = string(source, "nodeInstId");
        condition.nodeId = string(source, "nodeId");
        condition.nodeCode = string(source, "nodeCode");
        condition.nodeName = string(source, "nodeName");
        condition.nodeCodes = strings(first(source, "nodeCodes", "nodeCodes_in"));
        condition.nodeNames = strings(first(source, "nodeNames", "nodeNames_in", "nodeName_in"));
        condition.nodeOptTag = string(source, "nodeOptTag");
        condition.stageCode = string(source, "stageCode");
        condition.unitCode = string(source, "unitCode");
        condition.userCode = string(source, "userCode");
        condition.roleType = string(source, "roleType");
        condition.roleCode = string(source, "roleCode");
        condition.taskAssigned = string(source, "taskAssigned");
        condition.timerStatus = string(source, "timerStatus");
        condition.beginTime = date(source, "beginTime");
        condition.endTime = date(source, "endTime");
        condition.createTimeBeg = date(source, "createTimeBeg");
        condition.createTimeEnd = date(source, "createTimeEnd");
        if (condition.createTimeBeg == null) {
            condition.createTimeBeg = condition.beginTime;
        }
        if (condition.createTimeEnd == null) {
            condition.createTimeEnd = condition.endTime;
        }
        condition.sortField = string(source, GeneralJsonObjectDao.TABLE_SORT_FIELD);
        if (StringUtils.isBlank(condition.sortField)) {
            condition.sortField = string(source, "sortField");
        }
        condition.sortOrder = string(source, GeneralJsonObjectDao.TABLE_SORT_ORDER);
        if (StringUtils.isBlank(condition.sortOrder)) {
            condition.sortOrder = string(source, "sortOrder");
        }
        // 归档查档开关（R-D2 L3 修复）：HTTP/DDE 边界显式传 includeArchived=true 可查归档数据；
        // 默认（不传或 false）在 toFilterMap 中注入 excludeArchived 排除归档
        Object includeArchived = source == null ? null : source.get("includeArchived");
        if (includeArchived instanceof Boolean flag) {
            condition.includeArchived = flag;
        } else if (includeArchived != null && "true".equalsIgnoreCase(String.valueOf(includeArchived))) {
            condition.includeArchived = true;
        }
        return condition;
    }

    /**
     * 用可信租户覆盖查询条件中的归属字段，避免调用方通过请求参数注入 topUnit。
     *
     * @param topUnit       可信租户（不可为空，来自已授权的 Application / DataOptContext）
     * @param applicationId 可信应用（可为空）
     */
    public void applyTrustTenant(String topUnit, String applicationId) {
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.flow_query_topunit_required"));
        }
        this.topUnit = topUnit;
        if (StringUtils.isNotBlank(applicationId)) {
            this.applicationId = applicationId;
        }
    }

    public Map<String, Object> toFilterMap(WorkflowQueryType queryType) {
        if (queryType == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.flow_query_type_required"));
        }
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.flow_query_topunit_required"));
        }
        Map<String, Object> filter = new HashMap<>();
        put(filter, "topUnit", topUnit);
        put(filter, "flowInstId", flowInstId);
        put(filter, "flowInstIds", flowInstIds);
        put(filter, "flowCode", flowCode);
        put(filter, "flowOptId", flowOptId);
        put(filter, "flowOptName", flowOptName);
        put(filter, "flowOptTag", flowOptTag);
        put(filter, "applicationId", applicationId);
        put(filter, "moduleId", moduleId);
        put(filter, "nodeInstId", nodeInstId);
        put(filter, "nodeId", nodeId);
        put(filter, "nodeCode", nodeCode);
        put(filter, "nodeName", nodeName);
        put(filter, "nodeCodes", nodeCodes);
        put(filter, "nodeNames", nodeNames);
        put(filter, "nodeOptTag", nodeOptTag);
        put(filter, "stageCode", stageCode);
        put(filter, "unitCode", unitCode);
        put(filter, "userCode", userCode);
        put(filter, "roleType", roleType);
        put(filter, "roleCode", roleCode);
        put(filter, "taskAssigned", taskAssigned);
        put(filter, "timerStatus", timerStatus);
        put(filter, "beginTime", beginTime);
        put(filter, "endTime", endTime);
        put(filter, "createTimeBeg", createTimeBeg);
        put(filter, "createTimeEnd", createTimeEnd);
        if (queryType == WorkflowQueryType.FLOW) {
            put(filter, "instState", StringUtils.defaultIfBlank(state, flowState));
        } else {
            put(filter, "flowState", flowState);
            put(filter, "nodeState", StringUtils.defaultIfBlank(state, nodeState));
        }
        // R-D2 归档口径：默认排除已归档实例（excludeArchived 有值即命中各 SQL 的条件段）；
        // includeArchived=true 时不放该键，查询含归档数据（管理端查档）
        if (!includeArchived) {
            filter.put("excludeArchived", Boolean.TRUE);
        }
        put(filter, GeneralJsonObjectDao.TABLE_SORT_FIELD, sortField);
        put(filter, GeneralJsonObjectDao.TABLE_SORT_ORDER, sortOrder);
        return filter;
    }

    private static void put(Map<String, Object> target, String key, Object value) {
        if (value != null && (!(value instanceof String text) || StringUtils.isNotBlank(text))) {
            target.put(key, value);
        }
    }

    private static Object first(Map<String, Object> source, String... keys) {
        for (String key : keys) {
            if (source.containsKey(key)) {
                return source.get(key);
            }
        }
        return null;
    }

    private static String string(Map<String, Object> source, String key) {
        return StringBaseOpt.castObjectToString(source.get(key));
    }

    private static Date date(Map<String, Object> source, String key) {
        Object value = source.get(key);
        return value instanceof Date date ? date : com.centit.support.algorithm.DatetimeOpt.castObjectToDate(value);
    }

    private static List<String> strings(Object value) {
        if (value == null) {
            return null;
        }
        List<String> values = StringBaseOpt.objectToStringList(value);
        return values == null ? null : values.stream().filter(StringUtils::isNotBlank).toList();
    }
}
