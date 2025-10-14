package net.locode.platform.framework.dicitionary;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.CachedMap;
import com.centit.support.common.ICachedObject;
import com.centit.support.common.ListAppendMap;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.CachedDataSupplier;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.List;

/**
 * 系统数据缓存
 * 为了减少缓存大小，缓存只用于数据字典映射 和 权限引擎
 * 框架所有数据缓存的地方  缓存时间默认为半小时
 * @author codefan@sina.com
 * 2025-9-23
 */
public abstract class CodeRepositoryCache {

    private CodeRepositoryCache()
    {
        throw new IllegalAccessError("Utility class");
    }

    private static final Logger logger = LoggerFactory.getLogger(CodeRepositoryCache.class);

    public static CachedDataSupplier cachedDataSupplier;

    public static void setCachedDataSupplier(CachedDataSupplier cachedDataSupplier) {
        CodeRepositoryCache.cachedDataSupplier = cachedDataSupplier;
    }

    /**
     * 设置所有的缓存刷新时间 单位秒
     * @param periodSeconds 缓存刷新时间 单位秒
     */
    public static void setAllCacheFreshPeriod(long periodSeconds){
        CodeRepositoryCache.userInfoRepo.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.unitInfoRepo.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.unitUsersMap.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.dictionaryRepo.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.roleUsersRepo.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.userRolesRepo.setFreshPeriod(periodSeconds);
    }

    private static void innerEvictCache(String cacheName, String mapKey){
        switch (cacheName){
            case "UserInfo":
                if(StringUtils.isNotBlank(mapKey)){
                    CodeRepositoryCache.userInfoRepo.evictIdentifiedCache(mapKey);
                }else{
                    CodeRepositoryCache.userInfoRepo.evictCache();
                }
                break;
            case "UnitInfo":
                if(StringUtils.isNotBlank(mapKey)){
                    CodeRepositoryCache.unitInfoRepo.evictIdentifiedCache(mapKey);
                }else{
                    CodeRepositoryCache.unitInfoRepo.evictCache();
                }
                break;
            case "UnitUser":
                if(StringUtils.isNotBlank(mapKey)){
                    CodeRepositoryCache.unitUsersMap.evictIdentifiedCache(mapKey);
                }else{
                    CodeRepositoryCache.unitUsersMap.evictCache();
                }
                break;
            case "UserUnit":
                if(StringUtils.isNotBlank(mapKey)){
                    CodeRepositoryCache.userUnitsMap.evictIdentifiedCache(mapKey);
                }else{
                    CodeRepositoryCache.userUnitsMap.evictCache();
                }
                break;
            case "RoleUser":
                if(StringUtils.isNotBlank(mapKey)){
                    CodeRepositoryCache.roleUsersRepo.evictIdentifiedCache(mapKey);
                }else{
                    CodeRepositoryCache.roleUsersRepo.evictCache();
                }
                break;
            case "UserRole":
                if(StringUtils.isNotBlank(mapKey)){
                    CodeRepositoryCache.userRolesRepo.evictIdentifiedCache(mapKey);
                }else{
                    CodeRepositoryCache.userRolesRepo.evictCache();
                }
                break;

            case "DataDictionary":
                if(StringUtils.isNotBlank(mapKey)){
                    CodeRepositoryCache.dictionaryRepo.evictIdentifiedCache(mapKey);;
                }else{
                    CodeRepositoryCache.dictionaryRepo.evictCache();
                }
                break;
        }
    }

    public static void evictCache(String cacheName, String mapKey){
        CodeRepositoryCache.innerEvictCache(cacheName, mapKey);
    }

    public static void evictCache(String cacheName){
        CodeRepositoryCache.innerEvictCache(cacheName, null);
    }

    public static void evictAllCache(){
        CodeRepositoryCache.userInfoRepo.evictCache();
        CodeRepositoryCache.unitInfoRepo.evictCache();
        CodeRepositoryCache.roleUsersRepo.evictCache();
        CodeRepositoryCache.userRolesRepo.evictCache();
        CodeRepositoryCache.unitUsersMap.evictCache();
        CodeRepositoryCache.userUnitsMap.evictCache();
        CodeRepositoryCache.dictionaryRepo.evictCache();
    }

    /**
     * 缓存用户信息, 按照租户隔离
     */
    public static CachedMap<String, ListAppendMap<UserInfo>> userInfoRepo =
        new CachedMap<>( (topUnit) -> new ListAppendMap<>(
                CodeRepositoryCache.cachedDataSupplier.listAllUsersByTenant(topUnit), UserInfo::getUserCode),
            ICachedObject.DEFAULT_REFRESH_PERIOD);
    /**
     * 缓存机构信息, 按照租户隔离
     */
    public static CachedMap<String, ListAppendMap<UnitInfo>> unitInfoRepo =
        new CachedMap<>((topUnit)->{
            List<UnitInfo> allUnits = CodeRepositoryCache.cachedDataSupplier.listAllUnitsByTenant(topUnit);
            CollectionsOpt.sortAsTree(allUnits,
                ( p,  c) -> StringUtils.equals(p.getUnitCode(),c.getParentUnit()));
            return new ListAppendMap<>(allUnits, UnitInfo::getUnitCode);
         }, ICachedObject.DEFAULT_REFRESH_PERIOD);

    /**
     * 机构用户缓存
     */
    public static CachedMap<String, List<UserUnit>> unitUsersMap=
        new CachedMap<>(
            (unitCode)-> CodeRepositoryCache.cachedDataSupplier.listAllUsersByUnit(unitCode),
            ICachedObject.DEFAULT_REFRESH_PERIOD, 100);

    /**
     * 用户机构缓存
     */
    public static CachedMap<String, CachedMap<String, List<UserUnit>>> userUnitsMap =
            new CachedMap<>((topUnit)->
                    new CachedMap<>((userCode)-> CodeRepositoryCache.cachedDataSupplier.listUserUnits(topUnit, userCode),
                            ICachedObject.DEFAULT_REFRESH_PERIOD, 300),
                    ICachedObject.NOT_REFRESH_PERIOD);
    /**
     * 权限相关缓存
     */
    public static CachedMap<String, CachedMap<String, List<UserRole>>> roleUsersRepo =
            new CachedMap<>((topUnit)->
                    new CachedMap<>( (sRoleCode)-> CodeRepositoryCache.cachedDataSupplier.listRoleUsersByTenant(topUnit, sRoleCode),
                            ICachedObject.DEFAULT_REFRESH_PERIOD),
                    ICachedObject.NOT_REFRESH_PERIOD);

    public static CachedMap<String, CachedMap<String, List<UserRole>>> userRolesRepo =
            new CachedMap<>((topUnit)->
                    new CachedMap<>( (userCode)-> CodeRepositoryCache.cachedDataSupplier.listUserRolesByTenant(topUnit, userCode),
                            ICachedObject.DEFAULT_REFRESH_PERIOD),
                    ICachedObject.NOT_REFRESH_PERIOD);
    /**
     * 数据字典相关缓存
     */
    public static CachedMap<String, ListAppendMap<DataDictionary>> dictionaryRepo =
        new CachedMap<>((sCatalog)-> new ListAppendMap<>(
                CodeRepositoryCache.cachedDataSupplier.listDataDictionaries(sCatalog), DataDictionary::getDataCode),
            ICachedObject.DEFAULT_REFRESH_PERIOD);

}

