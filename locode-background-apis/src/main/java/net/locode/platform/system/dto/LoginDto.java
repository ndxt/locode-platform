package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

@Data
@Schema(name= "登录表单数据")
public class LoginDto implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;
    @Schema(name= "userCode", title = "用户代码，自动登录时使用")
    private String userCode;
    @Schema(name= "username", title = "loginName、emailId、phoneNumber")
    private String username;
    @Schema(name= "password", title = "密码，密码验证时需要")
    private String password;
    @Schema(name= "newPassword", title = "新密码，用于修改密码")
    private String newPassword;
    @Schema(name= "checkCode", title = "验证码，同步验证时需要")
    private String checkCode;
    @Schema(name= "accessToken", title = "登录凭证，自动登录是使用")
    private String accessToken;
    @Schema(name= "loginSource", title = "登录来源、设备ID")
    private String loginSource;
    @Schema(name= "autoLogin", title = "下次是否自动登录")
    private Boolean autoLogin;
    @Schema(name= "topUnit", title = "登录租户，非必填")
    private String topUnit;
    @Schema(name= "applicationId", title = "登录应用，非必填")
    private String applicationId;
    @Schema(title = "LDAP目录ID", name = "directoryId" , description = "企业用户登录")
    private String directoryId;
}
