package net.locode.platform.resource.controller;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.OptionItem;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.dto.OptionQueryRequest;
import net.locode.platform.resource.service.OptionQueryManager;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dto.ApiClientPrincipal;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;

import java.util.List;

/**
 * 统一安全选项查询：运行时 Picker（字典、机构、用户、机构用户）的只读查询唯一入口。
 *
 * <p>为什么不复用 {@link DictionaryController}、OrganizeController、UserManagerController
 * 等管理接口，而要单独收口到这里（详见 document/resource/Description/metadata-behavior.md §5）：
 *
 * <p>1. 租户上下文来源不同。管理接口的 topUnit 由请求参数传入（{@code @CertificateFilter}
 *    做结果过滤），适合管理员跨租户操作；本接口面向最终用户页面和 Agent，topUnit 由
 *    服务端从应用归属确定。无应用时，管理页面可选择当前用户有权访问的租户；
 *    API Client 限定签发租户，其他无明确上下文的调用须属于唯一租户。
 * 2. 暴露面不同。管理接口返回 DataCatalog、UserInfo、UnitInfo 等完整领域对象；本接口
 *    只返回 OptionItem（value、label、group、selected、disabled）最小投影，不向租户
 *    最终用户泄露用户、机构编制细节和权限计算内部对象。
 * 3. 调用方模型不同。本接口按调用方差异化鉴权：登录会话只需是应用租户用户（无需开发者
 *    身份）、MCP PAT 须为应用开发者、M2M API Client 须应用与租户完全匹配。给最终用户
 *    开放管理接口读权限属于过度授权，管理接口也不应叠加运行时语义。
 * 4. 选项语义不同。keyword 归一搜索、分页（默认 50、上限 200）、机构子树展开
 *    （includeSubUnits）、RoleFormula 人员权限表达式交集过滤、unitUser 级联视图，这些
 *    在管理接口中要么没有，要么需要前端拼装多个请求自行计算。
 *
 * <p>管理域的增删改、导入导出、邀请审批仍由原管理 Controller 承担，两者互补而非替代。
 */
@Tag(name = "统一安全选项查询")
@Controller
@RequestMapping("/res/options")
public class OptionsController extends BaseController {

    @Autowired
    private OptionQueryManager optionQueryManager;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private ApplicationManager applicationManager;

    @Operation(summary = "查询数据字典、机构、用户或机构用户选项")
    @PostMapping("/query")
    @WrapUpResponseBody
    public PageQueryResult<OptionItem> queryOptions(
            @RequestBody OptionQueryRequest queryRequest, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String topUnit = resolveAuthenticatedTopUnit(request, currentUser, queryRequest);
        return optionQueryManager.queryOptions(
                topUnit, WebOptUtils.getCurrentLang(request), queryRequest);
    }

    private String resolveAuthenticatedTopUnit(HttpServletRequest request, UserInfo currentUser,
                                                 OptionQueryRequest queryRequest) {
        String applicationId = queryRequest == null
                ? null : StringUtils.trimToNull(queryRequest.getApplicationId());
        if (applicationId != null) {
            return resolveApplicationTopUnit(request, currentUser, applicationId);
        }

        String selectedTenant = queryRequest == null ? null : StringUtils.trimToNull(queryRequest.getTopUnit());
        ApiClientPrincipal apiClient = ApiClientAuthenticationContext.getPrincipal(request);
        if (apiClient != null) {
            if (StringUtils.isBlank(apiClient.getTopUnit()) ||
                    (selectedTenant != null && !selectedTenant.equals(apiClient.getTopUnit()))) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                        getI18nMessage("error.403.m2m_client_app_forbidden", request));
            }
            return apiClient.getTopUnit();
        }
        if (selectedTenant != null) {
            SecurityMetadata.assertTenantUser(selectedTenant, currentUser.getUserCode());
            return selectedTenant;
        }

        List<String> tenantCodes = userUnitDao.listUserTenantCodes(currentUser.getUserCode());
        if (tenantCodes != null && tenantCodes.size() == 1) {
            return tenantCodes.get(0);
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                getI18nMessage("error.611.tenant_context_not_unique", request));
    }

    private String resolveApplicationTopUnit(HttpServletRequest request, UserInfo currentUser,
                                             String applicationId) {
        ApplicationInfo application = applicationManager.getAppRunningInfoById(applicationId);
        if (application == null || StringUtils.isBlank(application.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    getI18nMessage("error.604.application_not_available", request));
        }

        ApiClientPrincipal apiClient = ApiClientAuthenticationContext.getPrincipal(request);
        if (apiClient != null) {
            if (!Strings.CS.equals(applicationId, apiClient.getApplicationId())
                    || !Strings.CS.equals(application.getTopUnit(), apiClient.getTopUnit())) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                        getI18nMessage("error.403.m2m_client_app_forbidden", request));
            }
            return application.getTopUnit();
        }

        // Runtime pickers read only tenant-scoped OptionItem projections. Keep
        // developer authorization for PAT tools; directory management APIs are separate.
        if (McpAccessTokenAuthenticationContext.getPrincipal(request) == null
                && SessionDataUtils.getSessionLoginInfo(request) != null) {
            SecurityMetadata.assertTenantUser(application.getTopUnit(), currentUser.getUserCode());
        } else {
            applicationManager.checkApplicationDeveloper(application, currentUser.getUserCode());
        }
        return application.getTopUnit();
    }
}
