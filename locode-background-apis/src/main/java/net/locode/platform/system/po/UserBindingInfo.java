package net.locode.platform.system.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_USER_BINDING_INFO")
@Schema(title = "用户绑定信息", description="用户绑定信息, 绑定设备 第三方账号，等等")
public class UserBindingInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "user_code")
    @Schema(title = "用户ID")
    private String userCode;

    @Id
    @Column(name = "INFO_TYPR")
    @Schema(title = "信息类别", description = "WX 微信 ，DD 丁丁， QQ QQ ，PC 电脑 ， CP 手机（cell phone）等等")
    private String infoTypr;

    @Column(name = "INFO_CONTENT")
    @Schema(title = "信息内容", description = "账号ID 或者 设备串号")
    private String infoContent;

    @Column(name = "binding_time")
    @Schema(title = "绑定时间")
    private Date bindingTime;
}