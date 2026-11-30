package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.DateTimeSpan;
import com.centit.support.common.ObjectException;
import com.centit.support.common.TreeNode;
import com.centit.support.image.CaptchaImageUtil;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.certification.UserPowerInfo;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpContentType;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.AutoLoginDto;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.dto.VerifyCodeDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.CodeVerifyManager;
import net.locode.platform.system.service.TenantManager;
import net.locode.platform.system.service.UserAuthManager;
import net.locode.platform.system.utils.LoginUtil;
import net.locode.platform.system.utils.UserInfoUtil;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.awt.image.RenderedImage;
import java.util.Date;
import java.util.List;
import java.util.Random;
import java.util.Set;

/**
 * @author codefan@sina.com
 * 用户认证接口，和用户session数据获取接口
 */
@Tag(name = "登录、权限、安全控制等接口", description = "框架中用户权限相关的接口，用户登录接口，第三方认证接口，安全接口")
@Controller
@RequestMapping("/sys/auth")
public class AuthController extends BaseController {

    @Autowired
    private AuthProperties authProperties;

    @Autowired
    protected UserAuthManager userAuthManager;

    @Autowired
    protected CodeVerifyManager codeVerifyManager;

    @Autowired
    protected TenantManager tenantManager;

    @Operation(summary = "获取公开登录配置")
    @GetMapping("/loginConfig")
    @WrapUpResponseBody
    public JSONObject loginConfig(HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
        JSONObject config = new JSONObject();
        config.put("captchaEnabled", authProperties.getLoginCaptcha().isEnabled());
        return config;
    }

    /**
     * 获取验证码
     *
     * @param request  request
     * @param response response
     * @return RenderedImage
     */
    @Operation(summary = "获取验证码", description = "获取验证码")
    @RequestMapping(value = "/captcha", method = RequestMethod.GET)
    @WrapUpResponseBody(contentType = WrapUpContentType.IMAGE)
    public RenderedImage captchaImage(HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-cache");
        String sType = request.getParameter("imageType");
        request.getSession().setAttribute(ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT, false);
        if("formula".equals(sType)){
            Random random = new Random();
            int a = random.nextInt(100);
            int b = random.nextInt(100);
            boolean c = (random.nextInt(100) % 2) == 1;
            String code, value;
            if(c){
                if(a<b){
                    int d=a;
                    a=b;
                    b=d;
                }
                code = String.valueOf(a) + "-" + String.valueOf(b);
                value = String.valueOf(a-b);
            } else {
                code = String.valueOf(a) + "+" + String.valueOf(b);
                value = String.valueOf(a+b);
            }
            request.getSession().setAttribute(
                    CaptchaImageUtil.SESSIONCHECKCODE, value);
            return CaptchaImageUtil.generateCaptchaImage(code);
        } else {
            String checkCode = CaptchaImageUtil.getRandomString();
            request.getSession().setAttribute(
                    CaptchaImageUtil.SESSIONCHECKCODE, checkCode);
            return CaptchaImageUtil.generateCaptchaImage(checkCode);
        }
    }

    @Operation(summary = "校验验证码", description = "异步校验验证码，系统同时支持异步和同步校验验证码")
    @PostMapping(value = "/checkCaptcha")
    @WrapUpResponseBody
    public ResponseData checkCaptchaImage(@RequestBody String checkcode, HttpServletRequest request) {
        String sessionCode = StringBaseOpt.objectToString(
                request.getSession().getAttribute(
                        CaptchaImageUtil.SESSIONCHECKCODE));
        Boolean checkResult = CaptchaImageUtil.checkcodeMatch(sessionCode, checkcode);
        //清除临时验证码，避免多次重复验证
        request.getSession().setAttribute(
                CaptchaImageUtil.SESSIONCHECKCODE, CaptchaImageUtil.getRandomString(6));
        request.getSession().setAttribute(ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT,
                checkResult);
        return ResponseData.makeResponseData(checkResult);
    }

    @Operation(summary = "针对移动端的滑动验证",
            description = "针对移动端的滑动验证")
    @RequestMapping(value = "/beginSlide", method = RequestMethod.POST)
    @Parameter( name = "dateEnc", description = "加密格式的时间", required = true )
    @WrapUpResponseBody
    public String beginSlide(HttpServletRequest request, HttpServletResponse response,
                             @RequestBody String dateEnc) {
        response.setHeader("Cache-Control", "no-cache");
        response.setHeader(ConstValueRepo.SESSION_ID_TOKEN, request.getSession().getId());
        Date submitTime = DatetimeOpt.castObjectToDate(SecurityOptUtils.decodeSecurityString(dateEnc));
        if(submitTime != null && DateTimeSpan.calcDateTimeSpanAsAbs(submitTime, DatetimeOpt.currentUtilDate())
                .compareTo( DateTimeSpan.MINUTE_MILLISECONDS * 5) < 0){
            String randomStr =  UuidOpt.randomString(12);
            request.getSession().setAttribute(
                    ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT, false);
            request.getSession().setAttribute(
                    CaptchaImageUtil.SESSIONCHECKCODE, randomStr);
            return randomStr;
        }
        throw new ObjectException(611, getI18nMessage("error.611.bad_slide_time", request));
    }

    /**
     * 这个方法是个内部通讯的客户端程序使用的，客户端程序通过用户代码（注意不是用户名）和密码登录，这个密码建议随机生成
     * @param request request
     * @return ResponseData 登录结果
     */
    @Operation(summary = "用户登录", description = "输入登录名、手机号或者邮箱 和 密码登录")
    @RequestMapping(value = "/login", method = RequestMethod.POST)
    @WrapUpResponseBody
    public JSONObject login(@RequestBody LoginDto loginInfo, HttpServletRequest request) {
        if (authProperties.getLoginCaptcha().isEnabled()) {
            LoginUtil.verifyCheckCode(request, loginInfo.getCheckCode());
        }
        // 记录日志 - 登录
        loginInfo.setUsername(SecurityOptUtils.decodeSecurityString(loginInfo.getUsername()));
        loginInfo.setPassword(SecurityOptUtils.decodeSecurityString(loginInfo.getPassword()));
        UserInfo userInfo = userAuthManager.userLogin(loginInfo, request);
        return UserInfoUtil.toJsonWithoutSensitive(userInfo);
    }

    @Operation(summary = "测试用户登录", description = "登录名只能是 codefan、zk、tr 和 User?")
    @RequestMapping(value = "/testLogin", method = RequestMethod.POST)
    @WrapUpResponseBody
    public JSONObject loginTest(@RequestBody LoginDto loginInfo, HttpServletRequest request) {
        // if (authProperties.getLoginCaptcha().isEnabled()) {
        //     LoginUtil.verifyCheckCode(request, loginInfo.getCheckCode());
        // }
        loginInfo.setUsername(SecurityOptUtils.decodeSecurityString(loginInfo.getUsername()));
        loginInfo.setPassword(SecurityOptUtils.decodeSecurityString(loginInfo.getPassword()));
        if (!Strings.CS.equalsAny(loginInfo.getUsername(), "codefan", "zk", "tr",
                "UserA", "UserB", "UserD", "UserU", "UserM", "UserO")) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    getI18nMessage("error.403.permission_denied", request));
        }
        UserInfo userInfo = userAuthManager.userLogin(loginInfo, request);
        return UserInfoUtil.toJsonWithoutSensitive(userInfo);
    }

    @Operation(summary = "根据token自动登录", description = "token只能用一次")
    @RequestMapping(value = "/autoLogin", method = RequestMethod.POST)
    @WrapUpResponseBody
    public JSONObject autoLogin(@RequestBody AutoLoginDto credential, HttpServletRequest request) {
        UserInfo userInfo = userAuthManager.userAutoLogin(credential, request);
        return UserInfoUtil.toJsonWithoutSensitive(userInfo);
    }

    /**
     * 这个方法是个内部通讯的客户端程序使用的，客户端程序通过用户代码（注意不是用户名）和密码登录，这个密码建议随机生成
     * @param request request
     */
    @Operation(summary = "用户登出", description = "用户登出、返回到首页")
    @RequestMapping(value = "/logout", method = RequestMethod.POST)
    @WrapUpResponseBody
    public void logout(HttpServletRequest request) {
        LoginInfo loginInfo = SessionDataUtils.getSessionLoginInfo(request);
        UserInfo userInfo = SessionDataUtils.getSessionUser(request);
        if(loginInfo != null) {
            userAuthManager.userLogout(loginInfo);
        }
        if(userInfo != null) {
            OperationLogCenter.log(OperationLog.create()
                .module("auth").method("logout")
                .user(userInfo.getUserCode())
                .topUnit(loginInfo != null ? loginInfo.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("用户登出：" + userInfo.getUserName() + "(" + userInfo.getUserCode() + ")"));
        }
        SessionDataUtils.clearSessionData(request);
    }

    // 这个需要迁移到 环境接口中
    @Operation(summary="系统心跳, keep alive", description="系统心跳，有回复说明系统没有死机")
    @RequestMapping(value ="/heartbeat",method = RequestMethod.GET)
    @WrapUpResponseBody
    public ResponseData heartbeat() {
        return ResponseData.makeErrorMessage(0,"Heartbeat is OK!");
    }

    @Operation(summary = "获取当前用户信息", description = "session中的用户信息")
    @RequestMapping(value = "/currentUser", method = RequestMethod.GET)
    @WrapUpResponseBody
    public JSONObject currentSessionUser(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return UserInfoUtil.toJsonWithoutSensitive(userInfo);
    }

    @Operation(summary = "获取当前用户登录信息", description = "session中的用户登录信息")
    @RequestMapping(value = "/loginInfo", method = RequestMethod.GET)
    @WrapUpResponseBody
    @CertificateFilter
    public LoginInfo currentSessionLoginInfo(HttpServletRequest request) {
        return SessionDataUtils.getSessionLoginInfo(request);
    }

    @Operation(summary = "获取当前用户权限", description = "包括角色、应用、工作组")
    @RequestMapping(value = "/userPower/{topUnit}", method = RequestMethod.GET)
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public UserPowerInfo currentUserPowerInfo(@PathVariable String topUnit, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.evictUserPowerInfo(userInfo.getUserCode());
        return SecurityMetadata.getUserPowerInfo(topUnit, userInfo.getUserCode());
    }

    @Operation(summary = "查询用户所有租户; 用于切换租户和判断是否可以创建租户 creator 或者 ownUser 只要有一个是自己就不能创建租户")
    @GetMapping(value = "/userTenants")
    @WrapUpResponseBody
    @CertificateFilter
    public JSONArray listUserTenants(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return tenantManager.listUserTenants(userInfo.getUserCode());
    }

    @Operation(summary = "查询用户在指定租户下归属的应用列表",
            description = "根据用户 ROLE_TYPE='S' 的应用角色归属，获得当前租户下的应用列表（仅有效状态应用）")
    @GetMapping(value = "/userApplications")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public JSONArray listUserApplications(
            @Parameter(description = "租户代码", required = true) @RequestParam String topUnit,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return userAuthManager.listUserApplications(topUnit, userInfo.getUserCode());
    }

    @Operation(
            summary = "获取当前用户应用接口权限",
            description = "根据用户角色获取在指定应用下有权限访问的API接口ID集合，用于前端权限控制"
    )
    @ApiResponses(value = {
            @ApiResponse(responseCode = "200", description = "成功获取用户接口权限列表",
                    content = @Content(mediaType = "application/json",
                            schema = @Schema(implementation = Set.class),
                            examples = @ExampleObject(value = "[\"api001\",\"api002\",\"api003\"]"))),
            @ApiResponse(responseCode = "403", description = "用户无权限访问该应用"),
            @ApiResponse(responseCode = "404", description = "应用不存在或未配置租户信息")
    })
    @RequestMapping(value = "/apis/{applicationId}", method = RequestMethod.GET)
    @WrapUpResponseBody
    public Set<String> currentUserOptPowers(
            @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
            @PathVariable String applicationId,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return userAuthManager.listUserOptPowers(userInfo.getUserCode(), applicationId);
    }

    @RequestMapping(value = "/modules/{applicationId}", method = RequestMethod.GET)
    @WrapUpResponseBody
    public JSONArray currentUserOptModules(
            @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
            @PathVariable String applicationId,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        List<TreeNode<ModuleInfo>> modules = userAuthManager.listUserOptModules(userInfo.getUserCode(), applicationId);
        return TreeNode.toJSONArray(modules);
    }
    //------------验证码------------------------------------------------------------------------------------------------

    @Operation(summary = "发送验证码 - 在用户注册 和修改 手机号、email账号时使用")
    @PostMapping(value = "/sendVerifyCode")
    @WrapUpResponseBody
    public ResponseData sendVerifyCode(@RequestBody VerifyCodeDto verifyCode, HttpServletRequest request) {
        String sessionCode = StringBaseOpt.objectToString(
                request.getSession().getAttribute(
                        CaptchaImageUtil.SESSIONCHECKCODE));
        request.getSession().setAttribute(
                CaptchaImageUtil.SESSIONCHECKCODE, CaptchaImageUtil.getRandomString(6));
        boolean checkResult = CaptchaImageUtil.checkcodeMatch(sessionCode, verifyCode.getCaptchaCode());
        if(!checkResult){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    getI18nMessage("error.701.invalid_check_code", request));
        }
        return codeVerifyManager.sendVerifyCode(verifyCode, SessionDataUtils.getSessionUser(request));
    }

    //-----------------------------以下为登录用户session中信息----------------------------------------------------------
    @Operation(summary = "获取客户端详细信息", description = "获取当前请求客户端的详细信息，包括IP地址、代理信息、Session、Cookie、Header和用户信息等")
    @RequestMapping(value = "/clientInfo", method = RequestMethod.GET)
    @CertificateFilter
    @WrapUpResponseBody
    public JSONObject getClientInfo(HttpServletRequest request) {
        JSONObject clientInfo = new JSONObject();

        // 1. IP地址信息
        JSONObject ipInfo = new JSONObject();
        ipInfo.put("remoteAddr", request.getRemoteAddr());
        ipInfo.put("remoteHost", request.getRemoteHost());
        ipInfo.put("remotePort", request.getRemotePort());
        // 获取真实IP（考虑代理情况）
        String realIp = WebOptUtils.getRequestAddr(request);
        ipInfo.put("realIp", realIp);
        clientInfo.put("ip", ipInfo);

        // 2. 代理信息
        JSONObject proxyInfo = new JSONObject();
        proxyInfo.put("X-Forwarded-For", request.getHeader("X-Forwarded-For"));
        proxyInfo.put("X-Real-IP", request.getHeader("X-Real-IP"));
        proxyInfo.put("Proxy-Client-IP", request.getHeader("Proxy-Client-IP"));
        proxyInfo.put("WL-Proxy-Client-IP", request.getHeader("WL-Proxy-Client-IP"));
        proxyInfo.put("HTTP_CLIENT_IP", request.getHeader("HTTP_CLIENT_IP"));
        proxyInfo.put("HTTP_X_FORWARDED_FOR", request.getHeader("HTTP_X_FORWARDED_FOR"));
        clientInfo.put("proxy", proxyInfo);

        // 3. Session信息
        JSONObject sessionInfo = new JSONObject();
        sessionInfo.put("sessionId", request.getSession().getId());
        sessionInfo.put("creationTime", new Date(request.getSession().getCreationTime()));
        sessionInfo.put("lastAccessedTime", new Date(request.getSession().getLastAccessedTime()));
        sessionInfo.put("maxInactiveInterval", request.getSession().getMaxInactiveInterval());
        sessionInfo.put("isNew", request.getSession().isNew());
        clientInfo.put("session", sessionInfo);

        // 4. Cookie信息
        JSONObject cookieInfo = new JSONObject();
        jakarta.servlet.http.Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            for (jakarta.servlet.http.Cookie cookie : cookies) {
                JSONObject cookieDetail = new JSONObject();
                cookieDetail.put("value", cookie.getValue());
                cookieDetail.put("domain", cookie.getDomain());
                cookieDetail.put("path", cookie.getPath());
                cookieDetail.put("maxAge", cookie.getMaxAge());
                cookieDetail.put("secure", cookie.getSecure());
                cookieDetail.put("httpOnly", cookie.isHttpOnly());
                cookieInfo.put(cookie.getName(), cookieDetail);
            }
        }
        clientInfo.put("cookies", cookieInfo);

        // 5. Header信息
        JSONObject headerInfo = new JSONObject();
        java.util.Enumeration<String> headerNames = request.getHeaderNames();
        while (headerNames.hasMoreElements()) {
            String headerName = headerNames.nextElement();
            headerInfo.put(headerName, request.getHeader(headerName));
        }
        clientInfo.put("headers", headerInfo);

        // 6. 请求信息
        JSONObject requestInfo = new JSONObject();
        requestInfo.put("method", request.getMethod());
        requestInfo.put("protocol", request.getProtocol());
        requestInfo.put("scheme", request.getScheme());
        requestInfo.put("serverName", request.getServerName());
        requestInfo.put("serverPort", request.getServerPort());
        requestInfo.put("contextPath", request.getContextPath());
        requestInfo.put("servletPath", request.getServletPath());
        requestInfo.put("requestURI", request.getRequestURI());
        requestInfo.put("requestURL", request.getRequestURL().toString());
        requestInfo.put("queryString", request.getQueryString());
        requestInfo.put("contentType", request.getContentType());
        requestInfo.put("contentLength", request.getContentLength());
        requestInfo.put("characterEncoding", request.getCharacterEncoding());
        requestInfo.put("locale", request.getLocale().toString());
        clientInfo.put("request", requestInfo);

        // 7. 用户信息（如果已登录）
        JSONObject userInfoJson = new JSONObject();
        UserInfo userInfo = SessionDataUtils.getSessionUser(request);
        if (userInfo != null) {
            userInfoJson.put("isLoggedIn", true);
            userInfoJson.put("userCode", userInfo.getUserCode());
            userInfoJson.put("userName", userInfo.getUserName());
            userInfoJson.put("loginName", userInfo.getLoginName());
            userInfoJson.put("userType", userInfo.getUserType());
            userInfoJson.put("userStatus", userInfo.getUserStatus());
            userInfoJson.put("emailId", userInfo.getEmailId());
            userInfoJson.put("phoneNumber", userInfo.getPhoneNumber());
        } else {
            userInfoJson.put("isLoggedIn", false);
        }
        LoginInfo loginInfo = SessionDataUtils.getSessionLoginInfo(request);
        if (loginInfo != null) {
            userInfoJson.put("loginTime", loginInfo.getLoginTime());
            userInfoJson.put("loginIp", loginInfo.getLoginIp());
            userInfoJson.put("loginSource", loginInfo.getLoginSource());
            userInfoJson.put("loginType", loginInfo.getLoginType());
            userInfoJson.put("topUnit", loginInfo.getTopUnit());
            userInfoJson.put("authLevel", loginInfo.getAuthLevel());
        }
        clientInfo.put("user", userInfoJson);

        // 8. 客户端环境信息（从User-Agent解析）
        JSONObject clientEnv = new JSONObject();
        String userAgent = request.getHeader("User-Agent");
        clientEnv.put("userAgent", userAgent);
        if (userAgent != null) {
            clientEnv.put("isMobile", userAgent.matches(".*(?i)(mobile|android|iphone|ipad|ipod|blackberry|windows phone).*"));
            clientEnv.put("isBot", userAgent.matches(".*(?i)(bot|crawler|spider|slurp|googlebot|bingbot).*"));
        }
        clientInfo.put("clientEnv", clientEnv);

        return clientInfo;
    }

}
