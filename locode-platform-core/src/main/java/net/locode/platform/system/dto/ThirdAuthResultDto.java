package net.locode.platform.system.dto;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Schema(name = "ThirdAuthResultDto", description = "第三方授权结果")
public class ThirdAuthResultDto implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(title = "是否成功")
    private Boolean success;

    @Schema(title = "操作类型", description = "BIND/LOGIN")
    private String action;

    @Schema(title = "结果状态", description = "SUCCESS(成功)/BINDABLE(可绑定)/BINDEXIST(已被绑定)/NOTBOUND(未绑定)/ERROR(错误)")
    private String status;

    @Schema(title = "消息")
    private String message;

    @Schema(title = "用户信息", description = "登录成功时返回")
    private JSONObject userInfo;

    @Schema(title = "第三方用户信息", description = "需要绑定时返回")
    private ThirdUserInfoDto thirdUserInfo;

    @Schema(title = "临时令牌", description = "用于后续绑定操作")
    private String tempToken;

    @Schema(title = "前端跳转地址")
    private String redirectUri;

    public static ThirdAuthResultDto success(String action, String message) {
        ThirdAuthResultDto result = new ThirdAuthResultDto();
        result.setSuccess(true);
        result.setAction(action);
        result.setStatus("SUCCESS");
        result.setMessage(message);
        return result;
    }

    public static ThirdAuthResultDto error(String action, String status, String message) {
        ThirdAuthResultDto result = new ThirdAuthResultDto();
        result.setSuccess(false);
        result.setAction(action);
        result.setStatus(status);
        result.setMessage(message);
        return result;
    }
}
