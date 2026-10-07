package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.search.service.Impl.ESSearcher;
import com.centit.search.service.IndexerSearcherFactory;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.dde.po.CallApiLog;
import org.apache.commons.lang3.tuple.Pair;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.ResourceLock;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import java.util.stream.Stream;

@ResourceLock("java.util.TimeZone.default")
class CallApiLogDateDecodingTest {
    private static final long RUN_BEGIN_MILLIS = 1791165077923L;
    private static final int RUN_DURING_MILLIS = 1234;

    private TimeZone originalTimeZone;
    private ESSearcher searcher;
    private CallApiLogDao dao;

    @BeforeEach
    void setup() {
        originalTimeZone = TimeZone.getDefault();
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"));
        searcher = Mockito.mock(ESSearcher.class);
        ApplicationProperties properties = new ApplicationProperties();
        try (MockedStatic<IndexerSearcherFactory> factory = Mockito.mockStatic(IndexerSearcherFactory.class)) {
            factory.when(() -> IndexerSearcherFactory.obtainSearcher(properties.getElasticSearch(), CallApiLog.class))
                    .thenReturn(searcher);
            dao = new CallApiLogDao(properties);
        }
    }

    @AfterEach
    void restoreTimeZone() {
        TimeZone.setDefault(originalTimeZone);
    }

    static Stream<Arguments> dateSources() {
        return Stream.of(
                Arguments.of("2026-10-05T09:51:17.923Z"),
                Arguments.of(RUN_BEGIN_MILLIS),
                Arguments.of(Long.toString(RUN_BEGIN_MILLIS)),
                Arguments.of(new Date(RUN_BEGIN_MILLIS)),
                Arguments.of("2026-10-05T09:51:17.923+08:00"));
    }

    @ParameterizedTest
    @MethodSource("dateSources")
    void listRetainsTheStartTimeAndDurationReturnedByTheDetail(Object begin) {
        Map<String, Object> row = new HashMap<>();
        row.put("runBeginTime", begin);
        row.put("runDuringTime", RUN_DURING_MILLIS);
        Mockito.when(searcher.search(Mockito.anyMap(), Mockito.nullable(String.class), Mockito.anyInt(), Mockito.anyInt()))
                .thenReturn(Pair.of(1L, List.of(row)));
        JSONObject rawSource = new JSONObject();
        rawSource.put("runBeginTime", RUN_BEGIN_MILLIS);
        rawSource.put("runDuringTime", RUN_DURING_MILLIS);
        Mockito.when(searcher.getDocumentById("logId", "log-1")).thenReturn(rawSource);

        Map<String, Object> listed = dao.listLogsByProperties(new HashMap<>(), new PageDesc(1, 20)).get(0);
        CallApiLog detail = dao.getLog("log-1");

        Assertions.assertEquals(new Date(RUN_BEGIN_MILLIS), listed.get("runBeginTime"));
        Assertions.assertEquals(RUN_DURING_MILLIS, listed.get("runDuringTime"));
        Assertions.assertEquals(detail.getRunBeginTime(), listed.get("runBeginTime"));
        Assertions.assertEquals(detail.getRunDuringTime(), listed.get("runDuringTime"));
    }

    @Test
    void absentAndNullDatesStayAbsentAndNull() {
        Map<String, Object> missing = new HashMap<>();
        Map<String, Object> nullDates = new HashMap<>();
        nullDates.put("runBeginTime", null);
        nullDates.put("runDuringTime", null);
        Mockito.when(searcher.search(Mockito.anyMap(), Mockito.nullable(String.class), Mockito.anyInt(), Mockito.anyInt()))
                .thenReturn(Pair.of(2L, List.of(missing, nullDates)));

        dao.listLogsByProperties(new HashMap<>(), new PageDesc(1, 20));

        Assertions.assertFalse(missing.containsKey("runBeginTime"));
        Assertions.assertFalse(missing.containsKey("runDuringTime"));
        Assertions.assertNull(nullDates.get("runBeginTime"));
        Assertions.assertNull(nullDates.get("runDuringTime"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"Asia/Shanghai", "UTC"})
    void searcherLocalClockRenderingRoundTripsInTheConfiguredTimezone(String zone) {
        TimeZone.setDefault(TimeZone.getTimeZone(zone));
        Map<String, Object> row = new HashMap<>();
        row.put("runBeginTime", DatetimeOpt.convertDateToString(new Date(RUN_BEGIN_MILLIS),
                "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"));
        row.put("runDuringTime", RUN_DURING_MILLIS);
        Mockito.when(searcher.search(Mockito.anyMap(), Mockito.nullable(String.class), Mockito.anyInt(), Mockito.anyInt()))
                .thenReturn(Pair.of(1L, List.of(row)));

        dao.listLogsByProperties(new HashMap<>(), new PageDesc(1, 20));

        Assertions.assertEquals(new Date(RUN_BEGIN_MILLIS), row.get("runBeginTime"));
        Assertions.assertEquals(RUN_DURING_MILLIS, row.get("runDuringTime"));
    }

    @Test
    void queryStartTimesConvertToUtcWhileDurationBoundsRemainNumeric() {
        Map<String, Object> query = new HashMap<>();
        query.put("runBeginTime_ge", "2026-10-05 09:00:00");
        query.put("runBeginTime_le", "2026-10-05 10:00:00");
        query.put("runDuringTime_ge", 0);
        query.put("runDuringTime_le", 1234);
        query.put("applicationId", "app-1");
        Mockito.when(searcher.search(Mockito.anyMap(), Mockito.nullable(String.class), Mockito.anyInt(), Mockito.anyInt()))
                .thenReturn(Pair.of(0L, List.of()));

        dao.listLogsByProperties(query, new PageDesc(1, 20));

        Assertions.assertEquals("2026-10-05T01:00:00Z", query.get("runBeginTime_ge"));
        Assertions.assertEquals("2026-10-05T02:00:00Z", query.get("runBeginTime_le"));
        Assertions.assertEquals(0, query.get("runDuringTime_ge"));
        Assertions.assertEquals(1234, query.get("runDuringTime_le"));
        Assertions.assertEquals("app-1", query.get("applicationId"));
        Mockito.verify(searcher).search(Mockito.eq(query), Mockito.nullable(String.class), Mockito.eq(1), Mockito.eq(20));
    }
}
