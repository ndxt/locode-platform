package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * USBKey 登录凭证：挑战码 + 客户端用 UKey 私钥对挑战码的签名。
 * userCode 可传用户代码，也可传 loginName/手机号/邮箱（内部统一解析为 userCode）。
 */
@Data
@Schema(name = "USBKey登录凭证")
public class UsbKeyLoginCredential {

    @Schema(name = "userCode", title = "用户标识", description = "用户代码，或 loginName/手机号/邮箱")
    private String userCode;

    @Schema(name = "nonce", title = "挑战码", description = "/usbkey/challenge 返回的挑战码")
    private String nonce;

    @Schema(name = "signature", title = "签名", description = "UKey 私钥对挑战码的签名（Base64）")
    private String signature;
}
