package net.locode.platform.dde.po;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.search.annotation.ESField;
import com.centit.search.annotation.ESType;
import com.centit.search.document.ESDocument;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import lombok.Data;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

/**
 * 双写注解：ES 场景按 @ESType 写索引；framework.elastic-search.enabled=false 时
 * 由 DbCallApiLogDao 按本注解映射写 f_call_api_log 表（明细整包 JSON 存 DETAIL_LOGS 列，
 * 与 ES call_api_log_details 索引的存储形态等价）。
 *
 * @author zhf
 */
@Data
@Schema(title = "调用API日志")
@Entity
@Table(name = "f_call_api_log")
@ESType(indexName = "call_api_logs", shards = 5)
public class CallApiLog implements ESDocument {

    private static final int MAX_DETAIL_LOGS_IN_MEMORY = 100;

    @Id
    @Column(name = "LOG_ID")
    @ESField(type = "keyword") //(name="log_id")
    @Schema(title =  "日志ID", hidden = true)
    private String logId;

    @Column(name = "OPT_API_ID")
    @ESField(type = "keyword") //(name="opt_api_id")
    @Schema(title =  "API网关ID, apiId", hidden = true)
    private String optApiId;

    @Column(name = "MODULE_ID")
    @ESField(type = "keyword") //(name="module_id")
    @Schema(title =  "菜单ID", hidden = true)
    private String moduleId;

    @Column(name = "APPLICATION_ID")
    @ESField(type = "keyword") //(name="application_id")
    @Schema(title =  "项目id", hidden = true)
    private String applicationId;

    @Column(name = "TOP_UNIT")
    @ESField(type = "keyword") //(name="top_unit")
    @Schema(title =  "菜单ID", hidden = true)
    private String topUnit;

    @Column(name = "REQUEST_IP")
    // 注意：keyword 类型不允许 analyzer，否则 ESIndexer 按注解建索引会失败（异常被吞，
    // 索引退化为动态映射），requestIp 按精确匹配检索，去掉 query/analyzer。
    @ESField(type = "keyword")
    @Schema(title =  "请求方地址")
    private String requestIp;

    @Column(name = "REQUEST_PARAMS")
    @ESField(type = "text",query = true, highlight = true, analyzer = "ik_smart")
    @Schema(title =  "请求参数")
    private String requestParams;

    @Column(name = "RUN_BEGIN_TIME")
    @Schema(title =  "执行开始时间")
    @ESField(type = "date") //
    private Date runBeginTime;

    @Column(name = "RUN_DURING_TIME")
    @Schema(title = "执行时长（毫秒）")
    @ESField(type = "integer")
    private Integer runDuringTime; // 单位毫秒

    @Column(name = "RUN_TYPE")
    @ESField(type = "keyword") //(name="run_type")
    @Schema(title =  "执行方式", requiredMode = Schema.RequiredMode.REQUIRED)
    private String runType;

    @Column(name = "RUNNER")
    @ESField(type = "keyword") //(name="runner")
    @Schema(title =  "执行人员")
    private String runner;

    @Column(name = "OTHER_MESSAGE")
    @ESField(type = "text",query = true, highlight = true, analyzer = "ik_smart") //(name="other_message")
    @Schema(title =  "其他提示信息", requiredMode = Schema.RequiredMode.REQUIRED)
    private String otherMessage;

    @Column(name = "ERROR_PIECES")
    // 数值字段必须是数值类型：统计查询对 errorPieces/successPieces 做 sum 聚合与范围过滤，
    // keyword 类型会导致聚合报错（all shards failed）。
    @ESField(type = "integer") //(name="error_pieces")
    @Schema(title =  "失败条数")
    private Integer errorPieces;

    @Column(name = "SUCCESS_PIECES")
    @ESField(type = "integer") //(name="success_pieces")
    @Schema(title =  "成功条数")
    private Integer successPieces;

    @Column(name = "API_TYPE")
    @ESField(type = "integer") //(name="api_type")
    @Schema(title =  "API类别，是草稿还是正式运行的日志，0 草稿，1 正式")
    private Integer apiType;

    @Column(name = "RUN_ID")
    @ESField(type = "keyword")
    @Schema(title = "执行关联ID 等同于 system log 的 correlationId")
    private String runId;

    @Column(name = "NODE_COUNT")
    @ESField(type = "integer")
    @Schema(title = "引擎访问节点次数，包含控制节点和循环重复执行")
    private Long nodeCount;

    @Column(name = "NODE_OUTCOME_COUNT")
    @ESField(type = "integer")
    @Schema(title = "产生结构化执行结果的节点次数")
    private Long nodeOutcomeCount;

    @Column(name = "NODE_SUCCESS_PIECES")
    @ESField(type = "integer")
    @Schema(title = "节点报告的成功数据条数")
    private Long nodeSuccessPieces;

    @Column(name = "NODE_ERROR_PIECES")
    @ESField(type = "integer")
    @Schema(title = "节点报告的失败数据条数")
    private Long nodeErrorPieces;

    @Column(name = "NODE_SUCCESS_COUNT")
    @ESField(type = "integer")
    @Schema(title = "节点成功执行次数")
    private Long nodeSuccessCount;

    @Column(name = "NODE_ERROR_COUNT")
    @ESField(type = "integer")
    @Schema(title = "节点失败执行次数")
    private Long nodeErrorCount;

    @Column(name = "NODE_WARNING_COUNT")
    @ESField(type = "integer")
    @Schema(title = "节点警告次数")
    private Long nodeWarningCount;

    @Column(name = "WARNING_PIECES")
    @ESField(type = "integer")
    @Schema(title = "节点报告的警告数据条数")
    private Long warningPieces;

    @Column(name = "CANCELLED")
    @ESField(type = "boolean")
    @Schema(title = "是否取消")
    private Boolean cancelled;

    @Column(name = "DEADLINE_EXCEEDED")
    @ESField(type = "boolean")
    @Schema(title = "是否超过截止时间")
    private Boolean deadlineExceeded;

    @Column(name = "LIMIT_EXCEEDED")
    @ESField(type = "boolean")
    @Schema(title = "是否超过执行限额")
    private Boolean limitExceeded;

    //@OneToMany(targetEntity = TaskDetailLog.class)
    //@JoinESField(type = "keyword") //(name = "log_id", referencedESField(type = "keyword") //Name = "log_id")
    // DB 存储时明细整包 JSON 存 DETAIL_LOGS 列，由 DbCallApiLogDao 显式维护，不作为 ORM 持久化属性。
    @Transient
    @JSONField(serialize = false, deserialize = false)
    @Schema(title =  "日志明细")
    private List<CallApiLogDetail> detailLogs;

    public void addDetailLog(CallApiLogDetail detailLog) {
        if (detailLog == null) {
            return;
        }
        if (this.detailLogs == null) {
            this.detailLogs = new ArrayList<>();
        }
        if (this.detailLogs.size() >= MAX_DETAIL_LOGS_IN_MEMORY) {
            // 保留前 90 条和最近 10 条，避免循环/DEBUG 执行导致内存随节点次数增长。
            this.detailLogs.remove(90);
        }
        this.detailLogs.add(detailLog);
    }
    /**
     * 临时记录 执行步骤
     */
    @Transient
    private int stepNo;

    public CallApiLog(){
        this.stepNo = 0;
        this.successPieces = 0;
        this.errorPieces = 0;
        this.apiType = 0;
        this.nodeCount = 0L;
        this.nodeOutcomeCount = 0L;
        this.nodeSuccessPieces = 0L;
        this.nodeErrorPieces = 0L;
        this.nodeSuccessCount = 0L;
        this.nodeErrorCount = 0L;
        this.nodeWarningCount = 0L;
        this.warningPieces = 0L;
        this.cancelled = false;
        this.deadlineExceeded = false;
        this.limitExceeded = false;
    }

    public void plusStepNo(){
        this.stepNo = this.stepNo + 1;
    }

    @Override
    public String obtainDocumentId() {
        return this.logId;
    }

    @Override
    public JSONObject toJSONObject() {
        JSONObject json = (JSONObject) JSON.toJSON(this);
        // fastjson2 默认将 Date 序列化为 "yyyy-MM-dd HH:mm:ss.SSS"，
        // 而 ES date 字段默认 format(strict_date_optional_time||epoch_millis) 无法解析该格式，
        // 改为 epoch_millis（毫秒时间戳）写入 ES，确保被正确识别为 date 类型。
        if (this.runBeginTime != null) {
            json.put("runBeginTime", this.runBeginTime.getTime());
        }
        return json;
    }

}
