package net.locode.platform.im.po;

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
@Table(name = "f_msg_push_device")
@Schema(title = "用户消息推送设备")
public class MsgPushDevice implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "user_code")
    @Schema(title = "用户代码")
    private String userCode;

    @Id
    @Column(name = "device_id")
    @Schema(title = "设备ID")
    private String deviceId;

    @Column(name = "LAST_ACTIVITY_TIME")
    @Schema(title = "最后活跃时间")
    private Date lastActivityTime;

    @Column(name = "device_type")
    @Schema(title = "设备类别", description = "ANDROID / IOS / HARMONY / IPADOS")
    private String deviceType;

    @Column(name = "device_name")
    @Schema(title = "设备名称")
    private String deviceName;
}
