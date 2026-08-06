package net.locode.platform.dde.engine;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.LinkedHashSet;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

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

    private static final Pattern RELATIVE_DATE = Pattern.compile("^T(?:-(\\d+))?$", Pattern.CASE_INSENSITIVE);
    private static final Pattern ABSOLUTE_DATE = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");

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

    /**
     * 按 agent 时区解析业务日期。阶段 0 只支持 T、T-N 和 yyyy-MM-dd，避免引入脚本表达式。
     * 空表达式按当天处理；返回值始终是指定时区当天 00:00:00 对应的 Date。
     */
    public Date resolveBusinessDate(Date now, TimeZone timeZone) {
        Date reference = now == null ? new Date() : now;
        TimeZone zone = timeZone == null ? TimeZone.getDefault() : timeZone;
        String expression = StringUtils.defaultIfBlank(businessDateExpr, "T").trim();
        Calendar calendar = Calendar.getInstance(zone);
        calendar.setTime(reference);
        calendar.set(Calendar.HOUR_OF_DAY, 0);
        calendar.set(Calendar.MINUTE, 0);
        calendar.set(Calendar.SECOND, 0);
        calendar.set(Calendar.MILLISECOND, 0);

        Matcher relative = RELATIVE_DATE.matcher(expression);
        if (relative.matches()) {
            String days = relative.group(1);
            if (days != null) {
                calendar.add(Calendar.DAY_OF_MONTH, -Integer.parseInt(days));
            }
            return calendar.getTime();
        }

        if (ABSOLUTE_DATE.matcher(expression).matches()) {
            Calendar explicit = Calendar.getInstance(zone);
            explicit.clear();
            explicit.setLenient(false);
            try {
                explicit.set(Calendar.YEAR, Integer.parseInt(expression.substring(0, 4)));
                explicit.set(Calendar.MONTH, Integer.parseInt(expression.substring(5, 7)) - 1);
                explicit.set(Calendar.DAY_OF_MONTH, Integer.parseInt(expression.substring(8, 10)));
                return explicit.getTime();
            } catch (IllegalArgumentException ex) {
                throw new IllegalArgumentException("业务日期无效: " + expression, ex);
            }
        }
        throw new IllegalArgumentException("不支持的业务日期表达式: " + expression
            + "（仅支持 T、T-N 或 yyyy-MM-dd）");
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
        config.retryCount = retryCount == null ? 0 : Math.max(0, retryCount);
        Long retryInterval = job.getLong("retryIntervalSeconds");
        config.retryIntervalSeconds = retryInterval == null || retryInterval <= 0 ? 300L : retryInterval;
        Long timeout = job.getLong("timeoutSeconds");
        config.timeoutSeconds = timeout == null ? 0L : Math.max(0L, timeout);
        config.alertTargets = toStringList(job.getJSONArray("alertTargets"));
        return config;
    }

    private static List<String> toStringList(JSONArray array) {
        if (array == null || array.isEmpty()) {
            return Collections.emptyList();
        }
        LinkedHashSet<String> unique = new LinkedHashSet<>(array.size());
        for (Object item : array) {
            if (item != null && StringUtils.isNotBlank(item.toString())) {
                unique.add(item.toString().trim());
            }
        }
        return unique.isEmpty() ? Collections.emptyList() : new ArrayList<>(unique);
    }
}
