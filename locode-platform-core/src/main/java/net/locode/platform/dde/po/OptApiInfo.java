package net.locode.platform.dde.po;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.algorithm.GeneralAlgorithm;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Data;
import lombok.Getter;
import lombok.Setter;
import net.locode.platform.dde.engine.ExecutableOptApiInfo;
import net.locode.platform.dde.model.DataOptStep;
import net.locode.platform.dde.utils.ApiFakeDataCodec;
import net.locode.platform.dde.utils.ExtPropsSupport;

import java.util.Date;
import java.util.HashMap;
import java.util.Map;

@Data
@Entity
@Table(name = "F_OPT_API_INFO")
@Schema(title = "操作接口定义，运行环境中的接口定义")
public class OptApiInfo implements ExecutableOptApiInfo {

    @Id
    @Column(name = "OPT_API_ID")
    @Schema(title = "接口ID（操作代码）", description = "表主键，API_ID 为业务接口编号")
    private String optApiId;

    @Column(name = "OPT_NAME")
    @Schema(title = "操作名称")
    private String optName;

    @Column(name = "TOP_UNIT")
    @Schema(title = "租户(顶级)机构")
    private String topUnit;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "关联应用ID", description = "关联应用ID")
    private String applicationId;

    @Column(name = "MODULE_ID")
    @Schema(title = "业务模块编号")
    private String moduleId;

    @Column(name = "OPT_DESC")
    @Schema(title = "操作说明")
    private String optDesc;

    @Column(name = "route_url")
    @Schema(title = "路由 URL")
    private String routeUrl;

    @Column(name = "OPT_ORDER")
    @Schema(title = "方法排序")
    private Long optOrder;

    @Column(name = "data_opt_desc_json")
    @JSONField(serializeFeatures = JSONWriter.Feature.WriteMapNullValue)
    @Schema(title = "操作流程图")
    @Basic(fetch = FetchType.LAZY)
    private JSONObject dataOptDescJson;

    @Column(name = "EXT_PROPS")
    @JSONField(serializeFeatures = JSONWriter.Feature.WriteMapNullValue)
    @Schema(title = "扩展信息 请求默认参数信息、返回值格式描述，其他参数等等")
    @Basic(fetch = FetchType.LAZY)
    private JSONObject extProps;

    @Column(name = "schema_props")
    @JSONField(serializeFeatures = JSONWriter.Feature.WriteMapNullValue)
    @Schema(title = "模式信息")
    @Basic(fetch = FetchType.LAZY)
    private JSONObject schemaProps;

    @Column(name = "task_type")
    @Schema(title = "G GET请求，P POST请求, U PUT请求(update) D：DELETE请求 , T 表示定时任务(Timer), M 表示消息触发 , S SUBROUTE 子模块",
            description = "G GET请求，P POST请求, U PUT请求(update) D：DELETE请求 , T 表示定时任务(Timer), M 表示消息触发 , S SUBROUTE 子模块")
    private String taskType;

    @Column(name = "task_Cron")
    @Schema(title = "定时任务定时器")
    private String taskCron;

    @Column(name = "last_run_time")
    @Schema(title = "定时任务运行时间")
    private Date lastRunTime;

    @Column(name = "next_run_time")
    @Schema(title = "下次运行时间")
    private Date nextRunTime;

    @Column(name = "opt_status")
    @Schema(title = "业务状态（ N normal / F forbidden）")
    private String optStatus;

    @Column(name = "publish_time")
    @Schema(title = "发布时间", description = "发布时间")
    private Date publishTime;

    @Column(name = "EXIT_WHEN_ERROR")
    @Schema(title = "报错时退出", description = "需要回滚")
    private Boolean exitWhenError;

    @Column(name = "BUFFER_FRESH_PERIOD")
    @Schema(title = "缓存时间", description = "缓存时间")
    private int bufferFreshPeriod;

    @Column(name = "buffer_fresh_period_type")
    @Schema(title = "缓存单位  1:分 2:时 3:日  -1:不缓存", description = "缓存单位  1:分 2:时 3:日  -1:不缓存")
    private int bufferFreshPeriodType;

    @Column(name = "log_level")
    @Schema(title = "日志记录级别，1=ERROR,3=INFO,7=DEBUG", description = "日志记录级别，1=ERROR,3=INFO,7=DEBUG")
    private int logLevel;

    @Column(name = "is_deleted")
    @Schema(title = "是否删除（是否逻辑删除），T：禁用，F：启用（默认）", description = "是否禁用（是否逻辑删除），T：禁用，F：启用（默认）")
    @Getter(AccessLevel.NONE)
    private Boolean deleted;

    @Column(name = "async_run")
    @Schema(title = "是否异步运行）")
    @Getter(AccessLevel.NONE)
    private Boolean asyncRun;

    @Column(name = "request_body_type")
    @Schema(title = "api请求体数据类型  obj:对象，file:文件", description = "api请求体数据类型  obj:对象，file:文件")
    private String requestBodyType;

    @Column(name = "FALL_BACK_LEVEL")
    @Schema(title = "熔断等级")
    private String fallBackLevel;

    @Column(name = "api_tag")
    @Schema(title = "标签")
    private String apiTag;

    @Column(name = "fake_data")
    @JSONField(deserializeUsing = ApiFakeDataCodec.class)
    @Schema(title = "桩数据")
    @Basic(fetch = FetchType.LAZY)
    private String fakeData;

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

    @Column(name = "SOURCE_ID")
    @Schema(title = "导入导出跟踪id")
    private String sourceId;

    public OptApiInfo(){
        bufferFreshPeriodType = -1;
        bufferFreshPeriod = 0;
        logLevel =1;
        optStatus = "N";
        deleted = false;
    }

    @Override
    public Boolean isDeleted() {
        return deleted != null && deleted;
    }

    @Override
    public String getTransactionErrorPolicy() {
        return extProps == null ? null : extProps.getString("transactionErrorPolicy");
    }

    @Override
    public Boolean isAsyncRun() {
        return asyncRun != null && asyncRun;
    }

    /** Eligibility for a version-bound business assistant page query. */
    public boolean canRunAsPublishedReadQuery() {
        return "G".equals(taskType) && "N".equals(optStatus) && publishTime != null
            && !isDeleted() && !isAsyncRun() && extProps != null
            && extProps.get("x-agent") instanceof JSONObject agent
            && agent.get("execution") instanceof JSONObject execution && "read".equals(execution.get("effect"));
    }

    @Override
    public Map<String, Object> getApiDefaultParams() {
        Map<String, Object> params = new HashMap<>(10);
        if (extProps == null) {
            return params;
        }
        JSONArray paramsJson = extProps.getJSONArray("params");
        if (paramsJson == null || paramsJson.isEmpty()) {
            return params;
        }
        for (Object param : paramsJson) {
            if (!(param instanceof JSONObject apiParam)) {
                continue;
            }
            // header 参数不进业务参数上下文（见 01 §4.4）
            if ("header".equalsIgnoreCase(apiParam.getString("paramIn"))) {
                continue;
            }
            Object value = apiParam.get("defaultValue");
            if (value == null) {
                continue;
            }
            String name = apiParam.getString("paramName");
            if (name == null || name.isBlank()) {
                continue;
            }
            String type = GeneralAlgorithm.nvl(apiParam.getString("type"), "string");
            params.put(name, ExtPropsSupport.castDefaultValue(value, type, apiParam.getString("format")));
        }
        return params;
    }

    @Transient
    @JSONField(serialize = false, deserialize = false)
    @Setter(AccessLevel.NONE)
    @Getter(AccessLevel.NONE)
    private DataOptStep innerDataOptStep;

    @Override
    public DataOptStep attainDataOptStep() {
        if (innerDataOptStep == null) {
            if(dataOptDescJson==null)
                return null;
            innerDataOptStep = new DataOptStep(dataOptDescJson);
        }
        return new DataOptStep(innerDataOptStep.getNodeMap(), innerDataOptStep.getLinkMap());
    }

    public void copyFrom(OptApiDraft apiDraft) {
        // 从草稿复制内容到正式定义
        this.setOptName(apiDraft.getOptName());
        this.setTopUnit(apiDraft.getTopUnit());
        this.setApplicationId(apiDraft.getApplicationId());
        this.setModuleId(apiDraft.getModuleId());
        this.setOptDesc(apiDraft.getOptDesc());
        this.setRouteUrl(apiDraft.getRouteUrl());
        this.setOptOrder(apiDraft.getOptOrder());
        this.setDataOptDescJson(apiDraft.getDataOptDescJson());
        this.setExtProps(apiDraft.getExtProps());
        this.setSchemaProps(apiDraft.getSchemaProps());
        this.setTaskType(apiDraft.getTaskType());
        this.setTaskCron(apiDraft.getTaskCron());
        this.setAsyncRun(apiDraft.isAsyncRun());
        this.setOptStatus(apiDraft.getOptStatus());
        this.setExitWhenError(apiDraft.getExitWhenError());
        this.setBufferFreshPeriod(apiDraft.getBufferFreshPeriod());
        this.setBufferFreshPeriodType(apiDraft.getBufferFreshPeriodType());
        this.setLogLevel(apiDraft.getLogLevel());
        this.setDeleted(apiDraft.isDeleted());
        this.setRequestBodyType(apiDraft.getRequestBodyType());
        this.setFallBackLevel(apiDraft.getFallBackLevel());
        this.setApiTag(apiDraft.getApiTag());
        this.setFakeData(apiDraft.getFakeData());
        this.setSourceId(apiDraft.getSourceId());
    }
}
