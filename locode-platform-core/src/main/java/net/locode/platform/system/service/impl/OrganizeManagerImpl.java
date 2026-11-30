package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.common.TreeNode;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.TenantMemberApplyDao;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.TenantMemberApply;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.OrganizeManager;
import net.locode.platform.system.service.TenantManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@Transactional(rollbackFor = Exception.class)
public class OrganizeManagerImpl implements OrganizeManager {
    @Autowired
    private FileLibraryManager fileLibraryManager;


    @Autowired
    private UnitInfoDao unitInfoDao;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private TenantMemberApplyDao tenantMemberApplyDao;

    @Autowired
    private TenantManager tenantManager;

    // 机构管理接口实现
    @Override
    public void saveUnit(UnitInfo unitInfo) {
        tenantManager.assertCanCreateResource(unitInfo.getTopUnit(), "D");
        if (unitInfo.getCreateTime() == null) {
            unitInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        }
        unitInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        unitInfoDao.saveNewUnitInfo(unitInfo);
        //刷新缓存
        CodeRepositoryCache.evictCache("UnitInfo", unitInfo.getTopUnit());
        CodeRepositoryCache.evictCache("UserUnit", unitInfo.getTopUnit());
    }

    @Override
    public void updateUnit(UnitInfo unitInfo) {
        updateUnit(unitInfo, unitInfo.getParentUnit() != null);
    }

    @Override
    public void updateUnit(UnitInfo unitInfo, boolean parentUnitProvided) {
        unitInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        UnitInfo original = parentUnitProvided ? unitInfoDao.getObjectById(unitInfo.getUnitCode()) : null;
        if (parentUnitProvided && original == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.system.unit_not_found", unitInfo.getUnitCode()));
        }
        if (parentUnitProvided && !Objects.equals(original.getParentUnit(), unitInfo.getParentUnit())) {
            String oldPath = original.getUnitPath();
            if (StringUtils.isBlank(oldPath)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.system.unit_path_invalid"));
            }
            String newPath = "/" + original.getUnitCode();
            if (StringUtils.isNotBlank(unitInfo.getParentUnit())) {
                UnitInfo parent = unitInfoDao.getObjectById(unitInfo.getParentUnit());
                if (parent == null || !Objects.equals(original.getTopUnit(), parent.getTopUnit())) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.system.unit_parent_invalid"));
                }
                if (StringUtils.isBlank(parent.getUnitPath())) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.system.unit_path_invalid"));
                }
                if (original.getUnitCode().equals(parent.getUnitCode()) || oldPath.equals(parent.getUnitPath())
                        || parent.getUnitPath().startsWith(oldPath + "/")) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.system.unit_parent_cycle"));
                }
                newPath = parent.getUnitPath() + "/" + original.getUnitCode();
            }
            List<UnitInfo> descendants = unitInfoDao.listObjectsByProperties(
                    CollectionsOpt.createHashMap("topUnit", original.getTopUnit()));
            unitInfo.setUnitPath(newPath);
            unitInfo.setTopUnit(original.getTopUnit());
            unitInfoDao.updateObject(unitInfo);
            // Explicit fields retain the caller's null when moving an organization to the root.
            if (unitInfo.getParentUnit() == null) {
                unitInfoDao.updateObject(new String[]{"parentUnit"}, unitInfo);
            }
            for (UnitInfo child : descendants) {
                if (child.getUnitPath() != null && child.getUnitPath().startsWith(oldPath + "/")) {
                    child.setUnitPath(newPath + child.getUnitPath().substring(oldPath.length()));
                    unitInfoDao.updateObject(new String[]{"unitPath"}, child);
                }
            }
        } else {
            unitInfoDao.updateObject(unitInfo);
        }
        UnitInfo saved = unitInfoDao.getObjectById(unitInfo.getUnitCode());
        fileLibraryManager.synchronizeNativeLibrary(saved.getUnitCode(), "U", saved.getUnitName(),
                !"T".equals(saved.getUnitStatus()), unitInfo.getLastUpdator());
        CodeRepositoryCache.evictCache("UnitInfo", unitInfo.getTopUnit());
        CodeRepositoryCache.evictCache("UserUnit", unitInfo.getTopUnit());
    }

    @Override
    public void deleteUnit(String unitCode) {
        // 先删除机构下的用户关系
        if(userUnitDao.countUserUnitByUnit(unitCode)>0){
            throw new ObjectException(ObjectException.DATA_NOT_INTEGRATED,
                    I18nSupport.getMessage("error.610.unit_has_users"));
        }
        // 再删除机构本身
        UnitInfo unitInfo = unitInfoDao.getObjectById(unitCode);
        fileLibraryManager.synchronizeNativeLibrary(unitCode, "U", null, true, unitInfo.getLastUpdator());
        unitInfoDao.deleteObjectById(unitCode);
        //刷新缓存
        CodeRepositoryCache.evictCache("UnitInfo", unitInfo.getTopUnit());
        CodeRepositoryCache.evictCache("UserUnit", unitInfo.getTopUnit());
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

    @Override
    public JSONArray mapUnitListToJsonArray(List<UnitInfo> unitInfos, boolean isIncludeUser) {
        if(unitInfos==null || unitInfos.isEmpty()){
            return null;
        }
        JSONArray unitJsonArray = new JSONArray();
        for (UnitInfo unit : unitInfos) {
            JSONObject unitJson = JSONObject.from(unit);
            if(isIncludeUser) {
                List<UserInfo> users = userInfoDao.listUsersByUnit(unit.getUnitCode());
                if (users != null && !users.isEmpty()) {
                    unitJson.put("unitUsers", JSON.toJSON(users));
                }
            }
            unitJsonArray.add(unitJson);
        }
        return unitJsonArray;
    }

    @Override
    public List<UnitInfo> listUnitInfosByParams(String topUnit, Map<String, Object> filterParams) {
        // 添加租户过滤条件
        filterParams.put("topUnit", topUnit);
        return unitInfoDao.listObjectsByProperties(filterParams);
    }

    @Override
    public List<UnitInfo> listUnitInfosByCodes(Collection<String> unitCodes) {
        return  unitInfoDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("unitCode_in", unitCodes)
        );
    }

    private TreeNode<UnitInfo> createUnitTreeNode(UnitInfo unit,
                                                  Map<String, Boolean> unitStats, Map<String, TreeNode<UnitInfo>> unitNodes) {
        if(unitNodes.containsKey(unit.getUnitCode())){
            return unitNodes.get(unit.getUnitCode());
        }
        TreeNode<UnitInfo> node = new TreeNode<>(unit);
        List<UnitInfo> children = unitInfoDao.listSubUnits(unit.getUnitCode());
        if (children != null && !children.isEmpty()) {
            List<TreeNode<UnitInfo>> treeNodes = new ArrayList<>();
            for (UnitInfo child : children) {
                if(unitStats.containsKey(child.getUnitCode())) {
                    unitStats.put(child.getUnitCode(), false);
                }
                treeNodes.add(createUnitTreeNode(child, unitStats, unitNodes));
            }
            node.setChildren(treeNodes);
        }
        unitNodes.put(unit.getUnitCode(), node);
        return node;
    }

    private void addUnitJsonNode(JSONArray treeNodes, JSONObject parentNode, TreeNode<UnitInfo> unitNode,
                                 boolean isIncludeUser, boolean isAsTree){
        UnitInfo unit = unitNode.getValue();
        JSONObject node = JSONObject.from(unit);
        if(isIncludeUser){
            List<UserInfo> users = userInfoDao.listUsersByUnit(unit.getUnitCode());
            if (users != null && !users.isEmpty()) {
                node.put("unitUsers", JSON.toJSON(users));
            }
        }
        if(parentNode == null || !isAsTree) {
            treeNodes.add(node);
        } else {
            if(parentNode.containsKey("subUnits")){
                JSONArray subUnits = parentNode.getJSONArray("subUnits");
                subUnits.add(node);
            } else {
                JSONArray subUnits = new JSONArray();
                subUnits.add(node);
                parentNode.put("subUnits", subUnits);
            }
        }
        if(unitNode.getChildren() != null && !unitNode.getChildren().isEmpty()) {
            for (TreeNode<UnitInfo> child : unitNode.getChildren()) {
                addUnitJsonNode(treeNodes, node, child, isIncludeUser, isAsTree);
            }
        }
    }

    /**
     * 获取机构树形结构
     * @param topUnit 顶级机构代码
     * @param parentUnitCodes 父机构代码数组， 可以是多个。这个其中如果机构间有层级关系并且以树形结构返回，
     *                        返回的数组中的长度可能少于parentUnitCodes的长度，
     * @param isIncludeUser 是否包含用户， 如果包含用户，用户在 unitUsers属性中
     * @param isAsTree 是否返回树形结构，是否以树形结构实现，子机构在subUnits属性中，
     *                 否则为以数组形式返回，顺序为树型结构的深度优先遍历的结果
     * @return 机构树形结构，或者数组结构
     */
    @Override
    public JSONArray listSubUnitAsJSONArray(String topUnit, Collection<String> parentUnitCodes, boolean isIncludeUser, boolean isAsTree) {
        List<UnitInfo> units = unitInfoDao.listObjectsByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "unitCode_in", parentUnitCodes) );
        if(units == null || units.isEmpty()) return null;
        Map<String, Boolean> unitStats = new HashMap<>();
        for (UnitInfo unit : units) {
            unitStats.put(unit.getUnitCode(), true);
        }
        Map<String, TreeNode<UnitInfo>> unitNodes = new HashMap<>();
        // 根据父机构代码数组获取子机构，并组织成树形结构
        for (UnitInfo unit : units) {
            createUnitTreeNode(unit, unitStats, unitNodes);
        }
        //sortAsTree | storeAsTree
        JSONArray treeNodes = new JSONArray();
        for(Map.Entry<String, Boolean> usEnt : unitStats.entrySet()){
            if(usEnt.getValue()) {
                addUnitJsonNode(treeNodes, null, unitNodes.get(usEnt.getKey()), isIncludeUser, isAsTree);
            }
        }
        return treeNodes;
    }

    @Override
    public JSONArray listSubUnits(String topUnit, Collection<String> parentUnitCodes) {
        return listSubUnitAsJSONArray(topUnit, parentUnitCodes, false, true);
    }

    @Override
    public JSONArray listSubUnitsWithUser(String topUnit, Collection<String> parentUnitCodes) {
        return listSubUnitAsJSONArray(topUnit, parentUnitCodes, true, true);
    }

    // 用户机构关系管理接口实现
    @Override
    public void saveUserUnit(UserUnit userUnit) {
        userUnit.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        userUnitDao.saveNewObject(userUnit);
        //刷新缓存
        CodeRepositoryCache.evictCache("UserUnit", userUnit.getTopUnit());
    }

    @Override
    public void updateUserUnit(UserUnit userUnit) {
        userUnit.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        userUnitDao.updateObject(userUnit);
        //刷新缓存
        CodeRepositoryCache.evictCache("UserUnit", userUnit.getTopUnit());
    }

    @Override
    public void deleteUserUnit(String userUnitId) {
        UserUnit userUnit = userUnitDao.getObjectById(userUnitId);
        if(userUnit==null) return;
        if(userUnitDao.countUserUnitByUser(userUnit.getTopUnit(), userUnit.getUserCode())<=1){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.703.cannot_delete_userunit"));
        }
        userUnitDao.deleteObjectById(userUnitId);
        //刷新缓存
        CodeRepositoryCache.evictCache("UserUnit", userUnit.getTopUnit());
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
    public void inviteUserJoinTenant(TenantMemberApply tenantMemberApply, UserInfo currentUser) {
        if (tenantMemberApply == null) {
            throw new ObjectException(I18nSupport.getMessage("error.611.invite_info_required"));
        }
        if (tenantMemberApply.getUserCode() == null || tenantMemberApply.getTopUnit() == null) {
            throw new ObjectException(I18nSupport.getMessage("error.611.invite_info_incomplete"));
        }
        if (currentUser == null || currentUser.getUserCode() == null) {
            throw new ObjectException(I18nSupport.getMessage("error.302.user_not_login"));
        }
        if(SecurityMetadata.isTenantUser(tenantMemberApply.getTopUnit(), tenantMemberApply.getUserCode())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.user_already_join_tenant"));
        }

        String currentUserCode = currentUser.getUserCode();
        boolean isSystemAdmin = SecurityMetadata.isTenantAdmin(
                ConstValueRepo.SYSTEM_TENANT_TOP_UNIT, currentUserCode);
        if (!isSystemAdmin) {
            SecurityMetadata.assertOrganizeAdmin(tenantMemberApply.getTopUnit(), currentUserCode);
        }

        tenantManager.assertCanCreateResource(tenantMemberApply.getTopUnit(), "U");
        tenantMemberApply.setInviterUserCode(currentUserCode);
        tenantMemberApply.setApplyTime(DatetimeOpt.currentUtilDate());
        tenantMemberApply.setApplyType("T");
        tenantMemberApply.setApplyState(isSystemAdmin ? "C" : "A");
        tenantMemberApplyDao.mergeObject(tenantMemberApply);
        if (isSystemAdmin) {
            saveInvitedUserUnit(tenantMemberApply);
        }
    }

    private void saveInvitedUserUnit(TenantMemberApply tenantMemberApply) {
        UserUnit userUnit = new UserUnit();
        userUnit.setUserUnitId(UuidOpt.getUuidAsString22());
        userUnit.copyForm(tenantMemberApply);
        userUnitDao.saveNewObject(userUnit);
        //刷新缓存
        CodeRepositoryCache.evictCache("UserInfo", userUnit.getTopUnit());
        CodeRepositoryCache.evictCache("UserUnit", userUnit.getTopUnit());
        SecurityMetadata.evictUserPowerInfo(userUnit.getUserCode());
    }

    @Override
    public void cancelInviteUserJoinTenant(TenantMemberApply tenantMemberApply) {
        if (tenantMemberApply == null || tenantMemberApply.getUserCode() == null || tenantMemberApply.getTopUnit() == null) {
            throw new ObjectException(I18nSupport.getMessage("error.611.invite_info_incomplete"));
        }
        TenantMemberApply existApply = tenantMemberApplyDao.getObjectById(tenantMemberApply);
        assert "T".equals(existApply.getApplyType()) && "A".equals(existApply.getApplyState());

        tenantMemberApply.setApplyState("D");
        tenantMemberApplyDao.updateObject(tenantMemberApply);
    }

    @Override
    public void acceptUserApplyJoinTenant(TenantMemberApply tenantMemberApply) {
        if (tenantMemberApply == null || tenantMemberApply.getUserCode() == null || tenantMemberApply.getTopUnit() == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.apply_record_not_found"));
        }
        TenantMemberApply existApply = tenantMemberApplyDao.getObjectById(tenantMemberApply);
        if (existApply == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.apply_record_not_found"));
        }
        tenantManager.assertCanCreateResource(tenantMemberApply.getTopUnit(), "U");
        assert "U".equals(existApply.getApplyType()) && "A".equals(existApply.getApplyState());
        tenantMemberApply.setApplyState("C");
        tenantMemberApplyDao.updateObject(tenantMemberApply);
        UserUnit userUnit = new UserUnit();
        userUnit.setUserUnitId(UuidOpt.getUuidAsString22());
        userUnit.copyForm(tenantMemberApply);
        userUnitDao.saveNewObject(userUnit);
        //刷新缓存
        CodeRepositoryCache.evictCache("UserInfo", userUnit.getTopUnit());
        CodeRepositoryCache.evictCache("UserUnit", userUnit.getTopUnit());
        SecurityMetadata.evictUserPowerInfo(userUnit.getUserCode());
    }

    @Override
    public void rejectUserApplyJoinTenant(TenantMemberApply tenantMemberApply) {
        if (tenantMemberApply == null || tenantMemberApply.getUserCode() == null || tenantMemberApply.getTopUnit() == null) {
            throw new ObjectException(I18nSupport.getMessage("error.611.invite_info_incomplete"));
        }
        TenantMemberApply existApply = tenantMemberApplyDao.getObjectById(tenantMemberApply);
        assert "U".equals(existApply.getApplyType()) && "A".equals(existApply.getApplyState());
        tenantMemberApply.setApplyState("R");
        tenantMemberApplyDao.updateObject(tenantMemberApply);
    }

    @Override
    public JSONArray listTenantInviteUser(String topUnit, String applyType, String [] applyStates, PageDesc pageDesc) {
        return tenantMemberApplyDao.listTenantInviteUser(topUnit, applyType, applyStates, pageDesc);
    }

}
