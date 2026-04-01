package net.locode.platform.framework.logbook;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.Set;
import java.util.concurrent.*;

public final class OperationLogCenter {

    private OperationLogCenter() {
        throw new IllegalAccessError("Utility class");
    }

    private static final Logger logger = LoggerFactory.getLogger(OperationLogCenter.class);
    private static volatile OperationLogWriter logWriter = null;
    private static final ConcurrentLinkedQueue<OperationLog> waitingForWriteLogs = new ConcurrentLinkedQueue<>();
    private static final ScheduledThreadPoolExecutor executor = new ScheduledThreadPoolExecutor(
        1,  // 只需要 1 个线程执行定时任务
        r -> {
            Thread t = new Thread(r, "SystemLog-Writer");
            t.setDaemon(true);  // 设置为守护线程，不阻止 JVM 退出
            return t;
        }
    );

    private static final Set<String> includeOpts = ConcurrentHashMap.newKeySet();
    private static final Set<String> excludeOpts = ConcurrentHashMap.newKeySet();

    private static final int BATCH_SIZE = 100;
    private static final int MAX_QUEUE_SIZE = 10000; // 队列最大容量,防止内存溢出

    /**
     * 静态初始化块：配置线程池并启动定时任务
     */
    static {
        // 应用关闭时的拒绝策略：由调用线程执行任务
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardPolicy());
        // 定时写入日志：初始延迟 29 秒，之后每 11 秒执行一次
        executor.scheduleWithFixedDelay(() ->
        {
            try {
                if (logWriter == null)
                    return;
                // 每一百条日志批量写入一次，循环直到队列为空
                int nCount;
                do {
                    nCount = 0;
                    ArrayList<OperationLog> optLogs = new ArrayList<>(BATCH_SIZE);
                    OperationLog optLog;
                    while (nCount < BATCH_SIZE && (optLog = waitingForWriteLogs.poll()) != null) {
                        optLogs.add(optLog);
                        nCount++;
                    }
                    if (nCount > 0) {
                        logWriter.save(optLogs);
                    }
                } while (nCount >= BATCH_SIZE); // 如果本批次满了，继续处理下一批
            } catch (Throwable t) {
                // 捕获所有异常和错误（包括 OutOfMemoryError），防止定时任务终止
                logger.error("日志写入定时器发生严重错误：{}", t.getMessage(), t);
            }
        }, 17, 3, TimeUnit.SECONDS);
    }

    public static void addOptLogWhiteList(String moduleId){
        includeOpts.add(moduleId);
    }

    public static void addOptLogBlackList(String moduleId){
        excludeOpts.add(moduleId);
    }
    /**
     * 个用户设置自己的日志写入器
     *
     * @param optLogWriter optLogWriter
     */
    public static void registerOperationLogWriter(OperationLogWriter optLogWriter) {
        logWriter = optLogWriter;
    }

    public static void log(OperationLog optLog) {
        if((optLog != null) &&
            (includeOpts.isEmpty() || includeOpts.contains(optLog.getModuleId())) &&
            (excludeOpts.isEmpty() || !excludeOpts.contains(optLog.getModuleId())) ){
            try {
                // 检查队列大小，防止内存溢出
                if (waitingForWriteLogs.size() < MAX_QUEUE_SIZE) {
                    waitingForWriteLogs.add(optLog);
                } else {
                    // 队列已满，丢弃最旧的日志
                    waitingForWriteLogs.poll();
                    waitingForWriteLogs.add(optLog);
                    logger.warn("日志队列已满，丢弃最旧的日志");
                }
            } catch (Exception e) {
                logger.error(e.getMessage(), e);
                //throw new RuntimeException(e);
            }
        }
    }


}
