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

    @Override
    public ApiScope listUserDataFiltersByApiId(String topUnit, String sUserCode, String apiId) {
        List<String> userRoles = SecurityMetadata.getUserRolesByTopUnit(topUnit, sUserCode);
        return listRoleDataFiltersByApiId(topUnit, userRoles, apiId);
    }

    @Override
    public ApiScope listRoleDataFiltersByApiId(String topUnit, List<String> roleCodes, String apiId) {
        if (roleCodes == null || roleCodes.isEmpty()) {
            return null;
        }
        Set<String> scopeCodes = rolePowerDao.listRolePowerScopeByApiId(roleCodes, apiId);
        if (scopeCodes == null || scopeCodes.isEmpty()) {
            return null;
        }
        if (scopeCodes.contains(SCOPE_CODE_ALL)) {
            return ApiScope.ALL;
        }
        List<String> filters = optDataScopeDao.listDataScopeFilters(scopeCodes);
        return filters == null || filters.isEmpty() ? null : new ApiScope(false, filters);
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
