package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.TreeNode;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.OrganizeManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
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
        // 添加租户过滤条件
        filterParams.put("topUnit", topUnit);
        return unitInfoDao.listObjectsByProperties(filterParams, pageDesc);
    }

    private TreeNode<UnitInfo> createUnitTreeNode(UnitInfo unit) {
        TreeNode<UnitInfo> node = new TreeNode<>(unit);
        List<UnitInfo> children = unitInfoDao.listSubUnits(unit.getUnitCode());
        if (children != null && !children.isEmpty()) {
            List<TreeNode<UnitInfo>> treeNodes = new ArrayList<>();
            for (UnitInfo child : children) {
                treeNodes.add(createUnitTreeNode(child));
            }
            node.setChildren(treeNodes);
        }
        return node;
    }

    @Override
    public JSONArray listSubUnits(String topUnit, String[] parentUnitCodes) {
        List<UnitInfo> units = unitInfoDao.listObjectsByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "unitCode_in", parentUnitCodes) );
        if(units == null || units.isEmpty()) return null;
        // 根据父机构代码数组获取子机构，并组织成树形结构
        List<TreeNode<UnitInfo>> treeNodes = new ArrayList<>();

        for (UnitInfo unit : units) {
            TreeNode<UnitInfo> node = createUnitTreeNode(unit);
            treeNodes.add(node);
        }
        return TreeNode.toJSONArray(treeNodes);
    }

    private JSONObject createUnitUserTreeNode(UnitInfo unit) {
        JSONObject node = JSONObject.from(unit);

        List<UnitInfo> children = unitInfoDao.listSubUnits(unit.getUnitCode());
        if (children != null && !children.isEmpty()) {
            JSONArray  treeNodes = new JSONArray();
            for (UnitInfo child : children) {
                treeNodes.add(createUnitUserTreeNode(child));
            }
            node.put("children" , treeNodes);
        }
        List<UserUnit> users = userUnitDao.listUnitUsersByUnitCode(unit.getUnitCode());
        if (users != null && !users.isEmpty()) {
            JSONArray userNodes = DictionaryMapUtils.objectsToJSONArray(unit.getTopUnit(), users);
            node.put("unitUsers", userNodes);
        }
        return node;
    }

    @Override
    public JSONArray listSubUnitsWithUser(String topUnit, String[] parentUnitCodes) {
        List<UnitInfo> units = unitInfoDao.listObjectsByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "unitCode_in", parentUnitCodes) );
        if(units == null || units.isEmpty()) return null;
        // 根据父机构代码数组获取子机构，并组织成树形结构
        JSONArray treeNodes = new JSONArray();
        for (UnitInfo unit : units) {
            JSONObject node = createUnitUserTreeNode(unit);
            treeNodes.add(node);
        }

        return treeNodes;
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

}
