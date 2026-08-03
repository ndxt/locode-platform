package net.locode.platform.dde.engine.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class BizOptFlowRetrySafetyTest {

    @Test
    void nonIdempotentNodeDoesNotRetryEvenWhenRetryCountConfigured() throws Exception {
        BizOptFlowImpl flow = new BizOptFlowImpl();
        OptNode node = new OptNode(JSONObject.of("id", "write", "type", "write",
            "retryCount", 3));
        AtomicInteger calls = new AtomicInteger();
        BizOperation operation = (model, optNode, context) -> {
            calls.incrementAndGet();
            throw new IOException("transient");
        };

        assertThrows(IOException.class, () -> invokeRetry(flow, operation, node));
        assertEquals(1, calls.get());
    }

    @Test
    void explicitlySafeNodeCanRetryTransientFailure() throws Exception {
        BizOptFlowImpl flow = new BizOptFlowImpl();
        OptNode node = new OptNode(JSONObject.of("id", "query", "type", "query",
            "retryCount", 2, "retryInterval", 0, "retrySafe", true));
        AtomicInteger calls = new AtomicInteger();
        BizOperation operation = (model, optNode, context) -> {
            calls.incrementAndGet();
            throw new IOException("transient");
        };

        assertThrows(IOException.class, () -> invokeRetry(flow, operation, node));
        assertEquals(3, calls.get());
    }

    private static Object invokeRetry(BizOptFlowImpl flow, BizOperation operation, OptNode node)
        throws Exception {
        Method method = BizOptFlowImpl.class.getDeclaredMethod("runOptWithRetry", BizOperation.class,
            BizModel.class, OptNode.class, DataOptContext.class);
        method.setAccessible(true);
        try {
            return method.invoke(flow, operation, new BizModel(), node,
                new DataOptContext(Locale.CHINA));
        } catch (InvocationTargetException exception) {
            Throwable cause = exception.getCause();
            if (cause instanceof Exception checked) {
                throw checked;
            }
            throw exception;
        }
    }
}
