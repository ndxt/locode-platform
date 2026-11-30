package net.locode.platform.dde.utils;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.QueryAndNamedParams;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataPowerFilter;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.dde.service.DataScopePowerManager.ApiScope;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;

import java.lang.reflect.Array;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 数据范围权限过滤条件注入工具。
 *
 * <p>统一封装"取当前用户在当前 API 上的数据范围 → 构造过滤器 → 翻译/校验"的通用逻辑，
 * 供数据类算子（元数据查询/更新、参数驱动 SQL 查询/运行/写入）复用，避免每个算子重复编写
 * 取用户、查绑定、构造 {@link DataPowerFilter} 的样板代码。</p>
 *
 * <p>三类用法：</p>
 * <ul>
 *   <li>{@link #translateSqlWithDataScope} —— 参数驱动 SQL 的锚点模式：
 *       把数据范围过滤条件注入 SQL 中的 {@code {table alias}} 锚点位置。
 *       用于 QuerySqlOperation、RunSqlOperation。</li>
 *   <li>{@link #translateTableFilterWithDataScope} —— 元数据查询的 extFilter 模式：
 *       把数据范围编译为独立的 where 片段，由调用方追加到查询。
 *       用于 MetadataQueryOperation.list。</li>
 *   <li>{@link #checkObjectInDataScope} —— 对象级校验：
 *       判断单条数据是否在当前用户的数据范围内，用于单对象查询（get）和写入前的行级白名单校验。</li>
 * </ul>
 *
 * <p>显式全量满足 SQL 的 required 锚点；无配置或无主体时仍由普通翻译将 required 锚点查空。
 * 元数据查询与对象校验仅在解析出过滤条件时注入范围。
 * 主体角色优先取 {@link DataOptContext#getDataScopeRoleCodes()}（API Client/匿名等
 * 显式角色），否则取当前登录用户的角色。</p>
 *
 * @see DataPowerFilter
 * @see DataScopePowerManager
 */
public final class DataScopePowerUtil {

    private DataScopePowerUtil() {
    }

    /**
     * 解析当前主体在当前 API 上的数据范围，返回过滤器与过滤条件。
     *
     * <p>主体角色来源：{@code context.getDataScopeRoleCodes()} 非空时按显式角色解析
     * （API Client 绑定角色、匿名角色等无用户会话的主体）；否则按当前登录用户的角色解析。
     * 两者都没有（既无用户也无显式角色）时视为未启用数据范围，返回 {@code null}。</p>
     *
     * <p>供需要复用同一过滤器（如批量逐行处理、错误消息需引用具体过滤条件）的调用方使用。
     * 单次翻译场景可直接用 {@link #translateSqlWithDataScope} /
     * {@link #translateTableFilterWithDataScope} / {@link #checkObjectInDataScope}。</p>
     *
     * @param manager    数据范围权限管理器
     * @param sourceData 额外上下文数据（查询参数等，可为 {@code null}）；会并入过滤器的变量源，
     *                   供过滤表达式中的 {@code {参数引用}} 取值
     * @param context    数据操作上下文（取当前用户、租户、API 信息）
     * @return 数据范围解析结果；无主体或无数据范围限制时返回 {@code null}
     */
    public static ResolvedDataScope resolveDataScopeFilter(DataScopePowerManager manager,
                                                           Map<String, Object> sourceData,
                                                           DataOptContext context) {
        ResolvedDataScope scope = resolveSqlDataScope(manager, sourceData, context);
        return scope != null && scope.grant().unrestricted() ? null : scope;
    }

    /** 为 SQL 保留显式全量授权；未配置范围仍返回 null。 */
    public static ResolvedDataScope resolveSqlDataScope(DataScopePowerManager manager,
                                                       Map<String, Object> sourceData, DataOptContext context) {
        UserInfo user = context.getCurrentUser();
        List<String> explicitRoleCodes = context.getDataScopeRoleCodes();
        if (user == null && (explicitRoleCodes == null || explicitRoleCodes.isEmpty())) {
            return null;
        }
        String topUnit = context.fetchTopUnit();
        ApiScope grant = explicitRoleCodes == null || explicitRoleCodes.isEmpty()
            ? manager.listUserDataFiltersByApiId(topUnit, user.getUserCode(),
                context.getOptApiInfo().getOptApiId())
            : manager.listRoleDataFiltersByApiId(topUnit, explicitRoleCodes,
                context.getOptApiInfo().getOptApiId());
        if (grant == null) {
            return null;
        }
        if (grant.unrestricted()) {
            return new ResolvedDataScope(null, grant);
        }
        DataPowerFilter filter = manager.createUserDataPowerFilter(user, topUnit,
            context.getOptApiInfo().getApplicationId());
        if (sourceData != null) {
            filter.addSourceData(sourceData);
        }
        return new ResolvedDataScope(filter, grant);
    }

    /**
     * 参数驱动 SQL 锚点模式：把数据范围过滤条件注入 SQL 的 {@code {table alias}} 锚点。
     *
     * <p>过滤态须有 required 锚点，显式全量可直接满足锚点。</p>
     *
     * @param manager 数据范围权限管理器
     * @param sql     待翻译的参数驱动 SQL（可含 {@code {table alias}} 锚点）
     * @param params  查询参数（同时并入过滤器变量源）
     * @param context 数据操作上下文
     * @return 注入数据范围后的 SQL 与参数；无主体或未配置范围时返回 {@code null}，
     *         调用方应回退到 {@link com.centit.support.database.utils.ParamsDrivenSQL#translateQuery}
     *         做不带范围的普通参数翻译
     */
    public static QueryAndNamedParams translateSqlWithDataScope(DataScopePowerManager manager,
                                                                String sql, Map<String, Object> params,
                                                                DataOptContext context) {
        ResolvedDataScope scope = resolveSqlDataScope(manager, null, context);
        return scope == null ? null : translateSqlWithResolvedScope(scope, sql, params);
    }

    /**
     * 参数驱动 SQL 锚点模式（复用已解析的数据范围，供批量逐行场景）。
     *
     * <p>批量场景下每行参数不同但数据范围相同：循环外用 {@link #resolveSqlDataScope} 解析一次
     * 得到 {@code scope}，循环内每行调用本方法。内部对当前行参数做快照式注入（翻译后还原过滤器
     * 上下文），避免多次 {@code addSourceData} 造成变量累积导致取值错乱。这样只需一次数据范围
     * 解析（一次 DB 查询），而非每行重复解析。</p>
     *
     * @param scope     循环外解析的数据范围（调用方已确认非 {@code null}；为 {@code null} 表示无
     *                  数据范围，调用方应回退到 {@link com.centit.support.database.utils.ParamsDrivenSQL#translateQuery}）
     * @param sql       待翻译的参数驱动 SQL（可含 {@code {table alias}} 锚点）
     * @param rowParams 当前行的参数（可为 {@code null}）
     * @return 注入数据范围后的 SQL 与参数
     */
    public static QueryAndNamedParams translateSqlWithResolvedScope(ResolvedDataScope scope,
                                                                    String sql, Map<String, Object> rowParams) {
        if (scope.grant().unrestricted()) {
            return DataPowerFilter.translateUnrestrictedQuery(sql, rowParams);
        }
        DataPowerFilter filter = scope.filter();
        Map<String, Object> snapshot = filter.getSourceData();
        Map<String, Object> backup = snapshot == null ? null : new HashMap<>(snapshot);
        if (rowParams != null) {
            filter.addSourceData(rowParams);
        }
        try {
            return filter.translateQuery(sql, scope.filters());
        } finally {
            filter.setSourceData(backup);
        }
    }

    /**
     * 元数据查询 extFilter 模式：把数据范围编译为独立的 where 片段（不含 {@code where} 关键字）。
     *
     * <p>调用方负责把返回的 where 片段追加到元数据查询语句（通常作为 extFilter），
     * 并把参数并入查询参数。用于 MetadataQueryOperation.list。</p>
     *
     * <p>适用性判定与失败行为（fail-close）：</p>
     * <ul>
     *   <li>列引用全部指向其他表的表达式跳过（"表A全量、表B过滤"）；全部不适用或
     *       未启用数据范围返回 {@code null}，调用方不注入；</li>
     *   <li>表达式跨表引用当前表与其他表（混合）、或适用的表达式编译失败（变量取不到值）
     *       时抛出 {@link ObjectException} 拒绝执行，不会静默丢弃过滤导致放开。</li>
     * </ul>
     *
     * @param manager   数据范围权限管理器
     * @param tableName 当前查询的目标表名（过滤表达式中的 {@code [table.column]} 以此匹配；
     *                  忽略大小写、兼容 PO 类名写法）
     * @param params    查询参数（同时并入过滤器变量源）
     * @param context   数据操作上下文
     * @return where 片段与参数；未启用数据范围或无适用表达式时返回 {@code null}
     */
    public static QueryAndNamedParams translateTableFilterWithDataScope(DataScopePowerManager manager,
                                                                        String tableName,
                                                                        Map<String, Object> params,
                                                                        DataOptContext context) {
        ResolvedDataScope scope = resolveDataScopeFilter(manager, params, context);
        if (scope == null) {
            return null;
        }
        return scope.filter().translateQueryFilterStrictSingleTable(tableName, scope.filters());
    }

    /**
     * 对象级数据范围校验：判断单条数据是否在当前用户的数据范围内。
     *
     * <p>用于单对象查询（get，取后校验，不匹配视为不存在以避免泄漏存在性）和写入前的行级
     * 白名单校验（参照 MetadataUpdateOperation 的语义：不在范围内的数据拒绝写入）。
     * 任一过滤条件匹配即视为在范围内（与 {@link DataPowerFilter#checkObject} 一致）。</p>
     *
     * @param manager   数据范围权限管理器
     * @param obj       待校验的数据对象（可为 {@code Map} 或 PO）
     * @param tableName 数据所属表名（过滤表达式中的 {@code [table.column]} 以此匹配）
     * @param params    额外上下文数据（可为 {@code null}）
     * @param context   数据操作上下文
     * @return {@code true} 表示在范围内或无数据范围限制（允许访问/写入）；{@code false} 表示不在范围内（拒绝）
     */
    public static boolean checkObjectInDataScope(DataScopePowerManager manager,
                                                 Object obj, String tableName,
                                                 Map<String, Object> params,
                                                 DataOptContext context) {
        ResolvedDataScope scope = resolveDataScopeFilter(manager, params, context);
        return scope == null || scope.filter().checkObject(obj, tableName, scope.filters());
    }

    /**
     * 数据范围解析结果：过滤器与过滤条件。
     *
     * @param filter 已装载当前用户上下文的过滤器；显式全量无需构造过滤器
     * @param grant 当前主体的 API 范围授权
     */
    public record ResolvedDataScope(DataPowerFilter filter, ApiScope grant) {
        public List<String> filters() {
            return grant.filters();
        }
    }

    /**
     * 合并翻译产出的参数与调用方参数，数据范围注入的参数不可被调用方参数覆盖。
     *
     * <p>同名且值相等时保留翻译值；数组须运行时类型、长度、元素类型、顺序和值一致，
     * 其余值沿用 {@code equals}。同名且值不同抛出异常拒绝执行——防止调用方
     * （尤其是外部请求参数）用同名参数覆盖注入的行级过滤值。</p>
     *
     * @param translated 翻译结果（含注入参数，{@code __rs_} 前缀命名空间）
     * @param sourceParams 调用方参数（可为 {@code null}）
     * @return 合并后的参数表
     */
    public static Map<String, Object> mergeTranslatedParams(QueryAndNamedParams translated,
                                                            Map<String, Object> sourceParams) {
        Map<String, Object> merged = new HashMap<>();
        if (translated != null && translated.getParams() != null) {
            merged.putAll(translated.getParams());
        }
        if (sourceParams == null || sourceParams.isEmpty()) {
            return merged;
        }
        for (Map.Entry<String, Object> entry : sourceParams.entrySet()) {
            if (merged.containsKey(entry.getKey())) {
                if (!areParameterValuesEqual(merged.get(entry.getKey()), entry.getValue())) {
                    throw new ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                        I18nSupport.getMessage("dde.611.datascope_param_conflict", entry.getKey()));
                }
                continue;
            }
            merged.put(entry.getKey(), entry.getValue());
        }
        return merged;
    }

    private static boolean areParameterValuesEqual(Object translated, Object source) {
        if (translated == source) {
            return true;
        }
        if (translated == null || source == null) {
            return false;
        }
        if (!translated.getClass().isArray() && !source.getClass().isArray()) {
            return Objects.equals(translated, source);
        }
        if (translated.getClass() != source.getClass()) {
            return false;
        }
        int length = Array.getLength(translated);
        if (length != Array.getLength(source)) {
            return false;
        }
        for (int index = 0; index < length; index++) {
            Object translatedItem = Array.get(translated, index);
            Object sourceItem = Array.get(source, index);
            if ((translatedItem != null && sourceItem != null
                    && translatedItem.getClass() != sourceItem.getClass())
                    || !areParameterValuesEqual(translatedItem, sourceItem)) {
                return false;
            }
        }
        return true;
    }
}
