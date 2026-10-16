package net.locode.platform.system.service;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.system.dto.LoginDto;

/**
 * 当前用户自助改密：已登录用户凭会话改密；密码过期用户凭登录时签发的
 * 单用途改密许可改密，全程不建立登录态。
 */
public interface CurrentUserPasswordManager {

    /**
     * 修改当前用户登录密码：已登录用户校验会话一致性，未登录用户须持有
     * 密码过期时签发的改密许可；改密与当前设备自动登录凭据撤销在同一事务内完成
     * @param loginDto 登录信息，含旧密码与新密码
     * @param request 当前请求
     */
    void changePassword(LoginDto loginDto, HttpServletRequest request);

    /**
     * 登录时旧密码验证通过、但密码已过期，签发单用途改密许可（5 分钟内有效）
     * @param request 当前请求
     * @param userCode 用户代码
     */
    void issuePasswordChangeChallenge(HttpServletRequest request, String userCode);

    /**
     * 登录开始时清除会话中残留的改密许可
     * @param request 当前请求
     */
    void clearPasswordChangeChallenge(HttpServletRequest request);
}
