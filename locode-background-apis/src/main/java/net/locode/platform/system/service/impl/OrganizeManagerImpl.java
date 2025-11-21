package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.TreeNode;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.OrganizeManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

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
        userUnitDao.deleteUserUnitByUnit(unitCode);
        // 再删除机构本身
        unitInfoDao.deleteObjectById(unitCode);
    }

    @Override
    public UnitInfo getUnitByCode(String unitCode) {
        return unitInfoDao.getObjectById(unitCode);
    }

    @Override
    public List<UnitInfo> listUnitInfosByParams(String topUnit, Map<String, Object> filterParams, PageDesc pageDesc) {
        return List.of();
    }

    @Override
    public List<TreeNode<UnitInfo>> listSubUnits(String topUnit, String[] parentUnitCodes) {
        return List.of();
    }

    @Override
    public JSONArray listSubUnitsWithUser(String topUnit, String[] parentUnitCodes) {
        return null;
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
    public List<UserUnit> listUserUnits(String topUnit, String userCode) {
        return userUnitDao.listUserUnits(topUnit, userCode);
    }

    @Override
    public List<UserUnit> listUnitUsers(String unitCode) {
        return userUnitDao.listUnitUsersByUnitCode(unitCode);
    }

}
