package net.locode.platform.resource.controller;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.network.HtmlFormUtils;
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
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.po.RoleFormula;
import net.locode.platform.resource.service.RoleFormulaManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Tag(name = "权限表达式接口", description = "权限表达式维护接口")
@Controller
@RequestMapping("/res/roleFormula")
public class RoleFormulaController extends BaseController {

    @Autowired
    private RoleFormulaManager roleFormulaManager;

    @Operation(summary = "权限表达式列表", description = "分页查询权限表达式列表")
    @GetMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public PageQueryResult<RoleFormula> listRoleFormulas(
            @Parameter(description = "租户ID", required = true) String topUnit,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        filterMap.put("topUnit", topUnit);
        List<RoleFormula> formulas = roleFormulaManager.listRoleFormulas(filterMap, pageDesc);
        return PageQueryResult.createResult(formulas, pageDesc);
    }

    @Operation(summary = "获取权限表达式", description = "根据表达式代码获取权限表达式")
    @GetMapping("/{formulaCode}")
    @WrapUpResponseBody
    public RoleFormula getRoleFormula(
            @Parameter(description = "表达式代码", required = true) @PathVariable String formulaCode,
            HttpServletRequest request) {
        RoleFormula roleFormula = roleFormulaManager.getRoleFormulaByCode(formulaCode);
        if (roleFormula == null) {
            return null;
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAnyTeamMember(roleFormula.getTopUnit(), currentUser.getUserCode());
        return roleFormula;
    }

    @Operation(summary = "新增权限表达式", description = "创建新的权限表达式")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "roleFormula.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    @RecordOperationLog(content = "创建权限表达式：{roleFormula.formulaCode}", module = "roleFormula", method = "create", topUnit = "roleFormula.topUnit")
    public RoleFormula createRoleFormula(
            @Parameter(description = "权限表达式", required = true) @RequestBody RoleFormula roleFormula,
            HttpServletRequest request) {
        if (StringUtils.isNotBlank(roleFormula.getFormulaCode())
                && roleFormulaManager.getRoleFormulaByCode(roleFormula.getFormulaCode()) != null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.702.role_formula_code_exists"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        roleFormula.setLastUpdator(currentUser.getUserCode());
        roleFormula.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        roleFormulaManager.saveRoleFormula(roleFormula);
        return roleFormula;
    }

    @Operation(summary = "修改权限表达式", description = "更新已有的权限表达式")
    @PutMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "roleFormula.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN)
    @RecordOperationLog(content = "修改权限表达式：{roleFormula.formulaCode}", module = "roleFormula", method = "update", topUnit = "roleFormula.topUnit")
    public ResponseData updateRoleFormula(
            @Parameter(description = "权限表达式", required = true) @RequestBody RoleFormula roleFormula,
            HttpServletRequest request) {
        if (StringUtils.isBlank(roleFormula.getFormulaCode())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.role_formula_code_required"));
        }
        RoleFormula dbRoleFormula = roleFormulaManager.getRoleFormulaByCode(roleFormula.getFormulaCode());
        if (dbRoleFormula == null) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request,
                            "RoleFormula", roleFormula.getFormulaCode()));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        roleFormula.setTopUnit(dbRoleFormula.getTopUnit());
        roleFormula.setLastUpdator(currentUser.getUserCode());
        roleFormula.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        roleFormulaManager.saveRoleFormula(roleFormula);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除权限表达式", description = "删除指定的权限表达式")
    @DeleteMapping("/{formulaCode}")
    @WrapUpResponseBody
    public ResponseData deleteRoleFormula(
            @Parameter(description = "表达式代码", required = true) @PathVariable String formulaCode,
            HttpServletRequest request) {
        RoleFormula roleFormula = roleFormulaManager.getRoleFormulaByCode(formulaCode);
        if (roleFormula == null) {
            return ResponseData.makeErrorMessage(604,
                    getI18nMessage("error.604.object_not_found", request,
                            "RoleFormula", formulaCode));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertResourceAdmin(roleFormula.getTopUnit(), currentUser.getUserCode());
        roleFormulaManager.deleteRoleFormulaByCode(formulaCode);
        OperationLogCenter.log(OperationLog.create()
            .module("roleFormula").method("delete")
            .user(currentUser.getUserCode())
            .topUnit(roleFormula.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除权限表达式：" + formulaCode));
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查询权限表达式对应用户", description = "根据表达式代码预览对应用户")
    @GetMapping("/viewFormulaUser/{formulaCode}")
    @WrapUpResponseBody
    public JSONArray viewRoleFormulaUsers(
            @Parameter(description = "表达式代码", required = true) @PathVariable String formulaCode,
            @Parameter(description = "机构代码") @RequestParam(required = false) String unitCode,
            HttpServletRequest request) {
        RoleFormula roleFormula = roleFormulaManager.getRoleFormulaByCode(formulaCode);
        if (roleFormula == null) {
            return null;
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAnyTeamMember(roleFormula.getTopUnit(), currentUser.getUserCode());
        String usedUnitCode = StringUtils.defaultIfBlank(unitCode, roleFormula.getTopUnit());
        return roleFormulaManager.viewRoleFormulaUsers(
                formulaCode, currentUser.getUserCode(), usedUnitCode);
    }

    @Operation(summary = "预览权限表达式对应用户", description =
            """
                表达式为itemExp ([或| itemExp][与& itemExp][非! itemExp])的形式，itemExp为下列形式
                D()P()DT()DL()GW()XZ()R()UT()UL()U()RO()
                * D 根据机构代码过滤 D(机构表达式)
                * P 根据机构代码过滤主要机构
                * DT 根据机构类型过滤 DT("角色代码常量" [,"角色代码常量"])
                * DL 根据机构标签过滤 DL("角色代码常量" [,"角色代码常量"])
                * GW 根据岗位过滤 GW("角色代码常量" [,"角色代码常量"])
                * XZ 根据行政职务过滤 XZ("角色代码常量" [,"角色代码常量"])
                * R 根据行政职务等级过滤 R(U) / R(U-) / R(U-1) / R(U--) /R(U-1--)
                * U 根据用户代码过滤 U(用户变量|"用户代码常量" [,用户变量|"用户代码常量])
                * UT 根据用户类型过滤 UT("用户类型常量" [,"用户类型常量"])
                * UL 根据用户标签过滤 UL("用户标记常量" [,"用户标记常量"])
                * RO 根据用户角色过滤 RO("系统角色代码常量" [,"系统角色代码常量"])""")
    @GetMapping("/calcUsers")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public JSONArray viewFormulaUsers(
            @Parameter(description = "权限表达式", required = true) String formula,
            @Parameter(description = "租户ID", required = true) String topUnit,
            @Parameter(description = "机构代码") @RequestParam(required = false) String unitCode,
            HttpServletRequest request) {
        if (StringUtils.isBlank(formula)) {
            return null;
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String usedUnitCode = StringUtils.defaultIfBlank(unitCode, topUnit);
        return roleFormulaManager.viewFormulaUsers(
                HtmlFormUtils.htmlString(formula),
                currentUser.getUserCode(),
                usedUnitCode);
    }

    @Operation(summary = "预览权限表达式对应机构", description =
            """
                表达式为itemExp ([或| itemExp][与& itemExp][非! itemExp])的形式，itemExp为下列形式:
                D()P()DT()DL()
                * D 根据机构代码过滤 D(机构表达式)
                * P 根据机构代码过滤主要机构
                * DT 根据机构类型过滤 DT("角色代码常量" [,"角色代码常量"])
                * DL 根据机构标签过滤 DL("角色代码常量" [,"角色代码常量"])])""")
    @GetMapping("/calcUnits")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public JSONArray viewFormulaUnits(
            @Parameter(description = "权限表达式", required = true) String formula,
            @Parameter(description = "租户ID", required = true) String topUnit,
            @Parameter(description = "机构代码") @RequestParam(required = false) String unitCode,
            HttpServletRequest request) {
        if (StringUtils.isBlank(formula)) {
            return null;
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String usedUnitCode = StringUtils.defaultIfBlank(unitCode, topUnit);
        return roleFormulaManager.viewFormulaUnits(
                HtmlFormUtils.htmlString(formula),
                currentUser.getUserCode(),
                usedUnitCode);
    }
}
