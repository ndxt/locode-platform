package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.system.po.*;

import java.util.List;

public interface CachedDataSupplier {

    /**
     * 获取当前租户的所有用户
     *
     * @return List 所有用户
     */
    List<UserInfo> listAllUsersByTenant(String topUnit);

    /**
     * 获取当前租户的所有机构
     *
     * @param topUnit 租户代码，对应F_UNIT_INFO表中最顶层的机构代码
     * @return List 所有机构
     */
    List<UnitInfo> listAllUnitsByTenant(String topUnit);


    /**
     * 根据机构代码获得 用户所有的用户信息
     *
     * @param topUnit  租户代码，
     * @return List 机构下的所有用户关系信息
     */
    List<UserUnit> listUserUnitsByTenant(String topUnit);

    /**
     * 获取所有数据字典类别信息
     *
     * @param catalogCode catalogCode
     * @return List 所有数据字典类别信息
     */
    List<DataDictionary> listDataDictionaries(String catalogCode);

    /**
     * 获取租户下拥有该角色的所有用户
     *
     * @param topUnit  租户代码，对应F_UNIT_INFO表中最顶层的机构代码
     *                 如果 topUnit = 'all' 返回所有机构
     * @param roleCode 角色代码
     * @return List 用户所有菜单功能
     */
    List<UserRole> listRoleUsersByTenant(String topUnit, String roleCode);

    /**
     * 获取租户下用户所有角色， 用于权限判断
     * @param topUnit  租户代码，对应F_UNIT_INFO表中最顶层的机构代码
     *                 如果 topUnit = 'all' 返回所有机构
     * @param userCode 用户代码
     * @return List 用户所有菜单功能
     */
    JSONArray listUserRolesByTenant(String topUnit, String userCode);

    /**
     * 获取租户下用户所有角色， 用于权限判断
     * @param topUnit  租户代码，对应F_UNIT_INFO表中最顶层的机构代码
     *                 如果 topUnit = 'all' 返回所有机构
     * @param userCode 用户代码
     * @return List 用户所有菜单功能
     */
    List<WorkGroup> listUserGroupsByTenant(String topUnit, String userCode);

    /**
     * 根据API接口ID 获取对应的角色代码，用户权限判断
     * @param apiId API接口ID
     * @return 角色代码 roleCode
     */
    List<String> listRoleCodesByApiId(String apiId);

    /**
     * 该 API 是否有任一角色配置了数据范围（OPT_SCOPE_CODES 非空），
     * 用于 GET 结果缓存禁用判定（配置了数据范围的 API 结果因角色而异，不允许缓存）。
     * @param apiId API接口ID
     * @return true 表示存在数据范围配置
     */
    boolean apiHasDataScopeConfigured(String apiId);

}
