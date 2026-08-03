package net.locode.platform.system.service;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.system.dto.UsbKeyBindDto;
import net.locode.platform.system.dto.UsbKeyLoginCredential;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.po.UserInfo;

/**
 * USBKey（UKey）认证服务：挑战码下发、签名校验、登录、绑定管理。
 */
public interface UsbKeyManager {

    /**
     * 下发挑战码。返回的 nonce 由前端交给 UKey 客户端用设备私钥签名。
     *
     * @param userIdentifier 用户标识（userCode / loginName / 手机号 / 邮箱）
     * @return 挑战码
     */
    String generateChallenge(String userIdentifier);

    /**
     * 校验 USBKey 凭证，返回校验通过的用户；不写 Session、不落登录记录。
     * 供 {@link net.locode.platform.system.auth.UsbKeyAuthenticationMethod} 复用。
     *
     * @param credential USBKey 登录凭证
     * @return 校验通过的用户；用户不存在、未绑定 UKey、挑战码过期、签名错误等返回 null
     */
    UserInfo validateUsbKeyCredential(UsbKeyLoginCredential credential);

    /**
     * USBKey 登录：校验凭证后统一走 {@link net.locode.platform.system.utils.LoginSessionHelper} 写 Session、落登录记录。
     *
     * @param credential USBKey 登录凭证
     * @param request    HTTP 请求
     * @return 登录用户；校验失败返回 null
     */
    UserInfo usbKeyLogin(UsbKeyLoginCredential credential, HttpServletRequest request);

    /**
     * 绑定 USBKey。一个用户同一时间绑定一把 UKey，重复绑定会覆盖。
     */
    void bindUsbKey(String userCode, UsbKeyBindDto bindDto);

    /**
     * 解绑 USBKey。
     */
    void unbindUsbKey(String userCode);

    /**
     * 查询当前用户的 USBKey 绑定信息（未绑定时返回 null）。
     */
    UserBindInfo getUsbKeyBinding(String userCode);
}
