package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Schema(name = "ThirdAuthRequestDto", description = "第三方授权请求")
public class ThirdAuthRequestDto implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(title = "平台类型", description = "WX(微信)/DD(钉钉)/QQ/FS(飞书)", requiredMode = Schema.RequiredMode.REQUIRED)
    private String platform;

    @Schema(title = "操作类型", description = "BIND(绑定)/LOGIN(登录)", requiredMode = Schema.RequiredMode.REQUIRED)
    private String action;

    @Schema(title = "客户端类型", description = "WEB/APP/H5，默认WEB")
    private String clientType;

    @Schema(title = "前端回调地址", description = "授权成功后前端跳转地址")
    private String frontRedirectUri;

    @Schema(title = "登录租户")
    private String topUnit;

    @Schema(title = "登录应用")
    private String applicationId;
}
