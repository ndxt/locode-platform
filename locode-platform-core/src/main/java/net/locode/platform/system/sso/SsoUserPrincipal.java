package net.locode.platform.system.sso;

import lombok.Data;

import java.util.HashMap;
import java.util.Map;

/**
 * SSO 协议适配器解析出的、跨协议统一的用户身份。
 * 各协议（OIDC/CAS/SAML2）把各自报文里的用户属性归一到这里，供登录/JIT 建号统一消费。
 */
@Data
public class SsoUserPrincipal {

    /** IdP 侧唯一标识（CAS user、OIDC sub、SAML NameID） */
    private String subject;

    /** 登录名，用于本地建号；无则回退到 subject */
    private String username;

    private String displayName;

    private String email;

    private String mobile;

    /** IdP 返回的原始属性，供 JIT 建号按需取用（如部门、工号） */
    private Map<String, Object> rawAttributes = new HashMap<>();
}
