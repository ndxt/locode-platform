package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Schema(name = "ThirdAuthCallbackDto", description = "第三方授权回调参数")
public class ThirdAuthCallbackDto implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(title = "授权码")
    private String code;

    @Schema(title = "状态参数", description = "防CSRF攻击")
    private String state;

    @Schema(title = "错误码", description = "授权失败时返回")
    private String error;

    @Schema(title = "错误描述")
    private String errorDescription;
}
