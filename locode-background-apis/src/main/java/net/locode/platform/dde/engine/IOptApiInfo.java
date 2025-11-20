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

    Map<String, Object> getApiDefaultParams();

    String getNeedRollback();

    int getLogLevel();

    Boolean isDeleted();

    DataOptStep attainDataOptStep();
    default boolean canRunAsNormal() {
        boolean disable = isDeleted() != null && isDeleted();
        boolean valid = getOptStatus() == null || "N".equals(getOptStatus());
        return !disable && valid;
    }
}
