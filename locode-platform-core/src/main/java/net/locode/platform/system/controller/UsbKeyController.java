package net.locode.platform.system.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.UsbKeyBindDto;
import net.locode.platform.system.dto.UsbKeyLoginCredential;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UsbKeyManager;
import net.locode.platform.config.OnUsbKeyEnabledCondition;
import net.locode.platform.system.utils.UserInfoUtil;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

/**
 * USBKey（UKey）认证接口：挑战码下发、UKey 登录、绑定管理。
 * 仅当 framework.auth.usbkey.enabled=true 时注册（条件注解），未开启时这些端点不存在。
 */
@Tag(name = "USBKey认证接口", description = "USBKey 挑战-应答登录与绑定管理")
@Controller
@RequestMapping("/sys/auth/usbkey")
@Conditional(OnUsbKeyEnabledCondition.class)
public class UsbKeyController extends BaseController {

    @Autowired
    private UsbKeyManager usbKeyManager;

    @Operation(summary = "获取USBKey挑战码", description = "下发一次性挑战码(nonce)，前端交给UKey客户端用设备私钥签名")
    @PostMapping("/challenge")
    @WrapUpResponseBody
    public String challenge(
            @Parameter(description = "用户标识：用户代码，或 loginName/手机号/邮箱") @RequestParam String userCode) {
        return usbKeyManager.generateChallenge(userCode);
    }

    @Operation(summary = "USBKey登录", description = "校验UKey对挑战码的签名，通过后写入Session完成登录")
    @PostMapping("/login")
    @WrapUpResponseBody
    public Object login(@RequestBody UsbKeyLoginCredential credential, HttpServletRequest request) {
        UserInfo userInfo = usbKeyManager.usbKeyLogin(credential, request);
        if (userInfo == null) {
            return ResponseData.makeErrorMessage("USBKey登录失败");
        }
        return UserInfoUtil.toJsonWithoutSensitive(userInfo);
    }

    @Operation(summary = "绑定USBKey", description = "当前登录用户绑定自己的UKey公钥")
    @PostMapping("/bind")
    @WrapUpResponseBody
    public ResponseData bind(@RequestBody UsbKeyBindDto bindDto, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        usbKeyManager.bindUsbKey(userInfo.getUserCode(), bindDto);
        return ResponseData.makeSuccessResponse("绑定成功");
    }

    @Operation(summary = "解绑USBKey", description = "解除当前登录用户的UKey绑定")
    @PostMapping("/unbind")
    @WrapUpResponseBody
    public ResponseData unbind(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        usbKeyManager.unbindUsbKey(userInfo.getUserCode());
        return ResponseData.makeSuccessResponse("解绑成功");
    }

    @Operation(summary = "查询USBKey绑定信息", description = "查询当前登录用户的UKey绑定（不返回公钥）")
    @GetMapping("/bindInfo")
    @WrapUpResponseBody
    public UserBindInfo bindInfo(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        UserBindInfo bindInfo = usbKeyManager.getUsbKeyBinding(userInfo.getUserCode());
        if (bindInfo != null) {
            // 公钥不回传前端
            bindInfo.setPublicKey(null);
        }
        return bindInfo;
    }
}
