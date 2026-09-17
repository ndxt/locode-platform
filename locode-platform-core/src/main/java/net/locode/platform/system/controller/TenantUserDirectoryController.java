package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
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
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Set;

/**
 * 租户用户目录维护接口，与 LDAP、CAS、OIDC 等具体协议无关。
 *
 * <p>目录维护和登录目录发现统一使用 {@code /sys/user-directory}；LDAP 登录和同步
 * 仍由 {@code /sys/ldap} 专属接口负责。</p>
 */
@Tag(name = "租户用户目录接口", description = "维护租户的 LDAP、CAS、OIDC 等用户目录")
@RequestMapping("/sys/user-directory")
@Controller
public class TenantUserDirectoryController extends BaseController {

    @Autowired
    private TenantUserDirectoryManager tenantUserDirectoryManager;

    @Operation(summary = "新建租户用户目录")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "directory.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public TenantUserDirectory createDirectory(@RequestBody TenantUserDirectory directory, HttpServletRequest request) {
        if (StringUtils.isBlank(directory.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.topunit_required"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        directory.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        directory.setLastUpdator(currentUser.getUserCode());
        tenantUserDirectoryManager.saveTenantUserDirectory(directory);
        return directory;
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.user_directory_id_required"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        TenantUserDirectory persisted = assertDirectoryExists(directory.getDirectoryId());
        SecurityMetadata.assertTenantAdmin(persisted.getTopUnit(), currentUser.getUserCode());
        if (StringUtils.isNotBlank(directory.getTopUnit())
                && !Strings.CS.equals(directory.getTopUnit(), persisted.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.user_directory_tenant_immutable"));
        }
        directory.setTopUnit(persisted.getTopUnit());
        // 密钥字段不通过查询接口回传；更新时未提交密钥表示保留原值，避免前端编辑普通字段时清空凭据。
        if (StringUtils.isBlank(directory.getUserPwd())) {
            directory.setUserPwd(persisted.getUserPwd());
        }
        directory.setExtProps(mergeSensitiveExtProps(persisted.getExtProps(), directory.getExtProps()));
        directory.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        directory.setLastUpdator(currentUser.getUserCode());
        tenantUserDirectoryManager.updateTenantUserDirectory(directory);
    }

    @Operation(summary = "获取租户用户目录列表")
    @GetMapping("/list/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public List<JSONObject> listDirectory(
            @Parameter(description = "租户代码") @PathVariable String topUnit,
            @Parameter(description = "是否可用于登录过滤：all 不过滤；true / false") @RequestParam(defaultValue = "all") String canLogin) {
        return tenantUserDirectoryManager.listTenantUserDirectory(topUnit,
                        BooleanBaseOpt.castObjectToBoolean(canLogin)).stream()
                .map(this::toSafeDirectory)
                .toList();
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.user_directory_not_found"));
        }
        return directory;
    }

    private JSONObject toSafeDirectory(TenantUserDirectory directory) {
        JSONObject json = (JSONObject) JSON.toJSON(directory);
        json.remove("userPwd");
        JSONObject extProps = json.getJSONObject("extProps");
        if (extProps != null) {
            removeSensitiveExtProps(extProps);
        }
        return json;
    }

    private JSONObject mergeSensitiveExtProps(JSONObject persisted, JSONObject submitted) {
        JSONObject result = submitted == null ? new JSONObject() : submitted;
        if (persisted == null) {
            return result;
        }
        for (String key : SENSITIVE_EXT_PROP_KEYS) {
            if (persisted.containsKey(key)
                    && (!result.containsKey(key) || StringUtils.isBlank(result.getString(key)))) {
                result.put(key, persisted.get(key));
            }
        }
        return result;
    }

    private void removeSensitiveExtProps(JSONObject extProps) {
        for (String key : SENSITIVE_EXT_PROP_KEYS) {
            extProps.remove(key);
        }
    }

    private static final Set<String> SENSITIVE_EXT_PROP_KEYS = Set.of(
            "clientSecret", "appSecret", "corpSecret", "client_secret", "app_secret", "secret");
}
