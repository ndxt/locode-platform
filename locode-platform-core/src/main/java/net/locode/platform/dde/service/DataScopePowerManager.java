package net.locode.platform.dde.service;

import net.locode.platform.dde.model.DataPowerFilter;
import net.locode.platform.system.po.UserInfo;

import java.util.List;

/**
 * 数据范围权限服务：把"角色在 API 上绑定的数据范围"解析为过滤条件表达式列表，
 * 并构造装载用户上下文的过滤器。语义约定见 {@code document/dde/process/data-scope-power/}。
 *
 * <p>F_OPT_DATA_SCOPE 存放过滤表达式（OPT_SCOPE_CODE → FILTER_CONDITION）；
 * F_ROLE_POWER.OPT_SCOPE_CODES 存放角色×API 绑定的 scopeCode（逗号分隔）。
 * 空/null = 未启用数据范围（放开）；{@link #SCOPE_CODE_ALL} = 显式全量（放开）。</p>
 *
 * @author codefan
 */
public interface DataScopePowerManager {

    /**
     * F_ROLE_POWER.OPT_SCOPE_CODES 的特殊取值，表示显式授予全部数据（不注入过滤条件）。
     */
    String SCOPE_CODE_ALL = "all";

    /**
     * 获得用户某个功能方法的数据范围权限，返回 null 或者 size==0 表示拥有所有权限。
     * 用户的多角色 scope 取并集（OR）；任一角色含 {@link #SCOPE_CODE_ALL} 即视为全量，
     * 返回 null。
     * @param topUnit 用户租户代码
     * @param sUserCode sUserCode
     * @param apiId 应用接口ID
     * @return 过滤条件表达式列表；null 或空表示拥有所有权限
     */
    List<String> listUserDataFiltersByApiId(String topUnit, String sUserCode, String apiId);

    /**
     * 按显式角色列表（API Client 绑定角色、匿名角色等非用户会话主体）解析数据范围。
     * 语义与 {@link #listUserDataFiltersByApiId} 一致：scope 取并集，任一角色含
     * {@link #SCOPE_CODE_ALL} 返回 null。
     * @param topUnit 租户代码
     * @param roleCodes 主体角色代码列表；null 或空返回 null（未启用数据范围）
     * @param apiId 应用接口ID
     * @return 过滤条件表达式列表；null 或空表示拥有所有权限
     */
    List<String> listRoleDataFiltersByApiId(String topUnit, List<String> roleCodes, String apiId);

    /**
     * 创建用户数据范围过滤器，和上面的方法结合使用。
     * userInfo 为 null 时不装载用户相关变量（currentUser/userUnits 等），仅装载
     * topUnitCode，供无会话主体（匿名、API Client）的表达式使用。
     * @param userInfo 用户信息，可为 null
     * @param topUnit 用户租户代码
     * @param applicationId 用户应用
     * @return DataPowerFilter
     */
    DataPowerFilter createUserDataPowerFilter(UserInfo userInfo, String topUnit, String applicationId);
}
