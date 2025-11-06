package net.locode.platform.dde.engine;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.DataOptStep;

import java.util.Map;

/**
 * @author codefan@sina.com
 */
public interface IOptApiInfo {
    /**
     * 获取applicationId
     *
     * @return applicationId
     */
    String getAppId();

    String getOptCode();

    String getTaskType();

    Boolean getIsValid();

    JSONObject getDataOptDescJson();

    Map<String, Object> getPacketParamsValue();

    String getNeedRollback();

    Integer getLogLevel();

    Boolean getIsDisable();

    DataOptStep attainDataOptStep();
    default boolean canRunAsNormal() {
        boolean disable = getIsDisable() != null && getIsDisable();
        boolean valid = getIsValid() == null || getIsValid();
        return !disable && valid;
    }
}
