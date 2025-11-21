package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.TreeNode;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserUnit;

import java.util.List;
import java.util.Map;

public interface OrganizeManager {

    // 机构管理接口
    void saveUnit(UnitInfo unitInfo);

    void updateUnit(UnitInfo unitInfo);

    void deleteUnit(String unitCode);

    UnitInfo getUnitByCode(String unitCode);

    List<UnitInfo> listUnitInfosByParams(String topUnit, Map<String, Object> filterParams, PageDesc pageDesc);

    JSONArray listSubUnits(String topUnit, String [] parentUnitCodes);

    JSONArray listSubUnitsWithUser(String topUnit, String [] parentUnitCodes);

    // 用户机构关系管理接口
    void saveUserUnit(UserUnit userUnit);

    void updateUserUnit(UserUnit userUnit);

    void deleteUserUnit(String userUnitId);

    UserUnit getUserUnit(String userUnitId);

    List<UserUnit> listUserUnits(String topUnit, String userCode);

    List<UserUnit> listUnitUsers(String unitCode);

}
