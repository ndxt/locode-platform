package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * 绑定 USBKey 的请求：由已登录用户提交自己 UKey 的公钥等信息完成绑定。
 * 签名算法不在绑定层存储，统一走配置 framework.auth.usbkey.default-algorithm。
 */
@Data
@Schema(name = "USBKey绑定请求")
public class UsbKeyBindDto {

    @Schema(name = "keySerial", title = "设备/证书序列号", description = "UKey 设备标识或证书序列号")
    private String keySerial;

    @Schema(name = "publicKey", title = "公钥", description = "Base64 编码的 X.509 SubjectPublicKeyInfo，最大 1024 字符")
    private String publicKey;
}
