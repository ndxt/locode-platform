package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.TenantMemberApply;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.OrganizeManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 新建机构、修改机构、删除机构、查询机构，对应的po对象 UnitInfo
 * 在机构中添加人员、删除机构人员、修改机构人员关系、查询机构人员， 对应的po对象 UserUnit
 * 对应老系统的 UnitInfoController 和 UserUnitController
 * @author codefan@sina.com
 */
@Tag(name = "组织架构管理接口", description = "用于用户、机构和用户与机构关系管理")
@Controller
@RequestMapping("/sys/org")
public class OrganizeController extends BaseController {

    @Autowired
    private OrganizeManager organizeManager;

    // 机构管理接口
    @PostMapping("/unit")
    @WrapUpResponseBody
    @Operation(summary = "新建机构")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "unitInfo.topUnit")
    @RecordOperationLog(content = "创建机构：{unitInfo.unitName}", module = "organize", method = "create", topUnit = "unitInfo.topUnit")
    public UnitInfo saveUnit(@RequestBody UnitInfo unitInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        unitInfo.setCreator(currentUser.getUserCode());
        unitInfo.setLastUpdator(currentUser.getUserCode());
        organizeManager.saveUnit(unitInfo);
        return unitInfo;
    }

    @PutMapping("/unit")
    @WrapUpResponseBody
    @Operation(summary = "修改机构")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "unitInfo.topUnit")
    @RecordOperationLog(content = "修改机构：{unitInfo.unitName}", module = "organize", method = "update", topUnit = "unitInfo.topUnit")
    public void updateUnit(@RequestBody UnitInfo unitInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        unitInfo.setLastUpdator(currentUser.getUserCode());
        organizeManager.updateUnit(unitInfo);
    }

    @DeleteMapping("/unit/{unitCode}")
    @WrapUpResponseBody
    @Operation(summary = "删除机构")
    public void deleteUnit(@PathVariable String unitCode, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        UnitInfo unitInfo = organizeManager.getUnitByCode(unitCode);
        SecurityMetadata.assertOrganizeAdmin(unitInfo.getTopUnit(), currentUser.getUserCode());
        organizeManager.deleteUnit(unitCode);
        OperationLogCenter.log(OperationLog.create()
            .module("organize").method("delete")
            .user(currentUser.getUserCode())
            .topUnit(unitInfo.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除机构：" + unitCode));
    }

    @GetMapping("/unit/{unitCode}")
    @WrapUpResponseBody
    @Operation(summary = "获取机构信息")
    @CertificateFilter(topUnit = "topUnit")
    public UnitInfo getUnitByCode(@PathVariable String unitCode, String topUnit) {
        UnitInfo unitInfo = organizeManager.getUnitByCode(unitCode);
        if(unitInfo == null || !unitInfo.getTopUnit().equals(topUnit)){
            return null;
        }
        return unitInfo;
    }

    @GetMapping("/list/unit")
    @WrapUpResponseBody
    @Operation(summary = "查询机构信息列表")
    @CertificateFilter(topUnit = "topUnit")
    public PageQueryResult<UnitInfo> queryUnits(String topUnit, PageDesc pageDesc, HttpServletRequest request) {
        Map<String, Object> filters = BaseController.collectRequestParameters(request);
        List<UnitInfo> units = organizeManager.listUnitInfosByParams(topUnit, filters, pageDesc);
        return PageQueryResult.createResult(units, pageDesc);
    }

    @GetMapping("/subUnit/{parentCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询子机构")
    @CertificateFilter(topUnit = "topUnit")
    public JSONArray listSubUnits(@PathVariable("parentCode") String parentCode, String topUnit) {
        if(StringUtils.isBlank(parentCode)){
            return organizeManager.listSubUnits(topUnit, List.of(topUnit));
        }
        return organizeManager.listSubUnits(topUnit, List.of(parentCode));
    }

    @GetMapping("/subUnitUser/{parentCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询子机构")
    @CertificateFilter(topUnit = "topUnit")
    public JSONArray listSubUnitsWithUser(@PathVariable("parentCode") String parentCode, String topUnit) {
        if(StringUtils.isBlank(parentCode)){
            return organizeManager.listSubUnitsWithUser(topUnit, List.of(topUnit));
        }
        return organizeManager.listSubUnitsWithUser(topUnit, List.of(parentCode));
    }

    @GetMapping("/managedUnit")
    @WrapUpResponseBody
    @Operation(summary = "管理的组织，只有组织管理员可以调用这个接口")
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN)
    public JSONArray listManagedUnits(String topUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String parentUnitCodes = SecurityMetadata.getUserGroupRoleParameter(topUnit, currentUser.getUserCode(), topUnit);
        if(StringUtils.isBlank(parentUnitCodes)){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.organize_admin_role_config_error"));
        }
        String[] unitCodeList = parentUnitCodes.split(",");
        return organizeManager.listSubUnits(topUnit, CollectionsOpt.arrayToList(unitCodeList));
    }

    @GetMapping("/managedUnitUser")
    @WrapUpResponseBody
    @Operation(summary = "管理的组织用户，只有组织管理员可以调用这个接口")
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN)
    public JSONArray listManagedUnitUsers(String topUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String parentUnitCodes = SecurityMetadata.getUserGroupRoleParameter(topUnit, currentUser.getUserCode(), topUnit);
        if(StringUtils.isBlank(parentUnitCodes)){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.organize_admin_role_config_error"));
        }
        String[] unitCodeList = parentUnitCodes.split(",");
        return organizeManager.listSubUnitsWithUser(topUnit, CollectionsOpt.arrayToList(unitCodeList));
    }

    // 用户机构关系管理接口
    @PostMapping("/userUnit")
    @WrapUpResponseBody
    @Operation(summary = "添加用户机构关系")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "userUnit.topUnit")
    @RecordOperationLog(content = "添加用户机构关系：{userUnit.userCode}", module = "organize", method = "addUserUnit", topUnit = "userUnit.topUnit")
    public void saveUserUnit(@RequestBody UserUnit userUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        userUnit.setLastUpdator(currentUser.getUserCode());
        organizeManager.saveUserUnit(userUnit);
    }

    @PutMapping("/userUnit")
    @WrapUpResponseBody
    @Operation(summary = "修改用户机构关系")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "userUnit.topUnit")
    @RecordOperationLog(content = "修改用户机构关系：{userUnit.userCode}", module = "organize", method = "updateUserUnit", topUnit = "userUnit.topUnit")
    public void updateUserUnit(@RequestBody UserUnit userUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        userUnit.setLastUpdator(currentUser.getUserCode());
        organizeManager.updateUserUnit(userUnit);
    }

    @DeleteMapping("/userUnit/{userUnitId}")
    @WrapUpResponseBody
    @Operation(summary = "删除用户机构关系")
    public void deleteUserUnit(@PathVariable String userUnitId, HttpServletRequest request) {
        UserUnit userUnit = organizeManager.getUserUnit(userUnitId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertOrganizeAdmin(userUnit.getTopUnit(), currentUser.getUserCode());
        organizeManager.deleteUserUnit(userUnitId);
        OperationLogCenter.log(OperationLog.create()
            .module("organize").method("deleteUserUnit")
            .user(currentUser.getUserCode())
            .topUnit(userUnit.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除用户机构关系：" + userUnit.getUserCode()));
    }

    @GetMapping("/userUnits/{topUnit}/{userCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询用户的机构关系")
    @CertificateFilter(topUnit = "topUnit")
    public JSONArray listUserUnits(@PathVariable String topUnit, @PathVariable String userCode) {
        List<UserUnit> userUnits = organizeManager.listUserUnits(topUnit, userCode);
        return DictionaryMapUtils.objectsToJSONArray(topUnit, userUnits);
    }

    @GetMapping("/unitUsers/{topUnit}/{unitCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询机构的用户")
    @CertificateFilter(topUnit = "topUnit")
    public JSONArray listUnitUsers(@PathVariable String topUnit, @PathVariable String unitCode) {
        List<UserUnit> userUnits = organizeManager.listUnitUsers(unitCode);
        if(userUnits.isEmpty()){
            return new JSONArray();
        }
        if(!Strings.CS.equals(userUnits.get(0).getTopUnit(), topUnit)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.data_validate_error"));
        }
        return DictionaryMapUtils.objectsToJSONArray(topUnit, userUnits);
    }

    /*---------------------------社区功能--------------------------------------------*/
    @GetMapping("/applyList")
    @WrapUpResponseBody
    @Operation(summary = "查询租户邀请和用户申请列表", description = "查询指定租户的邀请和用户申请信息")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "topUnit")
    public PageQueryResult<Object> listTenantInviteUser(
            @Parameter(description = "租户代码", required = true, example = "tenant001")
            @RequestParam String topUnit,
            @Parameter(description = "申请类型：U-用户申请加入，T-租户邀请用户", example = "U")
            @RequestParam String applyType,
            @Parameter(description = "申请状态：A-申请中，C-已接受，R-已拒绝，D-已撤销", example = "A")
            @RequestParam(required = false) String [] applyStates,
            PageDesc pageDesc) {
        JSONArray applies = organizeManager.listTenantInviteUser(topUnit, applyType, applyStates, pageDesc);
        return PageQueryResult.createJSONArrayResult(applies, pageDesc);
    }

    @PostMapping("/inviteUser")
    @WrapUpResponseBody
    @Operation(summary = "邀请用户加入租户", description = "租户管理员邀请用户加入租户")
    @CertificateFilter
    @RecordOperationLog(content = "邀请用户加入租户：{tenantMemberApply.userCode}", module = "organize", method = "inviteUser", topUnit = "tenantMemberApply.topUnit")
    public void inviteUserJoinTenant(
            @RequestBody TenantMemberApply tenantMemberApply, HttpServletRequest request) {
        if(StringUtils.isBlank(tenantMemberApply.getUserCode())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.user_code_required"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        organizeManager.inviteUserJoinTenant(tenantMemberApply, currentUser);
    }

    @PostMapping("/cancelInvite")
    @WrapUpResponseBody
    @Operation(summary = "取消邀请", description = "租户管理员取消对用户的邀请")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "tenantMemberApply.topUnit")
    @RecordOperationLog(content = "取消邀请用户：{tenantMemberApply.userCode}", module = "organize", method = "cancelInvite", topUnit = "tenantMemberApply.topUnit")
    public void cancelInviteUserJoinTenant(@RequestBody TenantMemberApply tenantMemberApply) {
        organizeManager.cancelInviteUserJoinTenant(tenantMemberApply);
    }

    @PostMapping("/acceptApply")
    @WrapUpResponseBody
    @Operation(summary = "接受用户加入申请", description = "租户管理员接受用户的加入申请")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "tenantMemberApply.topUnit")
    @RecordOperationLog(content = "接受用户加入申请：{tenantMemberApply.userCode}", module = "organize", method = "acceptApply", topUnit = "tenantMemberApply.topUnit")
    public void acceptUserApplyJoinTenant(@RequestBody TenantMemberApply tenantMemberApply) {
        organizeManager.acceptUserApplyJoinTenant(tenantMemberApply);
    }

    @PostMapping("/rejectApply")
    @WrapUpResponseBody
    @Operation(summary = "拒绝用户加入申请", description = "租户管理员拒绝用户的加入申请")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "tenantMemberApply.topUnit")
    @RecordOperationLog(content = "拒绝用户加入申请：{tenantMemberApply.userCode}", module = "organize", method = "rejectApply", topUnit = "tenantMemberApply.topUnit")
    public void rejectUserApplyJoinTenant(@RequestBody TenantMemberApply tenantMemberApply) {
        tenantMemberApply.setApplyState("R");
        organizeManager.rejectUserApplyJoinTenant(tenantMemberApply);
    }

}
