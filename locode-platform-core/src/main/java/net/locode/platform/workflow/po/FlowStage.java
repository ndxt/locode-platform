package net.locode.platform.workflow.po;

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
@Table(name = "f_flow_stage")
@Schema(title = "流程阶段实例")
public class FlowStage implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "FLOW_INST_ID")
    @Schema(title = "流程实例ID")
    private String flowInstId;

    @Id
    @Column(name = "STAGE_CODE")
    @Schema(title = "阶段代码")
    private String stageCode;

    @Column(name = "MODULE_ID")
    @Schema(title = "模块ID")
    private String moduleId;

    @Column(name = "begin_Time")
    @Schema(title = "阶段开始时间")
    private Date beginTime;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    @Column(name = "TIMER_STATUS")
    @Schema(title = "计时状态")
    private String timerStatus;

    @Column(name = "warning_time")
    @Schema(title = "预警时间")
    private Date warningTime;

    @Column(name = "deadline_time")
    @Schema(title = "最后期限时间")
    private Date deadlineTime;

    @Column(name = "pause_time")
    @Schema(title = "暂停时间")
    private Date pauseTime;
}
