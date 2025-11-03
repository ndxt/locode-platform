package net.locode.platform.workflow.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_flow_runtime_warning")
@Schema(title = "流程运行时预警信息", description="流程运行时预警信息")
public class FlowWarning implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    /**
     * 计时状态 N 为未开始（只用于阶段） F 不计是 、T 计时 、P 暂停 、 W 已预警 、 E 已逾期处理、 S 同步节点
     */
    //不计时 F、 计时 T(有期限)、暂停P 忽略(无期限)
    public static final String TIMER_STATUS_NOT_BEGIN = "N";
    public static final String TIMER_STATUS_NO_LIMIT = "F";
    public static final String TIMER_STATUS_RUN = "T";
    public static final String TIMER_STATUS_SUSPEND = "P";
    public static final String TIMER_STATUS_WARN = "W";
    public static final String TIMER_STATUS_EXCEED = "E";
    public static final String TIMER_STATUS_SYNC = "S";

    @Id
    @Column(name = "WARNING_ID")
    @Schema(title = "预警ID")
    private String warningId;

    @Column(name = "FLOW_INST_ID")
    @Schema(title = "流程实例ID")
    private String flowInstId;

    @Column(name = "NODE_INST_ID")
    @Schema(title = "节点实例ID")
    private String nodeInstId;

    @Column(name = "MODULE_ID")
    @Schema(title = "模块ID")
    private String moduleId;

    @Column(name = "STAGE_CODE")
    @Schema(title = "流程阶段")
    private String stageCode;

    @Column(name = "OBJ_TYPE")
    @Schema(title = "预警对象类型")
    private String objType;

    @Column(name = "WARNING_TYPE")
    @Schema(title = "预警类型")
    private String warningType;

    @Column(name = "WARNING_TIME")
    @Schema(title = "预警时间")
    @OrderBy("DESC")
    private Date warningTime;

    @Column(name = "SEND_USERS")
    @Schema(title = "发送用户")
    private String sendUsers;

    @Column(name = "WARNING_MSG")
    @Schema(title = "预警消息")
    private String warningMsg;
}
