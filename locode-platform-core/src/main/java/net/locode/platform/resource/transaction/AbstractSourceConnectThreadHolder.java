package net.locode.platform.resource.transaction;

import co.elastic.clients.elasticsearch.ElasticsearchClient;
import com.centit.support.network.HttpExecutorContext;
import io.lettuce.core.api.StatefulRedisConnection;
import net.locode.platform.resource.po.DataService;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutionException;

/**
 * @author zhf
 */
public abstract class AbstractSourceConnectThreadHolder {
    private static final SourceConnectThreadLocal threadLocal = new SourceConnectThreadLocal();
    private static final ThreadLocal<ScopeState> scopeState = new ThreadLocal<>();

    private AbstractSourceConnectThreadHolder() {
        super();
    }

    private static SourceConnectThreadWrapper getConnectThreadWrapper() {
        SourceConnectThreadWrapper wrapper = threadLocal.get();
        if (wrapper == null) {
            wrapper = new SourceConnectThreadWrapper();
            threadLocal.set(wrapper);
        }
        return wrapper;
    }

    /**
     * 开启非 Spring 事务 scope。已有未登记资源时直接拒绝，避免把上一次调用遗留的
     * 连接误提交到本次 DDE API。
     */
    public static TransactionScope beginScope() {
        ScopeState state = scopeState.get();
        if (state == null) {
            SourceConnectThreadWrapper existing = threadLocal.peek();
            if (existing != null && !existing.isEmpty()) {
                TransactionScopeMetrics.dirtyEntryRejected();
                throw new IllegalStateException("当前线程存在未清理的资源连接，不能开启新的 DDE 事务");
            }
            state = new ScopeState(TransactionScopeMetrics.scopeOpened());
            scopeState.set(state);
        }
        state.depth++;
        return new TransactionScope(state.depth == 1);
    }

    public static boolean isManagedScopeActive() {
        return scopeState.get() != null;
    }

    public static boolean hasActiveResources() {
        SourceConnectThreadWrapper wrapper = threadLocal.peek();
        return wrapper != null && !wrapper.isEmpty();
    }

    static void completeScope(boolean success, Throwable originalException) throws Exception {
        ScopeState state = scopeState.get();
        if (state == null) {
            return;
        }
        if (!success) {
            state.rollbackOnly = true;
        }
        if (state.depth > 1) {
            return;
        }
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        try {
            if (state.rollbackOnly) {
                rollbackWithSuppressed(wrapper, originalException);
                TransactionScopeMetrics.scopeRolledBack(state.scopeId);
            } else {
                wrapper.commitAllWork();
                TransactionScopeMetrics.scopeCommitted(state.scopeId);
            }
        } catch (Exception completionException) {
            // commit 失败时已提交的数据源无法回滚；对其余连接执行 best-effort rollback，
            // 并把回滚失败作为 suppressed exception 保留。
            try {
                wrapper.rollbackAllWork();
            } catch (Exception rollbackException) {
                completionException.addSuppressed(rollbackException);
            }
            // commit 失败时 scope 仍然结束，计数必须归入失败/回滚，不能永久显示 active。
            TransactionScopeMetrics.scopeRolledBack(state.scopeId);
            throw completionException;
        } finally {
            wrapper.releaseAllConnect();
            scopeState.remove();
            threadLocal.superRemove();
        }
    }

    static void registerAsyncTask(CompletionStage<?> task) {
        ScopeState state = scopeState.get();
        if (state == null) {
            throw new IllegalStateException("当前线程没有活动的 DDE 事务 scope");
        }
        state.asyncTasks.add(task);
    }

    static void awaitAsyncTasks() throws Exception {
        ScopeState state = scopeState.get();
        if (state == null || state.asyncTasks.isEmpty()) {
            return;
        }
        List<CompletionStage<?>> tasks = new ArrayList<>(state.asyncTasks);
        state.asyncTasks.clear();
        for (CompletionStage<?> task : tasks) {
            try {
                task.toCompletableFuture().get();
            } catch (InterruptedException interruptedException) {
                Thread.currentThread().interrupt();
                throw interruptedException;
            } catch (ExecutionException executionException) {
                Throwable cause = executionException.getCause();
                if (cause instanceof Exception exception) {
                    throw exception;
                }
                if (cause instanceof Error error) {
                    throw error;
                }
                throw new IllegalStateException("DDE 异步任务执行失败", cause);
            }
        }
    }

    static void exitScope(boolean owner) {
        ScopeState state = scopeState.get();
        if (state == null) {
            return;
        }
        state.depth--;
        if (state.depth <= 0) {
            scopeState.remove();
            if (owner) {
                threadLocal.superRemove();
            }
        }
    }

    private static void rollbackWithSuppressed(SourceConnectThreadWrapper wrapper,
                                               Throwable originalException) {
        try {
            wrapper.rollbackAllWork();
        } catch (Exception cleanupException) {
            if (originalException != null) {
                originalException.addSuppressed(cleanupException);
            }
        }
    }

    public static Connection fetchConnect(DataService description) throws SQLException {
        assertManagedScope("fetchConnect");
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        Connection connection = wrapper.fetchConnect(description, true);
        registerScopeResource(description);
        return connection;
    }

    /** 将提交结果未知的连接标记为不可复用，连接由当前 scope 结束时统一关闭。 */
    public static void markInDoubt(DataService description, SQLException cause) {
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        wrapper.markInDoubt(description, cause);
        ScopeState state = scopeState.get();
        if (state != null) {
            state.rollbackOnly = true;
        }
    }

    public static boolean hasActiveResource(DataService description) {
        SourceConnectThreadWrapper wrapper = threadLocal.peek();
        return wrapper != null && wrapper.hasActiveConnection(description);
    }

    public static StatefulRedisConnection<String, String> fetchRedisConnect(DataService description)  {
        assertManagedScope("fetchRedisConnect");
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        StatefulRedisConnection<String, String> connection = wrapper.fetchRedisClient(description);
        registerScopeResource(description);
        return connection;
    }

    public static HttpExecutorContext fetchHttpContext(DataService description) throws Exception {
        assertManagedScope("fetchHttpContext");
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        HttpExecutorContext context = wrapper.fetchHttpContext(description);
        registerScopeResource(description);
        return context;
    }

    public static ElasticsearchClient fetchESClient(DataService description) throws Exception {
        assertManagedScope("fetchESClient");
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        ElasticsearchClient client = wrapper.fetchESClient(description);
        registerScopeResource(description);
        return client;
    }

    public static void commitAndRelease() throws SQLException {
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        try {
            wrapper.commitAllWork();
        } finally {
            wrapper.releaseAllConnect();
            threadLocal.superRemove();
            scopeState.remove();
        }
    }

    public static void commitAll() throws SQLException {
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        try {
            wrapper.commitAllWork();
        } catch (SQLException e) {
            ScopeState state = scopeState.get();
            if (state != null) {
                state.rollbackOnly = true;
            }
            throw e;
        }
    }

    public static void commit(DataService description) throws SQLException {
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        Connection conn = wrapper.fetchConnect(description, false);
        if(conn!=null) {
            try {
                conn.commit();
            } catch (SQLException e) {
                markInDoubt(description, e);
                ScopeState state = scopeState.get();
                if (state != null) {
                    state.rollbackOnly = true;
                }
                throw e;
            }
        }
    }

    public static void rollbackAll() throws SQLException {
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        wrapper.rollbackAllWork();
    }

    public static void rollback(DataService description) throws SQLException {
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        Connection conn = wrapper.fetchConnect(description, false);
        if(conn!=null) {
            conn.rollback();
        }
    }

    public static void rollbackAndRelease() throws SQLException {
        SourceConnectThreadWrapper wrapper = getConnectThreadWrapper();
        try {
            wrapper.rollbackAllWork();
        } finally {
            wrapper.releaseAllConnect();
            threadLocal.superRemove();
            scopeState.remove();
        }
    }

    private static void registerScopeResource(DataService description) {
        ScopeState state = scopeState.get();
        if (state != null && description != null) {
            TransactionScopeMetrics.scopeResourceUsed(state.scopeId,
                description.getServiceType() + ":" + description.getDatabaseCode());
        }
    }

    private static void assertManagedScope(String operation) {
        if (!isManagedScopeActive()) {
            throw new IllegalStateException(operation + " 必须在活动的 DDE 事务 scope 内调用");
        }
    }

    private static final class ScopeState {
        private final long scopeId;
        private int depth;
        private boolean rollbackOnly;
        private final List<CompletionStage<?>> asyncTasks = new ArrayList<>();

        private ScopeState(long scopeId) {
            this.scopeId = scopeId;
        }
    }
}
