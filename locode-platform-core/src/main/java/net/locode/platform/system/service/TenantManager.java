package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.WorkGroup;

import java.util.List;
import java.util.Map;

public interface TenantManager {

    /**
     * 查询租户列表
     * @param pageDesc 分页信息
     * @return 租户列表
     */
    List<TenantInfo> listTenants(Map<String, Object> filterMap, PageDesc pageDesc);

    JSONArray listTenantsName(Map<String, Object> filterMap, PageDesc pageDesc);
    /**
     * 获取用户租户类别
     * @param userCode 过滤条件
     * @return 租户数量
     */
    JSONArray listUserTenants(String userCode);

    /**
     * 获取用户租户数量
     * @param userCode 筛选条件
     * @return 租户数量
     */
    int countUserCreateTenant(String userCode);

    /**
     * 新建租户
     * @param tenantInfo 租户信息
     */
    void createTenant(TenantInfo tenantInfo);

    /**
     * 设置租户管理员
     * @param workGroup 租户管理人员
     */
    void setTenantAdmin(WorkGroup workGroup);

    /**
     * 查询租户管理员列表
     * @param topUnit 租户代码
     * @param filterMap 筛选条件
     * @param pageDesc 分页信息
     * @return 租户管理员列表
     */
    List<WorkGroup> listTenantAdmin(String topUnit, Map<String, Object> filterMap, PageDesc pageDesc);
    /**
     * 删除租户管理员
     * @param topUnit 租户代码
     * @param userCode 用户代码
     */
    void deleteTenantAdmin(String topUnit, String userCode);

    /**
     * 转让租户
     * @param topUnit 租户代码
     * @param ownerUser 租户所有者用户代码
     * @param newOwnerUser 新所有者用户代码
     */
    void transferTenant(String topUnit, String ownerUser, String newOwnerUser);

    /**
     * 注销租户
     * @param topUnit 租户代码
     */
    void deregisterTenant(String topUnit);

    /**
     * 查询特定租户
     * @param topUnit 租户代码
     * @return 租户信息
     */
    TenantInfo getTenant(String topUnit);

    /**
     * 修改租户基本信息
     * @param tenantInfo 租户信息，包括名称、描述、Logo等
     */
    void updateTenant(TenantInfo tenantInfo);

    /**
     * 给租户配置资源
     * @param tenantInfo 租户信息，包括资源配置信息
     */
    void configureResources(TenantInfo tenantInfo);

    /**
     * 验证用户是否可以创建资源
     * @param topUnit 租户代码
     * @param resourceType 资源类型 A 应用  S :数据服务源  U: 用户  D :机构
     */
    void assertCanCreateResource(String topUnit, String resourceType);

    /**
     * 查询租户统计信息
     * @param topUnit 租户代码
     * @return 租户基本信息及机构数量、人员数量、应用数量、文件空间
     */
    JSONObject getTenantStat(String topUnit);

}
