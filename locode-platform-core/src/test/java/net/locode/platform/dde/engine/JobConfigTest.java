package net.locode.platform.dde.engine;

import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Test;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.TimeZone;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class JobConfigTest {

    private static final TimeZone SHANGHAI = TimeZone.getTimeZone("Asia/Shanghai");
    private static final Date NOW = date("2026-08-06 15:30:00");

    @Test
    void resolvesTodayAndRelativeDatesInConfiguredTimezone() {
        JobConfig config = config("T-1");
        assertEquals("2026-08-05", format(config.resolveBusinessDate(NOW, SHANGHAI)));

        config.setBusinessDateExpr("T");
        assertEquals("2026-08-06", format(config.resolveBusinessDate(NOW, SHANGHAI)));
    }

    @Test
    void resolvesExplicitDateAndRejectsUnsupportedExpression() {
        JobConfig config = config("2026-01-02");
        assertEquals("2026-01-02", format(config.resolveBusinessDate(NOW, SHANGHAI)));

        config.setBusinessDateExpr("T+1");
        assertThrows(IllegalArgumentException.class,
            () -> config.resolveBusinessDate(NOW, SHANGHAI));
    }

    @Test
    void emptyExpressionDefaultsToToday() {
        JobConfig config = JobConfig.empty();
        assertEquals("2026-08-06", format(config.resolveBusinessDate(NOW, SHANGHAI)));
    }

    private static JobConfig config(String expression) {
        JSONObject extProps = new JSONObject();
        JSONObject job = new JSONObject();
        job.put("businessDateExpr", expression);
        extProps.put("job", job);
        return JobConfig.fromExtProps(extProps);
    }

    private static Date date(String value) {
        try {
            SimpleDateFormat formatter = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss");
            formatter.setTimeZone(SHANGHAI);
            return formatter.parse(value);
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    private static String format(Date value) {
        SimpleDateFormat formatter = new SimpleDateFormat("yyyy-MM-dd");
        formatter.setTimeZone(SHANGHAI);
        return formatter.format(value);
    }
}
