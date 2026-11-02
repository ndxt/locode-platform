package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.po.TenantMemberApply;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;

import java.util.Collection;
import java.util.List;
import java.util.Map;

public interface OrganizeManager {

    // 机构管理接口
    void saveUnit(UnitInfo unitInfo);

    void updateUnit(UnitInfo unitInfo);

    /** 区分未提供上级机构与显式传 null 调整为顶层。 */
    void updateUnit(UnitInfo unitInfo, boolean parentUnitProvided);

    void deleteUnit(String unitCode);

    UnitInfo getUnitByCode(String unitCode);

    List<UnitInfo> listUnitInfosByParams(String topUnit, Map<String, Object> filterParams);

    JSONArray mapUnitListToJsonArray(List<UnitInfo> unitInfos, boolean isIncludeUser);

    List<UnitInfo> listUnitInfosByCodes(Collection<String> unitCodes);

    List<UnitInfo> listUnitInfosByParams(String topUnit, Map<String, Object> filterParams, PageDesc pageDesc);

    JSONArray listSubUnitAsJSONArray(String topUnit, Collection<String> parentUnitCodes, boolean isIncludeUser, boolean isAsTree);

    JSONArray listSubUnits(String topUnit, Collection<String> parentUnitCodes);

    JSONArray listSubUnitsWithUser(String topUnit, Collection<String> parentUnitCodes);

    // 用户机构关系管理接口
    void saveUserUnit(UserUnit userUnit);

    void updateUserUnit(UserUnit userUnit);

    void deleteUserUnit(String userUnitId);

    UserUnit getUserUnit(String userUnitId);

    List<UserUnit> listUserUnits(String topUnit, String userCode);

    List<UserUnit> listUnitUsers(String unitCode);
    // ----------------邀请用户加入租户-------------

    void inviteUserJoinTenant(TenantMemberApply tenantMemberApply, UserInfo currentUser);

    void cancelInviteUserJoinTenant(TenantMemberApply tenantMemberApply);

    void acceptUserApplyJoinTenant(TenantMemberApply tenantMemberApply);

    void rejectUserApplyJoinTenant(TenantMemberApply tenantMemberApply);
    /**
     * 查询待审核或者接受的 申请信息
     * @param topUnit 租户代阿明
     * @param applyType  U 用户申请，T 租户邀请
     * @param pageDesc 分页信息
     * @return 用户租户申请信息
     */
    JSONArray listTenantInviteUser(String topUnit, String applyType, String [] applyStates, PageDesc pageDesc);
}
