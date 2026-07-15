package net.locode.platform.pm.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import net.locode.platform.framework.dictionary.DictionaryMap;

import java.util.Date;

@Data
@Entity
@Table(name = "f_develop_task_info")
@Schema(title = "研发任务信息")
public class DevelopTaskInfo {

    public static final String ISSUE_STATE_OPEN = "O";
    public static final String ISSUE_STATE_CLOSED = "C";
    public static final String ISSUE_CLASS_BUG = "B";
    public static final String ISSUE_CLASS_FEATURE = "F";
    public static final String ISSUE_CLASS_TASK = "T";
    public static final String ISSUE_TEMPLATE_BUG = "bug";
    public static final String ISSUE_TEMPLATE_FEATURE = "feature";
    public static final String ISSUE_TEMPLATE_TASK = "task";
    public static final String ISSUE_TEMPLATE_BLANK = "blank";

    @Id
    @Column(name = "TASK_ID")
    @Schema(title = "任务编号", description = "任务编号")
    private String taskId;

    @Column(name = "ISSUE_NO")
    @Schema(title = "Issue 编号", description = "同一应用内连续编号，页面显示为 #编号")
    private Long issueNo;

    @Column(name = "TASK_TITLE")
    @Schema(title = "任务标题", description = "任务标题")
    private String taskTitle;

    @Column(name = "TASK_CONTENT")
    @Schema(title = "任务内容", description = "任务内容")
    private String taskContent;

    @Column(name = "TASK_OFFICER")
    @DictionaryMap(value = "userCode", fieldName = "taskOfficerName")
    @Schema(title = "负责人", description = "Issue 的唯一负责人")
    private String taskOfficer;

    @Column(name = "TASK_REPORTER")
    @DictionaryMap(value = "userCode", fieldName = "taskReporterName")
    @Schema(title = "创建人", description = "Issue 创建人")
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
    @Schema(title = "Issue 状态", description = "O:Open，C:Closed")
    private String taskState;

    @Column(name = "ESTIMATE_WORKLOAD")
    @Schema(title = "评估 工作量，单位分钟", description = "评估 工作量，单位分钟")
    private Long estimateWorkload;

    @Column(name = "TASK_CLASS")
    @Schema(title = "Issue 类型", description = "B:Bug，F:功能，T:任务")
    private String taskClass;

    @Column(name = "TASK_PRIORITY")
    @Schema(title = "优先级 A:细微 B:次要 C:一般 D:严重 E:致命", description = "优先级 A:细微 B:次要 C:一般 D:严重 E:致命")
    private String taskPriority;

    @Column(name = "ISSUE_LABELS")
    @Schema(title = "自由标签", description = "以英文逗号分隔保存的自由标签，不支持标签内包含逗号")
    private String issueLabels;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最后修改时间")
    private Date lastUpdateTime;

    @Column(name = "LAST_UPDATOR")
    @DictionaryMap(value = "userCode", fieldName = "lastUpdatorName")
    @Schema(title = "最后修改人")
    private String lastUpdator;

    @Column(name = "CLOSE_TIME")
    @Schema(title = "关闭时间")
    private Date closeTime;

    @Column(name = "CLOSED_BY")
    @DictionaryMap(value = "userCode", fieldName = "closedByName")
    @Schema(title = "关闭人")
    private String closedBy;

    @Transient
    @Schema(title = "评论数", description = "M 类型任务日志的数量")
    private Integer commentCount;

    @Transient
    @Schema(title = "Issue 模板", description = "创建时使用：bug、feature、task 或 blank，不落库")
    private String issueTemplateId;
}
