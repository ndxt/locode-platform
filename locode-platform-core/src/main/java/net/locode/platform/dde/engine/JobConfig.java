package net.locode.platform.dde.engine;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 作业配置：从 {@code OptApiInfo.extProps} 的 {@code job} 节点解析。
 *
 * <p>约定 extProps 形如：
 * <pre>{@code
 * { "job": {
 *     "upstreamDeps": ["apiIdA", "apiIdB"],   // 上游作业 optApiId 列表（DAG 依赖）
 *     "businessDateExpr": "T-1",               // 业务日期表达式（T=今天）
 *     "retryCount": 3,                         // 失败重试次数（0=不重试）
 *     "retryIntervalSeconds": 300,             // 重试间隔秒
 *     "timeoutSeconds": 3600,                  // 作业超时秒（<=0 不限时）
 *     "alertTargets": ["roleCode1"]            // 失败告警目标
 * } }
 * }</pre>
 *
 * <p>未配置作业属性的普通 API 返回 {@link #empty()}。</p>
 */
@Data
public class JobConfig {

    /** 上游作业 optApiId 列表（DAG 依赖）。 */
    private List<String> upstreamDeps = Collections.emptyList();

    /** 业务日期表达式，如 T-1。 */
    private String businessDateExpr;

    /** 失败重试次数（0=不重试）。 */
    private int retryCount;

    /** 重试间隔秒。 */
    private long retryIntervalSeconds = 300L;

    /** 作业超时秒（<=0 不限时）。 */
    private long timeoutSeconds;

    /** 告警目标（用户/角色 code，最终失败时通知）。 */
    private List<String> alertTargets = Collections.emptyList();

    /** 配置了任意作业属性即视为作业（区别于普通 API）。 */
    public boolean isJob() {
        return (upstreamDeps != null && !upstreamDeps.isEmpty())
            || StringUtils.isNotBlank(businessDateExpr)
            || retryCount > 0
            || timeoutSeconds > 0
            || (alertTargets != null && !alertTargets.isEmpty());
    }

    public static JobConfig empty() {
        return new JobConfig();
    }

    /** 从 extProps 解析作业配置；extProps 为空或无 job 节点返回 empty。 */
    public static JobConfig fromExtProps(JSONObject extProps) {
        JobConfig config = new JobConfig();
        if (extProps == null) {
            return config;
        }
        JSONObject job = extProps.getJSONObject("job");
        if (job == null) {
            return config;
        }
        config.upstreamDeps = toStringList(job.getJSONArray("upstreamDeps"));
        config.businessDateExpr = job.getString("businessDateExpr");
        Integer retryCount = job.getInteger("retryCount");
        config.retryCount = retryCount == null ? 0 : retryCount;
        Long retryInterval = job.getLong("retryIntervalSeconds");
        config.retryIntervalSeconds = retryInterval == null || retryInterval <= 0 ? 300L : retryInterval;
        Long timeout = job.getLong("timeoutSeconds");
        config.timeoutSeconds = timeout == null ? 0L : timeout;
        config.alertTargets = toStringList(job.getJSONArray("alertTargets"));
        return config;
    }

    private static List<String> toStringList(JSONArray array) {
        if (array == null || array.isEmpty()) {
            return Collections.emptyList();
        }
        List<String> list = new ArrayList<>(array.size());
        for (Object item : array) {
            if (item != null && StringUtils.isNotBlank(item.toString())) {
                list.add(item.toString());
            }
        }
        return list;
    }
}
