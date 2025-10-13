package net.locode.platform.framework.certification;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.CachedMap;
import com.centit.support.common.ICachedObject;
import com.centit.support.common.LeftRightPair;
import net.locode.platform.framework.dicitionary.CodeRepositoryCache;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.CachedDataSupplier;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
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

    public static List<String> getUserRolesByTopUnit(String userCode, String topUnit){
        CachedMap<String, UserPowerInfo> cachedMap = userRolesRepo.get(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.userRoles();
    }

    public static LeftRightPair<String, String> getUserGroupRole(String userCode, String topUnit, String groupId){
        CachedMap<String, UserPowerInfo> cachedMap = userRolesRepo.get(userCode);
        if(cachedMap==null) return null;
        UserPowerInfo userPowerInfo = cachedMap.getCachedValue(topUnit);
        if(userPowerInfo==null) return null;
        return userPowerInfo.userGroupRoles().get(groupId);
    }

    public static String getUserGroupRoleCode(String userCode, String topUnit, String groupId){
        LeftRightPair<String, String> roleInfo = getUserGroupRole(userCode, topUnit, groupId);
        if(roleInfo==null) return null;
        return roleInfo.getLeft();
    }

    public static String getUserGroupRoleParameter(String userCode, String topUnit, String groupId){
        LeftRightPair<String, String> roleInfo = getUserGroupRole(userCode, topUnit, groupId);
        if(roleInfo==null) return null;
        return roleInfo.getRight();
    }

    public static void releaseUserRoles(String userCode){
        userRolesRepo.remove(userCode);
    }

    public static UserPowerInfo fetchUserRoles(String userCode, String topUnit){
        List<UserRole> roles = SecurityMetadata.cachedDataSupplier.listUserRolesByTenant(topUnit, userCode);
        List<WorkGroup> groups = SecurityMetadata.cachedDataSupplier.listUserGroupsByTenant(topUnit, userCode);
        Map<String, LeftRightPair<String, String>> userGroupRoles = new HashMap<>();
        if(groups != null){
            for(WorkGroup group : groups){
                userGroupRoles.put(group.getGroupId(),
                        LeftRightPair.of(group.getRoleCode(), group.getAuthParams()));
            }
        }
        return new UserPowerInfo(CollectionsOpt.extraListProperties(roles, UserRole::getRoleCode),
                userGroupRoles);
    }

}
