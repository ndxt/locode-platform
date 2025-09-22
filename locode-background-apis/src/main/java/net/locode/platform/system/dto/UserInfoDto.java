package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Schema(name= "UserInfoDto 用户信息:用户注册和修改敏感信息，需要验证码")
public class UserInfoDto implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Schema(name= "userCode", title = "用户代码， 注册时 不需呀")
    private String userCode;

    @Schema(name= "userName", title = "用户昵称，显示名称")
    private String userName;

    @Schema(name = "loginName", title = "登录名")
    private String loginName;

    @Schema(name = "password", title = "密码")
    private String password;

    @Schema(name = "newPassword", title = "新密码")
    private String newPassword;

    @Schema(name = "verifyCode", title = "验证码（短信或则email")
    private String verifyCode;

    @Schema(name = "verifyChannel", title = "验证用途：P 手机 E email")
    private String verifyChannel;

    @Schema(name = "phoneNumber", title = "手机号码，需要接受短信")
    private String phoneNumber;

    @Schema(name = "emailNo", title = "电子邮箱email")
    private String emailNo;
}
