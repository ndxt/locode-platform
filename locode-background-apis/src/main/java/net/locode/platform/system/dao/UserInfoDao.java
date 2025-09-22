package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryUtils;
import com.centit.support.security.SecurityOptUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("userInfoDao")
public class UserInfoDao extends BaseDaoImpl<UserInfo, String> {

    @Value("${userinfo.cellphone.encrypt:none}")
    protected String phoneEncryptType;
    

    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("userCode", CodeBook.LIKE_HQL_ID);
        filterField.put("userName", CodeBook.LIKE_HQL_ID);
        filterField.put("(like)loginName", CodeBook.LIKE_HQL_ID);
        filterField.put("(like)userTag", CodeBook.LIKE_HQL_ID);

        filterField.put("topUnit", (" USER_CODE IN ( SELECT DISTINCT UN.USER_CODE FROM f_user_unit UN WHERE UN.TOP_UNIT = :topUnit ) "));
        filterField.put("(like)likeUserOrLoginName", "(User_Name LIKE :likeUserOrLoginName OR LOGIN_NAME LIKE :likeUserOrLoginName or user_code like :likeUserOrLoginName)");
        filterField.put("byUnderUnit", "userCode in " +
            "(select us.USER_CODE from f_user_unit us where us.UNIT_CODE = :byUnderUnit ) ");
        filterField.put("queryByUnit", "userCode in " +
            "(select us.USER_CODE from f_user_unit us where us.UNIT_CODE = :queryByUnit ) ");
        filterField.put("queryByGW", "userCode in " +
            "(select us.USER_CODE from f_user_unit us where us.User_Station = :queryByGW )");
        filterField.put("queryByXZ", "userCode in " +
            "(select us.USER_CODE from f_user_unit us where us.USER_RANK = :queryByXZ )");
        filterField.put("queryByRole", "userCode in " +
            "(select r.USER_CODE from f_user_role r join f_role_info i on r.ROLE_CODE = i.ROLE_CODE " +
            "where r.ROLE_CODE = :queryByRole)");
        filterField.put("unitCode", "userCode in (select us.USER_CODE from f_user_unit us where us.UNIT_CODE in " +
            "(select un.UNIT_CODE from f_unit_info un where un.UNIT_CODE = :unitCode or un.PARENT_UNIT = :unitCode))");
        filterField.put("(STARTWITH)unitPath", "userCode in (select us.USER_CODE from f_user_unit us where us.UNIT_CODE in " +
            "(select un.UNIT_CODE from f_unit_info un where un.UNIT_PATH like :unitPath))");
        return filterField;
    }

    private static final String REG_CELL_PHONE_KEY = "phoneNumber";
    private static final String NONE_ENCRYPT_TYPE = "none";

    public List<UserInfo> listObjects(Map<String, Object> filterMap) {
        Map<String, Object> processedFilterMap = processFilterMap(filterMap);
        List<UserInfo> list = super.listObjectsByProperties(processedFilterMap);
        decryptPhoneInList(list);
        return list;
    }

    public List<UserInfo> listObjectsByProperties(Map<String, Object> filterMap, PageDesc pageDesc) {
        Map<String, Object> processedFilterMap = processFilterMap(filterMap);
        List<UserInfo> list = super.listObjectsByProperties(processedFilterMap, pageDesc);
        decryptPhoneInList(list);
        return list;
    }

    private Map<String, Object> processFilterMap(Map<String, Object> filterMap) {
        Map<String, Object> newFilterMap = new HashMap<>(filterMap);
        if (newFilterMap.containsKey(REG_CELL_PHONE_KEY) && !NONE_ENCRYPT_TYPE.equals(phoneEncryptType)) {
            Object phoneObj = newFilterMap.get(REG_CELL_PHONE_KEY);
            if (phoneObj != null) {
                String cellPhone = StringBaseOpt.castObjectToString(phoneObj);
                if (StringUtils.isNotBlank(cellPhone)) {
                    try {
                        cellPhone = SecurityOptUtils.decodeSecurityString(cellPhone);
                        cellPhone = SecurityOptUtils.encodeSecurityString(cellPhone, phoneEncryptType);
                        newFilterMap.put(REG_CELL_PHONE_KEY, cellPhone);
                    } catch (Exception e) {
                        // 记录日志或抛出自定义异常
                        throw new RuntimeException("手机号加解密失败", e);
                    }
                }
            }
        }
        newFilterMap.put("currentDateTime", DatetimeOpt.currentUtilDate());
        return newFilterMap;
    }

    private void decryptPhoneInList(List<UserInfo> list) {
        if (list == null || list.isEmpty() || NONE_ENCRYPT_TYPE.equals(phoneEncryptType)) {
            return;
        }
        for (UserInfo userInfo : list) {
            if (userInfo != null && StringUtils.isNotBlank(userInfo.getPhoneNumber())) {
                try {
                    userInfo.setPhoneNumber(SecurityOptUtils.decodeSecurityString(userInfo.getPhoneNumber()));
                } catch (Exception e) {
                    // 日志记录或抛出异常
                    throw new RuntimeException("手机号解密失败", e);
                }
            }
        }
    }


    private void decryptPhoneInList(JSONArray list) {
        if (list == null || list.isEmpty() || NONE_ENCRYPT_TYPE.equals(phoneEncryptType)) {
            return;
        }
        for (Object obj : list) {
            JSONObject userInfo = (JSONObject) obj;
            if (userInfo != null && StringUtils.isNotBlank(userInfo.getString("PhoneNumber"))) {
                try {
                    userInfo.put("PhoneNumber", SecurityOptUtils.decodeSecurityString(userInfo.getString("PhoneNumber")));
                } catch (Exception e) {
                    // 日志记录或抛出异常
                    throw new RuntimeException("手机号解密失败", e);
                }
            }
        }
    }

    @Transactional
    public JSONArray listObjectsByUnit(Map<String, Object> filterMap, PageDesc pageDesc) {
        String querySql = "SELECT a.* FROM F_USER_INFO a " +
            "JOIN " +
            "(SELECT * FROM f_user_unit WHERE 1=1 "
            + "[:queryByUnit | AND unit_code=:queryByUnit] [:topUnit | AND top_unit=:topUnit] [ :relType | AND REL_TYPE = :relType ] ) b " +
            "ON a.USER_CODE=b.user_code " +
            "where 1=1 [:(like)userName | and (User_Name LIKE :userName OR LOGIN_NAME LIKE :userName)]" +
            "ORDER BY b.user_order";
        QueryAndNamedParams qap = QueryUtils.translateQuery(querySql, filterMap);
        JSONArray list = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this, qap.getQuery(), qap.getParams(), pageDesc);
        decryptPhoneInList(list);
        return list;
    }

    /**
     * 根据 topUnit，userName，queryByUnit 查询用户信息
     * 用户信息包括用户基本信息，用户所属单位code和名称
     *
     * @param filterMap 过滤条件
     * @param pageDesc  PageDesc
     * @return JSONArray
     */
    @Transactional
    public JSONArray listUsersWithUnit(Map<String, Object> filterMap, PageDesc pageDesc) {
        String querySql = " SELECT A.USER_CODE, A.USER_TYPE, A.LOGIN_NAME, A.USER_NAME, A.USER_TAG," +
            " A.ENGLISH_NAME, A.USER_DESC, A.TOP_UNIT, A.REG_EMAIL, A.REG_CELL_PHONE," +
            " A.PRIMARY_UNIT, A.USER_WORD, A.USER_ORDER, B.USER_UNIT_ID, B.UNIT_CODE," +
            " B.USER_STATION, B.USER_RANK, C.UNIT_NAME " +
            " FROM F_USER_INFO A JOIN f_user_unit B ON A.USER_CODE = B.USER_CODE " +
            " LEFT JOIN f_unit_info C ON B.UNIT_CODE = C.UNIT_CODE " +
            " WHERE 1 = 1 [ :topUnit | AND B.TOP_UNIT = :topUnit ] " +
            " [:(like)userName | AND ( A.USER_NAME LIKE :userName OR A.LOGIN_NAME LIKE :userName)] " +
            " [:queryByUnit | AND B.UNIT_CODE = :queryByUnit ] " +
            " ORDER BY A.USER_ORDER ";
        QueryAndNamedParams qap = QueryUtils.translateQuery(querySql, filterMap);
        JSONArray list = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this, qap.getQuery(), qap.getParams(), pageDesc);
        decryptPhoneInList(list);
        return list;
    }

    @Transactional
    public UserInfo getUserByCode(String userCode) {
        UserInfo userInfo = super.getObjectById(userCode);
        if(userInfo == null) return null;
        userInfo.setPhoneNumber(SecurityOptUtils.decodeSecurityString(userInfo.getPhoneNumber()));
        return userInfo;
    }

    @Transactional
    public UserInfo getUserByLoginName(String loginName) {
        if (StringUtils.isBlank(loginName)) return null;
        UserInfo userInfo = super.getObjectByProperties(CollectionsOpt.createHashMap(
            "loginName", loginName));
        if(userInfo == null) return null;
        userInfo.setPhoneNumber(SecurityOptUtils.decodeSecurityString(userInfo.getPhoneNumber()));
        return userInfo;
    }

    @Transactional
    public UserInfo getUserByRegEmail(String regEmail) {
        if (StringUtils.isBlank(regEmail)) return null;
        UserInfo userInfo = super.getObjectByProperties(CollectionsOpt.createHashMap("regEmail", regEmail));
        if(userInfo == null) return null;
        userInfo.setPhoneNumber(SecurityOptUtils.decodeSecurityString(userInfo.getPhoneNumber()));
        return userInfo;
    }

    @Transactional
    public UserInfo getUserByPhoneNumber(String PhoneNumber) {
        if (StringUtils.isBlank(PhoneNumber)) return null;
        if (!"none".equals(phoneEncryptType)) {
            PhoneNumber = SecurityOptUtils.decodeSecurityString(PhoneNumber);
            PhoneNumber = SecurityOptUtils.encodeSecurityString(PhoneNumber, phoneEncryptType);
        }
        UserInfo userInfo =super.getObjectByProperties(CollectionsOpt.createHashMap("PhoneNumber", PhoneNumber));
        if(userInfo == null) return null;
        userInfo.setPhoneNumber(SecurityOptUtils.decodeSecurityString(userInfo.getPhoneNumber()));
        return userInfo;
    }

    @Transactional
    public UserInfo getUserByTag(String userTag) {
        if (StringUtils.isBlank(userTag)) return null;
        UserInfo userInfo =super.getObjectByProperties(CollectionsOpt.createHashMap("userTag", userTag));
        if(userInfo == null) return null;
        userInfo.setPhoneNumber(SecurityOptUtils.decodeSecurityString(userInfo.getPhoneNumber()));
        return userInfo;
    }

    @Transactional
    public UserInfo getUserByUserWord(String userWord) {
        if (StringUtils.isBlank(userWord)) return null;
        UserInfo userInfo =super.getObjectByProperties(CollectionsOpt.createHashMap("userWord", userWord));
        if(userInfo == null) return null;
        userInfo.setPhoneNumber(SecurityOptUtils.decodeSecurityString(userInfo.getPhoneNumber()));
        return userInfo;
    }

    @Transactional
    public UserInfo getUserByIdCardNo(String idCardNo) {
        if (StringUtils.isBlank(idCardNo)) return null;
        UserInfo userInfo =super.getObjectByProperties(CollectionsOpt.createHashMap("idCardNo", idCardNo));
        if(userInfo == null) return null;
        userInfo.setPhoneNumber(SecurityOptUtils.decodeSecurityString(userInfo.getPhoneNumber()));
        return userInfo;
    }

    @Transactional
    public void deleteObjectById(String userCode) {
        super.deleteObjectById(userCode);
    }

    public List<UserInfo> listUsersByRoleCode(String roleCode) {
        List<UserInfo> userInfos = super.listObjectsByProperties(
            CollectionsOpt.createHashMap("roleCode", roleCode,
                "currentDateTime", DatetimeOpt.currentUtilDate()));
        decryptPhoneInList(userInfos);
        return userInfos;
    }

    public boolean isExistsLoginName(String userCode, String loginName) {
        if(StringUtils.isBlank(userCode)){
            String sql = "select count(*) as usersCount from F_USER_INFO t " +
                    "where t.LOGIN_NAME = ?";
            return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this, sql,
                    new Object[]{loginName})) > 0;
        }
        String sql = "select count(*) as usersCount from F_USER_INFO t " +
            "where t.USER_CODE <> ? and t.LOGIN_NAME = ?";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this, sql,
            new Object[]{userCode, loginName})) > 0;
    }

    public boolean isExistsPhoneNumber(String userCode, String cellPhone) {
        if (!"none".equals(phoneEncryptType)) {
            cellPhone = SecurityOptUtils.decodeSecurityString(cellPhone);
            cellPhone = SecurityOptUtils.encodeSecurityString(cellPhone, phoneEncryptType);
        }
        if(StringUtils.isBlank(userCode)){
            String sql = "select count(*) as usersCount from F_USER_INFO t " +
                    "where t.REG_CELL_PHONE = ?";
            return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this, sql,
                    new Object[]{userCode, cellPhone}))>0;
        }
        String sql = "select count(*) as usersCount from F_USER_INFO t " +
            "where t.USER_CODE <> ? and t.REG_CELL_PHONE = ?";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this, sql,
            new Object[]{userCode, cellPhone}))>0;
    }

    public boolean isExistsEmailNo(String userCode, String email) {
        if(StringUtils.isBlank(userCode)){
            String sql = "select count(*) as usersCount from F_USER_INFO t " +
                    "where t.REG_EMAIL = ?";
            return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this, sql,
                    new Object[]{userCode, email}))>0;
        }
        String sql = "select count(*) as usersCount from F_USER_INFO t " +
            "where t.USER_CODE <> ? and t.REG_EMAIL = ?";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this, sql,
            new Object[]{userCode, email}))>0;
    }

    public int isAnyOneExist(String userCode, String loginName, String regPhone, String regEmail) {
        HashMap<String, String> map = new HashMap<>();
        if (StringUtils.isNotBlank(userCode)) {
            map.put("USER_CODE", userCode);
        }
        if (StringUtils.isNotBlank(loginName)) {
            map.put("LOGIN_NAME", loginName);
        }
        if (StringUtils.isNotBlank(regPhone)) {
            if (!"none".equals(phoneEncryptType)) {
                regPhone = SecurityOptUtils.decodeSecurityString(regPhone);
                regPhone = SecurityOptUtils.encodeSecurityString(regPhone, phoneEncryptType);
            }
            map.put("REG_CELL_PHONE", regPhone);
        }
        if (StringUtils.isNotBlank(regEmail)) {
            map.put("REG_EMAIL", regEmail);
        }
        Object[] params = new String[map.size()];
        StringBuilder stringBuilder = new StringBuilder(" SELECT COUNT(1) AS USERS_COUNT FROM F_USER_INFO WHERE ");
        int i = 0;
        for (Map.Entry<String, String> entry : map.entrySet()) {
            if (i != 0) {
                stringBuilder.append(" OR ");
            }
            stringBuilder.append(entry.getKey()).append(" = ? ");
            params[i] = entry.getValue();
            i++;
        }
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
            this, stringBuilder.toString(), params));
    }

    public void saveUserLoginInfo(UserInfo userInfo) {
        /*DatabaseOptUtils.doExecuteSql(this,
            "update F_USER_INFO set ACTIVE_TIME=? , LAST_ACCESS_TOKEN = ? where USER_CODE = ?",
            new Object[]{userInfo.getActiveTime(), userInfo.getLastAccessToken(), userInfo.getUserCode()});*/
    }

    @Transactional
    public void updateUser(UserInfo userInfo) {
        if (!"none".equals(phoneEncryptType) && StringUtils.isNotBlank(userInfo.getPhoneNumber())) {
            String cellPhone = SecurityOptUtils.decodeSecurityString(userInfo.getPhoneNumber());
            userInfo.setPhoneNumber(SecurityOptUtils.encodeSecurityString(cellPhone, phoneEncryptType));
        }
        super.updateObject(userInfo);
    }

    @Transactional
    public void saveUserInfo(UserInfo userInfo) {
        if (!"none".equals(phoneEncryptType) && StringUtils.isNotBlank(userInfo.getPhoneNumber())) {
            String cellPhone = SecurityOptUtils.decodeSecurityString(userInfo.getPhoneNumber());
            userInfo.setPhoneNumber(SecurityOptUtils.encodeSecurityString(cellPhone, phoneEncryptType));
        }
        super.saveNewObject(userInfo);
    }
}
