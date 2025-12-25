package net.locode.platform.system.po;

import com.alibaba.fastjson2.JSONObject;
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
@Table(name = "F_USER_APP_SET_UP")
@Schema(title = "用户应用设置", description="用户针对某个应用的设置")
public class UserAppSetUp implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "user_code")
    @Schema(title = "用户id")
    private String userCode;

    @Id
    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统ID")
    private String applicationId;

    @Column(name = "user_set_up")
    @Schema(title = "用户设置", description = "JSON对象")
    private JSONObject userSetUp;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;
}
