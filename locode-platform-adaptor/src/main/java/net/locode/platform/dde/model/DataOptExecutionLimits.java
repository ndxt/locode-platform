package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;

/** 一次 DDE 执行的资源限制。负数表示保持旧行为的“不设该项上限”。 */
@Data
public class DataOptExecutionLimits implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;
    public static final long UNLIMITED = -1L;

    private long maxInputRows = UNLIMITED;
    private long maxOutputRows = UNLIMITED;
    private long maxBytes = UNLIMITED;
    private long maxCandidates = UNLIMITED;
    private long maxNodeExecutions = UNLIMITED;
    private long timeoutMillis = UNLIMITED;

    public static DataOptExecutionLimits defaults() {
        return new DataOptExecutionLimits();
    }

    public static DataOptExecutionLimits fromJson(JSONObject object) {
        DataOptExecutionLimits limits = defaults();
        if (object == null) {
            return limits;
        }
        limits.maxInputRows = readLimit(object, "maxInputRows", UNLIMITED);
        limits.maxOutputRows = readLimit(object, "maxOutputRows", UNLIMITED);
        limits.maxBytes = readLimit(object, "maxBytes", UNLIMITED);
        limits.maxCandidates = readLimit(object, "maxCandidates", UNLIMITED);
        limits.maxNodeExecutions = readLimit(object, "maxNodeExecutions", UNLIMITED);
        limits.timeoutMillis = readLimit(object, "timeoutMillis", UNLIMITED);
        return limits;
    }

    private static long readLimit(JSONObject object, String key, long defaultValue) {
        Object value = object.get(key);
        return value instanceof Number number ? number.longValue() : defaultValue;
    }

    public boolean exceeds(long value, long limit) {
        return limit >= 0 && value > limit;
    }
}
