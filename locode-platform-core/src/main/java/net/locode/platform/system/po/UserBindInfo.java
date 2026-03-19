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
@Table(name = "F_USER_BIND_INFO")
@Schema(title = "用户绑定信息", description="用户绑定信息, 绑定客户端设备 和 第三方认证账号")
public class UserBindInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "user_code")
    @Schema(title = "用户ID")
    private String userCode;

    @Id
    @Column(name = "INFO_TYPE")
    @Schema(title = "信息类别", description = " WX 微信 ，DD 丁丁， QQ QQ，FS 飞书，PC 电脑 ， CP 手机（cell phone）")
    private String infoType;

    @Column(name = "BIND_ID")
    @Schema(title = "绑定设备账号ID", description = "账号ID 或者 设备串号")
    private String bindId;

    @Column(name = "bind_time")
    @Schema(title = "绑定时间")
    private Date bindTime;
}

