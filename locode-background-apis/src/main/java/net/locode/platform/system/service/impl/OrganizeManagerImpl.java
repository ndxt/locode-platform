package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.OrganizeManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional(rollbackFor = Exception.class)
public class OrganizeManagerImpl implements OrganizeManager {
    @Autowired
    private UnitInfoDao unitInfoDao;

    @Autowired
    private UserUnitDao userUnitDao;

    // 机构管理接口实现
    @Override
    public void saveUnit(UnitInfo unitInfo) {
        if (unitInfo.getCreateTime() == null) {
            unitInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        }
        unitInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        unitInfoDao.saveNewObject(unitInfo);
    }

    @Override
    public void updateUnit(UnitInfo unitInfo) {
        unitInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        unitInfoDao.updateObject(unitInfo);
    }

    @Override
    public void deleteUnit(String unitCode) {
        // 先删除机构下的用户关系
        deleteUserUnitByUnit(unitCode);
        // 再删除机构本身
        unitInfoDao.deleteObjectById(unitCode);
    }

    @Override
    public UnitInfo getUnitByCode(String unitCode) {
        return unitInfoDao.getObjectById(unitCode);
    }

    @Override
    public List<UnitInfo> listSubUnits(String parentUnitCode) {
        return unitInfoDao.listSubUnits(parentUnitCode);
    }


    @Override
    public List<UnitInfo> listTopUnits() {
        return unitInfoDao.listAllTopUnits();
    }

    @Override
    public List<UnitInfo> listUserTopUnits(String userCode) {
        return unitInfoDao.listUserTopUnits(userCode);
    }

    @Override
    public int countUnitByTopUnit(String topUnit) {
        return unitInfoDao.countUnitByTopUnit(topUnit);
    }

    // 用户机构关系管理接口实现
    @Override
    public void saveUserUnit(UserUnit userUnit) {
        userUnit.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        userUnitDao.saveNewObject(userUnit);
    }

    @Override
    public void updateUserUnit(UserUnit userUnit) {
        userUnit.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        userUnitDao.updateObject(userUnit);
    }

    @Override
    public void deleteUserUnit(String userUnitId) {
        userUnitDao.deleteObjectById(userUnitId);
    }

    @Override
    public void deleteUserUnitByUser(String topUnit, String userCode) {
        userUnitDao.deleteUserUnitByUser(topUnit, userCode);
    }

    @Override
    public void deleteUserUnitByUnit(String unitCode) {
        userUnitDao.deleteUserUnitByUnit(unitCode);
    }

    @Override
    public UserUnit getUserUnit(String userUnitId) {
        return userUnitDao.getObjectById(userUnitId);
    }

    @Override
    public List<UserUnit> listUserUnits(String topUnit, String userCode) {
        return userUnitDao.listUserUnits(topUnit, userCode);
    }

    @Override
    public List<UserUnit> listUnitUsers(String unitCode) {
        return userUnitDao.listUnitUsersByUnitCode(unitCode);
    }

    @Override
    public List<UserUnit> listUserUnitsByTenant(String topUnit) {
        return userUnitDao.listUserUnitsByTenant(topUnit);
    }

    @Override
    public int countUserByTopUnit(String topUnit) {
        return userUnitDao.countUserByTopUnit(topUnit);
    }

    @Override
    public List<String> listUserTenantCodes(String userCode) {
        return userUnitDao.listUserTenantCodes(userCode);
    }
}
