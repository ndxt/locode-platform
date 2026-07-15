package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.TenantUserDirectory;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.TenantUserDirectoryManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 租户用户目录维护接口，与 LDAP、CAS、OIDC 等具体协议无关。
 *
 * <p>{@code /sys/ldap} 下的目录维护路由为兼容已部署前端而保留，新调用应使用
 * {@code /sys/user-directory}。</p>
 */
@Tag(name = "租户用户目录接口", description = "维护租户的 LDAP、CAS、OIDC 等用户目录")
@RequestMapping({"/sys/user-directory", "/sys/ldap"})
@Controller
public class TenantUserDirectoryController extends BaseController {

    @Autowired
    private TenantUserDirectoryManager tenantUserDirectoryManager;

    @Operation(summary = "新建租户用户目录")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "directory.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public void createDirectory(@RequestBody TenantUserDirectory directory, HttpServletRequest request) {
        if (StringUtils.isBlank(directory.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.topunit_required"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        directory.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        directory.setLastUpdator(currentUser.getUserCode());
        tenantUserDirectoryManager.saveTenantUserDirectory(directory);
    }

    @Operation(summary = "删除租户用户目录")
    @DeleteMapping("/{directoryId}")
    @WrapUpResponseBody
    public void deleteDirectory(@Parameter(description = "目录ID") @PathVariable String directoryId,
                                HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        TenantUserDirectory directory = assertDirectoryExists(directoryId);
        SecurityMetadata.assertTenantAdmin(directory.getTopUnit(), currentUser.getUserCode());
        tenantUserDirectoryManager.deleteTenantUserDirectoryById(directoryId);
    }

    @Operation(summary = "修改租户用户目录")
    @PutMapping
    @WrapUpResponseBody
    public void updateDirectory(@RequestBody TenantUserDirectory directory,
                                HttpServletRequest request) {
        if (StringUtils.isBlank(directory.getDirectoryId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "用户目录ID不能为空");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        TenantUserDirectory persisted = assertDirectoryExists(directory.getDirectoryId());
        SecurityMetadata.assertTenantAdmin(persisted.getTopUnit(), currentUser.getUserCode());
        if (StringUtils.isNotBlank(directory.getTopUnit())
                && !StringUtils.equals(directory.getTopUnit(), persisted.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "不允许修改用户目录所属租户");
        }
        directory.setTopUnit(persisted.getTopUnit());
        directory.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        directory.setLastUpdator(currentUser.getUserCode());
        tenantUserDirectoryManager.updateTenantUserDirectory(directory);
    }

    @Operation(summary = "获取租户用户目录列表")
    @GetMapping("/list/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public List<TenantUserDirectory> listDirectory(
            @Parameter(description = "租户代码") @PathVariable String topUnit) {
        return tenantUserDirectoryManager.listTenantUserDirectory(topUnit);
    }

    @Operation(summary = "查询系统中支持登录的用户目录")
    @GetMapping("/listCanLogin/{directoryType}")
    @WrapUpResponseBody
    public JSONArray listLoginDirectory(@PathVariable String directoryType) {
        return tenantUserDirectoryManager.listLoginUserDirectory(directoryType);
    }

    private TenantUserDirectory assertDirectoryExists(String directoryId) {
        TenantUserDirectory directory = tenantUserDirectoryManager.getTenantUserDirectoryById(directoryId);
        if (directory == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "用户目录不存在");
        }
        return directory;
    }
}
