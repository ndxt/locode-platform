package net.locode.platform.workflow.dto;

/**
 * 任务迁移结果（内部使用）：区分加载的候选节点数与实际更新数。
 *
 * <p>{@code movedCount} 只统计真正满足来源属主/分配类型条件并被更新成功的节点，
 * 不等于 {@code loadCount}（加载数）。Controller/DDE 仍只对外返回 {@link #movedCount}。</p>
 */
public class TaskTransferResult {

    private final int loadCount;
    private final int movedCount;

    public TaskTransferResult(int loadCount, int movedCount) {
        this.loadCount = loadCount;
        this.movedCount = movedCount;
    }

    /** @return 加载的候选节点总数（迁移前） */
    public int getLoadCount() {
        return loadCount;
    }

    /** @return 实际更新成功的节点数 */
    public int getMovedCount() {
        return movedCount;
    }
}
