package net.locode.platform.pm.po;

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
@Table(name = "f_develop_task_info")
@Schema(title = "研发任务信息")
public class DevelopTaskInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "TASK_ID")
    @Schema(title = "任务编号", description = "任务编号")
    private String taskId;

    @Column(name = "TASK_TITLE")
    @Schema(title = "任务标题", description = "任务标题")
    private String taskTitle;

    @Column(name = "TASK_CONTENT")
    @Schema(title = "任务内容", description = "任务内容")
    private String taskContent;

    @Column(name = "TASK_OFFICER")
    @Schema(title = "任务分配人", description = "任务分配人")
    private String taskOfficer;

    @Column(name = "TASK_REPORTER")
    @Schema(title = "任务报告人", description = "任务报告人")
    private String taskReporter;

    @Column(name = "ASSIGN_TIME")
    @Schema(title = "分配时间", description = "分配时间")
    private Date assignTime;

    @Column(name = "WORKLOAD")
    @Schema(title = "工作实际使用时间，单位分钟", description = "工作实际使用时间，单位分钟")
    private Long workload;

    @Column(name = "DEADLINE_TIME")
    @Schema(title = "最后期限", description = "最后期限")
    private Date deadlineTime;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户", description = "操作机构")
    private String topUnit;

    @Column(name = "USER_CODE")
    @Schema(title = "操作用户", description = "操作用户")
    private String userCode;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统id:等同于APPLICATION_ID,对应应用系统，比如工作流引擎workflow、考勤系统id", description = "业务系统id:等同于APPLICATION_ID,对应应用系统，比如工作流引擎workflow、考勤系统id")
    private String applicationId;

    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块:对应工作流中的流程代码，考勤系统中的功能", description = "业务模块:对应工作流中的流程代码，考勤系统中的功能")
    private String moduleId;

    @Column(name = "OPT_METHOD")
    @Schema(title = "操作方法:对应工作流中的节点", description = "操作方法:对应工作流中的节点")
    private String optMethod;

    @Column(name = "TASK_STATE")
    @Schema(title = "任务状态 A:未开始 B:处理中 C:已完成 D:已关闭", description = "任务状态 A:未开始 B:处理中 C:已完成 D:已关闭")
    private String taskState;

    @Column(name = "ESTIMATE_WORKLOAD")
    @Schema(title = "评估 工作量，单位分钟", description = "评估 工作量，单位分钟")
    private Long estimateWorkload;

    @Column(name = "TASK_CLASS")
    @Schema(title = "任务类别 A:任务 B:问题", description = "任务类别 A:任务 B:问题")
    private String taskClass;

    @Column(name = "TASK_PRIORITY")
    @Schema(title = "优先级 A:细微 B:次要 C:一般 D:严重 E:致命", description = "优先级 A:细微 B:次要 C:一般 D:严重 E:致命")
    private String taskPriority;
}
