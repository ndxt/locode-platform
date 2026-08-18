package net.locode.platform.dde.service.impl;


import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.model.DataPowerFilter;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.system.dao.UserAppSetUpDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;

@Service
@Transactional(readOnly = true)
public class DataScopePowerManagerImpl implements DataScopePowerManager {

    @Autowired
    private RolePowerDao rolePowerDao;

    @Autowired
    private OptDataScopeDao optDataScopeDao;

    @Autowired
    private UserAppSetUpDao userAppSetUpDao;

    /**
     * 获得用户摸个功能方法的数据范围权限，返回null或者size==0表示拥有所有权限
     * @param topUnit 用户租户代码
     * @param sUserCode sUserCode
     * @param apiId 应用接口ID
     * @return 用户摸个功能方法的数据范围权限
     */
    @Override
    public List<String> listUserDataFiltersByApiId(String topUnit, String sUserCode, String apiId) {
        List<String> userRoles = SecurityMetadata.getUserRolesByTopUnit(topUnit, sUserCode);
        return listRoleDataFiltersByApiId(topUnit, userRoles, apiId);
    }

    /**
     * 按显式角色列表解析数据范围：多角色 scope 并集（OR），任一角色含
     * {@link DataScopePowerManager#SCOPE_CODE_ALL} 即全量放开（返回 null）。
     * @param topUnit 租户代码
     * @param roleCodes 主体角色代码列表；null 或空返回 null（未启用数据范围）
     * @param apiId 应用接口ID
     * @return 过滤条件表达式列表；null 或空表示拥有所有权限
     */
    @Override
    public List<String> listRoleDataFiltersByApiId(String topUnit, List<String> roleCodes, String apiId) {
        if (roleCodes == null || roleCodes.isEmpty()) {
            return null;
        }
        Set<String> scopeCodes = rolePowerDao.listRolePowerScopeByApiId(roleCodes, apiId);
        if (scopeCodes == null || scopeCodes.isEmpty()) {
            return null;
        }
        if (scopeCodes.contains(SCOPE_CODE_ALL)) {
            return null;
        }
        return optDataScopeDao.listDataScopeFilters(scopeCodes);
    }

    /**
     * 创建用户数据范围过滤器，和上面的方法结合使用。
     * userInfo 为 null 时不装载用户相关变量（currentUser/userUnits 等），仅装载
     * topUnitCode，供无会话主体（匿名、API Client）的表达式使用。
     * @param userInfo 用户信息，可为 null
     * @param topUnit 用户租户代码
     * @param applicationId 用户应用Id
     * @return DataPowerFilter
     */
    @Override
    public DataPowerFilter createUserDataPowerFilter(UserInfo userInfo, String topUnit, String applicationId) {

        DataPowerFilter dpf = new DataPowerFilter(topUnit);
        dpf.addSourceData("topUnitCode", topUnit);
        if (userInfo == null) {
            return dpf;
        }
        JSONObject userAppSetUp = userAppSetUpDao.getUserAppSetUpById(userInfo.getUserCode(), applicationId);
        if(userAppSetUp!=null){
            dpf.addSourceData(userAppSetUp);
        }
        //当前用户信息
        dpf.addSourceData("currentUser", userInfo);

        List<UserUnit> userUnits = CodeRepositoryUtil.listUserUnits(topUnit, userInfo.getUserCode());
        if(userUnits!=null) {
            dpf.addSourceData("userUnits", CollectionsOpt.mapCollectionToSet(
                    userUnits, UserUnit::getUnitCode));
            dpf.addSourceData("userRanks", CollectionsOpt.mapCollectionToSet(
                    userUnits, UserUnit::getUserRank));
            dpf.addSourceData("userStations", CollectionsOpt.mapCollectionToSet(
                    userUnits, UserUnit::getUserStation));
        }
        return dpf;
    }

}
