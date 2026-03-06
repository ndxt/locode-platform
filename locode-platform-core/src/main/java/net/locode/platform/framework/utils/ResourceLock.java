package net.locode.platform.framework.utils;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import lombok.AllArgsConstructor;
import lombok.Data;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import org.apache.commons.lang3.StringUtils;

import java.util.Date;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public abstract class ResourceLock {
    public static final int MAX_ACTIVE_TIME_MILLIS = 120 * 1000;
    @Data
    @AllArgsConstructor
    static class LockUser{
        String userCode;
        Date lockedTime;
    }
    static ConcurrentHashMap<String, LockUser> resourceLockMap = new ConcurrentHashMap<>(1000);

    public static void lockResource(String topUnit, String resourceId, String lockUser){
        if(StringUtils.isBlank(resourceId)||StringUtils.isBlank(lockUser)){
            return;
        }

        Date currentTime = DatetimeOpt.currentUtilDate();
        LockUser newLock = new LockUser(lockUser, currentTime);
        LockUser lockInfo = resourceLockMap.putIfAbsent(resourceId, newLock);
        if(lockInfo==null){
            // 成功获取锁
            return;
        }
        if(StringUtils.equals(lockUser, lockInfo.getUserCode())){
            lockInfo.setLockedTime(currentTime);
            return;
        }
        //已超时 失效
        if( currentTime.getTime() - lockInfo.getLockedTime().getTime() > MAX_ACTIVE_TIME_MILLIS){
            resourceLockMap.put(resourceId, newLock);
            return;
        }
        String userName = CodeRepositoryUtil.getUserName(topUnit, lockInfo.getUserCode());
        if(StringUtils.isBlank(userName)){
            userName = lockInfo.getUserCode();
        }
        throw new ObjectException(
            CollectionsOpt.createHashMap("lockUser", lockUser,
                "lockUserName", CodeRepositoryUtil.getUserName(topUnit, lockUser),
                "resourceId", resourceId,
                "resourceOwner", lockInfo.getUserCode(),
                "resourceOwnerName", userName
            ), ObjectException.DATA_VALIDATE_ERROR,
            "资源："+resourceId+" 已被用户："+ userName +" 锁定。");
    }

    public static boolean releaseLock(String resourceId, String lockUser){
        if(StringUtils.isBlank(resourceId)||StringUtils.isBlank(lockUser)){
            return true;
        }
        LockUser lockInfo = resourceLockMap.get(resourceId);
        if(lockInfo==null)
            return true;

        if(StringUtils.equals(lockUser, lockInfo.getUserCode())){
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
