package net.locode.platform.resource.transaction;

import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class TransactionOutcomeTest {

    @Test
    void commitFailureReportsCommittedAndInDoubtResources() throws Exception {
        TransactionScopeMetrics.Snapshot before = TransactionScopeMetrics.snapshot();
        SourceConnectThreadWrapper wrapper = new SourceConnectThreadWrapper();
        resourceMap(wrapper).put("D:success", connection(false));
        resourceMap(wrapper).put("D:failed", connection(true));

        TransactionOutcomeException exception = assertThrows(TransactionOutcomeException.class,
            wrapper::commitAllWork);

        assertEquals("PARTIALLY_COMMITTED", exception.getOutcome().getStatus());
        assertTrue(exception.getOutcome().getCommittedResources().contains("D:success"));
        assertTrue(exception.getOutcome().getInDoubtResources().contains("D:failed(commit failed)"));
        TransactionScopeMetrics.Snapshot after = TransactionScopeMetrics.snapshot();
        assertEquals(before.partialCommits() + 1, after.partialCommits());
        assertEquals(before.inDoubtResources() + 1, after.inDoubtResources());
    }

    @Test
    void rollbackFailureReportsSuccessfulAndFailedResources() throws Exception {
        SourceConnectThreadWrapper wrapper = new SourceConnectThreadWrapper();
        resourceMap(wrapper).put("D:success", connection(false));
        resourceMap(wrapper).put("D:failed", connection(true));

        TransactionOutcomeException exception = assertThrows(TransactionOutcomeException.class,
            wrapper::rollbackAllWork);

        assertEquals("PARTIALLY_ROLLED_BACK", exception.getOutcome().getStatus());
        assertTrue(exception.getOutcome().getRolledBackResources().contains("D:success"));
        assertTrue(exception.getOutcome().getFailedResources().stream()
            .anyMatch(resource -> resource.startsWith("D:failed(")));
    }

    @Test
    void closedConnectionFailsCommitAndIsMarkedInDoubt() throws Exception {
        SourceConnectThreadWrapper wrapper = new SourceConnectThreadWrapper();
        resourceMap(wrapper).put("D:closed", connection(true, true));

        TransactionOutcomeException exception = assertThrows(TransactionOutcomeException.class,
            wrapper::commitAllWork);

        assertEquals("COMMIT_FAILED", exception.getOutcome().getStatus());
        assertTrue(exception.getOutcome().getFailedResources().stream()
            .anyMatch(resource -> resource.startsWith("D:closed(closed)")));
        assertTrue(exception.getOutcome().getInDoubtResources().stream()
            .anyMatch(resource -> resource.startsWith("D:closed(closed)")));
    }

    @Test
    void closedConnectionFailsRollback() throws Exception {
        SourceConnectThreadWrapper wrapper = new SourceConnectThreadWrapper();
        resourceMap(wrapper).put("D:closed", connection(true, true));

        TransactionOutcomeException exception = assertThrows(TransactionOutcomeException.class,
            wrapper::rollbackAllWork);

        assertEquals("ROLLBACK_FAILED", exception.getOutcome().getStatus());
        assertTrue(exception.getOutcome().getFailedResources().stream()
            .anyMatch(resource -> resource.startsWith("D:closed(closed)")));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> resourceMap(SourceConnectThreadWrapper wrapper) throws Exception {
        Field field = SourceConnectThreadWrapper.class.getDeclaredField("connectPools");
        field.setAccessible(true);
        return (Map<String, Object>) field.get(wrapper);
    }

    private static Connection connection(boolean fail) {
        return connection(fail, false);
    }

    private static Connection connection(boolean fail, boolean closed) {
        AtomicInteger calls = new AtomicInteger();
        return (Connection) Proxy.newProxyInstance(
            TransactionOutcomeTest.class.getClassLoader(),
            new Class[]{Connection.class},
            (proxy, method, args) -> {
                if ("isClosed".equals(method.getName())) {
                    return closed;
                }
                if ("commit".equals(method.getName()) || "rollback".equals(method.getName())) {
                    calls.incrementAndGet();
                    if (fail) {
                        throw new SQLException(method.getName() + " failed");
                    }
                    return null;
                }
                if ("toString".equals(method.getName())) {
                    return "test-connection";
                }
                Class<?> returnType = method.getReturnType();
                if (!returnType.isPrimitive()) {
                    return null;
                }
                if (returnType == boolean.class) {
                    return false;
                }
                if (returnType == int.class || returnType == short.class || returnType == byte.class) {
                    return 0;
                }
                if (returnType == long.class) {
                    return 0L;
                }
                if (returnType == float.class) {
                    return 0F;
                }
                if (returnType == double.class) {
                    return 0D;
                }
                if (returnType == char.class) {
                    return '\0';
                }
                return null;
            });
    }
}
