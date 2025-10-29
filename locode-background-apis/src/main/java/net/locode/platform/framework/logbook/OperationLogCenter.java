package net.locode.platform.framework.logbook;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

public abstract class OperationLogCenter {

    private static final Logger logger = LoggerFactory.getLogger(OperationLogCenter.class);
    private static OperationLogWriter logWriter = null;
    private static final ConcurrentLinkedQueue<OperationLog> waitingForWriteLogs = new ConcurrentLinkedQueue<>();
    private static final ScheduledThreadPoolExecutor executor = new ScheduledThreadPoolExecutor(7);

    private static Set<String> includeOpts = null;
    private static Set<String> excludeOpts = null;
    /**
     * 异步写入日志
     */
    static {
        executor.setMaximumPoolSize(50);
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardPolicy());
        // 5秒写入一次
        executor.scheduleWithFixedDelay(() ->
        {
            if (logWriter == null)
                return;
            int nCount = 100;
            // 每一百条日志批量写入一次
            try {
                while (nCount > 99) {
                    nCount = 0;
                    ArrayList<OperationLog> optLogs = new ArrayList<>(100);
                    do { //true){//
                        OperationLog optLog = waitingForWriteLogs.poll();
                        if (optLog == null) {
                            break;
                        }
                        optLogs.add(optLog);
                        nCount++;
                    } while (nCount < 100);
                    if (nCount > 0) {
                        logWriter.save(optLogs);
                    }
                }
            } catch (Exception e) {
                logger.error("日志写入定时器错误：" + e.getMessage());
            }
        }, 29, 11, TimeUnit.SECONDS);
        //默认执行时间间隔为5秒
    }

    private OperationLogCenter() {
    }

    public static void addOptLogWhiteList(String moduleId){
        if(includeOpts==null){
            includeOpts = new HashSet<>(16);
        }
        includeOpts.add(moduleId);
    }

    public static void addOptLogBlackList(String moduleId){
        if(excludeOpts==null){
            excludeOpts = new HashSet<>(16);
        }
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
            (includeOpts==null || includeOpts.isEmpty() || includeOpts.contains(optLog.getModuleId())) &&
            (excludeOpts==null || excludeOpts.isEmpty() || !excludeOpts.contains(optLog.getModuleId())) ){
            try {
                waitingForWriteLogs.add(optLog);
            } catch (Exception e) {
                logger.error(e.getMessage(), e);
                //throw new RuntimeException(e);
            }
        }
    }

}
