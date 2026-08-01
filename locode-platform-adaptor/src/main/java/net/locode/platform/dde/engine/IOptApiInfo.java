package net.locode.platform.dde.engine;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.DataOptStep;

import java.util.Date;
import java.util.Map;

/**
 * @author codefan@sina.com
 */
public interface IOptApiInfo {

    /**
     * 获取顶级机构 租户代码
     * @return 租户代码
     */
    String getTopUnit();

    /**
     * 获取applicationId
     * @return applicationId
     */
    String getApplicationId();

    String getModuleId();

    String getOptApiId();

    String getOptName();

    String getTaskType();

    String getOptStatus();

    int getBufferFreshPeriod();

    int getBufferFreshPeriodType();

    void setLogLevel(int logLevel);

    String getTaskCron();

    void setLastRunTime(Date lastRunTime);

    Date getLastRunTime();

    void setNextRunTime(Date nextRunTime);

    JSONObject getDataOptDescJson();

    /** API 设计期扩展信息；默认实现保持旧的测试/适配器兼容。 */
    default JSONObject getExtProps() {
        return null;
    }

    /** API 设计期 schema 信息；运行时只读取其中的 DDE 声明，不回写执行事实。 */
    default JSONObject getSchemaProps() {
        return null;
    }

    Map<String, Object> getApiDefaultParams();

    Boolean getExitWhenError();

    /**
     * 事务错误策略：commitPartial（兼容旧行为）或 rollbackOnError。
     * 配置为空时由 DataOptContext 使用兼容默认值。
     */
    String getTransactionErrorPolicy();

    int getLogLevel();

    Boolean isAsyncRun();

    Boolean isDeleted();

    DataOptStep attainDataOptStep();
    default boolean canRunAsNormal() {
        return ("N".equals(getOptStatus()) || getOptStatus() == null) &&
                (isDeleted() == null || !isDeleted());
    }
}
