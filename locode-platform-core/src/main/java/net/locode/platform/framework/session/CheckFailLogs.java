package net.locode.platform.framework.session;

import com.centit.support.algorithm.DatetimeOpt;

import java.util.Date;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class CheckFailLogs {

    private static int checkTimeInterval = 3;//Minite
    //允许尝试的最大次数
    private static int maxTryTimes = -1;
    private static int lockMinutes = 5 ;

    public static void setMaxTryTimes(int maxTryTimes) {
        CheckFailLogs.maxTryTimes = maxTryTimes;
    }

    public static void setLockMinutes(int lockMinutes) {
        CheckFailLogs.checkTimeInterval = (lockMinutes+1)/2;
        CheckFailLogs.lockMinutes = lockMinutes;
    }

    private static final int MAX_CAPACITY = 10_000;

    private static final Map<String, CheckFailLog> failLogs =
            new ConcurrentHashMap<>();

    // 清除所有锁定期已过期的条目，在 Map 超出容量时触发
    private static void cleanupExpired() {
        failLogs.entrySet().removeIf(e -> e.getValue().isExpired());
    }

    public static class CheckFailLog {
        private int tryTimes;
        private Date lastCheckTime;

        public CheckFailLog(){
            tryTimes = 1;
            lastCheckTime = DatetimeOpt.currentUtilDate();
        }

        public int fetchTryTimes() {
            Date currentDate = DatetimeOpt.currentUtilDate();
            if( DatetimeOpt.addMinutes(lastCheckTime,
                    checkTimeInterval).before(currentDate)) {
                tryTimes = 0;
            }
            return tryTimes;
        }

        public void plusCheckFail(){
            Date currentDate = DatetimeOpt.currentUtilDate();
            if( DatetimeOpt.addMinutes(lastCheckTime,
                    checkTimeInterval).before(currentDate))
                tryTimes=1;
            else
                tryTimes++;
            lastCheckTime = currentDate;
        }

        public boolean isExpired() {
            return DatetimeOpt.addMinutes(lastCheckTime, lockMinutes).before(DatetimeOpt.currentUtilDate());
        }

        public boolean isLocked(){
            Date currentDate = DatetimeOpt.currentUtilDate();
            if( DatetimeOpt.addMinutes(lastCheckTime, lockMinutes).before(currentDate))
                return false;
            return tryTimes >= maxTryTimes;
        }
    }

    public static void removeCheckFail(String userCode){
        if(maxTryTimes == -1) return;
        failLogs.remove(userCode);
    }

    public static void plusCheckFail(String checkKey){
        if(maxTryTimes == -1) return;
        if (failLogs.size() > MAX_CAPACITY) {
            cleanupExpired();
        }
        failLogs.compute(checkKey, (k, v) -> {
            if (v == null) return new CheckFailLog();
            v.plusCheckFail();
            return v;
        });
    }

    public static boolean isLocked(String userCode){
        if(maxTryTimes == -1) return false;
        CheckFailLog failLog = failLogs.get(userCode);
        return failLog != null && failLog.isLocked();
    }

    public static int getHasTriedTimes(String userCode){
        if(maxTryTimes == -1) return 0;
        CheckFailLog failLog = failLogs.get(userCode);
        return failLog==null? 0 : failLog.fetchTryTimes();
    }
}
