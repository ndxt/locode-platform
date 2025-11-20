package net.locode.platform.framework.certification;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.CachedMap;
import com.centit.support.common.ICachedObject;
import com.centit.support.common.LeftRightPair;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.CachedDataSupplier;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/**
 * 权限相关的元数据
 * @author codefan@sina.com 2025-9-23
 */
public class SecurityMetadata {

    public static CachedDataSupplier cachedDataSupplier;

    public static void setCachedDataSupplier(CachedDataSupplier cachedDataSupplier) {
        CodeRepositoryCache.cachedDataSupplier = cachedDataSupplier;
    }

    private final static CachedMap<String, List<String>> apiSecurityMetadata
            = new CachedMap<>( (apiId) -> CodeRepositoryCache.cachedDataSupplier.listRoleCodesByApiId(apiId),
            ICachedObject.DEFAULT_REFRESH_PERIOD);

    private final static ConcurrentMap<String, CachedMap<String, UserPowerInfo>> userRolesRepo
            = new ConcurrentHashMap<>();

    public static void addUserRolesMap(String userCode) {
        userRolesRepo.put(userCode, new CachedMap<>( (topUnit)-> SecurityMetadata.fetchUserRoles(userCode, topUnit),
                ICachedObject.DEFAULT_REFRESH_PERIOD));
    }

    public static List<String> getApiRoleList(String apiId){
        return apiSecurityMetadata.getCachedValue(apiId);
    }

    public static UserPowerInfo getUserPowerInfo(String topUnit, String userCode){
        CachedMap<String, UserPowerInfo> cachedMap = userRolesRepo.get(userCode);
        if(cachedMap==null) return null;
        return cachedMap.getCachedValue(topUnit);
    }

    public static List<String> getUserRolesByTopUnit(String topUnit, String userCode){
        CachedMap<String, UserPowerInfo> cachedMap = userRolesRepo.get(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.userRoles();
    }

    public static Set<String> getUserAppsByTopUnit(String topUnit, String userCode){
        CachedMap<String, UserPowerInfo> cachedMap = userRolesRepo.get(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.applications();
    }

    public static LeftRightPair<String, String> getUserGroupRole(String topUnit, String userCode, String groupId){
        CachedMap<String, UserPowerInfo> cachedMap = userRolesRepo.get(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.userGroupRoles().get(groupId);
    }

    public static String getUserGroupRoleCode(String topUnit, String userCode, String groupId){
        LeftRightPair<String, String> roleInfo = getUserGroupRole(topUnit, userCode, groupId);
        if(roleInfo==null) return null;
        return roleInfo.getLeft();
    }

    public static String getUserGroupRoleParameter(String topUnit, String userCode, String groupId){
        LeftRightPair<String, String> roleInfo = getUserGroupRole(topUnit, userCode, groupId);
        if(roleInfo==null) return null;
        return roleInfo.getRight();
    }

    public static void releaseUserRoles(String userCode){
        userRolesRepo.remove(userCode);
    }

    public static UserPowerInfo fetchUserRoles(String topUnit, String userCode){
        JSONArray roles = SecurityMetadata.cachedDataSupplier.listUserRolesByTenant(topUnit, userCode);
        List<WorkGroup> groups = SecurityMetadata.cachedDataSupplier.listUserGroupsByTenant(topUnit, userCode);
        Map<String, LeftRightPair<String, String>> userGroupRoles = new HashMap<>();
        if(groups != null){
            for(WorkGroup group : groups){
                userGroupRoles.put(group.getGroupId(),
                        LeftRightPair.of(group.getRoleCode(), group.getAuthParams()));
            }
        }
        List<String> userRoles = new ArrayList<>();
        Set<String> applications = new HashSet<>();
        for(Object role : roles){
            if(role instanceof JSONObject jsonRole) {
                userRoles.add(jsonRole.getString("roleCode"));
                if("S".equals(jsonRole.getString("roleType"))) {
                    applications.add(jsonRole.getString("applicationId"));
                }
            }
        }
        userRoles.sort(String::compareTo);
        return new UserPowerInfo(userRoles, applications, userGroupRoles);
    }

}
