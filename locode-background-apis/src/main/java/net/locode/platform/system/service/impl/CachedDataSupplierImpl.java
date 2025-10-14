package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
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
    private WorkGroupDao workGroupDao;

    @Autowired
    private DataDictionaryDao dataDictionaryDao;

    @Override
    public List<UserInfo> listAllUsersByTenant(String topUnit) {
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
    public List<UserUnit> listAllUsersByUnit(String unitCode) {
        List<UserUnit> userUnits= userUnitDao.listUnitUsersByUnitCode(unitCode);
        if(userUnits == null) return List.of();
        return userUnits;
    }

    @Override
    public List<UserUnit> listUserUnits(String topUnit, String userCode){
        List<UserUnit> userUnits= userUnitDao.listUserUnits(topUnit, userCode);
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
    public List<UserRole> listUserRolesByTenant(String topUnit, String userCode) {
        List<UserRole> userRoles = userRoleDao.listObjectsByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "userCode", userCode));
        if(userRoles == null) return List.of();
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
        return List.of();
    }
}
