package net.locode.platform.resource.transaction;

import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.*;

/**
 * RDB-06：资源（池或连接）物理关闭失败时必须可观测。逻辑引用与注册表仍按已关闭清理
 * （best-effort），但失败计入 closeFailures 指标、池条目进入 CLOSE_FAILED 状态，
 * 不再被静默吞掉。
 */
class PoolCloseFailureTest {

    @Test
    void poolCloseFailureTransitionsToCloseFailedAndCounts() {
        TransactionScopeMetrics.Snapshot before = TransactionScopeMetrics.snapshot();
        AtomicBoolean closedCallback = new AtomicBoolean();
        AtomicBoolean closeActionInvoked = new AtomicBoolean();
        PoolEntry<Object> entry = new PoolEntry<>("close-fail", 7L, new Object(),
            resource -> {
                closeActionInvoked.set(true);
                throw new RuntimeException("injected pool close failure");
            },
            () -> closedCallback.set(true));

        entry.forceClose();

        assertEquals(PoolEntry.State.CLOSE_FAILED, entry.getState(),
            "关闭动作抛异常时池条目应进入 CLOSE_FAILED 状态");
        assertTrue(closeActionInvoked.get(), "关闭动作必须被调用");
        assertTrue(closedCallback.get(), "关闭回调仍须执行以清理注册表（best-effort）");
        TransactionScopeMetrics.Snapshot after = TransactionScopeMetrics.snapshot();
        assertTrue(after.forcedCloses() > before.forcedCloses(), "强制关闭指标应递增");
        assertTrue(after.closeFailures() > before.closeFailures(), "关闭失败指标应递增");
    }

    @Test
    void closeFailedIsTerminalAndSkipsRepeatClose() {
        AtomicBoolean closeActionInvoked = new AtomicBoolean();
        PoolEntry<Object> entry = new PoolEntry<>("close-fail-repeat", 1L, new Object(),
            resource -> {
                closeActionInvoked.set(true);
                throw new RuntimeException("injected pool close failure");
            },
            null);

        entry.forceClose();
        assertTrue(closeActionInvoked.get());
        closeActionInvoked.set(false);

        entry.forceClose();
        assertFalse(closeActionInvoked.get(), "CLOSE_FAILED 已是终态，不应重复执行关闭动作");
        assertEquals(PoolEntry.State.CLOSE_FAILED, entry.getState());
    }

    @Test
    void connectionCloseFailureDuringReleaseIsCountedAndMapStillCleared() throws Exception {
        TransactionScopeMetrics.Snapshot before = TransactionScopeMetrics.snapshot();
        SourceConnectThreadWrapper wrapper = new SourceConnectThreadWrapper();
        resourceMap(wrapper).put("D:close-fail", failingCloseConnection());

        wrapper.releaseAllConnect();

        assertTrue(resourceMap(wrapper).isEmpty(), "逻辑引用仍须清理，连接 close 失败不能阻塞释放");
        TransactionScopeMetrics.Snapshot after = TransactionScopeMetrics.snapshot();
        assertTrue(after.closeFailures() > before.closeFailures(),
            "连接关闭失败应计入 closeFailures 指标");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> resourceMap(SourceConnectThreadWrapper wrapper) throws Exception {
        Field field = SourceConnectThreadWrapper.class.getDeclaredField("connectPools");
        field.setAccessible(true);
        return (Map<String, Object>) field.get(wrapper);
    }

    private static Connection failingCloseConnection() {
        return (Connection) Proxy.newProxyInstance(
            PoolCloseFailureTest.class.getClassLoader(),
            new Class[]{Connection.class},
            (proxy, method, args) -> {
                if ("close".equals(method.getName()) && method.getParameterCount() == 0) {
                    throw new SQLException("injected connection close failure");
                }
                if ("isClosed".equals(method.getName())) {
                    return false;
                }
                if ("toString".equals(method.getName())) {
                    return "close-fail-connection";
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
