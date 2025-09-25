package net.locode.platform.system.service.impl;

import net.locode.platform.resource.dao.DataCatalogDao;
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
    private DataCatalogDao dataCatalogDao;

    @Autowired
    private DataDictionaryDao dataDictionaryDao;


    @Override
    public List<UserInfo> listAllUsersByTenant(String topUnit) {
        return List.of();
    }

    @Override
    public List<UnitInfo> listAllUnitsByTenant(String topUnit) {
        return List.of();
    }

    @Override
    public List<UserUnit> listAllUsersByUnit(String unitCode) {
        return List.of();
    }

    @Override
    public List<DataDictionary> listDataDictionaries(String catalogCode) {
        return List.of();
    }

    @Override
    public List<UserRole> listRoleUsersByTenant(String topUnit, String roleCode) {
        return List.of();
    }

    @Override
    public List<UserRole> listUserRolesByTenant(String topUnit, String userCode) {
        return List.of();
    }

    @Override
    public List<WorkGroup> listUserGroupsByTenant(String topUnit, String userCode) {
        return List.of();
    }

    @Override
    public List<String> listRoleCodesByApiId(String apiId) {
        return List.of();
    }
}
