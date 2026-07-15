package net.locode.platform.system.service;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.system.auth.ThirdPartyAuthenticationMethod;
import net.locode.platform.system.dto.*;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.po.UserInfo;

import java.util.List;

/**
 * 第三方认证服务接口
 */
public interface ThirdAuthManager {

    // ========== OAuth 授权相关 ==========

    /**
     * 生成授权URL
     * @param request 授权请求参数
     * @param userCode 当前用户(绑定时需要)
     * @param httpRequest 发起授权的浏览器请求，用于绑定 Session
     * @return 授权URL
     */
    String generateAuthUrl(ThirdAuthRequestDto request, String userCode, HttpServletRequest httpRequest);

    /**
     * 处理OAuth回调
     * @param platform 平台类型
     * @param callback 回调参数
     * @param httpRequest HTTP请求
     * @return 授权结果
     */
    ThirdAuthResultDto handleCallback(String platform, ThirdAuthCallbackDto callback, HttpServletRequest httpRequest);

    // ========== 账号绑定相关 ==========

    /**
     * 绑定第三方账号（通过临时令牌）
     * @param userCode 用户ID
     * @param bindDto 绑定请求
     * @return 绑定结果
     */
    boolean bindThirdAccount(String userCode, BindThirdAccountDto bindDto, HttpServletRequest httpRequest);

    /**
     * 解绑第三方账号
     * @param userCode 用户ID
     * @param platform 平台类型
     * @return 解绑结果
     */
    boolean unbindThirdAccount(String userCode, String platform);

    /**
     * 获取用户的第三方绑定列表
     * @param userCode 用户ID
     * @return 绑定列表
     */
    List<UserBindInfo> listUserThirdBindings(String userCode);

    // ========== 第三方登录相关 ==========

    /**
     * 通过第三方账号登录
     * @param platform 平台类型
     * @param thirdUser 第三方用户
     * @param topUnit 登录租户
     * @param applicationId 登录应用
     * @param httpRequest HTTP请求
     * @return 用户信息
     */
    UserInfo thirdPartyLogin(String platform, ThirdUserInfoDto thirdUser,
                            String topUnit, String applicationId,
                            HttpServletRequest httpRequest);

    // ========== 扫码登录相关 ==========

    /**
     * 生成扫码登录二维码
     * @return 二维码信息
     */
    QrCodeLoginDto generateQrCode(HttpServletRequest httpRequest);

    /**
     * 查询扫码状态
     * @param qrToken 二维码令牌
     * @return 状态信息
     */
    QrCodeLoginDto checkQrCodeStatus(String qrToken, HttpServletRequest httpRequest);

    /**
     * 扫描二维码(移动端调用，标记为已扫描)
     * @param qrToken 二维码令牌
     * @param userCode 扫码用户
     * @param userName 扫码用户名称
     * @return 扫描结果
     */
    boolean scanQrCode(String qrToken, String userCode, String userName);

    /**
     * 确认扫码登录(移动端调用)
     * @param qrToken 二维码令牌
     * @param userCode 扫码用户
     * @return 确认结果
     */
    boolean confirmQrCodeLogin(String qrToken, String userCode);

    /**
     * 取消扫码登录
     * @param qrToken 二维码令牌
     * @return 取消结果
     */
    boolean cancelQrCodeLogin(String qrToken, HttpServletRequest httpRequest);

    /**
     * 完成扫码登录(Web端轮询成功后调用)
     * @param qrToken 二维码令牌
     * @param httpRequest HTTP请求
     * @return 用户信息
     */
    UserInfo completeQrCodeLogin(String qrToken, HttpServletRequest httpRequest);

    /**
     * 校验第三方账号是否已绑定本地用户，返回绑定的用户；未绑定或用户已禁用返回 null。
     * 不写 Session、不落登录记录。供 {@link ThirdPartyAuthenticationMethod} 复用。
     */
    UserInfo validateThirdPartyBinding(String platform, ThirdUserInfoDto thirdUser);
}
