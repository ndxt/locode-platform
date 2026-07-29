package net.locode.platform.resource.transaction;

import java.util.concurrent.CompletionStage;

/**
 * 非 Spring 调用方使用的事务资源 scope。只有最外层 owner 可以提交、回滚和释放；
 * 嵌套调用只加入当前 scope，并在失败时把外层标记为 rollback-only。
 */
public final class TransactionScope implements ResourceScope, JdbcTransaction {
    private final boolean owner;
    private final long ownerThreadId;
    private boolean completed;
    private boolean closed;

    TransactionScope(boolean owner) {
        this.owner = owner;
        this.ownerThreadId = Thread.currentThread().getId();
    }

    @Override
    public boolean isOwner() {
        return owner;
    }

    @Override
    public void commit() throws Exception {
        assertOwnerThread();
        if (completed) {
            return;
        }
        if (owner) {
            AbstractSourceConnectThreadHolder.awaitAsyncTasks();
            AbstractSourceConnectThreadHolder.completeScope(true, null);
        }
        completed = true;
    }

    /**
     * 注册由当前流程显式管理的异步任务。owner 提交前会等待所有任务完成；
     * 未注册的异步任务不会自动继承当前线程的资源 scope。
     */
    @Override
    public void registerAsyncTask(CompletionStage<?> task) {
        assertOwnerThread();
        if (task == null) {
            throw new IllegalArgumentException("异步任务不能为空");
        }
        if (completed || closed) {
            throw new IllegalStateException("事务 scope 已完成，不能注册异步任务");
        }
        AbstractSourceConnectThreadHolder.registerAsyncTask(task);
    }

    @Override
    public void rollback(Throwable originalException) {
        assertOwnerThread();
        if (completed) {
            return;
        }
        try {
            AbstractSourceConnectThreadHolder.completeScope(false, originalException);
        } catch (Exception cleanupException) {
            if (originalException != null) {
                originalException.addSuppressed(cleanupException);
            }
        }
        completed = true;
    }

    @Override
    public void close() {
        assertOwnerThread();
        if (closed) {
            return;
        }
        closed = true;
        if (!completed) {
            rollback(new IllegalStateException("事务 scope 未完成，已自动回滚"));
        } else {
            AbstractSourceConnectThreadHolder.exitScope(owner);
        }
    }

    private void assertOwnerThread() {
        if (Thread.currentThread().getId() != ownerThreadId) {
            throw new IllegalStateException("DDE 事务 scope 只能在创建它的线程中完成");
        }
    }
}
