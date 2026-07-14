package net.locode.platform.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * USBKey 认证配置。
 * 默认 enabled=false，未显式开启时不注册相关 Bean，零运行时影响。
 */
@Data
@Component
@ConfigurationProperties(UsbKeyProperties.PREFIX)
public class UsbKeyProperties {

    public static final String PREFIX = "framework.auth.usbkey";

    /** 是否启用 USBKey 认证。默认关闭，开启后才注册 UsbKeyManager / Controller / AuthenticationMethod */
    private boolean enabled = false;

    /** 挑战码有效期（秒），默认 60 秒 */
    private int challengeExpireSeconds = 60;

    /** 认证强度，写入 LoginInfo.authLevel，数值越大代表凭证强度越高 */
    private int authLevel = 3;

    /**
     * 默认签名算法（java.security.Signature 算法名），如 SHA256withRSA、SHA256withECDSA。
     * 一个部署内 UKey 通常统一算法，故走配置而非每条绑定存储。
     * 国密 SM2 需 BouncyCastle Provider，当前未接入。
     */
    private String defaultAlgorithm = "SHA256withRSA";
}
