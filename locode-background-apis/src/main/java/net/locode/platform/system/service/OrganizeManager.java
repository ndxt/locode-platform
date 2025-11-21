package net.locode.platform.system.service;

import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserUnit;

import java.util.List;

public interface OrganizeManager {

    // 机构管理接口
    void saveUnit(UnitInfo unitInfo);

    void updateUnit(UnitInfo unitInfo);

    void deleteUnit(String unitCode);

    UnitInfo getUnitByCode(String unitCode);


    List<UnitInfo> listSubUnits(String parentUnitCode);


    List<UnitInfo> listTopUnits();

    List<UnitInfo> listUserTopUnits(String userCode);

    int countUnitByTopUnit(String topUnit);


    // 用户机构关系管理接口
    void saveUserUnit(UserUnit userUnit);

    void updateUserUnit(UserUnit userUnit);

    void deleteUserUnit(String userUnitId);

    void deleteUserUnitByUser(String topUnit, String userCode);

    void deleteUserUnitByUnit(String unitCode);

    UserUnit getUserUnit(String userUnitId);

    List<UserUnit> listUserUnits(String topUnit, String userCode);

    List<UserUnit> listUnitUsers(String unitCode);

    List<UserUnit> listUserUnitsByTenant(String topUnit);

    int countUserByTopUnit(String topUnit);

    List<String> listUserTenantCodes(String userCode);
}
