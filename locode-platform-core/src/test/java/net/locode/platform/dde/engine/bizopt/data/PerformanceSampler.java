package net.locode.platform.dde.engine.bizopt.data;

import java.util.Arrays;

/**
 * 轻量性能采样器：warmup + N 次迭代计时，计算 mean/P95/P99/吞吐/内存趋势。
 *
 * <p>不依赖 JMH（项目未引入），用 {@link System#nanoTime()} + 排序取分位。
 * 内存用 {@link Runtime} + {@code System.gc()}，仅作趋势判断（JVM 内存噪声大，
 * 不作绝对门禁），用于对照 phase0 §9 "内存不随执行次数线性增长"。
 *
 * <p>用于建立 sqlWrite/sqlQuery 真实数据库 1K/10K/100K 吞吐与延迟基线。
 */
public class PerformanceSampler {

    private final int warmupIterations;
    private final int measuredIterations;
    private final long[] nanos;
    private int index;
    private long usedMemoryBefore;
    private long usedMemoryAfter;

    public PerformanceSampler(int warmupIterations, int measuredIterations) {
        this.warmupIterations = warmupIterations;
        this.measuredIterations = measuredIterations;
        this.nanos = new long[measuredIterations];
    }

    /** 执行 warmup + 计时迭代。task 每次应处理等量工作（如写入 N 行后清空）。 */
    public void run(Runnable task) {
        for (int i = 0; i < warmupIterations; i++) {
            task.run();
        }
        usedMemoryBefore = memoryAfterGc();
        for (int i = 0; i < measuredIterations; i++) {
            long start = System.nanoTime();
            task.run();
            nanos[index++] = System.nanoTime() - start;
        }
        usedMemoryAfter = memoryAfterGc();
    }

    /** 单次迭代的第 pct 百分位延迟（毫秒）。 */
    public double percentileMs(double pct) {
        long[] sorted = Arrays.copyOf(nanos, index).clone();
        Arrays.sort(sorted);
        if (sorted.length == 0) {
            return 0.0;
        }
        int idx = (int) Math.ceil(pct / 100.0 * sorted.length) - 1;
        idx = Math.max(0, Math.min(idx, sorted.length - 1));
        return sorted[idx] / 1_000_000.0;
    }

    public double meanMs() {
        if (index == 0) {
            return 0.0;
        }
        long sum = 0;
        for (int i = 0; i < index; i++) {
            sum += nanos[i];
        }
        return sum / (double) index / 1_000_000.0;
    }

    public double p95Ms() {
        return percentileMs(95);
    }

    public double p99Ms() {
        return percentileMs(99);
    }

    /** 每秒处理的 items 数（itemsPerIteration 由调用方定义，如写入行数）。 */
    public double throughputPerSecond(long itemsPerIteration) {
        if (index == 0) {
            return 0.0;
        }
        long totalNanos = 0;
        for (int i = 0; i < index; i++) {
            totalNanos += nanos[i];
        }
        double totalSeconds = totalNanos / 1_000_000_000.0;
        return totalSeconds > 0 ? index * itemsPerIteration / totalSeconds : 0;
    }

    /** 计时迭代前后（均 GC 后）的堆内存增量（KB）。 */
    public long memoryDeltaKb() {
        return (usedMemoryAfter - usedMemoryBefore) / 1024;
    }

    public String summary(long itemsPerIteration) {
        return String.format("mean=%.1fms p95=%.1fms p99=%.1fms throughput=%,.0f items/s memDelta=%dKB",
            meanMs(), p95Ms(), p99Ms(), throughputPerSecond(itemsPerIteration), memoryDeltaKb());
    }

    /** GC 后的堆已用内存（字节）。用于多次独立执行间的内存趋势对比。 */
    public static long memoryAfterGc() {
        System.gc();
        System.gc();
        try {
            Thread.sleep(30);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
        Runtime rt = Runtime.getRuntime();
        return rt.totalMemory() - rt.freeMemory();
    }
}
