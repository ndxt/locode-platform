package net.locode.platform.workflow.commons;

import com.centit.support.common.ObjectException;
import lombok.Getter;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;

import java.io.Serializable;
import java.util.Locale;

/**
 * 工作流命令和查询的可信执行上下文。
 *
 * <p>归属字段由调用入口创建，业务命令不得从请求体重新覆盖 topUnit 或 applicationId。</p>
 */
@Getter
public final class WorkflowExecutionContext implements Serializable {

    private static final long serialVersionUID = 1L;

    private final String topUnit;
    private final String applicationId;
    private final UserInfo operator;
    private final Locale locale;
    private final LoginInfo loginInfo;
    private final boolean system;

    private WorkflowExecutionContext(Builder builder) {
        this.topUnit = builder.topUnit;
        this.applicationId = builder.applicationId;
        this.operator = builder.operator;
        this.locale = builder.locale;
        this.loginInfo = builder.loginInfo;
        this.system = builder.system;
    }

    public static Builder builder() {
        return new Builder();
    }

    public static WorkflowExecutionContext fromDataOptContext(DataOptContext context) {
        if (context == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "工作流执行上下文不能为空");
        }
        return builder()
            .topUnit(context.fetchTopUnit())
            .applicationId(context.getOptApiInfo() == null ? null : context.getOptApiInfo().getApplicationId())
            .operator(context.getCurrentUser())
            .locale(context.getLocale())
            .loginInfo(context.getCurrentLoginInfo())
            .build();
    }

    public static WorkflowExecutionContext fromOptions(FlowOptParamOptions options) {
        if (options == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "工作流执行上下文不能为空");
        }
        return builder()
            .topUnit(options.getTopUnit())
            .operator(options.getSessionUser())
            .locale(options.getClientLocale())
            .loginInfo(options.getLoginInfo())
            .build();
    }

    public static WorkflowExecutionContext system(String topUnit, String applicationId) {
        return builder().topUnit(topUnit).applicationId(applicationId).system(true).build();
    }

    public String requireTopUnit() {
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "工作流执行上下文缺少租户");
        }
        return topUnit;
    }

    public static final class Builder {
        private String topUnit;
        private String applicationId;
        private UserInfo operator;
        private Locale locale;
        private LoginInfo loginInfo;
        private boolean system;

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

        public Builder locale(Locale locale) {
            this.locale = locale;
            return this;
        }

        public Builder loginInfo(LoginInfo loginInfo) {
            this.loginInfo = loginInfo;
            return this;
        }

        public Builder system(boolean system) {
            this.system = system;
            return this;
        }

        public WorkflowExecutionContext build() {
            return new WorkflowExecutionContext(this);
        }
    }
}
