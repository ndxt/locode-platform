package net.locode.platform.framework.dictionary;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ListAppendMap;
import net.locode.platform.framework.cache.RefreshableCache;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.CachedDataSupplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.*;

/**
 * 系统数据缓存
 * 为了减少缓存大小，缓存只用于数据字典映射 和 权限引擎
 * 框架所有数据缓存的地方 缓存时间默认为 15 分钟（900 秒）
 *
 * <p>底层已由 centit {@code CachedMap} 替换为 {@link RefreshableCache}（Caffeine），
 * 获得 single-flight 防击穿、maximumSize 防泄漏、recordStats 可观测。
 * 对外方法名（{@code evictCache}/{@code setAllCacheFreshPeriod}）保持不变，调用方零改动。
 *
 * @author codefan@sina.com
 * 2025-9-23
 */
public final class CodeRepositoryCache {

    private CodeRepositoryCache() {
        throw new IllegalAccessError("Utility class");
    }

    private static final Logger logger = LoggerFactory.getLogger(CodeRepositoryCache.class);

    /** 默认刷新周期（秒），对应原 ICachedObject.DEFAULT_REFRESH_PERIOD */
    public static final long DEFAULT_FRESH_PERIOD = 900L;

    public static volatile CachedDataSupplier cachedDataSupplier;

    public static void setCachedDataSupplier(CachedDataSupplier cachedDataSupplier) {
        CodeRepositoryCache.cachedDataSupplier = cachedDataSupplier;
    }

    public static class UserUnitCache  {
        private Map<String, List<UserUnit>> userUnits;
        private Map<String, List<UserUnit>>  unitUsers;
        private List<UserUnit> allUserUnits;

        public UserUnitCache(List<UserUnit> allUserUnits) {
            this.userUnits =  null;
            this.unitUsers = null;
            setUserUnits(allUserUnits);
        }
        public void setUserUnits(List<UserUnit> allUserUnits) {
            this.allUserUnits = allUserUnits;
            if(userUnits == null){
                this.userUnits = new HashMap<>();
            }else{
                this.userUnits.clear();
            }
            if(unitUsers == null){
                this.unitUsers = new HashMap<>();
            }else{
                this.unitUsers.clear();
            }
            if(allUserUnits == null) return;
            for(UserUnit userUnit : allUserUnits){

                if(userUnits.containsKey(userUnit.getUserCode())){
                    userUnits.get(userUnit.getUserCode()).add(userUnit);
                }else{
                    List<UserUnit> newUserUnits = new ArrayList<>();
                    newUserUnits.add(userUnit);
                    this.userUnits.put(userUnit.getUserCode(), newUserUnits);
                }
                if(unitUsers.containsKey(userUnit.getUnitCode())){
                    unitUsers.get(userUnit.getUnitCode()).add(userUnit);
                }else{
                    List<UserUnit> newUnitUsers = new ArrayList<>();
                    newUnitUsers.add(userUnit);
                    this.unitUsers.put(userUnit.getUnitCode(), newUnitUsers);
                }
            }
        }
        public List<UserUnit> getUserUnits(String userCode){
            List<UserUnit> result = userUnits.get(userCode);
            return result != null ? result : Collections.emptyList();
        }
        public List<UserUnit> getUnitUsers(String unitCode){
            List<UserUnit> result = unitUsers.get(unitCode);
            return result != null ? result : Collections.emptyList();
        }

        public List<UserUnit> getAllUserUnits(){
            return allUserUnits;
        }
    }
    /**
     * 设置所有的缓存刷新时间 单位秒
     * @param periodSeconds 缓存刷新时间 单位秒
     */
    public static void setAllCacheFreshPeriod(long periodSeconds){
        CodeRepositoryCache.userInfoRepo.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.unitInfoRepo.setFreshPeriod(periodSeconds);
        CodeRepositoryCache.userUnitsMap.setFreshPeriod(periodSeconds);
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
        CodeRepositoryCache.userUnitsMap.evictCache();
        CodeRepositoryCache.dictionaryRepo.evictCache();
    }

    /**
     * 缓存用户信息, 按照租户隔离
     */
    public static RefreshableCache<String, ListAppendMap<UserInfo>> userInfoRepo =
        RefreshableCache.ttl(
            (topUnit) -> new ListAppendMap<>(
                CodeRepositoryCache.cachedDataSupplier.listAllUsersByTenant(topUnit), UserInfo::getUserCode),
            DEFAULT_FRESH_PERIOD, null);
    /**
     * 缓存机构信息, 按照租户隔离
     */
    public static RefreshableCache<String, ListAppendMap<UnitInfo>> unitInfoRepo =
        RefreshableCache.ttl((topUnit)->{
            List<UnitInfo> allUnits = CodeRepositoryCache.cachedDataSupplier.listAllUnitsByTenant(topUnit);
            CollectionsOpt.sortAsTree(allUnits,
                ( p,  c) -> Strings.CS.equals(p.getUnitCode(),c.getParentUnit()));
            return new ListAppendMap<>(allUnits, UnitInfo::getUnitCode);
         }, DEFAULT_FRESH_PERIOD, null);



    /**
     * 用户机构缓存
     */
    public static RefreshableCache<String, UserUnitCache> userUnitsMap =
            RefreshableCache.ttl((topUnit)-> new UserUnitCache(CodeRepositoryCache.cachedDataSupplier.listUserUnitsByTenant(topUnit)),
                    DEFAULT_FRESH_PERIOD, null);

    /**
     * 权限相关缓存（嵌套：外层按租户、内层按角色码）
     */
    public static RefreshableCache<String, RefreshableCache<String, List<UserRole>>> roleUsersRepo =
        RefreshableCache.ttl((topUnit)->
                RefreshableCache.ttl(
                    (sRoleCode) -> CodeRepositoryCache.cachedDataSupplier.listRoleUsersByTenant(topUnit, sRoleCode),
                    DEFAULT_FRESH_PERIOD, null),
                30L * 24 * 3600L, null);

    /**
     * 数据字典相关缓存
     */
    public static RefreshableCache<String, ListAppendMap<DataDictionary>> dictionaryRepo =
        RefreshableCache.ttl((sCatalog)-> new ListAppendMap<>(
                CodeRepositoryCache.cachedDataSupplier.listDataDictionaries(sCatalog), DataDictionary::getDataCode),
            DEFAULT_FRESH_PERIOD, null);

}
