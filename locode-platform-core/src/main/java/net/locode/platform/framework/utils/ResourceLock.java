package net.locode.platform.framework.utils;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import lombok.AllArgsConstructor;
import lombok.Data;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

import java.util.Date;
import java.util.concurrent.ConcurrentHashMap;

public final class ResourceLock {

    private ResourceLock() {
        throw new IllegalAccessError("Utility class");
    }

    public static final int MAX_ACTIVE_TIME_MILLIS = 120 * 1000;
    @Data
    @AllArgsConstructor
    static class LockUser{
        String userCode;
        Date lockedTime;
    }
    private static final ConcurrentHashMap<String, LockUser> resourceLockMap = new ConcurrentHashMap<>(1000);

    public static void lockResource(String topUnit, String resourceId, String lockUser){
        if(StringUtils.isBlank(resourceId)||StringUtils.isBlank(lockUser)){
            return;
        }

        Date currentTime = DatetimeOpt.currentUtilDate();
        LockUser newLock = new LockUser(lockUser, currentTime);

        // 使用 compute 保证原子性操作
        LockUser existingLock = resourceLockMap.compute(resourceId, (key, lockInfo) -> {
            if (lockInfo == null) {
                // 没有锁，直接获取
                return newLock;
            }
            if (Strings.CS.equals(lockUser, lockInfo.getUserCode())) {
                // 同一用户，更新时间
                lockInfo.setLockedTime(currentTime);
                return lockInfo;
            }
            // 检查是否超时
            if (currentTime.getTime() - lockInfo.getLockedTime().getTime() > MAX_ACTIVE_TIME_MILLIS) {
                // 已超时，替换锁
                return newLock;
            }
            // 锁被其他用户持有且未超时
            return lockInfo;
        });

        // 如果锁被其他用户持有，抛出异常
        if (existingLock != newLock && !Strings.CS.equals(lockUser, existingLock.getUserCode())) {
            String userName = CodeRepositoryUtil.getUserName(topUnit, existingLock.getUserCode());
            if(StringUtils.isBlank(userName)){
                userName = existingLock.getUserCode();
            }
            throw new ObjectException(
                CollectionsOpt.createHashMap("lockUser", lockUser,
                    "lockUserName", CodeRepositoryUtil.getUserName(topUnit, lockUser),
                    "resourceId", resourceId,
                    "resourceOwner", existingLock.getUserCode(),
                    "resourceOwnerName", userName
                ), ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.resource_locked_by_user", resourceId, userName));
        }
    }

    public static boolean releaseLock(String resourceId, String lockUser){
        if(StringUtils.isBlank(resourceId)||StringUtils.isBlank(lockUser)){
            return true;
        }
        LockUser lockInfo = resourceLockMap.get(resourceId);
        if(lockInfo==null)
            return true;

        if(Strings.CS.equals(lockUser, lockInfo.getUserCode())){
            resourceLockMap.remove(resourceId);
            return true;
        }

        return false;
    }

    public static void releaseAll(String lockUser){
        if(StringUtils.isBlank(lockUser)){
            return;
        }
        resourceLockMap.entrySet().removeIf(ent ->
            lockUser.equals(ent.getValue().getUserCode()));
    }

}
