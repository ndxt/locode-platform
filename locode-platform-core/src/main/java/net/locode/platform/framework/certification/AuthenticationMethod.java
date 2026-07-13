package net.locode.platform.framework.certification;

import jakarta.servlet.http.HttpServletRequest;

/**
 * 认证方式的统一抽象：密码、企业 LDAP、第三方 OAuth，以及后续的 USBKey、生物识别等，
 * 都是"用某种凭证证明这是谁"这件事的一种实现。
 * <p>
 * 每个实现只关心身份校验本身，不关心 Session 怎么写——写 Session 统一交给
 * {@link net.locode.platform.system.utils.LoginSessionHelper}，从而保证新认证方式
 * 天然不会绕过并发登录检查、Session 固定攻击防护等已有安全机制。
 *
 * @param <C> 凭证类型（如密码登录的 LoginDto，USBKey 的签名挑战应答）
 */
public interface AuthenticationMethod<C> {

    /**
     * 登录方式代码，取值参考 {@link net.locode.platform.framework.dictionary.ConstValueRepo} 中的
     * USER_LOGIN_TYPE_* 常量，同时也是 {@link net.locode.platform.system.po.LoginInfo#getLoginType()} 的落库值。
     */
    String methodCode();

    /**
     * 认证强度，数值越大代表凭证强度越高，供未来"敏感操作需要 authLevel>=N"之类的策略使用。
     */
    int authLevel();

    /**
     * 校验凭证，返回已认证的用户身份。
     * 校验失败时的行为遵循各实现包装的既有登录方法的既有约定：密码/LDAP 登录校验失败会抛出
     * {@code ObjectException}；第三方账号未绑定本地用户等"尚未建立关联"的场景则返回 {@code null}
     * （与包装前的 {@code ThirdAuthManagerImpl#thirdPartyLogin} 行为一致）。
     */
    AuthenticatedPrincipal authenticate(C credential, HttpServletRequest request);
}
