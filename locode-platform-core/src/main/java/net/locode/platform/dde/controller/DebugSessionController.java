package net.locode.platform.dde.controller;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.dde.debug.DdeDebugCommandRequest;
import net.locode.platform.dde.debug.DdeDebugSessionManager;
import net.locode.platform.dde.debug.DdeDebugSessionState;
import net.locode.platform.dde.debug.DdeDebugStartRequest;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

@Tag(name = "DDE调试会话接口", description = "DDE草稿单步调试会话")
@Controller
@RequestMapping("/dde/debug")
public class DebugSessionController extends DoApiController {

    @Autowired
    private DdeDebugSessionManager debugSessionManager;

    @PostMapping("/start")
    @Operation(summary = "启动DDE草稿调试会话")
    @WrapUpResponseBody
    public DdeDebugSessionState startDebugSession(@RequestBody DdeDebugStartRequest startRequest,
                                                  HttpServletRequest request) {
        if (startRequest == null || StringUtils.isBlank(startRequest.getOptApiId())) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                getI18nMessage("dde.611.opt_api_id_required", request));
        }
        IOptApiInfo optApiInfo = optApiInfoManager.getOptApiDraft(startRequest.getOptApiId());
        if (optApiInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                getI18nMessage("dde.604.api_not_found", request, startRequest.getOptApiId()));
        }
        String taskType = resolveTaskType(startRequest, optApiInfo);
        if (!taskType.equals(optApiInfo.getTaskType()) &&
            !ConstantValue.TASK_TYPE_TIMER.equals(optApiInfo.getTaskType())) {
            throw new ObjectException(ResponseData.HTTP_METHOD_NOT_ALLOWED,
                getI18nMessage("dde.405.request_type_not_match", request, startRequest.getOptApiId()));
        }

        UserInfo userDetails = SessionDataUtils.getSessionUser(request);
        judgeDebugSessionPower(optApiInfo.getTopUnit(), optApiInfo, userDetails, request);
        DataOptContext context = makeSessionDataOptContext(userDetails, optApiInfo, startRequest, request);
        return debugSessionManager.start(optApiInfo, context, userDetails.getUserCode(), startRequest);
    }

    @PostMapping("/{sessionId}/command")
    @Operation(summary = "发送DDE草稿调试命令")
    @WrapUpResponseBody
    public DdeDebugSessionState sendDebugCommand(@PathVariable String sessionId,
                                                 @RequestBody DdeDebugCommandRequest commandRequest,
                                                 HttpServletRequest request) {
        UserInfo userDetails = authorizeDebugSession(sessionId, request);
        return debugSessionManager.command(sessionId, userDetails.getUserCode(), commandRequest);
    }

    @GetMapping("/{sessionId}")
    @Operation(summary = "查询DDE草稿调试会话")
    @WrapUpResponseBody
    public DdeDebugSessionState getDebugSession(@PathVariable String sessionId,
                                                HttpServletRequest request) {
        UserInfo userDetails = authorizeDebugSession(sessionId, request);
        DdeDebugSessionState state = debugSessionManager.get(sessionId, userDetails.getUserCode());
        if (state == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                getI18nMessage("dde.604.debug_session_not_found", request, sessionId));
        }
        return state;
    }

    @DeleteMapping("/{sessionId}")
    @Operation(summary = "停止DDE草稿调试会话")
    @WrapUpResponseBody
    public DdeDebugSessionState stopDebugSession(@PathVariable String sessionId,
                                                 HttpServletRequest request) {
        UserInfo userDetails = authorizeDebugSession(sessionId, request);
        DdeDebugSessionState state = debugSessionManager.stop(sessionId, userDetails.getUserCode());
        if (state == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                getI18nMessage("dde.604.debug_session_not_found", request, sessionId));
        }
        return state;
    }

    private UserInfo authorizeDebugSession(String sessionId, HttpServletRequest request) {
        UserInfo userDetails = SessionDataUtils.getSessionUser(request);
        assertDebugSessionUser(userDetails, request);
        IOptApiInfo optApiInfo = debugSessionManager.getOptApiInfo(sessionId, userDetails.getUserCode());
        judgeDebugSessionPower(optApiInfo.getTopUnit(), optApiInfo, userDetails, request);
        return userDetails;
    }

    /**
     * 调试会话的权限判断。调试会话不使用 API 配置角色，只允许应用开发人员或租户管理员。
     */
    private void judgeDebugSessionPower(String topUnit, IOptApiInfo optApiInfo,
                                        UserInfo userDetails, HttpServletRequest request) {
        assertDebugSessionUser(userDetails, request);
        SecurityMetadata.assertAdminOrDeveloper(
            topUnit, optApiInfo.getApplicationId(), userDetails.getUserCode());
    }

    private void assertDebugSessionUser(UserInfo userDetails, HttpServletRequest request) {
        if (ApiClientAuthenticationContext.getPrincipal(request) != null) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    getI18nMessage("dde.403.api_client_not_supported", request));
        }
        if (userDetails == null) {
            throw new ObjectException(ResponseData.ERROR_USER_NOT_LOGIN,
                    getI18nMessage(ResponseData.ERROR_NOT_LOGIN_MSG, request));
        }
    }

    private DataOptContext makeSessionDataOptContext(UserInfo userDetails,
                                                     IOptApiInfo optApiInfo,
                                                     DdeDebugStartRequest startRequest,
                                                     HttpServletRequest request) {
        DataOptContext context = new DataOptContext(WebOptUtils.getCurrentLocale(request));
        context.setRequestIp(WebOptUtils.getRequestAddr(request));
        context.setOptApiInfo(optApiInfo);
        context.setRunType(ConstantValue.RUN_TYPE_DEBUG);
        Map<String, Object> params = new LinkedHashMap<>();
        if (optApiInfo.getApiDefaultParams() != null) {
            params.putAll(optApiInfo.getApiDefaultParams());
        }
        Map<String, Object> requestParams = startRequest.effectiveQueryParams();
        if (requestParams != null) {
            params.putAll(requestParams);
        }
        params.put(ConstValueRepo.SecurityContextTokenName, request.getSession().getId());
        params.put(ConstValueRepo.REQUEST_LOCAL_LANG, WebOptUtils.getCurrentLang(request));
        context.setStackData(ConstantValue.REQUEST_PARAMS_TAG, params);

        Object body = startRequest.effectiveBody();
        if (body != null) {
            context.setStackData(ConstantValue.REQUEST_BODY_TAG, body);
        }
        if (startRequest.getUrlParams() != null && !startRequest.getUrlParams().isEmpty()) {
            context.setStackData(ConstantValue.REQUEST_URL_PARAMS_TAG, startRequest.getUrlParams());
        }

        Map<String, String> headers = new LinkedHashMap<>();
        Map<String, String> requestHeaders = WebOptUtils.fetchRequestHeaders(request);
        if (requestHeaders != null) {
            headers.putAll(requestHeaders);
        }
        if (startRequest.getHeaders() != null) {
            headers.putAll(startRequest.getHeaders());
        }
        if (!headers.isEmpty()) {
            context.setStackData(ConstantValue.REQUEST_HEADERS_TAG, headers);
        }

        Map<String, String> cookies = new LinkedHashMap<>();
        Map<String, String> requestCookies = WebOptUtils.fetchRequestCookies(request);
        if (requestCookies != null) {
            cookies.putAll(requestCookies);
        }
        if (startRequest.getCookies() != null) {
            cookies.putAll(startRequest.getCookies());
        }
        if (!cookies.isEmpty()) {
            context.setStackData(ConstantValue.REQUEST_COOKIES_TAG, cookies);
        }

        if (userDetails != null) {
            context.setStackData(ConstantValue.SESSION_DATA_TAG, userDetails);
            LoginInfo loginInfo = SessionDataUtils.getSessionLoginInfo(request);
            if (loginInfo != null) {
                context.setStackData(ConstantValue.SESSION_LOGIN_INFO_TAG, loginInfo);
            }
        }
        return context;
    }

    private String resolveTaskType(DdeDebugStartRequest startRequest, IOptApiInfo optApiInfo) {
        String taskType = methodToTaskType(startRequest.getTaskType());
        if (StringUtils.isNotBlank(taskType)) {
            return taskType;
        }
        taskType = methodToTaskType(startRequest.getMethod());
        return StringUtils.isNotBlank(taskType) ? taskType : optApiInfo.getTaskType();
    }

    private String methodToTaskType(String method) {
        if (StringUtils.isBlank(method)) {
            return null;
        }
        String normalized = method.trim().toUpperCase();
        return switch (normalized) {
            case "G", "GET" -> ConstantValue.TASK_TYPE_GET;
            case "P", "POST" -> ConstantValue.TASK_TYPE_POST;
            case "U", "PUT" -> ConstantValue.TASK_TYPE_PUT;
            case "D", "DELETE" -> ConstantValue.TASK_TYPE_DELETE;
            default -> normalized;
        };
    }
}
