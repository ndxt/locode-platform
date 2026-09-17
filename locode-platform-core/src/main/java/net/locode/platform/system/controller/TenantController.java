package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.TenantManager;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 新建租户、租户资源配置、租户管理员、租户成员
 * @author codefan@sina.com
 */
@Tag(name = "租户管理接口", description = "新建租户、租户资源配置、租户管理员、租户成员")
@RestController
@RequestMapping("/sys/tenant")
public class TenantController extends BaseController {

    @Autowired
    private TenantManager tenantManager;

    /**
     * 查询租户列表
     */
    @Operation(summary = "查询租户列表")
    @GetMapping("/list")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)
    public PageQueryResult<TenantInfo> listTenants(PageDesc pageDesc, HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        List<TenantInfo> tenants = tenantManager.listTenants(filterMap, pageDesc);
        return PageQueryResult.createResult(tenants, pageDesc);
    }

    @Operation(summary = "查询租户名，供申请加入租户使用")
    @GetMapping("/listTopUnit")
    @WrapUpResponseBody
    @CertificateFilter
    public PageQueryResult<Object> listTenantsName(PageDesc pageDesc, HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        JSONArray tenants = tenantManager.listTenantsName(filterMap, pageDesc);
        return PageQueryResult.createResult(tenants, pageDesc);
    }

    /**
     * 新建租户
     *
     * @param tenantInfo 租户信息
     * @param request    请求
     * @return 创建后的租户信息（含生成的 topUnit 主键）
     */
    @Operation(summary = "新建租户")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)
    @RecordOperationLog(content = "创建租户：{tenantInfo.tenantName}", module = "tenant", method = "create", topUnit = ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)
    public TenantInfo createTenant(@RequestBody TenantInfo tenantInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        tenantInfo.setCreator(currentUser.getUserCode());
        tenantInfo.setTenantStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        tenantManager.createTenant(tenantInfo);
        return tenantInfo;
    }

    /**
     * 修改租户基本信息
     */
    @Operation(summary = "修改租户基本信息")
    @PutMapping
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "tenantInfo.topUnit")
    @RecordOperationLog(content = "修改租户：{tenantInfo.topUnit}", module = "tenant", method = "update", topUnit = "tenantInfo.topUnit")
    public void updateTenant(@RequestBody TenantInfo tenantInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        tenantInfo.setLastUpdator(currentUser.getUserCode());
        tenantManager.updateTenant(tenantInfo);
    }

    /**
     * 设置租户管理员
     */
    @Operation(summary = "设置租户管理员")
    @PostMapping("/admin")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "workGroup.topUnit")
    @RecordOperationLog(content = "设置租户管理员：{workGroup.userCode}", module = "tenant", method = "setAdmin", topUnit = "workGroup.topUnit")
    public void setTenantAdmin(@RequestBody WorkGroup workGroup, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        workGroup.setCreator(currentUser.getUserCode());
        workGroup.setCreateTime(DatetimeOpt.currentUtilDate());
        tenantManager.setTenantAdmin(workGroup);
    }

    @Operation(summary = "查询租户管理员")
    @GetMapping("/admin/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "topUnit")
    public PageQueryResult<Object> listTenantAdmin(
            @Parameter(description = "租户机构代码") @PathVariable String topUnit,
            HttpServletRequest request, PageDesc pageDesc) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        List<WorkGroup> workGroups = tenantManager.listTenantAdmin(topUnit, filterMap, pageDesc);
        return PageQueryResult.createJSONArrayResult(
                DictionaryMapUtils.objectsToJSONArray(topUnit, workGroups), pageDesc);
    }
    /**
     * 删除租户管理员
     */
    @Operation(summary = "删除租户管理员")
    @DeleteMapping("/admin/{topUnit}/{userCode}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "topUnit")
    @RecordOperationLog(content = "删除租户管理员：{userCode}", module = "tenant", method = "deleteAdmin", topUnit = "topUnit")
    public void deleteTenantAdmin(
            @Parameter(description = "租户机构代码") @PathVariable String topUnit,
            @Parameter(description = "用户代码") @PathVariable String userCode) {
        tenantManager.deleteTenantAdmin(topUnit, userCode);
    }

    /**
     * 转让租户
     */
    @Operation(summary = "转让租户, WorkGroup中只需要两个属性 topUnit：租户代码，userCode：新的所有人")
    @PostMapping("/transferOwner")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_OWNER, topUnit = "workGroup.topUnit")
    @RecordOperationLog(content = "转让租户：{workGroup.topUnit}", module = "tenant", method = "transfer", topUnit = "workGroup.topUnit")
    public void transferTenant(@RequestBody WorkGroup workGroup, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        tenantManager.transferTenant(workGroup.getTopUnit(), currentUser.getUserCode(), workGroup.getUserCode());
    }

    /**
     * 注销租户
     */
    @Operation(summary = "注销租户")
    @PostMapping("/blankOut")
    @WrapUpResponseBody
    @RecordOperationLog(content = "注销租户：{tenantInfo.topUnit}", module = "tenant", method = "deregister", topUnit = "tenantInfo.topUnit")
    public void deregisterTenant(@RequestBody TenantInfo tenantInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        TenantInfo dbTenant = tenantManager.getTenant(tenantInfo.getTopUnit());
        if(!Strings.CS.equals(dbTenant.getOwnUser(), currentUser.getUserCode())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.403.only_owner_can_deregister"));
        }
        tenantManager.deregisterTenant(tenantInfo.getTopUnit());
    }

    /**
     * 查询特定租户
     */
    @Operation(summary = "查询特定租户")
    @GetMapping("/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter
    public TenantInfo getTenant(
            @Parameter(description = "租户机构代码") @PathVariable String topUnit) {
        return tenantManager.getTenant(topUnit);
    }

    /**
     * 查询租户统计信息
     */
    @Operation(summary = "查询租户统计信息", description = "返回租户基本信息及机构数量、人员数量、应用数量、文件空间")
    @GetMapping("/stat/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter
    public JSONObject getTenantStat(@Parameter(description = "租户机构代码") @PathVariable String topUnit) {
        return tenantManager.getTenantStat(topUnit);
    }

    /**
     * 给租户配置资源
     */
    @Operation(summary = "给租户配置资源")
    @PostMapping("/configResources")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)
    @RecordOperationLog(content = "配置租户资源：{tenantInfo.topUnit}", module = "tenant", method = "configResources", topUnit = "tenantInfo.topUnit")
    public void configureResources(@RequestBody TenantInfo tenantInfo) {
        tenantManager.configureResources(tenantInfo);
    }
}
