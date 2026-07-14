package net.locode.platform.system.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.util.Date;

@Data
@Entity
@Table(name = "F_USER_BIND_INFO")
@Schema(title = "用户绑定信息", description="用户绑定信息, 绑定客户端设备 和 第三方认证账号")
public class UserBindInfo {

    @Id
    @Column(name = "user_code")
    @Schema(title = "用户ID")
    private String userCode;

    @Id
    @Column(name = "INFO_TYPE")
    @Schema(title = "信息类别", description = " WX 微信 ，DD 钉钉， QQ QQ，FS 飞书，PC 电脑 ， CP 手机（cell phone），UK usb-key")
    private String infoType;

    @Column(name = "BIND_ID")
    @Schema(title = "绑定设备账号ID", description = "账号ID 或者 设备串号；UK 时为 UKey 设备/证书序列号")
    private String bindId;

    /**
     * USBKey（infoType=UK）绑定时存放 UKey 公钥（Base64 编码的 X.509 SubjectPublicKeyInfo）。
     * 其它 infoType 此列为空。签名算法走配置 framework.auth.usbkey.default-algorithm，不在此存储。
     */
    @Column(name = "PUBLIC_KEY", length = 1024)
    @Schema(title = "公钥", description = "仅 UK 类型使用：Base64 编码的 X.509 SubjectPublicKeyInfo")
    private String publicKey;

    @Column(name = "bind_time")
    @Schema(title = "绑定时间")
    private Date bindTime;
}

