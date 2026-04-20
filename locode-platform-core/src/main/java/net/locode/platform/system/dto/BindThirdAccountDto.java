package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

@Data
@Schema(name = "BindThirdAccountDto", description = "绑定第三方账号请求")
public class BindThirdAccountDto {

    @Schema(title = "临时令牌", description = "OAuth回调后获取的临时令牌", requiredMode = Schema.RequiredMode.REQUIRED)
    private String tempToken;

    @Schema(title = "平台类型", description = "WX/DD/QQ/FS", requiredMode = Schema.RequiredMode.REQUIRED)
    private String platform;

    @Schema(title = "验证码", description = "可选，增强安全性")
    private String verifyCode;
}
