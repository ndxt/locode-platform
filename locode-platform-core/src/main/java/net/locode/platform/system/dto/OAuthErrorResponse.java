package net.locode.platform.system.dto;

import com.alibaba.fastjson2.annotation.JSONField;
import lombok.AllArgsConstructor;
import lombok.Data;

import java.io.Serializable;

/**
 * RFC 6749 OAuth2 错误响应。
 */
@Data
@AllArgsConstructor
public class OAuthErrorResponse implements Serializable {

    private static final long serialVersionUID = 1L;

    private String error;

    @JSONField(name = "error_description")
    private String errorDescription;
}
