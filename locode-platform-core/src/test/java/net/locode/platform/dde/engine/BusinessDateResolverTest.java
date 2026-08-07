package net.locode.platform.dde.engine;

import org.junit.jupiter.api.Test;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.TimeZone;

import static org.junit.jupiter.api.Assertions.assertEquals;

class BusinessDateResolverTest {

    private static final TimeZone SHANGHAI = TimeZone.getTimeZone("Asia/Shanghai");

    @Test
    void sharedTimeZoneOverridesCallerFallback() {
        BusinessDateResolver resolver = new BusinessDateResolver();
        resolver.setConfiguredTimeZone("Asia/Shanghai");
        Date now = date("2026-08-06 16:30:00", "UTC");

        assertEquals("2026-08-07", format(resolver.resolve(JobConfig.empty(), now, TimeZone.getTimeZone("UTC")), SHANGHAI));
    }

    @Test
    void fallbackTimeZoneRemainsCompatibleWhenSharedSettingAbsent() {
        BusinessDateResolver resolver = new BusinessDateResolver();
        Date now = date("2026-08-06 16:30:00", "UTC");

        assertEquals("2026-08-07", format(resolver.resolve(JobConfig.empty(), now, SHANGHAI), SHANGHAI));
        assertEquals("2026-08-06", format(resolver.resolve(JobConfig.empty(), now, TimeZone.getTimeZone("UTC")), SHANGHAI));
    }

    private static Date date(String value, String zone) {
        try {
            SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss");
            format.setTimeZone(TimeZone.getTimeZone(zone));
            return format.parse(value);
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    private static String format(Date value, TimeZone zone) {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd");
        format.setTimeZone(zone);
        return format.format(value);
    }
}
