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
    private static final ScheduledThreadPoolExecutor executor = new ScheduledThreadPoolExecutor(7);

    private static final Set<String> includeOpts = ConcurrentHashMap.newKeySet();
    private static final Set<String> excludeOpts = ConcurrentHashMap.newKeySet();

    private static final int BATCH_SIZE = 100;
    /**
     * 异步写入日志
     */
    static {
        executor.setMaximumPoolSize(50);
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.CallerRunsPolicy());
        // 定时写入日志
        executor.scheduleWithFixedDelay(() ->
        {
            if (logWriter == null)
                return;
            // 每一百条日志批量写入一次，循环直到队列为空
            try {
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
            } catch (Exception e) {
                logger.error("日志写入定时器错误：{}", e.getMessage());
            }
        }, 29, 11, TimeUnit.SECONDS);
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
                waitingForWriteLogs.add(optLog);
            } catch (Exception e) {
                logger.error(e.getMessage(), e);
                //throw new RuntimeException(e);
            }
        }
    }

}
