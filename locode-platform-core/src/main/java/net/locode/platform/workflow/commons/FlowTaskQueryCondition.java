package net.locode.platform.workflow.commons;

import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * 流程任务查询条件：用户待办/已办/单位待办/节点操作人等任务列表查询的类型化入口。
 *
 * <p>定位与 {@link WorkflowQueryCondition} 不同：实例/节点查询需要把 {@code state} 映射为
 * {@code instState}/{@code nodeState}，因此采用全字段类型化；任务查询的过滤参数键名与
 * {@code UserTaskListDao} SQL 命名参数一一对应、无需重映射，故本类采用
 * <b>强类型 topUnit + 白名单参数净化</b> 的混合形态：</p>
 * <ul>
 *   <li>{@code topUnit} 强类型、必填，由 {@link #applyTrustTenant} 以可信来源强制覆盖，
 *       避免调用方通过请求参数注入租户；</li>
 *   <li>其余过滤参数按 {@link #ALLOWED_PARAM_KEYS} 白名单解析，未知键一律丢弃，
 *       防止任意 Map 键污染 DAO 查询；</li>
 *   <li>{@link #toFilterMap()} 仅在 {@code topUnit} 校验通过后返回，Service 内部专用。</li>
 * </ul>
 *
 * <p>排序字段的安全性由 {@code UserTaskListDao.buildSortSql} 的 ORM 字段名校验保证，
 * 本类只负责承载排序参数、不重复校验。</p>
 */
public class FlowTaskQueryCondition {

    /**
     * 任务查询允许的过滤参数键白名单（与 {@code UserTaskListDao} 各 SQL 的命名参数对应）。
     * 未列入的请求参数一律被丢弃。{@code topUnit} 亦在其中，但仅作为解析入口，
     * 真正生效的值由 {@link #applyTrustTenant} 强制写入。
     */
    private static final Set<String> ALLOWED_PARAM_KEYS = Set.of(
        // 归属
        "topUnit", "applicationId", "appIds", "appIds_in", "moduleId", "modelId", "optCode",
        // 用户/机构
        "userCode", "creatorCode", "grantor", "unitCode",
        // 流程
        "flowInstId", "flowInstIds_in", "flowCode", "flowOptName", "flowOptTag", "flowName",
        // 节点
        "nodeInstId", "nodeCode", "nodeCodes", "nodeCode_in", "nodeCodeStart",
        "notNodeCode", "notNodeCode_in", "nodeName", "nodeName_in", "stageCode", "stageArr_in",
        // 时间
        "beginTime", "endTime",
        // 归档口径（R-D2）：excludeArchived 由 service 默认注入（默认排除归档），
        // includeArchived 为管理端查档开关（HTTP/DDE 显式传参）
        "excludeArchived", "includeArchived",
        // 排序
        GeneralJsonObjectDao.TABLE_SORT_FIELD, GeneralJsonObjectDao.TABLE_SORT_ORDER,
        GeneralJsonObjectDao.SELF_ORDER_BY, "orderBy"
    );

    private final Map<String, Object> filters = new LinkedHashMap<>();

    private FlowTaskQueryCondition() {
    }

    /**
     * 从 HTTP/DDE 边界的请求 Map 解析条件，仅保留白名单内的键。
     *
     * @param source 请求参数 Map（可为空）
     * @return 解析后的条件对象（topUnit 尚未校验）
     */
    public static FlowTaskQueryCondition fromMap(Map<String, Object> source) {
        FlowTaskQueryCondition condition = new FlowTaskQueryCondition();
        if (source != null) {
            source.forEach((key, value) -> {
                if (value != null && ALLOWED_PARAM_KEYS.contains(key)) {
                    condition.filters.put(key, value);
                }
            });
        }
        return condition;
    }

    /**
     * 用可信租户覆盖条件中的归属字段，避免调用方通过请求参数注入 topUnit。
     *
     * @param topUnit       可信租户（不可为空，来自已授权的 Application / DataOptContext）
     * @param applicationId 可信应用（可为空，非空时一并覆盖）
     */
    public void applyTrustTenant(String topUnit, String applicationId) {
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.task_query_topunit_required"));
        }
        this.filters.put("topUnit", topUnit);
        if (StringUtils.isNotBlank(applicationId)) {
            this.filters.put("applicationId", applicationId);
        }
    }

    /**
     * 校验并返回可信租户；缺失或空白时抛 {@link ObjectException}。
     *
     * @return 可信租户
     */
    public String requireTopUnit() {
        String topUnit = StringBaseOpt.castObjectToString(filters.get("topUnit"));
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.task_query_topunit_required"));
        }
        return topUnit;
    }

    /** @return 可信租户（未设置时为 null，调用前应先 {@link #requireTopUnit()} 校验） */
    public String getTopUnit() {
        return StringBaseOpt.castObjectToString(filters.get("topUnit"));
    }

    /** @return 用户编码过滤值（动态/全部任务展开用户机构时使用，可为空） */
    public String getUserCode() {
        return StringBaseOpt.castObjectToString(filters.get("userCode"));
    }

    /**
     * 产出供 {@code UserTaskListDao} 使用的过滤 Map：仅含白名单键，且 topUnit 已校验。
     * 返回新 Map，调用方可安全追加动态任务参数（如 userUnitCode{i}）。
     *
     * @return 已校验租户的过滤 Map
     */
    public Map<String, Object> toFilterMap() {
        requireTopUnit();
        return new LinkedHashMap<>(filters);
    }
}
