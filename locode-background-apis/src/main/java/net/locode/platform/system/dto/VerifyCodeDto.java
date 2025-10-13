package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Schema(name= "发送验证码")
public class VerifyCodeDto implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(name = "verifyType", title = "验证用途：R 注册 C 修改 V 验证 F 找回密码")
    private String verifyType;

    @Schema(name = "verifyChannel", title = "验证用途：P 手机 E email")
    private String verifyChannel;

    @Schema(name = "userCode", title = " 用户代码； R 注册 和 F 找回密码 时不需要")
    private String userCode;

    @Schema(name = "phoneNumber", title = " 手机号码，需要接受短信")
    private String phoneNumber;

    @Schema(name = "emailNo", title = " 电子邮箱email")
    private String emailNo;

    @Schema(name = "verifyCode", title = " 验证码； 只有 check 验证时需要")
    private String verifyCode;

    @Schema(name = "captchaCode", title = "验证码， 发送时校验，暂未启用")
    private String captchaCode;
}
