package net.locode.platform.resource.transaction;

/**
 * 非 Spring 调用方使用的事务资源 scope。只有最外层 owner 可以提交、回滚和释放；
 * 嵌套调用只加入当前 scope，并在失败时把外层标记为 rollback-only。
 */
public final class TransactionScope implements AutoCloseable {
    private final boolean owner;
    private boolean completed;
    private boolean closed;

    TransactionScope(boolean owner) {
        this.owner = owner;
    }

    public boolean isOwner() {
        return owner;
    }

    public void commit() throws Exception {
        if (completed) {
            return;
        }
        if (owner) {
            AbstractSourceConnectThreadHolder.completeScope(true, null);
        }
        completed = true;
    }

    public void rollback(Throwable originalException) {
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
}
