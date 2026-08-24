package net.locode.platform.resource.controller;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.OptionItem;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.dto.OptionQueryRequest;
import net.locode.platform.resource.service.OptionQueryManager;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dto.ApiClientPrincipal;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;

import java.util.List;

@Tag(name = "统一安全选项查询")
@Controller
@RequestMapping("/res/options")
public class OptionsController extends BaseController {

    @Autowired
    private OptionQueryManager optionQueryManager;

    @Autowired
    private UserUnitDao userUnitDao;

    @Operation(summary = "查询数据字典、机构、用户或机构用户选项")
    @PostMapping("/query")
    @WrapUpResponseBody
    public PageQueryResult<OptionItem> queryOptions(
            @RequestBody OptionQueryRequest queryRequest, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String topUnit = resolveAuthenticatedTopUnit(request, currentUser);
        return optionQueryManager.queryOptions(
                topUnit, WebOptUtils.getCurrentLang(request), queryRequest);
    }

    private String resolveAuthenticatedTopUnit(HttpServletRequest request, UserInfo currentUser) {
        ApiClientPrincipal apiClient = ApiClientAuthenticationContext.getPrincipal(request);
        if (apiClient != null && StringUtils.isNotBlank(apiClient.getTopUnit())) {
            return apiClient.getTopUnit();
        }

        LoginInfo loginInfo = SessionDataUtils.getSessionLoginInfo(request);
        if (loginInfo != null && StringUtils.isNotBlank(loginInfo.getTopUnit())) {
            SecurityMetadata.assertTenantUser(loginInfo.getTopUnit(), currentUser.getUserCode());
            return loginInfo.getTopUnit();
        }

        List<String> tenantCodes = userUnitDao.listUserTenantCodes(currentUser.getUserCode());
        if (tenantCodes != null && tenantCodes.size() == 1) {
            return tenantCodes.get(0);
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "当前认证上下文未绑定唯一租户，请先选择登录租户");
    }
}
