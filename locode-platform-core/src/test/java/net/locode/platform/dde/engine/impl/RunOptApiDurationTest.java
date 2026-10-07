package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BizOptFlowExecutor;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.CallApiLogManager;
import net.locode.platform.dde.utils.ConstantValue;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.HashMap;
import java.util.Locale;

class RunOptApiDurationTest {
    @ParameterizedTest
    @CsvSource({
            "0, 0",
            "999999, 0",
            "1234567890, 1234",
            "-1000000, 0",
            "2147483647000000, 2147483647",
            "2147483648000000, 2147483647",
            "9223372036854775807, 2147483647"
    })
    void durationConversionKeepsZeroAndClampsAtIntegerLimit(long elapsedNanos, int expectedMillis) {
        Assertions.assertEquals(expectedMillis, RunOptApiImpl.toRunDuringTime(elapsedNanos));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void bothSuccessfulAndFailedExecutionsPersistElapsedMillis(boolean fail) throws Exception {
        RunOptApiImpl runner = new RunOptApiImpl();
        BizOptFlowExecutor engine = Mockito.mock(BizOptFlowExecutor.class);
        CallApiLogManager logManager = Mockito.mock(CallApiLogManager.class);
        ReflectionTestUtils.setField(runner, "bizOptFlow", engine);
        ReflectionTestUtils.setField(runner, "callApiLogManager", logManager);
        ReflectionTestUtils.setField(runner, "optApiInfoDao", Mockito.mock(OptApiInfoDao.class));
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("duration-test");
        api.setTaskType(ConstantValue.TASK_TYPE_GET);
        api.setDataOptDescJson(JSONObject.of("test", true));
        DataOptContext request = new DataOptContext(Locale.CHINA);
        request.setOptApiInfo(api);
        request.setStackData(ConstantValue.REQUEST_PARAMS_TAG, new HashMap<>());
        Mockito.when(engine.run(api, request)).thenAnswer(invocation -> {
            Thread.sleep(15L);
            if (fail) {
                throw new IllegalStateException("duration-test-failure");
            }
            return new DataOptResult();
        });

        DataOptResult result = runner.callOptApi(api, request);
        ArgumentCaptor<CallApiLog> saved = ArgumentCaptor.forClass(CallApiLog.class);
        Mockito.verify(logManager).saveApiLog(saved.capture(), Mockito.anyInt());

        Assertions.assertEquals(fail, result.hasErrors());
        Assertions.assertNotNull(saved.getValue().getRunDuringTime());
        Assertions.assertTrue(saved.getValue().getRunDuringTime() >= 10);
        Assertions.assertEquals(fail ? 1 : 0, saved.getValue().getErrorPieces());
        Assertions.assertFalse(saved.getValue().toJSONObject().containsKey("runEndTime"));
    }
}
