package net.locode.platform.dde.po;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.search.annotation.ESField;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.Date;

class CallApiLogObservabilityContractTest {

    @Test
    void apiLogPersistsDurationAsIntegerMillisAndOnlyStartTimeAsDate() throws Exception {
        CallApiLog log = new CallApiLog();
        log.setRunBeginTime(new Date(1791165077923L));
        log.setRunDuringTime(0);

        JSONObject json = log.toJSONObject();

        Assertions.assertEquals(1791165077923L, json.getLongValue("runBeginTime"));
        Assertions.assertEquals(0, json.getInteger("runDuringTime"));
        Assertions.assertFalse(json.containsKey("runEndTime"));
        Assertions.assertEquals(Integer.class, CallApiLog.class.getDeclaredField("runDuringTime").getType());
        Assertions.assertEquals("integer", CallApiLog.class.getDeclaredField("runDuringTime")
                .getAnnotation(ESField.class).type());
        Assertions.assertThrows(NoSuchFieldException.class, () -> CallApiLog.class.getDeclaredField("runEndTime"));
    }

    @Test
    void apiAndNodeCountersRemainSeparateInSerializedLog() {
        CallApiLog log = new CallApiLog();
        log.setSuccessPieces(1);
        log.setErrorPieces(0);
        log.setNodeCount(6L);
        log.setNodeOutcomeCount(4L);
        log.setNodeSuccessCount(3L);
        log.setNodeErrorCount(1L);
        log.setNodeWarningCount(1L);
        log.setNodeSuccessPieces(120L);
        log.setNodeErrorPieces(2L);
        log.setWarningPieces(5L);

        JSONObject json = log.toJSONObject();

        Assertions.assertEquals(1, json.getIntValue("successPieces"));
        Assertions.assertEquals(6, json.getLongValue("nodeCount"));
        Assertions.assertEquals(4, json.getLongValue("nodeOutcomeCount"));
        Assertions.assertEquals(3, json.getLongValue("nodeSuccessCount"));
        Assertions.assertEquals(120, json.getLongValue("nodeSuccessPieces"));
    }

    @Test
    void nodeDetailMetricsArePersistable() {
        CallApiLogDetail detail = new CallApiLogDetail();
        detail.setStatusClass("success");
        detail.setInputPieces(-1L);
        detail.setOutputPieces(12L);
        detail.setWarningPieces(2L);
        detail.setDurationMillis(15L);
        detail.setRetryAttempts(1);
        detail.setTruncated(Boolean.TRUE);
        detail.setAlgorithmVersion("contract-v1");

        JSONObject json = JSON.parseObject(JSON.toJSONString(detail));

        Assertions.assertEquals("success", json.getString("statusClass"));
        Assertions.assertEquals(-1, json.getLongValue("inputPieces"));
        Assertions.assertEquals(12, json.getLongValue("outputPieces"));
        Assertions.assertEquals(1, json.getIntValue("retryAttempts"));
        Assertions.assertTrue(json.getBooleanValue("truncated"));
        Assertions.assertEquals("contract-v1", json.getString("algorithmVersion"));
    }

    @Test
    void detailLogsAreBoundedDuringExecution() {
        CallApiLog log = new CallApiLog();
        for (int i = 0; i < 150; i++) {
            CallApiLogDetail detail = new CallApiLogDetail();
            detail.setOptNodeId("node-" + i);
            log.addDetailLog(detail);
        }

        Assertions.assertEquals(100, log.getDetailLogs().size());
        Assertions.assertEquals("node-0", log.getDetailLogs().get(0).getOptNodeId());
        Assertions.assertEquals("node-149", log.getDetailLogs().get(99).getOptNodeId());
    }
}
