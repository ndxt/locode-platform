package net.locode.platform.system.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_LOGIN_INFO")
@Schema(title = "用户登录信息", description="用户登录信息")
public class LoginInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "USER_CODE")
    @Schema(title = "用户ID")
    private String userCode;

    @Id
    @Column(name = "LOGIN_SOURCE")
    @Schema(title = "登录源", description = "网页WEB、移动设备 ID")
    private String loginSource;

    @Column(name = "LOGIN_TYPE")
    @Schema(title = "登录方式", description = "登录方式：A 自动登录、 P 密码、 T 第三方认证、E 企业认证、 K USB_KEY、B 3D人脸或者指纹")
    private String loginType;

    @Column(name = "LOGIN_TIME")
    @Schema(title = "登录时间")
    private Date loginTime;

    @Column(name = "ACCESS_TOKEN")
    @Schema(title = "有效令牌，autoLogin时使用")
    private String accessToken;

    @Column(name = "AUTH_LEVEL")
    @Schema(title = "授权等级：1 用户名密码认证，2，绑定设备认证，3，物理key认证，4，生物特征认证")
    private Integer authLevel;

    @Column(name = "AUTO_LOGIN")
    @Schema(name= "autoLogin", title = "下次是否自动登录")
    private Boolean autoLogin;

    @Column(name = "LOGIN_IP")
    @Schema(title = "登录IP")
    private String loginIp;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "登录应用")
    private String applicationId;

    @Column(name = "TOP_UNIT")
    @Schema(title = "登录租户")
    private String topUnit;

    public boolean getAutoLogin(){
        return autoLogin != null && autoLogin;
    }
}
