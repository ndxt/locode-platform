package net.locode.platform.framework.certification;

import com.centit.support.common.CachedMap;
import com.centit.support.common.ICachedObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/**
 * 权限相关的元数据
 * @author codefan@sina.com 2025-9-23
 */
public class SecurityMetadata {


    private final static CachedMap<String, List<String>> apiSecurityMetadata
            = new CachedMap<>(SecurityMetadata::fetchApiRoles, ICachedObject.DEFAULT_REFRESH_PERIOD);

    private final static ConcurrentMap<String, CachedMap<String, UserPowerInfo>> userRolesRepo
            = new ConcurrentHashMap<>();

    public static void addUserRolesMap(String userCode) {
        userRolesRepo.put(userCode, new CachedMap<>( (topUnit)-> SecurityMetadata.fetchUserRoles(userCode, topUnit),
                ICachedObject.DEFAULT_REFRESH_PERIOD));
    }

    public static List<String> getUserRolesByTopUnit(String userCode, String topUnit){
        CachedMap<String, UserPowerInfo> cachedMap = userRolesRepo.get(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.userRoles();
    }

    public static String getUserGroupRole(String userCode, String topUnit, String groupId){
        CachedMap<String, UserPowerInfo> cachedMap = userRolesRepo.get(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.userGroupRoles().get(groupId);
    }

    public static void releaseUserRoles(String userCode){
        userRolesRepo.remove(userCode);
    }

    public static UserPowerInfo fetchUserRoles(String userCode, String topUnit){
        return new UserPowerInfo(new ArrayList<>(), new HashMap<>());
    }

    public static List<String> fetchApiRoles(String apiId){
        return new ArrayList<>();
    }
}
