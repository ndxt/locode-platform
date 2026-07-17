package net.locode.platform.pm.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import net.locode.platform.framework.dictionary.DictionaryMap;

import java.util.Date;

@Data
@Entity
@Table(name = "f_develop_task_log")
@Schema(title = "开发工作日志表")
public class DevelopTaskLog {

    public static final String LOG_TYPE_ISSUE_METADATA = "I";
    public static final String LOG_TYPE_ISSUE_COMMENT = "M";

    @Id
    @Column(name = "LOG_ID")
    @Schema(title = "任务日志编号", description = "任务日志编号")
    private String logId;

    @Column(name = "TASK_ID")
    @Schema(title = "任务编号", description = "任务编号")
    private String taskId;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统id:等同于APPLICATION_ID,对应应用系统，比如工作流引擎workflow、考勤系统id")
    private String applicationId;

    @Column(name = "LOG_CONTENT")
    @Schema(title = "日志内容", description = "日志内容")
    private String logContent;

    @Column(name = "LOG_TYPE")
    @Schema(title = "日志类型", description = "I:Issue 系统元数据，M:备注/Issue 评论，R:工作日志")
    private String logType;

    @Column(name = "LOG_TIME")
    @Schema(title = "记录时间", description = "记录时间")
    private Date logTime;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户", description = "操作机构")
    private String topUnit;

    @Column(name = "USER_CODE")
    @DictionaryMap(value = "userCode", fieldName = "userName")
    @Schema(title = "操作用户", description = "操作用户")
    private String userCode;

    @Column(name = "WORKLOAD")
    @Schema(title = "自评工作量，小時", description = "实际 工作量，小時")
    private Long workload;

    @Column(name = "CALC_WORKLOAD")
    @Schema(title = "自动计算工作量，小時")
    private Integer calcWorkload;

    @Column(name = "CONFIRM_WORKLOAD")
    @Schema(title = "确认工作量")
    private Integer confirmWorkload;
}
