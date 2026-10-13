package net.locode.platform.workflow.commons;

import com.centit.support.common.ObjectException;
import lombok.Getter;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;

import java.util.Locale;
import java.util.UUID;

/**
 * 工作流写命令的可信执行上下文（创建、提交等）。
 *
 * <p>归属字段由调用入口创建，业务命令不得从请求体重新覆盖 topUnit 或 applicationId；
 * 查询场景不使用此上下文，改用 {@link WorkflowQueryCondition#applyTrustTenant}。</p>
 */
@Getter
public final class WorkflowExecutionContext {

    private final String topUnit;
    private final String applicationId;
    private final String moduleId;
    private final UserInfo operator;
    private final Locale locale;
    private final LoginInfo loginInfo;
    /** Actual server request audit address, never a replacement authentication identity. */
    private final String requestIp;
    private final boolean system;
    /** 请求/操作级追踪 ID（对应 OperationLog.correlationId），用于结构化日志关联 */
    private final String correlationId;

    private WorkflowExecutionContext(Builder builder) {
        this.topUnit = builder.topUnit;
        this.applicationId = builder.applicationId;
        this.moduleId = builder.moduleId;
        this.operator = builder.operator;
        this.locale = builder.locale;
        this.loginInfo = builder.loginInfo;
        this.requestIp = builder.requestIp;
        this.system = builder.system;
        this.correlationId = builder.correlationId;
    }

    public static Builder builder() {
        return new Builder();
    }

    public static WorkflowExecutionContext fromDataOptContext(DataOptContext context) {
        if (context == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.workflow_context_required"));
        }
        return builder()
            .topUnit(context.fetchTopUnit())
            .applicationId(context.getOptApiInfo() == null ? null : context.getOptApiInfo().getApplicationId())
            .moduleId(context.getOptApiInfo() == null ? null : context.getOptApiInfo().getModuleId())
            .operator(context.getCurrentUser())
            .locale(context.getLocale())
            .loginInfo(context.getCurrentLoginInfo())
            .requestIp(context.getRequestIp())
            .correlationId(context.getLogId())
            .build();
    }

    public static WorkflowExecutionContext system(String topUnit, String applicationId) {
        return builder().topUnit(topUnit).applicationId(applicationId).system(true).build();
    }

    public String requireTopUnit() {
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.exec_context_topunit_required"));
        }
        return topUnit;
    }

    public static final class Builder {
        private String topUnit;
        private String applicationId;
        private String moduleId;
        private UserInfo operator;
        private Locale locale;
        private LoginInfo loginInfo;
        private String requestIp;
        private boolean system;
        private String correlationId;

        public Builder correlationId(String correlationId) {
            this.correlationId = correlationId;
            return this;
        }

        public Builder topUnit(String topUnit) {
            this.topUnit = topUnit;
            return this;
        }

        public Builder applicationId(String applicationId) {
            this.applicationId = applicationId;
            return this;
        }

        public Builder operator(UserInfo operator) {
            this.operator = operator;
            return this;
        }

        public Builder moduleId(String moduleId) {
            this.moduleId = moduleId;
            return this;
        }

        public Builder locale(Locale locale) {
            this.locale = locale;
            return this;
        }

        public Builder loginInfo(LoginInfo loginInfo) {
            this.loginInfo = loginInfo;
            return this;
        }

        public Builder requestIp(String requestIp) {
            this.requestIp = requestIp;
            return this;
        }

        public Builder system(boolean system) {
            this.system = system;
            return this;
        }

        public WorkflowExecutionContext build() {
            // correlationId 未显式传入时自动生成请求级 UUID：
            // Controller 路径（一次请求一个 context）与 system 定时任务/内部调用路径都覆盖；
            // DDE 路径由 fromDataOptContext 显式传入 logId，不触发自动生成。
            if (StringUtils.isBlank(correlationId)) {
                correlationId = UUID.randomUUID().toString().replace("-", "");
            }
            return new WorkflowExecutionContext(this);
        }
    }
}
