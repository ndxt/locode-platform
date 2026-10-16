package net.locode.platform.dde.service;

import net.locode.platform.dde.dao.CallApiLogStore;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.service.impl.CallApiLogManagerImpl;
import net.locode.platform.dde.utils.ConstantValue;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.util.concurrent.BlockingQueue;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;

class CallApiLogDropBoundaryContractTest {

    @Test
    void queueFullDropsDiagnosticLogWithoutChangingItsBoundedCapacity() throws Exception {
        CallApiLogManagerImpl manager = new CallApiLogManagerImpl(mock(CallApiLogStore.class));
        Field field = CallApiLogManagerImpl.class.getDeclaredField("waitingForWriteLogs");
        field.setAccessible(true);
        @SuppressWarnings("unchecked")
        BlockingQueue<CallApiLog> queue = (BlockingQueue<CallApiLog>) field.get(null);
        queue.clear();
        try {
            for (int i = 0; i < 1000; i++) {
                manager.saveApiLog(new CallApiLog(), ConstantValue.LOGLEVEL_TYPE_INFO);
            }
            manager.saveApiLog(new CallApiLog(), ConstantValue.LOGLEVEL_TYPE_INFO);
            assertEquals(1000, queue.size());
        } finally {
            queue.clear();
        }
    }
}
