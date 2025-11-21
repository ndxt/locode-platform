package net.locode.platform.system.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.OrganizeManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 新建机构、修改机构、删除机构、查询机构，对应的po对象 UnitInfo
 * 在机构中添加人员、删除机构人员、修改机构人员关系、查询机构人员， 对应的po对象 UserUnit
 * 对应老系统的 UnitInfoController 和 UserUnitController
 * @author codefan@sina.com
 */
@Tag(name = "组织架构管理接口", description = "用于用户、机构和用户与机构关系管理")
@Controller
@RequestMapping("/org")
public class OrganizeController extends BaseController {

    @Autowired
    private OrganizeManager organizeManager;

    // 机构管理接口
    @PostMapping("/unit")
    @WrapUpResponseBody
    @Operation(summary = "新建机构")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "unitInfo.topUnit")
    public void saveUnit(@RequestBody UnitInfo unitInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        unitInfo.setCreator(currentUser.getUserCode());
        unitInfo.setLastUpdator(currentUser.getUserCode());
        organizeManager.saveUnit(unitInfo);
    }

    @PutMapping("/unit")
    @WrapUpResponseBody
    @Operation(summary = "修改机构")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "unitInfo.topUnit")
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
        // 需要验证权限
        organizeManager.deleteUnit(unitCode);
    }

    @GetMapping("/unit/{unitCode}")
    @WrapUpResponseBody
    @Operation(summary = "获取机构信息")
    @CertificateFilter(topUnit = "topUnit")
    public UnitInfo getUnitByCode(@PathVariable String unitCode, String topUnit) {
        return organizeManager.getUnitByCode(unitCode);
    }


    @GetMapping("/unit/sub/{parentUnitCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询子机构")
    @CertificateFilter(topUnit = "topUnit")
    public List<UnitInfo> listSubUnits(@PathVariable String parentUnitCode, String topUnit) {
        return organizeManager.listSubUnits(parentUnitCode);
    }

    @GetMapping("/unit/top")
    @WrapUpResponseBody
    @Operation(summary = "查询顶级机构")
    public List<UnitInfo> listTopUnits() {
        return organizeManager.listTopUnits();
    }

    @GetMapping("/unit/user/top/{userCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询用户的顶级机构")
    @CertificateFilter(topUnit = "topUnit")
    public List<UnitInfo> listUserTopUnits(@PathVariable String userCode, String topUnit) {
        return organizeManager.listUserTopUnits(userCode);
    }

    @GetMapping("/unit/count/{topUnit}")
    @WrapUpResponseBody
    @Operation(summary = "统计租户下机构数量")
    @CertificateFilter(topUnit = "topUnit")
    public int countUnitByTopUnit(@PathVariable String topUnit) {
        return organizeManager.countUnitByTopUnit(topUnit);
    }

    // 用户机构关系管理接口
    @PostMapping("/userUnit")
    @WrapUpResponseBody
    @Operation(summary = "添加用户机构关系")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "userUnit.topUnit")
    public void saveUserUnit(@RequestBody UserUnit userUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        userUnit.setLastUpdator(currentUser.getUserCode());
        organizeManager.saveUserUnit(userUnit);
    }

    @PutMapping("/userUnit")
    @WrapUpResponseBody
    @Operation(summary = "修改用户机构关系")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "userUnit.topUnit")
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
        // 需要验证权限
        organizeManager.deleteUserUnit(userUnitId);
    }

    @DeleteMapping("/userUnit/user/{topUnit}/{userCode}")
    @WrapUpResponseBody
    @Operation(summary = "删除用户的所有机构关系")
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "topUnit")
    public void deleteUserUnitByUser(@PathVariable String topUnit, @PathVariable String userCode) {
        organizeManager.deleteUserUnitByUser(topUnit, userCode);
    }

    @DeleteMapping("/userUnit/unit/{unitCode}")
    @WrapUpResponseBody
    @Operation(summary = "删除机构的所有用户关系")
    public void deleteUserUnitByUnit(@PathVariable String unitCode, HttpServletRequest request) {
        // 需要验证权限
        organizeManager.deleteUserUnitByUnit(unitCode);
    }

    @GetMapping("/userUnit/{userUnitId}")
    @WrapUpResponseBody
    @Operation(summary = "获取用户机构关系")
    @CertificateFilter(topUnit = "topUnit")
    public UserUnit getUserUnit(@PathVariable String userUnitId, String topUnit) {
        return organizeManager.getUserUnit(userUnitId);
    }

    @GetMapping("/userUnit/user/{topUnit}/{userCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询用户的机构关系")
    @CertificateFilter(topUnit = "topUnit")
    public List<UserUnit> listUserUnits(@PathVariable String topUnit, @PathVariable String userCode) {
        return organizeManager.listUserUnits(topUnit, userCode);
    }

    @GetMapping("/userUnit/unit/{unitCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询机构的用户")
    @CertificateFilter(topUnit = "topUnit")
    public List<UserUnit> listUnitUsers(@PathVariable String unitCode, String topUnit) {
        return organizeManager.listUnitUsers(unitCode);
    }

    @GetMapping("/userUnit/tenant/{topUnit}")
    @WrapUpResponseBody
    @Operation(summary = "查询租户的所有用户机构关系")
    @CertificateFilter(topUnit = "topUnit")
    public List<UserUnit> listUserUnitsByTenant(@PathVariable String topUnit) {
        return organizeManager.listUserUnitsByTenant(topUnit);
    }

    @GetMapping("/userUnit/count/{topUnit}")
    @WrapUpResponseBody
    @Operation(summary = "统计租户下用户数量")
    @CertificateFilter(topUnit = "topUnit")
    public int countUserByTopUnit(@PathVariable String topUnit) {
        return organizeManager.countUserByTopUnit(topUnit);
    }

    @GetMapping("/userUnit/tenants/{userCode}")
    @WrapUpResponseBody
    @Operation(summary = "查询用户的所有租户")
    @CertificateFilter(topUnit = "topUnit")
    public List<String> listUserTenantCodes(@PathVariable String userCode, String topUnit) {
        return organizeManager.listUserTenantCodes(userCode);
    }
}
