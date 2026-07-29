package net.locode.platform.resource.transaction;

import java.util.Objects;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

/** 带版本和借用引用计数的资源池条目。 */
public final class PoolEntry<T> {
    private static final ScheduledExecutorService DRAIN_EXECUTOR =
        Executors.newSingleThreadScheduledExecutor(new DrainThreadFactory());

    public enum State {
        ACTIVE,
        DRAINING,
        CLOSED,
        FORCED_CLOSED
    }

    private final String serviceId;
    private final long version;
    private final T resource;
    private final Consumer<T> closeAction;
    private volatile Runnable closedCallback;
    private final AtomicInteger references = new AtomicInteger();
    private final AtomicReference<State> state = new AtomicReference<>(State.ACTIVE);
    private final AtomicBoolean resourceClosed = new AtomicBoolean();
    private volatile long drainDeadline;
    private volatile ScheduledFuture<?> drainTimeoutTask;

    public PoolEntry(String serviceId, long version, T resource,
                     Consumer<T> closeAction, Runnable closedCallback) {
        this.serviceId = Objects.requireNonNull(serviceId, "资源代码不能为空");
        this.version = version;
        this.resource = Objects.requireNonNull(resource, "池资源不能为空");
        this.closeAction = Objects.requireNonNull(closeAction, "池关闭动作不能为空");
        this.closedCallback = closedCallback;
    }

    /** 注册关闭后的移除动作；池注册表用它清理已完成 draining 的旧版本。 */
    public void setClosedCallback(Runnable closedCallback) {
        this.closedCallback = closedCallback;
        State current = state.get();
        if ((current == State.CLOSED || current == State.FORCED_CLOSED) && closedCallback != null) {
            closedCallback.run();
        }
    }

    public boolean tryAcquire() {
        if (state.get() != State.ACTIVE) {
            return false;
        }
        references.incrementAndGet();
        if (state.get() == State.ACTIVE) {
            return true;
        }
        release();
        return false;
    }

    public void release() {
        int remaining = references.decrementAndGet();
        if (remaining < 0) {
            references.incrementAndGet();
            throw new IllegalStateException("资源池引用计数不能小于零: " + serviceId + "#" + version);
        }
        if (remaining == 0 && state.get() == State.DRAINING) {
            close(false);
        }
    }

    public void beginDraining(long timeoutMs, boolean forceCloseOnTimeout,
                              Consumer<PoolEntry<T>> timeoutAction) {
        if (!state.compareAndSet(State.ACTIVE, State.DRAINING)) {
            return;
        }
        long safeTimeout = Math.max(1L, timeoutMs);
        drainDeadline = System.currentTimeMillis() + safeTimeout;
        if (references.get() == 0) {
            close(false);
            return;
        }
        drainTimeoutTask = DRAIN_EXECUTOR.schedule(() -> {
            if (state.get() != State.DRAINING || references.get() == 0) {
                return;
            }
            if (timeoutAction != null) {
                timeoutAction.accept(this);
            }
            if (forceCloseOnTimeout) {
                close(true);
            }
        }, safeTimeout, TimeUnit.MILLISECONDS);
    }

    public void forceClose() {
        close(true);
    }

    private void close(boolean forced) {
        State target = forced ? State.FORCED_CLOSED : State.CLOSED;
        State current;
        do {
            current = state.get();
            if (current == State.CLOSED || current == State.FORCED_CLOSED) {
                return;
            }
        } while (!state.compareAndSet(current, target));

        ScheduledFuture<?> timeoutTask = drainTimeoutTask;
        if (timeoutTask != null) {
            timeoutTask.cancel(false);
        }
        if (resourceClosed.compareAndSet(false, true)) {
            try {
                closeAction.accept(resource);
            } finally {
                Runnable callback = closedCallback;
                if (callback != null) {
                    callback.run();
                }
            }
        }
    }

    public String getServiceId() {
        return serviceId;
    }

    public long getVersion() {
        return version;
    }

    public T getResource() {
        return resource;
    }

    public int getReferences() {
        return references.get();
    }

    public State getState() {
        return state.get();
    }

    public long getDrainDeadline() {
        return drainDeadline;
    }

    private static final class DrainThreadFactory implements ThreadFactory {
        @Override
        public Thread newThread(Runnable runnable) {
            Thread thread = new Thread(runnable, "locode-resource-pool-drainer");
            thread.setDaemon(true);
            return thread;
        }
    }
}
