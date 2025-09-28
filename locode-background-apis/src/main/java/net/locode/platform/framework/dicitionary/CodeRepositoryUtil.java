package net.locode.platform.framework.dicitionary;

import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.CachedObject;
import com.centit.support.common.ListAppendMap;
import com.centit.support.compiler.Lexer;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.system.po.*;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.Collections;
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

    public static List<UserInfo> listAllUsers(String topUnit) {
        return CodeRepositoryCache.userInfoRepo.getCachedValue(topUnit).getListData();
    }
    
    public static List<UnitInfo> listAllUnits(String topUnit) {
        return CodeRepositoryCache.unitInfoRepo.getCachedValue(topUnit).getListData();
    }
    
    public static List<UnitInfo> listSubUnits(String topUnit, String unitCode) {
        // TODO: 实现具体逻辑
        return List.of();
    }
    
    public static UnitInfo getUnitInfoByCode(String topUnit, String unitCode) {
        return CodeRepositoryCache.unitInfoRepo.getCachedValue(topUnit).getAppendMap().get(unitCode);
    }
    
    public static List<UserUnit> listAllUserUnits(String topUnit) {
        // TODO: 实现具体逻辑
        return List.of();
    }
    
    public static List<UserUnit> listUnitUsers(String unitCode) {
        // TODO: 实现具体逻辑
        return List.of();
    }
    
    public static List<UserUnit> listUserUnits(String topUnit, String userCode) {
        // TODO: 实现具体逻辑
        return List.of();
    }
    
    public static List<UserRole> listUserRoles(String topUnit, String userCode) {
        // TODO: 实现具体逻辑
        return List.of();
    }
    
    public static List<UserRole> listRoleUsers(String topUnit, String roleCode) {
        // TODO: 实现具体逻辑
        return List.of();
    }
    
    public static List<RoleInfo> listAllRole(String topUnit) {
        // TODO: 实现具体逻辑
        return  null;
    }
    
    public static Map<String, String> getLabelValueMap(String dataCatalog) {
        // TODO: 实现具体逻辑
        return null;
    }
    
    public static UserInfo getUserInfoByCode(String topUnit, String userCode) {
        return CodeRepositoryCache.userInfoRepo.getCachedValue(topUnit).getAppendMap().get(userCode);
    }

    /**
     * 获取字典条目
     *
     * @param sCatalog 字典类别代码
     * @param sKey     字典代码
     * @return 字典条目
     */
    public static DataDictionary getDataPiece(String sCatalog, String sKey, String topUnit) {
        if (!ConstValueRepo.NO_TENANT_TOP_UNIT.equals(topUnit) && StringUtils.isNotBlank(topUnit)) {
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
     *         roleCode 角色信息 optId 业务信息
     * @param sKey     字典代码
     * @return  数据字典对应的值
     */
    public static String getValue(String sCatalog, String sKey) { 
        return getValue(sCatalog, sKey, ConstValueRepo.NO_TENANT_TOP_UNIT , "zh_CN" , sKey );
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
                case "userCode":{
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

                case "unitCode":{
                    UnitInfo ui = CodeRepositoryCache.unitInfoRepo.getCachedValue(topUnit).getAppendMap().get(sKey);
                    if(ui==null)
                        return defaultValue;
                    return ui.getUnitName();
                }

                case "roleCode": {
                    List<RoleInfo> roleInfos = listAllRole(topUnit);
                    if (roleInfos == null) {
                        return defaultValue;
                    }
                    for (RoleInfo roleInfo : roleInfos) {
                        if(StringUtils.equals(sKey, roleInfo.getRoleCode())){
                            return roleInfo.getRoleName();
                        }
                    }
                    return defaultValue;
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
     *
     * @param sCatalog 需要被转换的catalog
     * @param topUnit  租户机构
     * @return
     */
    private static String transformTenantInitCatalog(String sCatalog, String topUnit) {
        switch (sCatalog) {
            case ConstValueRepo.DATA_CATALOG_UESR_TYPE:
                sCatalog = topUnit + ConstValueRepo.DATA_CATALOG_UESR_TYPE_SUFFIX;
                break;
            case ConstValueRepo.DATA_CATALOG_UNIT_TYPE:
                sCatalog = topUnit + ConstValueRepo.DATA_CATALOG_UNIT_TYPE_SUFFIX;
                break;
            case ConstValueRepo.DATA_CATALOG_RANK:
                sCatalog = topUnit + ConstValueRepo.DATA_CATALOG_RANK_SUFFIX;
                break;
            case ConstValueRepo.DATA_CATALOG_STATION:
                sCatalog = topUnit + ConstValueRepo.DATA_CATALOG_STATION_SUFFIX;
                break;
            case ConstValueRepo.DATA_CATALOG_POSTRANK:
                sCatalog = topUnit + ConstValueRepo.DATA_CATALOG_POSTRANK_SUFFIX;
                break;
        }
        return sCatalog;
    }

    /**
     * 通过数据字典值 或者 代码
     *
     * @param sCatalog 数据字典代码
     * @param sValue   数据字典值
     * @return 部门编码映射key值
     */
    public static String getCode(String sCatalog, String sValue) {
        return getCode(sCatalog, sValue, ConstValueRepo.NO_TENANT_TOP_UNIT , "zh_CN", sValue);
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
                case "userCode":{
                    List<UserInfo> usList= listAllUsers(topUnit);
                    for(UserInfo ui : usList){
                        if(StringUtils.equals(sValue, ui.getUserName()))
                            return ui.getUserCode();
                    }
                    return defaultValue;
                }
                case "unitCode":{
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
