package net.locode.platform.dde.po;

import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

/**
 * 数据中台作业运行实例。
 *
 * <p>记录一次作业（DDE API 作为作业）运行的状态/依赖/进度，存平台主库 MySQL（表 f_dde_job_run）。
 * 与 CallApiLog（ES，执行明细日志）通过 runId 关联；与 OptApiInfo（作业定义）通过 optApiId 关联。</p>
 */
@Data
@Entity
@Table(name = "F_DDE_JOB_RUN")
@Schema(title = "数据中台作业运行实例")
public class JobRun implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    /** 作业运行实例ID（= CallApiLog.runId）。未显式赋值时由 UUID22 生成。 */
    @Id
    @Column(name = "RUN_ID")
    @Schema(title = "作业运行实例ID")
    @ValueGenerator(strategy = GeneratorType.UUID22)
    private String runId;

    @Column(name = "OPT_API_ID")
    @Schema(title = "作业API ID（关联 F_OPT_API_INFO）")
    private String optApiId;

    /** 一次逻辑触发的幂等键；重试 attempt 使用同一逻辑前缀加 attempt 后缀。 */
    @Column(name = "DEDUPE_KEY")
    @Schema(title = "触发幂等键")
    private String dedupeKey;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "关联应用ID")
    private String applicationId;

    @Column(name = "BUSINESS_DATE")
    @Schema(title = "业务日期（补数据/依赖对齐用）")
    private Date businessDate;

    /** PENDING/RUNNING/SUCCESS/FAILED/CANCELLED，见 JobRunState。 */
    @Column(name = "JOB_STATE")
    @Schema(title = "作业状态：PENDING/RUNNING/SUCCESS/FAILED/CANCELLED")
    private String jobState;

    /** CRON/MANUAL/UPSTREAM/BACKFILL/RETRY，见 JobTriggerType。 */
    @Column(name = "TRIGGER_TYPE")
    @Schema(title = "触发类型：CRON/MANUAL/UPSTREAM/BACKFILL/RETRY")
    private String triggerType;

    @Column(name = "PARENT_RUN_ID")
    @Schema(title = "触发本作业的上游运行实例ID（DAG依赖链）")
    private String parentRunId;

    @Column(name = "RETRY_ATTEMPT")
    @Schema(title = "重试次数（0=首次执行）")
    private int retryAttempt;

    /** 下次重试到点时间（RETRY PENDING 用；null=立即可消费，由 JobRunPoller 立即抢占）。 */
    @Column(name = "NEXT_RETRY_TIME")
    @Schema(title = "下次重试到点时间（RETRY PENDING 用；null=立即可消费）")
    private Date nextRetryTime;

    /** 进度/水位/自定义变量 JSON 字符串，供 jobContext 算子读写。 */
    @Column(name = "PROGRESS_JSON")
    @Schema(title = "进度/水位/自定义变量JSON")
    private String progressJson;

    /** PROGRESS_JSON 的乐观版本号，防止并发 jobContext 写入互相覆盖。 */
    @Column(name = "PROGRESS_VERSION")
    @Schema(title = "进度版本号")
    private long progressVersion;

    @Column(name = "ERROR_MESSAGE")
    @Schema(title = "错误信息")
    private String errorMessage;

    @Column(name = "BEGIN_TIME")
    @Schema(title = "开始时间")
    private Date beginTime;

    @Column(name = "END_TIME")
    @Schema(title = "结束时间")
    private Date endTime;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "last_updator")
    @Schema(title = "更新人")
    private String lastUpdator;

    @Column(name = "CREATE_TIME")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;
}
