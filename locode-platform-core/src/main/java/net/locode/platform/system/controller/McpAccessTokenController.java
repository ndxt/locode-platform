package net.locode.platform.system.controller;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.config.OnMcpTokenEnabledCondition;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.McpAccessTokenCreateRequest;
import net.locode.platform.system.dto.McpAccessTokenCreateResponse;
import net.locode.platform.system.dto.McpAccessTokenView;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Conditional;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseBody;

import java.util.List;
import java.util.Map;

@Tag(name = "MCP访问令牌", description = "当前登录用户的Locode MCP个人访问令牌")
@Controller
@RequestMapping("/sys/mcp/tokens")
@Conditional(OnMcpTokenEnabledCondition.class)
public class McpAccessTokenController extends BaseController {

    @Autowired
    private McpAccessTokenManager mcpAccessTokenManager;

    @Operation(summary = "创建MCP访问令牌", description = "令牌明文只在本次响应中返回")
    @PostMapping
    @WrapUpResponseBody
    public McpAccessTokenCreateResponse createToken(
            @RequestBody McpAccessTokenCreateRequest createRequest,
            HttpServletRequest request,
            HttpServletResponse response) {
        UserInfo currentUser = assertBrowserSessionUser(request);
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        response.setHeader(HttpHeaders.PRAGMA, "no-cache");
        return mcpAccessTokenManager.createToken(
                currentUser.getUserCode(), createRequest, WebOptUtils.getRequestAddr(request));
    }

    @Operation(summary = "查询当前用户的MCP访问令牌")
    @GetMapping
    @WrapUpResponseBody
    public List<McpAccessTokenView> listTokens(HttpServletRequest request) {
        UserInfo currentUser = assertBrowserSessionUser(request);
        return mcpAccessTokenManager.listTokens(currentUser.getUserCode());
    }

    @Operation(summary = "撤销MCP访问令牌")
    @DeleteMapping("/{tokenId}")
    @WrapUpResponseBody
    public void revokeToken(
            @Parameter(description = "令牌ID", required = true) @PathVariable String tokenId,
            HttpServletRequest request) {
        UserInfo currentUser = assertBrowserSessionUser(request);
        mcpAccessTokenManager.revokeToken(currentUser.getUserCode(), tokenId);
    }

    @ExceptionHandler(DataAccessException.class)
    @ResponseBody
    public ResponseEntity<Map<String, String>> handlePatStoreUnavailable(DataAccessException e) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                "error", "temporarily_unavailable",
                "error_description", "MCP访问令牌服务暂时不可用"));
    }

    private UserInfo assertBrowserSessionUser(HttpServletRequest request) {
        if (McpAccessTokenAuthenticationContext.getPrincipal(request) != null
                || ApiClientAuthenticationContext.getPrincipal(request) != null) {
            throw new ObjectException(
                    ResponseData.ERROR_FORBIDDEN,
                    "MCP访问令牌只能由浏览器登录会话管理");
        }
        return SessionDataUtils.assertGetSessionUser(request);
    }
}
