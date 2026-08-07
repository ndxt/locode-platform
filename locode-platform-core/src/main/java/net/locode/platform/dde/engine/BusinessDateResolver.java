package net.locode.platform.dde.engine;

import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Calendar;
import java.util.Date;
import java.util.TimeZone;

/**
 * 作业业务日期解析器。
 *
 * <p>API 控制面和 timed-task-agent 必须使用同一时区，否则接近午夜时手动、定时、补数
 * 和上游触发可能落到不同的 businessDate。优先使用共享配置 {@code dde.job.time-zone}；
 * 未配置时由调用方提供兼容性的本地回退时区。</p>
 */
@Component
public class BusinessDateResolver {

    private String configuredTimeZone;

    @Value("${dde.job.time-zone:}")
    public void setConfiguredTimeZone(String configuredTimeZone) {
        this.configuredTimeZone = configuredTimeZone;
    }

    /** 使用共享配置或 JVM 默认时区解析业务日期。 */
    public Date resolve(JobConfig config, Date now) {
        return resolve(config, now, TimeZone.getDefault());
    }

    /** 共享配置优先，调用方回退时区用于兼容 agent.time-zone。 */
    public Date resolve(JobConfig config, Date now, TimeZone fallbackTimeZone) {
        JobConfig effective = config == null ? JobConfig.empty() : config;
        return effective.resolveBusinessDate(now, resolveTimeZone(fallbackTimeZone));
    }

    /** 将日期截断到共享业务时区的当天零点。 */
    public Date truncateToDay(Date value) {
        if (value == null) {
            return null;
        }
        return JobConfig.empty().resolveBusinessDate(value, resolveTimeZone(TimeZone.getDefault()));
    }

    public Date addDays(Date value, int days) {
        if (value == null) {
            return null;
        }
        Calendar calendar = Calendar.getInstance(resolveTimeZone(TimeZone.getDefault()));
        calendar.setTime(value);
        calendar.add(Calendar.DAY_OF_MONTH, days);
        return calendar.getTime();
    }

    public TimeZone resolveTimeZone(TimeZone fallbackTimeZone) {
        String value = StringUtils.trimToNull(configuredTimeZone);
        if (value == null) {
            return fallbackTimeZone == null ? TimeZone.getDefault() : fallbackTimeZone;
        }
        return TimeZone.getTimeZone(value);
    }
}
