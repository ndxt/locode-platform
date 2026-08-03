package net.locode.platform.system.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.*;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.ThirdAuthManager;
import net.locode.platform.system.utils.UserInfoUtil;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;

@Tag(name = "第三方认证接口", description = "绑定第三方账号，目前需要支持 QQ、微信、钉钉、飞书接口，和通过第三方登录接口")
@Controller
@RequestMapping("/sys/third")
public class ThirdPartAuthController extends BaseController {

    private static final Logger logger = LoggerFactory.getLogger(ThirdPartAuthController.class);

    @Autowired
    private ThirdAuthManager thirdAuthManager;

    @Autowired
    private AuthProperties authProperties;

    // ========== OAuth 授权相关 ==========

    @Operation(summary = "获取第三方授权URL", description = "获取第三方平台的授权跳转URL")
    @PostMapping("/authUrl")
    @WrapUpResponseBody
    public String getAuthUrl(
            @RequestBody ThirdAuthRequestDto request,
            HttpServletRequest httpRequest) {
        String userCode = null;
        // 绑定操作需要登录
        if ("BIND".equals(request.getAction())) {
            UserInfo userInfo = SessionDataUtils.assertGetSessionUser(httpRequest);
            userCode = userInfo.getUserCode();
        }
        return thirdAuthManager.generateAuthUrl(request, userCode, httpRequest);
    }

    @Operation(summary = "第三方授权回调", description = "处理第三方平台的OAuth回调")
    @GetMapping("/callback/{platform}")
    public void handleCallback(
            @Parameter(description = "平台类型: WX/DD/QQ/FS") @PathVariable String platform,
            @Parameter(description = "授权码") @RequestParam(required = false) String code,
            @Parameter(description = "状态参数") @RequestParam(required = false) String state,
            @Parameter(description = "错误码") @RequestParam(required = false) String error,
            @Parameter(description = "错误描述") @RequestParam(value = "error_description", required = false) String errorDescription,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) throws IOException {

        ThirdAuthCallbackDto callback = new ThirdAuthCallbackDto();
        callback.setCode(code);
        callback.setState(state);
        callback.setError(error);
        callback.setErrorDescription(errorDescription);

        ThirdAuthResultDto result = thirdAuthManager.handleCallback(platform, callback, httpRequest);

        // 构建重定向URL
        String redirectUri = result.getRedirectUri();
        if (StringUtils.isBlank(redirectUri)) {
            // 默认重定向到首页
            redirectUri = "/";
        }

        // 验证重定向URI是否在白名单中（防止开放重定向攻击）
        if (!authProperties.getThirdParty().isValidRedirectUri(redirectUri)) {
            logger.warn("重定向URI不在白名单中: {}", redirectUri);
            redirectUri = "/";
        }

        // 添加结果参数
        StringBuilder redirectUrl = new StringBuilder(redirectUri);
        redirectUrl.append(redirectUri.contains("?") ? "&" : "?");
        redirectUrl.append("success=").append(result.getSuccess());
        redirectUrl.append("&status=").append(result.getStatus());
        if (StringUtils.isNotBlank(result.getMessage())) {
            redirectUrl.append("&message=").append(URLEncoder.encode(result.getMessage(), StandardCharsets.UTF_8));
        }
        if (StringUtils.isNotBlank(result.getTempToken())) {
            redirectUrl.append("&tempToken=").append(result.getTempToken());
        }

        httpResponse.sendRedirect(redirectUrl.toString());
    }

    @Operation(summary = "处理授权回调(JSON)", description = "处理第三方平台的OAuth回调，返回JSON结果")
    @PostMapping("/callback/{platform}")
    @WrapUpResponseBody
    public ThirdAuthResultDto handleCallbackJson(
            @Parameter(description = "平台类型: WX/DD/QQ/FS") @PathVariable String platform,
            @RequestBody ThirdAuthCallbackDto callback,
            HttpServletRequest httpRequest) {
        return thirdAuthManager.handleCallback(platform, callback, httpRequest);
    }

    // ========== 账号绑定相关 ==========

    @Operation(summary = "绑定第三方账号", description = "使用临时令牌绑定第三方账号到当前用户")
    @PostMapping("/bind")
    @WrapUpResponseBody
    public ResponseData bindThirdAccount(
            @RequestBody BindThirdAccountDto bindDto,
            HttpServletRequest httpRequest) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(httpRequest);
        thirdAuthManager.bindThirdAccount(userInfo.getUserCode(), bindDto, httpRequest);
        return ResponseData.makeSuccessResponse("绑定成功");
    }

    @Operation(summary = "解绑第三方账号", description = "解除当前用户与第三方账号的绑定")
    @PostMapping("/unbind")
    @WrapUpResponseBody
    public ResponseData unbindThirdAccount(
            @Parameter(description = "平台类型: WX/DD/QQ/FS") @RequestParam String platform,
            HttpServletRequest httpRequest) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(httpRequest);
        thirdAuthManager.unbindThirdAccount(userInfo.getUserCode(), platform);
        return ResponseData.makeSuccessResponse("解绑成功");
    }

    @Operation(summary = "获取绑定列表", description = "获取当前用户的第三方账号绑定列表")
    @GetMapping("/bindList")
    @WrapUpResponseBody
    public List<UserBindInfo> getBindList(HttpServletRequest httpRequest) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(httpRequest);
        return thirdAuthManager.listUserThirdBindings(userInfo.getUserCode());
    }

    // ========== 扫码登录相关 ==========

    @Operation(summary = "生成扫码登录二维码", description = "生成用于扫码登录的二维码信息")
    @PostMapping("/qrcode/generate")
    @WrapUpResponseBody
    public QrCodeLoginDto generateQrCode(HttpServletRequest httpRequest) {
        return thirdAuthManager.generateQrCode(httpRequest);
    }

    @Operation(summary = "查询扫码状态", description = "轮询查询扫码登录的状态")
    @GetMapping("/qrcode/status")
    @WrapUpResponseBody
    public QrCodeLoginDto checkQrCodeStatus(
            @Parameter(description = "二维码令牌") @RequestParam String qrToken,
            HttpServletRequest httpRequest) {
        return thirdAuthManager.checkQrCodeStatus(qrToken, httpRequest);
    }

    @Operation(summary = "扫描二维码", description = "移动端扫描二维码，标记为已扫描状态")
    @PostMapping("/qrcode/scan")
    @WrapUpResponseBody
    public ResponseData scanQrCode(
            @Parameter(description = "二维码令牌") @RequestParam String qrToken,
            HttpServletRequest httpRequest) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(httpRequest);
        boolean success = thirdAuthManager.scanQrCode(qrToken, userInfo.getUserCode(), userInfo.getUserName());
        if (success) {
            return ResponseData.makeSuccessResponse("扫描成功");
        } else {
            return ResponseData.makeErrorMessage("二维码无效或已过期");
        }
    }

    @Operation(summary = "确认扫码登录", description = "移动端确认扫码登录")
    @PostMapping("/qrcode/confirm")
    @WrapUpResponseBody
    public ResponseData confirmQrCodeLogin(
            @Parameter(description = "二维码令牌") @RequestParam String qrToken,
            HttpServletRequest httpRequest) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(httpRequest);
        boolean success = thirdAuthManager.confirmQrCodeLogin(qrToken, userInfo.getUserCode());
        if (success) {
            return ResponseData.makeSuccessResponse("确认成功");
        } else {
            return ResponseData.makeErrorMessage("确认失败，请重新扫码");
        }
    }

    @Operation(summary = "取消扫码登录", description = "取消扫码登录")
    @PostMapping("/qrcode/cancel")
    @WrapUpResponseBody
    public ResponseData cancelQrCodeLogin(
            @Parameter(description = "二维码令牌") @RequestParam String qrToken,
            HttpServletRequest httpRequest) {
        boolean success = thirdAuthManager.cancelQrCodeLogin(qrToken, httpRequest);
        if (success) {
            return ResponseData.makeSuccessResponse("已取消");
        } else {
            return ResponseData.makeErrorMessage("取消失败");
        }
    }

    @Operation(summary = "完成扫码登录", description = "Web端在确认后调用此接口完成登录")
    @PostMapping("/qrcode/complete")
    @WrapUpResponseBody
    public ResponseData completeQrCodeLogin(
            @Parameter(description = "二维码令牌") @RequestParam String qrToken,
            HttpServletRequest httpRequest) {
        UserInfo userInfo = thirdAuthManager.completeQrCodeLogin(qrToken, httpRequest);
        if (userInfo != null) {
            return ResponseData.makeResponseData(UserInfoUtil.toJsonWithoutSensitive(userInfo));
        }
        return ResponseData.makeErrorMessage("扫码登录失败，请重新扫码");
    }
}
