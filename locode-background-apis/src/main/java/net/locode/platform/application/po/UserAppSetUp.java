package net.locode.platform.application.po;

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
    @Column(name = "APP_ID")
    @Schema(title = "业务系统ID")
    private String appId;

    @Column(name = "CURRENT_UNIT")
    @Schema(title = "当前机构")
    private String currentUnit;

    @Column(name = "CURRENT_RANK")
    @Schema(title = "当前角色")
    private String currentRank;

    @Column(name = "CURRENT_STATION")
    @Schema(title = "当前岗位")
    private String currentStation;

    @Column(name = "CURRENT_USER_UNIT_ID")
    @Schema(title = "当前用户机构")
    private String currentUserUnitId;

    @Column(name = "user_set_up")
    @Schema(title = "用户设置")
    private String userSetUp;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;
}