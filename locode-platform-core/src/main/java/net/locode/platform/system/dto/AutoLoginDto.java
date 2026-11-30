package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

@Data
@Schema(title = "自动登录凭证")
public class AutoLoginDto {
    @Schema(title = "用户代码", requiredMode = Schema.RequiredMode.REQUIRED)
    private String userCode;

    @Schema(title = "恢复登录的凭证", requiredMode = Schema.RequiredMode.REQUIRED)
    private String accessToken;
}
