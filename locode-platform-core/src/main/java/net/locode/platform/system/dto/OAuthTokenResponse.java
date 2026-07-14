package net.locode.platform.system.dto;

import com.alibaba.fastjson2.annotation.JSONField;
import lombok.Data;

import java.io.Serializable;

/**
 * OAuth2 client_credentials token 响应。
 */
@Data
public class OAuthTokenResponse implements Serializable {

    private static final long serialVersionUID = 1L;

    @JSONField(name = "access_token")
    private String accessToken;

    @JSONField(name = "token_type")
    private String tokenType = "Bearer";

    @JSONField(name = "expires_in")
    private long expiresIn;
}
