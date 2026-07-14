package net.locode.platform.system.auth;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.config.UsbKeyProperties;
import net.locode.platform.framework.certification.AuthenticatedPrincipal;
import net.locode.platform.framework.certification.AuthenticationMethod;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dto.UsbKeyLoginCredential;
import net.locode.platform.config.OnUsbKeyEnabledCondition;
import net.locode.platform.system.service.UsbKeyManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Component;

/**
 * USBKey 认证方式，包装 {@link UsbKeyManager#validateUsbKeyCredential}。
 * 与密码/LDAP/第三方认证方式实现同一 {@link AuthenticationMethod} 抽象，供后续统一编排复用。
 * <p>
 * 校验失败时抛出 {@code ObjectException}（挑战码过期、未绑定、签名错误等），
 * 与 USBKey 登录接口的既有异常约定一致。
 * <p>
 * 仅当 framework.auth.usbkey.enabled=true 时注册。
 */
@Component
@Conditional(OnUsbKeyEnabledCondition.class)
public class UsbKeyAuthenticationMethod implements AuthenticationMethod<UsbKeyLoginCredential> {

    @Autowired
    private UsbKeyManager usbKeyManager;

    @Autowired
    private UsbKeyProperties usbKeyProperties;

    @Override
    public String methodCode() {
        return ConstValueRepo.USER_LOGIN_TYPE_USB_KEY;
    }

    @Override
    public int authLevel() {
        return usbKeyProperties.getAuthLevel();
    }

    @Override
    public AuthenticatedPrincipal authenticate(UsbKeyLoginCredential credential, HttpServletRequest request) {
        return new AuthenticatedPrincipal(usbKeyManager.validateUsbKeyCredential(credential));
    }
}
