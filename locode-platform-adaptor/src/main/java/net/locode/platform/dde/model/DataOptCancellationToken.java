package net.locode.platform.dde.model;

import java.io.Serial;
import java.io.Serializable;
import java.util.concurrent.atomic.AtomicBoolean;

/** 可被 API、调试会话或父模块共享的取消标记。 */
public class DataOptCancellationToken implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private volatile String reason;

    public boolean isCancelled() {
        return cancelled.get();
    }

    public boolean cancel(String cancelReason) {
        boolean changed = cancelled.compareAndSet(false, true);
        if (changed) {
            reason = cancelReason;
        }
        return changed;
    }

    public String getReason() {
        return reason;
    }
}
