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
        Set<String> scopeCodes = rolePowerDao.listRolePowerScopeByApiId(userRoles,  apiId);
        if(scopeCodes==null || scopeCodes.isEmpty()) return null;
        return optDataScopeDao.listDataScopeFilters(scopeCodes);
    }

    /**
     * 创建用户数据范围过滤器，和上面的方法结合使用
     * @param userInfo JSONObject 用户信息
     * @param topUnit 用户租户代码
     * @param applicationId 用户应用Id
     * @return DataPowerFilter
     */
    @Override
    public DataPowerFilter createUserDataPowerFilter(UserInfo userInfo, String topUnit, String applicationId) {

        DataPowerFilter dpf = new DataPowerFilter(topUnit);
        JSONObject userAppSetUp =userAppSetUpDao.getUserAppSetUpById(userInfo.getUserCode(), applicationId);
        if(userAppSetUp!=null){
            dpf.addSourceData(userAppSetUp);
        }
        //当前用户信息
        dpf.addSourceData("currentUser", userInfo);
        dpf.addSourceData("topUnitCode",topUnit);

        List<UserUnit> userUnits = CodeRepositoryUtil.listUserUnits(topUnit, userInfo.getUserCode());
        if(userUnits!=null) {
            dpf.addSourceData("userUnits", CollectionsOpt.mapCollectionToSet(
                    userUnits, UserUnit::getUserCode));
            dpf.addSourceData("userRanks", CollectionsOpt.mapCollectionToSet(
                    userUnits, UserUnit::getUserRank));
            dpf.addSourceData("userStations", CollectionsOpt.mapCollectionToSet(
                    userUnits, UserUnit::getUserStation));
        }
        return dpf;
    }

}
