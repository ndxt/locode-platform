package net.locode.platform.workflow.commons;

import com.centit.support.common.ObjectException;
import lombok.Data;
import net.locode.platform.framework.common.I18nSupport;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;

/** 流程实例/节点统计条件及分组维度。 */
@Data
public class WorkflowStatsCondition {

    private WorkflowQueryCondition query = new WorkflowQueryCondition();
    private List<String> groupBy = new ArrayList<>();

    /**
     * 用可信租户覆盖统计条件中的归属字段。
     *
     * @param topUnit       可信租户（不可为空，来自已授权的 Application / DataOptContext）
     * @param applicationId 可信应用（可为空）
     */
    public void applyTrustTenant(String topUnit, String applicationId) {
        query.applyTrustTenant(topUnit, applicationId);
    }

    public List<String> normalizedGroupBy(WorkflowQueryType queryType) {
        if (queryType == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.stats_type_required"));
        }
        LinkedHashSet<String> values = new LinkedHashSet<>(groupBy == null ? List.of() : groupBy);
        List<String> allowed = queryType == WorkflowQueryType.FLOW
            ? List.of("flowCode", "flowOptId", "flowOptTag", "applicationId", "moduleId", "unitCode",
                "state", "createYear", "createMonth", "createDay")
            : List.of("flowCode", "flowOptId", "flowOptTag", "applicationId", "moduleId", "unitCode",
                "state", "nodeCode", "nodeName", "createYear", "createMonth", "createDay");
        if (!allowed.containsAll(values)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.stats_group_by_invalid"));
        }
        return new ArrayList<>(values);
    }
}
