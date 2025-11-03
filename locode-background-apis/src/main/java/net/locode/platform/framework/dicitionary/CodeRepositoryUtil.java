package net.locode.platform.framework.dicitionary;

import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.CachedObject;
import com.centit.support.common.ListAppendMap;
import com.centit.support.compiler.Lexer;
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

public abstract class CodeRepositoryUtil {

    private CodeRepositoryUtil(){
        throw new IllegalAccessError("Utility class");
    }

    public static final String USER_CODE_TAG = "userCode";
    public static final String UNIT_CODE_TAG = "unitCode";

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

    public static List<UserRole> listRoleUsers(String topUnit, String roleCode) {
        return CodeRepositoryCache.roleUsersRepo.getCachedValue(topUnit).getCachedValue(roleCode);
    }

    public static Map<String,String> getLabelValueMap(String sCatalog, String topUnit, String localLang, boolean allItem) {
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
                CachedObject<Map<String, String>> extendRepo = extendedCodeRepo.get(sCatalog);
                if(extendRepo != null){
                    return extendRepo.getCachedTarget();
                }
                sCatalog = transformTenantInitCatalog(sCatalog, topUnit);
                List<DataDictionary> dcMap = getDictionary(sCatalog);
                if (dcMap != null) {
                    for (DataDictionary value : dcMap) {
                        if (allItem || (value.getDataTag() != null && !"D".equals(value.getDataTag()))) {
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
    public static DataDictionary getDataPiece(String sCatalog, String sKey, String topUnit) {
        if (!ConstValueRepo.ANY_TENANT_TOP_UNIT.equals(topUnit) && StringUtils.isNotBlank(topUnit)) {
            sCatalog = transformTenantInitCatalog(sCatalog, topUnit);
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
     * @param sCatalog 数据字典类别，或者系统内置的类别
     *         userCode 用户信息 unitCode机构信息
     *         roleCode 角色信息 moduleId 业务信息
     * @param sKey     字典代码
     * @return  数据字典对应的值
     */
    public static String getValue(String sCatalog, String sKey) {
        return getValue(sCatalog, sKey, ConstValueRepo.ANY_TENANT_TOP_UNIT, "zh_CN" , sKey );
    }
    /**
     * 获取数据字典对应的值，
     *
     * @param sCatalog 字典类别代码
     * @param sKey     字典代码
     * @param localLang String类型
     * @return 数据字典对应的值
     */
    public static String getValue(String sCatalog, String sKey, String topUnit, String localLang, String defaultValue) {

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
                    CachedObject<Map<String, String>> extendRepo = extendedCodeRepo.get(sCatalog);
                    if(extendRepo != null){
                        String svalue = extendRepo.getCachedTarget().get(sKey);
                        return svalue != null ? svalue : defaultValue;
                    }
                    DataDictionary dictPiece = getDataPiece(sCatalog, sKey, topUnit);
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

    public static String getValue(String sCatalog, String sKey, String topUnit, String localLang) {
        return getValue(sCatalog, sKey, topUnit, localLang, sKey);
    }

    /**
     * 转换租户初始化字典catalog
     * @param sCatalog 需要被转换的catalog
     * @param topUnit  租户机构
     * @return String 转换后的数据字典代码 catalog
     */
    private static String transformTenantInitCatalog(String sCatalog, String topUnit) {
        return switch (sCatalog) {
            case ConstValueRepo.DATA_CATALOG_UESR_TYPE -> topUnit + ConstValueRepo.DATA_CATALOG_UESR_TYPE_SUFFIX;
            case ConstValueRepo.DATA_CATALOG_UNIT_TYPE -> topUnit + ConstValueRepo.DATA_CATALOG_UNIT_TYPE_SUFFIX;
            case ConstValueRepo.DATA_CATALOG_RANK -> topUnit + ConstValueRepo.DATA_CATALOG_RANK_SUFFIX;
            case ConstValueRepo.DATA_CATALOG_STATION -> topUnit + ConstValueRepo.DATA_CATALOG_STATION_SUFFIX;
            case ConstValueRepo.DATA_CATALOG_POSTRANK -> topUnit + ConstValueRepo.DATA_CATALOG_POSTRANK_SUFFIX;
            default -> sCatalog;
        };
    }

    /**
     * 通过数据字典值 或者 代码
     *
     * @param sCatalog 数据字典代码
     * @param sValue   数据字典值
     * @return 部门编码映射key值
     */
    public static String getCode(String sCatalog, String sValue) {
        return getCode(sCatalog, sValue, ConstValueRepo.ANY_TENANT_TOP_UNIT, "zh_CN", sValue);
    }

    public static String getCode(String sCatalog, String sValue, String topUnit, String localLang, String defaultValue) {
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
                    CachedObject<Map<String, String>> extendRepo = extendedCodeRepo.get(sCatalog);
                    if(extendRepo != null){
                        for(Map.Entry<String, String> ent : extendRepo.getCachedTarget().entrySet()) {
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

    public static String getCode(String sCatalog, String sValue, String topUnit, String localLang) {
        return getCode(sCatalog, sValue, topUnit, localLang, sValue);
    }
    /**
     * 把表达式中的字典代码都 转换为 数据字典值，其他的字符 位置不变，
     *
     * @param sCatalog    数据字典代码
     * @param sExpression 表达式
     * @return 达式中的字典代码 转换为 数据字典值
     */
    public static String transExpression(String sCatalog, String sExpression) {
        StringBuilder sb = new StringBuilder();
        Lexer lex = new Lexer();
        lex.setFormula(sExpression);
        while (true) {
            String aWord = lex.getAString();
            if (StringUtils.isBlank(aWord)) {
                break;
            }
            aWord = getValue(sCatalog, aWord);
            sb.append(aWord);
        }
        return sb.toString();
    }
    public static String transExpression(String sCatalog, String sExpression, String topUnit, String localLang) {
        StringBuilder sb = new StringBuilder();
        Lexer lex = new Lexer();
        lex.setFormula(sExpression);
        while (true) {
            String aWord = lex.getAString();
            if (StringUtils.isBlank(aWord)) {
                break;
            }
            aWord = getValue(sCatalog, aWord, topUnit, localLang, aWord);
            sb.append(aWord);
        }
        return sb.toString();
    }
}
