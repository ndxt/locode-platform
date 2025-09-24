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
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.List;

/**
 * 系统数据缓存
 * 为了减少缓存大小，缓存只用于数据字典映射 和 权限引擎
 * 框架所有数据缓存的地方  缓存时间默认为半小时
 * @author codefan@sina.com
 * 2025-9-23
 */
public abstract class CodeRepositoryCache {

    /**
     * 短期缓存，就把失效时间设定为 5 秒
     */
    public final static long CACHE_KEEP_FRESH = 5L;

    private CodeRepositoryCache()
    {
        throw new IllegalAccessError("Utility class");
    }

    private static final Logger logger = LoggerFactory.getLogger(CodeRepositoryCache.class);

    public interface EvictCacheExtOpt{
        void evictCache(String cacheName, String mapKey);
        void evictCache(String cacheName);
        void evictAllCache();
    }

    private static EvictCacheExtOpt evictCacheExtOpt = null;
    public static void setEvictCacheExtOpt(EvictCacheExtOpt evictCacheExtOpt) {
        CodeRepositoryCache.evictCacheExtOpt = evictCacheExtOpt;
    }

    /**
     * 设置所有的缓存刷新时间 单位秒
     * @param periodSeconds 缓存刷新时间 单位秒
     */
    public static void setAllCacheFreshPeriod(long periodSeconds){
        CodeRepositoryCache.userInfoRepo.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.unitInfoRepo.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.userUnitsMap.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.unitUsersMap.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.dictionaryRepo.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.roleUsersRepo.setFreshPeriod(periodSeconds);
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
                CodeRepositoryCache.userUnitRepo.evictCache();
                if(StringUtils.isNotBlank(mapKey)){
                    CodeRepositoryCache.userUnitsMap.evictIdentifiedCache(mapKey);
                }else{
                    CodeRepositoryCache.userUnitsMap.evictCache();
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
        if(CodeRepositoryCache.evictCacheExtOpt != null){
            CodeRepositoryCache.evictCacheExtOpt.evictCache(cacheName, mapKey);
        }
    }

    public static void evictCache(String cacheName){
        CodeRepositoryCache.innerEvictCache(cacheName, null);

        if(CodeRepositoryCache.evictCacheExtOpt != null){
            CodeRepositoryCache.evictCacheExtOpt.evictCache(cacheName);
        }
    }

    public static void refreshAsyncCache(){
        //CodeRepositoryCache.userInfoRepo.asyncRefreshData();
        //CodeRepositoryCache.unitInfoRepo.asyncRefreshData();
        //CodeRepositoryCache.userUnitRepo.asyncRefreshData();
    }

    public static void evictAllCache(){
        CodeRepositoryCache.userInfoRepo.evictCache();
        CodeRepositoryCache.unitInfoRepo.evictCache();
        //CodeRepositoryCache.catalogRepo.evictCache();
        CodeRepositoryCache.userUnitRepo.evictCache();
        CodeRepositoryCache.dictionaryRepo.evictCache();
        if(CodeRepositoryCache.evictCacheExtOpt != null){
            CodeRepositoryCache.evictCacheExtOpt.evictAllCache();
        }
    }

    /**
     * 缓存用户信息, 按照租户隔离
     */
    public static CachedMap<String, ListAppendMap<UserInfo>> userInfoRepo =
        new CachedMap<>( (topUnit) -> null,
            ICachedObject.DEFAULT_REFRESH_PERIOD);

    /**
     * 缓存机构信息, 按照租户隔离
     */
    public static CachedMap<String, ListAppendMap<UnitInfo>> unitInfoRepo =
        new CachedMap<>((topUnit)->{
            List<UnitInfo> allunits = new ArrayList<>();
            CollectionsOpt.sortAsTree(allunits,
                ( p,  c) -> StringUtils.equals(p.getUnitCode(),c.getParentUnit()) );

            return new ListAppendMap<>((List<UnitInfo>) allunits, (ui)-> ui.getUnitCode());
         }, ICachedObject.DEFAULT_REFRESH_PERIOD);

    /**
     * 用户机构缓存
     */
    public static CachedMap<String, List<UserUnit>> userUnitRepo =
        new CachedMap<>((topUnit) -> null,
            ICachedObject.DEFAULT_REFRESH_PERIOD);

     /**
     * 用户机构缓存
     */
    public static CachedMap<String, CachedMap<String, List<UserUnit>>> userUnitsMap =
         new CachedMap<>((topUnit)->
             new CachedMap<>((userCode)-> null,
                ICachedObject.DEFAULT_REFRESH_PERIOD, 300),
             ICachedObject.NOT_REFRESH_PERIOD);
    /**
     * 机构用户缓存
     */
    public static CachedMap<String, List<UserUnit>> unitUsersMap=
        new CachedMap<>(
            (unitCode)->null,
            ICachedObject.DEFAULT_REFRESH_PERIOD, 100);


    public static CachedMap<String, ListAppendMap<DataDictionary>> dictionaryRepo =
        new CachedMap<>((sCatalog)->null,
            ICachedObject.DEFAULT_REFRESH_PERIOD);

    /**
     * 权限相关缓存
     */


    public static CachedMap<String, CachedMap<String, List<UserRole>>> roleUsersRepo =
        new CachedMap<>((topUnit)->
            new CachedMap<>((sRoleCode)-> null,
                ICachedObject.DEFAULT_REFRESH_PERIOD),
            ICachedObject.NOT_REFRESH_PERIOD);

 
}

