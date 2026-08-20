package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.system.dao.*;
import net.locode.platform.system.po.*;
import net.locode.platform.system.service.CachedDataSupplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service("cachedDataSupplier")
@Transactional
public class CachedDataSupplierImpl implements CachedDataSupplier {

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private UnitInfoDao unitInfoDao;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private UserRoleDao userRoleDao;

    @Autowired
    private RolePowerDao rolePowerDao;

    @Autowired
    private WorkGroupDao workGroupDao;

    @Autowired
    private DataDictionaryDao dataDictionaryDao;

    @Override
    public List<UserInfo> listAllUsersByTenant(String topUnit) {
        /* TODO 这个可能需要优化效率 */
        List<UserInfo> userInfos = userInfoDao.listUsersByProperties(
                CollectionsOpt.createHashMap("topUnit", topUnit));
        if(userInfos == null) return List.of();
        return userInfos;
    }

    @Override
    public List<UnitInfo> listAllUnitsByTenant(String topUnit) {
        List<UnitInfo> unitInfos = unitInfoDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("topUnit", topUnit));
        if(unitInfos == null) return List.of();
        return unitInfos;
    }

    @Override
    public List<UserUnit> listUserUnitsByTenant(String topUnit) {
        List<UserUnit> userUnits= userUnitDao.listUserUnitsByTenant(topUnit);
        if(userUnits == null) return List.of();
        return userUnits;
    }


    @Override
    public List<DataDictionary> listDataDictionaries(String catalogCode) {
        List<DataDictionary> dictionaries = dataDictionaryDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("catalogCode", catalogCode));
        if(dictionaries == null) return List.of();
        return dictionaries;
    }

    @Override
    public List<UserRole> listRoleUsersByTenant(String topUnit, String roleCode) {
        List<UserRole> userRoles = userRoleDao.listObjectsByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "roleCode", roleCode));
        if(userRoles == null) return List.of();
        return userRoles;
    }

    @Override
    public JSONArray listUserRolesByTenant(String topUnit, String userCode) {
        JSONArray userRoles = userRoleDao.listUserRoles(topUnit, userCode);
        if(userRoles == null) return new JSONArray();
        return userRoles;
    }

    @Override
    public List<WorkGroup> listUserGroupsByTenant(String topUnit, String userCode) {
        List<WorkGroup>  workGroups = workGroupDao.listObjectsByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "userCode", userCode));
        if(workGroups == null) return List.of();
        return workGroups;
    }

    @Override
    public List<String> listRoleCodesByApiId(String apiId) {
        return rolePowerDao.listRoleCodesByApiId(apiId);
    }

    @Override
    public boolean apiHasDataScopeConfigured(String apiId) {
        return rolePowerDao.apiHasDataScopeConfigured(apiId);
    }
}
