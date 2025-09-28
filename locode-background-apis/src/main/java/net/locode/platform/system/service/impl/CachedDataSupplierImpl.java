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
        return userInfoDao.listUsersByProperties(CollectionsOpt.createHashMap("topUnit", topUnit));
    }

    @Override
    public List<UnitInfo> listAllUnitsByTenant(String topUnit) {
        return unitInfoDao.listObjectsByProperties(CollectionsOpt.createHashMap("topUnit", topUnit));
    }

    @Override
    public List<UserUnit> listAllUsersByUnit(String unitCode) {
        return userUnitDao.listUnitUsersByUnitCode(unitCode);
    }

    @Override
    public List<DataDictionary> listDataDictionaries(String catalogCode) {
        return dataDictionaryDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("catalogCode", catalogCode));
    }

    @Override
    public List<UserRole> listRoleUsersByTenant(String topUnit, String roleCode) {
        return userRoleDao.listObjectsByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "roleCode", roleCode));
    }

    @Override
    public List<UserRole> listUserRolesByTenant(String topUnit, String userCode) {
        return userRoleDao.listObjectsByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "userCode", userCode));
    }

    @Override
    public List<WorkGroup> listUserGroupsByTenant(String topUnit, String userCode) {
        return workGroupDao.listObjectsByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "userCode", userCode));
    }

    @Override
    public List<String> listRoleCodesByApiId(String apiId) {
        return List.of();
    }
}
