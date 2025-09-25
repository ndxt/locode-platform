package net.locode.platform.framework.dicitionary;

import com.centit.support.common.CachedObject;
import net.locode.platform.system.po.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public abstract class CodeRepositoryUtil {

    private CodeRepositoryUtil(){
        throw new IllegalAccessError("Utility class");
    }

    private static final Logger logger = LoggerFactory.getLogger(CodeRepositoryUtil.class);

    public final static Map<String, CachedObject<Map<String, String>>> extendedCodeRepo =
        new ConcurrentHashMap<>(16);

    public static boolean hasExtendedDictionary(String dataCatalog){
        return extendedCodeRepo.containsKey(dataCatalog);
    }

    public static void registerExtendedCodeRepo(String catalog, Map<String, String> repo){
        CachedObject<Map<String, String>> cachedObject =
            new CachedObject<>(()-> repo, CachedObject.NOT_REFRESH_PERIOD * 600);//50年不更新
        cachedObject.setFreshData(repo);
        extendedCodeRepo.put(catalog, cachedObject);
    }

    public static void registerExtendedCodeRepo(String catalog, CachedObject<Map<String, String>> repo){
        extendedCodeRepo.put(catalog, repo);
    }
    
    // 添加 SystemUserUnitFilterCalcContext 类中使用到的接口声明
    public static List<UserInfo> listAllUsers(String topUnit) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static List<UnitInfo> listAllUnits(String topUnit) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static List<UnitInfo> listSubUnits(String topUnit, String unitCode) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static UnitInfo getUnitInfoByCode(String topUnit, String unitCode) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static List<UserUnit> listAllUserUnits(String topUnit) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static List<UserUnit> listUnitUsers(String unitCode) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static List<UserUnit> listUserUnits(String topUnit, String userCode) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static List<UserRole> listUserRoles(String topUnit, String userCode) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static List<UserRole> listRoleUsers(String topUnit, String roleCode) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static List<RoleInfo> listAllRole(String topUnit) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static Map<String, String> getLabelValueMap(String dataCatalog) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static UserInfo getUserInfoByCode(String topUnit, String userCode) {
        // TODO: 实现具体逻辑
        return null;
    }

}
