package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BizOptFlowExecutor;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.CallApiLogManager;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.certification.SecurityMetadata;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.util.HashMap;
import java.util.Locale;

class RunOptApiCacheTest {
    private AnnotationConfigApplicationContext context(BizOptFlowExecutor engine, StringRedisTemplate cache) {
        var context = new AnnotationConfigApplicationContext();
        var beans = context.getBeanFactory();
        beans.registerSingleton("messageSource", Mockito.mock(MessageSource.class));
        beans.registerSingleton("bizOptFlow", engine);
        beans.registerSingleton("optApiInfoDao", Mockito.mock(OptApiInfoDao.class));
        beans.registerSingleton("callApiLogManager", Mockito.mock(CallApiLogManager.class));
        beans.registerSingleton("jobRunManager", Mockito.mock(JobRunManager.class));
        if (cache != null) beans.registerSingleton("cacheRedisTemplate", cache);
        context.register(RunOptApiImpl.class);
        context.refresh();
        return context;
    }

    private OptApiInfo api() {
        var api = new OptApiInfo();
        api.setOptApiId("cache-test");
        api.setTaskType(ConstantValue.TASK_TYPE_GET);
        api.setBufferFreshPeriodType(ConstantValue.ONE);
        api.setBufferFreshPeriod(1);
        api.setDataOptDescJson(JSONObject.of("test", true));
        return api;
    }

    private DataOptContext request(OptApiInfo api) {
        var request = new DataOptContext(Locale.CHINA);
        request.setOptApiInfo(api);
        var params = new HashMap<String, Object>();
        params.put(ConstantValue.REQUEST_HEADERS_TAG, "original-headers");
        request.setStackData(ConstantValue.REQUEST_PARAMS_TAG, params);
        return request;
    }

    @Test
    void noRedisBeanExecutesEveryCallWithoutEnteringCachePath() throws Exception {
        var engine = Mockito.mock(BizOptFlowExecutor.class);
        var api = api();
        var request = request(api);
        var result = new DataOptResult();
        result.setResultObject(JSONObject.of("value", "executed"));
        Mockito.when(engine.run(api, request)).thenReturn(result);
        try (var context = context(engine, null)) {
            var runner = context.getBean(RunOptApiImpl.class);
            Assertions.assertSame(result, runner.callOptApi(api, request));
            Assertions.assertSame(result, runner.callOptApi(api, request));
            Mockito.verify(engine, Mockito.times(2)).run(api, request);
            Assertions.assertEquals("original-headers", ((java.util.Map<?, ?>) request
                    .getStackData(ConstantValue.REQUEST_PARAMS_TAG)).get(ConstantValue.REQUEST_HEADERS_TAG));
        }
    }

    @Test
    void draftExecutionBypassesPublishedResultCache() throws Exception {
        var engine = Mockito.mock(BizOptFlowExecutor.class);
        var cache = Mockito.mock(StringRedisTemplate.class);
        var api = api();
        var request = request(api);
        request.setRunType(ConstantValue.RUN_TYPE_DEBUG);
        var result = new DataOptResult();
        result.setResultObject(JSONObject.of("value", "draft"));
        Mockito.when(engine.run(api, request)).thenReturn(result);
        try (var context = context(engine, cache)) {
            Assertions.assertSame(result, context.getBean(RunOptApiImpl.class).callOptApi(api, request));
            Mockito.verify(engine).run(api, request);
            Mockito.verify(cache, Mockito.never()).opsForValue();
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void enabledCacheReturnsObservedHitWithoutExecutingEngine() throws Exception {
        var engine = Mockito.mock(BizOptFlowExecutor.class);
        var cache = Mockito.mock(StringRedisTemplate.class);
        var values = (ValueOperations<String, String>) Mockito.mock(ValueOperations.class);
        Mockito.when(cache.opsForValue()).thenReturn(values);
        Mockito.when(values.get(Mockito.anyString())).thenReturn("{\"value\":\"cached\"}");
        try (var security = Mockito.mockStatic(SecurityMetadata.class); var context = context(engine, cache)) {
            security.when(() -> SecurityMetadata.apiHasDataScopeConfigured("cache-test")).thenReturn(false);
            var api = api();
            Assertions.assertEquals(JSONObject.of("value", "cached"), context.getBean(RunOptApiImpl.class)
                    .callOptApi(api, request(api)).getResultObject());
            Mockito.verify(values).get(Mockito.anyString());
            Mockito.verifyNoInteractions(engine);
        }
    }
}
