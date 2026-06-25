package net.locode.platform.framework.dictionary;

import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ListAppendMap;
import com.centit.support.compiler.Lexer;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import net.locode.platform.framework.cache.CachedSupplier;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.po.UserUnit;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

public final class CodeRepositoryUtil {

    private CodeRepositoryUtil(){
        throw new IllegalAccessError("Utility class");
    }

    public static final String USER_CODE_TAG = "userCode";
    public static final String UNIT_CODE_TAG = "unitCode";

    private static final Logger logger = LoggerFactory.getLogger(CodeRepositoryUtil.class);

    public final static Cache<String, CachedSupplier<Map<String, String>>> extendedCodeRepo =
        Caffeine.newBuilder().maximumSize(10_000).recordStats().build();

    public static boolean hasExtendedDictionary(String dataCatalog){
        return extendedCodeRepo.getIfPresent(dataCatalog) != null;
    }

    /** 注册静态字典（如 JSON 表达式字典），永不自动过期，可通过 evictExtendedCodeRepo 手动失效。 */
    public static void registerExtendedCodeRepo(String catalog, Map<String, String> repo){
        extendedCodeRepo.put(catalog, new CachedSupplier<>(() -> repo, 0L, repo));
    }

    /**
     * 注册动态字典（如 SQL 查询字典），按指定 TTL 定期刷新。
     * 替代旧的 {@code registerExtendedCodeRepo(catalog, CachedObject)} 接口。
     *
     * @param supplier 数据加载函数，每次 TTL 过期时执行（如执行 SQL 查询）
     * @param ttlSec   刷新周期（秒）
     */
    public static void registerExtendedCodeRepo(String catalog,
                                                 Supplier<Map<String, String>> supplier,
                                                 long ttlSec) {
        extendedCodeRepo.put(catalog, new CachedSupplier<>(supplier, ttlSec, Collections.emptyMap()));
    }

    /** 失效指定扩展字典缓存（扩展字典数据变更后调用） */
    public static void evictExtendedCodeRepo(String catalog){
        extendedCodeRepo.invalidate(catalog);
    }

    /** 清空全部扩展字典缓存 */
    public static void evictAllExtendedCodeRepo(){
        extendedCodeRepo.invalidateAll();
    }

    public static List<UserInfo> listAllUsers(String topUnit) {
        return CodeRepositoryCache.userInfoRepo.getCachedValue(topUnit).getListData();
    }

    public static List<UnitInfo> listAllUnits(String topUnit) {
        return CodeRepositoryCache.unitInfoRepo.getCachedValue(topUnit).getListData();
    }

    private static List<UnitInfo> fetchSubUnits(List<UnitInfo> allUnits,
                                                String parentUnitCode) {
        if(allUnits==null)
            return null;
        List<UnitInfo> units = new ArrayList<>();
        if(StringUtils.isBlank(parentUnitCode)){
            for (UnitInfo uc : allUnits) {
                if (StringUtils.isBlank(uc.getParentUnit()) &&
                        ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(uc.getUnitStatus())) {
                    units.add(uc);
                }
            }
        } else {
            for (UnitInfo uc : allUnits) {
                if (parentUnitCode.equals(uc.getParentUnit()) &&
                        ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(uc.getUnitStatus())) {
                    units.add(uc);
                }
            }
        }
        return units;
    }

    public static List<UnitInfo> listSubUnits(String topUnit, String unitCode) {
        List<UnitInfo> units = CodeRepositoryCache.unitInfoRepo
                .getCachedValue(topUnit).getListData();
        return fetchSubUnits(units, unitCode);
    }

    public static UnitInfo getUnitInfoByCode(String topUnit, String unitCode) {
        return CodeRepositoryCache.unitInfoRepo.getCachedValue(topUnit).getAppendMap().get(unitCode);
    }

    public static List<UserUnit> listAllUserUnits(String topUnit) {
        return CodeRepositoryCache.userUnitsMap.getCachedValue(topUnit).getAllUserUnits();
    }

    public static List<UserUnit> listUnitUsers(String topUnit, String unitCode) {
        return CodeRepositoryCache.userUnitsMap.getCachedValue(topUnit).getUnitUsers(unitCode);
    }

    public static List<UserUnit> listUserUnits(String topUnit, String userCode) {
        return CodeRepositoryCache.userUnitsMap.getCachedValue(topUnit).getUserUnits(userCode);
    }

    public static boolean unitABelongToUnitB(String topUnit, String unitCodeA, String unitCodeB) {
        if(StringUtils.isBlank(unitCodeA) || StringUtils.isBlank(unitCodeB)) return false;
        if(StringUtils.equals(unitCodeA, unitCodeB)) return true;
        while(true){
            UnitInfo unitInfo = getUnitInfoByCode(topUnit, unitCodeA);
            if(unitInfo==null || StringUtils.isBlank(unitInfo.getParentUnit())) return false;
            if(StringUtils.equals(unitInfo.getParentUnit(), unitCodeB)) return true;
            unitCodeA = unitInfo.getParentUnit();
        }
    }

    public static List<UserRole> listRoleUsers(String topUnit, String roleCode) {
        return CodeRepositoryCache.roleUsersRepo.getCachedValue(topUnit).getCachedValue(roleCode);
    }

    public static Map<String,String> getLabelValueMap(String topUnit, String sCatalog, String localLang, boolean allItem) {
        Map<String,String> lbvs = new HashMap<>();
        if(sCatalog.startsWith("userInfo.")){
            for (UserInfo value : listAllUsers(topUnit)) {
                if (allItem || ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(value.getUserStatus())) {
                    lbvs.put(value.getUserCode(),
                            StringBaseOpt.castObjectToString(
                                    ReflectionOpt.getFieldValue(value, sCatalog.substring(9))));
                }
            }
            return lbvs;
        }

        if(sCatalog.startsWith("unitInfo.")){
            for (UnitInfo value : listAllUnits(topUnit)) {
                if (allItem || ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(value.getUnitStatus())) {
                    lbvs.put(value.getUnitCode(),
                            StringBaseOpt.castObjectToString(
                                    ReflectionOpt.getFieldValue(value, sCatalog.substring(9))));
                }
            }
            return lbvs;
        }

        switch (sCatalog) {
            case USER_CODE_TAG: {
                for (UserInfo value : listAllUsers(topUnit)) {
                    if (allItem || ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(value.getUserStatus())) {
                        lbvs.put(value.getUserCode(), value.getUserName());
                    }
                }
                return lbvs;
            }

            case UNIT_CODE_TAG: {
                for (UnitInfo value : listAllUnits(topUnit)) {
                    if (allItem || ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(value.getUnitStatus())) {
                        lbvs.put(value.getUnitCode(), value.getUnitName());
                    }
                }
                return lbvs;
            }

            default:
                CachedSupplier<Map<String, String>> extendRepo = extendedCodeRepo.getIfPresent(sCatalog);
                if(extendRepo != null){
                    return extendRepo.get();
                }
                sCatalog = transformTenantInitCatalog(topUnit, sCatalog);
                List<DataDictionary> dcMap = getDictionary(sCatalog);
                if (dcMap != null) {
                    for (DataDictionary value : dcMap) {
                        if (allItem || ! ConstValueRepo.DATA_VALID_STATUS_FALSE.equals(value.getDataStatus())) {
                            lbvs.put(value.getDataCode(), value.getLocalDataValue(localLang));
                        }
                    }

                }
                return lbvs;
        }
    }

    public static UserInfo getUserInfoByCode(String topUnit, String userCode) {
        return CodeRepositoryCache.userInfoRepo.getCachedValue(topUnit).getAppendMap().get(userCode);
    }

    /**
     * 根据用户代码获取用户名称
     *
     * @param userCode 用户代码
     * @return 用户名称
     */
    public static String getUserName(String topUnit, String userCode) {
        UserInfo userInfo = getUserInfoByCode(topUnit, userCode);
        if (userInfo == null) {
            return "";
        }
        return userInfo.getUserName();
    }

    /**
     * 获取字典条目
     *
     * @param sCatalog 字典类别代码
     * @param sKey     字典代码
     * @return 字典条目
     */
    public static DataDictionary getDataPiece(String topUnit, String sCatalog, String sKey) {
        if (!ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnit) && StringUtils.isNotBlank(topUnit)) {
            sCatalog = transformTenantInitCatalog(topUnit, sCatalog);
        }
        Map<String, DataDictionary> dcMap =
                CodeRepositoryCache.dictionaryRepo.getCachedValue(sCatalog).getAppendMap();
        return dcMap==null? null : dcMap.get(sKey);
    }

    /**
     * 获取数
     *
     * @param sCatalog 字典类别代码
     * @return List 数据字典
     */
    public static List<DataDictionary> getDictionary(String sCatalog) {
        ListAppendMap<DataDictionary> listAppendMap = CodeRepositoryCache.dictionaryRepo
                .getCachedValue(sCatalog);
        if(listAppendMap==null) return Collections.emptyList();
        return listAppendMap.getListData();
    }
    /**
     * 获取字典条目
     *
     * @param sCatalog 字典类别代码
     * @param sValue   字典值
     * @return 字典条目
     */
    public static DataDictionary getDataPieceByValue(String sCatalog, String sValue, String localLang) {
        List<DataDictionary> dcList = getDictionary(sCatalog);
        if (dcList == null) {
            return null;
        }

        for (DataDictionary fd : dcList) {
            if (StringUtils.equals(fd.getLocalDataValue(localLang),sValue)) {
                return fd;
            }
        }
        return null;
    }

    /**
     * 获取数据字典对应的值，
     *
     * @param sCatalog 字典类别代码
     * @param sKey     字典代码
     * @param localLang String类型
     * @return 数据字典对应的值
     */
    public static String getValue(String topUnit, String sCatalog, String sKey, String localLang, String defaultValue) {

        if(sCatalog.startsWith("userInfo.")){
            UserInfo ui = CodeRepositoryCache.userInfoRepo.getCachedValue(topUnit).getAppendMap().get(sKey);
            if(ui==null)
                return defaultValue;
            return StringBaseOpt.castObjectToString(
                    ReflectionOpt.getFieldValue(ui, sCatalog.substring(9)));
        }

        if(sCatalog.startsWith("unitInfo.")){
            UnitInfo ui = CodeRepositoryCache.unitInfoRepo.getCachedValue(topUnit).getAppendMap().get(sKey);
            if(ui==null)
                return defaultValue;
            return StringBaseOpt.castObjectToString(
                    ReflectionOpt.getFieldValue(ui, sCatalog.substring(9)));
        }

        try {
            switch (sCatalog) {
                case USER_CODE_TAG:{
                    UserInfo ui= CodeRepositoryCache.userInfoRepo.getCachedValue(topUnit).getAppendMap().get(sKey);
                    if(ui==null)
                        return defaultValue;
                    return ui.getUserName();
                }

                case "userOrder":{
                    UserInfo ui= CodeRepositoryCache.userInfoRepo.getCachedValue(topUnit).getAppendMap().get(sKey);
                    if(ui==null)
                        return "0";
                    return ui.getUserOrder() == null ? "0" :
                            String.valueOf(ui.getUserOrder());
                }

                case "loginName":{
                    List<UserInfo> userInfos = listAllUsers(topUnit);
                    if(userInfos==null)
                        return defaultValue;
                    for(UserInfo userInfo:userInfos){
                        if(StringUtils.equals(sKey, userInfo.getLoginName()))
                            return userInfo.getUserName();
                    }
                    return defaultValue;
                }

                case UNIT_CODE_TAG:{
                    UnitInfo ui = CodeRepositoryCache.unitInfoRepo.getCachedValue(topUnit).getAppendMap().get(sKey);
                    if(ui==null)
                        return defaultValue;
                    return ui.getUnitName();
                }
                default:
                    sCatalog = transformTenantInitCatalog(topUnit, sCatalog);
                    CachedSupplier<Map<String, String>> extendRepo = extendedCodeRepo.getIfPresent(sCatalog);
                    if(extendRepo != null){
                        String svalue = extendRepo.get().get(sKey);
                        return svalue != null ? svalue : defaultValue;
                    }
                    DataDictionary dictPiece = getDataPiece(topUnit, sCatalog, sKey);
                    if (dictPiece == null) {
                        return defaultValue;
                    }
                    return dictPiece.getLocalDataValue(localLang);
            }
        } catch (Exception e) {
            logger.error(e.getMessage(),e);
            return defaultValue;
        }
    }

    public static String getValue(String topUnit, String sCatalog, String sKey, String localLang) {
        return getValue(topUnit, sCatalog, sKey, localLang, sKey);
    }

    /**
     * 转换租户初始化字典catalog
     * @param sCatalog 需要被转换的catalog
     * @param topUnit  租户机构
     * @return String 转换后的数据字典代码 catalog
     */
    private static String transformTenantInitCatalog(String topUnit, String sCatalog) {
        return switch (sCatalog) {
            case ConstValueRepo.DATA_CATALOG_UNIT_TYPE -> topUnit + ConstValueRepo.DATA_CATALOG_UNIT_TYPE_SUFFIX;
            case ConstValueRepo.DATA_CATALOG_RANK -> topUnit + ConstValueRepo.DATA_CATALOG_RANK_SUFFIX;
            case ConstValueRepo.DATA_CATALOG_STATION -> topUnit + ConstValueRepo.DATA_CATALOG_STATION_SUFFIX;
            case ConstValueRepo.DATA_CATALOG_POSTRANK -> topUnit + ConstValueRepo.DATA_CATALOG_POSTRANK_SUFFIX;
            case ConstValueRepo.DATA_CATALOG_REL_TYPE -> topUnit + ConstValueRepo.DATA_CATALOG_REL_TYPE_SUFFIX;
            default -> sCatalog;
        };
    }

    public static String getCode(String topUnit, String sCatalog, String sValue, String localLang, String defaultValue) {
        if (StringUtils.isBlank(sValue)) {
            logger.info("sValue 为空中空字符串");
            return "";
        }
        if(sCatalog.startsWith("userInfo.")){
            List<UserInfo> usList= listAllUsers(topUnit);
            if(usList==null)
                return defaultValue;
            for(UserInfo ui : usList){
                if(StringUtils.equals(sValue, StringBaseOpt.castObjectToString(
                        ReflectionOpt.getFieldValue(ui, sCatalog.substring(9)))))
                    return ui.getUserCode();
            }
            return defaultValue;
        }

        if(sCatalog.startsWith("unitInfo.")){
            List<UnitInfo> uuList= listAllUnits(topUnit);
            if(uuList==null)
                return defaultValue;
            for(UnitInfo ui : uuList){
                if(StringUtils.equals(sValue, StringBaseOpt.castObjectToString(
                        ReflectionOpt.getFieldValue(ui, sCatalog.substring(9)))))
                    return ui.getUnitCode();
            }
            return defaultValue;
        }

        try {
            switch (sCatalog) {
                case USER_CODE_TAG:{
                    List<UserInfo> usList= listAllUsers(topUnit);
                    for(UserInfo ui : usList){
                        if(StringUtils.equals(sValue, ui.getUserName()))
                            return ui.getUserCode();
                    }
                    return defaultValue;
                }
                case UNIT_CODE_TAG:{
                    List<UnitInfo> uuList= listAllUnits(topUnit);
                    for(UnitInfo ui : uuList){
                        if(StringUtils.equals(sValue, ui.getUnitName()))
                            return ui.getUnitCode();
                    }
                    return defaultValue;
                }
                default:
                    sCatalog = transformTenantInitCatalog(topUnit, sCatalog);
                    CachedSupplier<Map<String, String>> extendRepo = extendedCodeRepo.getIfPresent(sCatalog);
                    if(extendRepo != null){
                        for(Map.Entry<String, String> ent : extendRepo.get().entrySet()) {
                            if(StringUtils.equals(ent.getValue(), sValue)){
                                return ent.getKey();
                            }
                        }
                        return defaultValue;
                    }
                    DataDictionary dictPiece = getDataPieceByValue(sCatalog, sValue, localLang);
                    if (dictPiece == null) {
                        return defaultValue;
                    }
                    return dictPiece.getDataCode();
            }
        } catch (Exception e) {
            logger.error(e.getMessage(),e);
            return defaultValue;
        }
    }

    /**
     * 把表达式中的字典代码都 转换为 数据字典值，其他的字符 位置不变，
     *
     * @param sCatalog    数据字典代码
     * @param sExpression 表达式
     * @return 达式中的字典代码 转换为 数据字典值
     */
    public static String transExpression(String topUnit, String sCatalog, String sExpression, String localLang) {
        StringBuilder sb = new StringBuilder();
        Lexer lex = new Lexer();
        lex.setFormula(sExpression);
        while (true) {
            String aWord = lex.getAString();
            if (StringUtils.isBlank(aWord)) {
                break;
            }
            aWord = getValue(topUnit, sCatalog, aWord, localLang, aWord);
            sb.append(aWord);
        }
        return sb.toString();
    }
}
