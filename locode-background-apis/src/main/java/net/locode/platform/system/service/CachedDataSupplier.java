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
     *                如果 topUnit = 'all' 返回所有机构
     *                通过 unitpath来过滤
     * @return List 所有机构
     */
    List<UnitInfo> listAllUnitsByTenant(String topUnit);


    /**
     * 根据机构代码获得 用户所有的用户信息
     *
     * @param unitCode  机构代码
     * @return List 机构下的所有用户关系信息
     */
    List<UserUnit> listAllUsersByUnit(String unitCode);

    /**
     * 根据用户代码获得 用户所有的机构信息
     *
     * @param topUnit  租户代码
     * @param userCode  用户代码
     * @return List 用户在租户下的所有机构信息
     */
    List<UserUnit> listUserUnits(String topUnit, String userCode);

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

}
