package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.orm.JpaMetadata;
import com.centit.support.database.orm.OrmUtils;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.security.SecurityOptUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("userInfoDao")
public class UserInfoDao extends BaseDaoImpl<UserInfo, String> {

    /** Serialize a user's first personal-library initialization across requests. */
    public UserInfo getUserForUpdate(String userCode) {
        List<UserInfo> users = listObjectsBySql("select * from F_USER_INFO where USER_CODE=? for update",
                new Object[]{userCode});
        return users == null || users.isEmpty() ? null : users.get(0);
    }

    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("topUnit", (" USER_CODE IN (select DISTINCT UN.USER_CODE FROM f_user_unit UN WHERE UN.TOP_UNIT = :topUnit) "));
        filterField.put("unitCode", "userCode in (select us.USER_CODE from f_user_unit us where us.UNIT_CODE = :unitCode) ");
        filterField.put("topUnitValidUser", (" USER_CODE IN (" +
                " SELECT DISTINCT UN.USER_CODE FROM f_user_unit UN join F_UNIT_INFO UI on (UN.UNIT_CODE=UI.UNIT_CODE)" +
                " WHERE UN.TOP_UNIT = :topUnitValidUser and UI.UNIT_STATUS='T' ) "));
        return filterField;
    }

    public List<UserInfo> listUsersByProperties(Map<String, Object> filterMap, PageDesc pageDesc) {
        return super.listObjectsByProperties(filterMap, pageDesc);
    }

    public List<UserInfo> listUsersByUnit(String unitCode) {
        return this.listObjectsByFilter(" where a.USER_CODE in (select b.USER_CODE from F_USER_UNIT b where b.UNIT_CODE = ?)",
                new Object[]{unitCode}, "a");
    }

    public List<UserInfo> listUsersByProperties(Map<String, Object> filterMap) {
        return super.listObjectsByProperties(filterMap);
    }

    @Transactional
    public void updateUserInfo(UserInfo userInfo) {
        super.updateObject(userInfo);
    }

    @Transactional
    public void updateUserInfo(UserInfo userInfo, Collection<String> fields) {
        if (fields == null || fields.isEmpty()) { return; }
        var metadata = JpaMetadata.fetchTableMapInfo(UserInfo.class);
        Map<String, Object> values = OrmUtils.fetchObjectDatabaseField(userInfo, metadata);
        List<String> updates = fields.stream().filter(values::containsKey)
                .filter(field -> !metadata.findFieldByName(field).isPrimaryKey()).toList();
        if (!updates.isEmpty()) { super.updateObject(updates, userInfo); }
    }

    @Transactional
    public void saveUserInfo(UserInfo userInfo) {
        super.saveNewObject(userInfo);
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
    public UserInfo getUserByEmailId(String regEmail) {
        if (StringUtils.isBlank(regEmail)) return null;
        UserInfo userInfo = super.getObjectByProperties(CollectionsOpt.createHashMap("emailId", regEmail));
        if(userInfo == null) return null;
        userInfo.setPhoneNumber(SecurityOptUtils.decodeSecurityString(userInfo.getPhoneNumber()));
        return userInfo;
    }

    @Transactional
    public UserInfo getUserByPhoneNumber(String PhoneNumber) {
        if (StringUtils.isBlank(PhoneNumber)) return null;
        return super.getObjectByProperties(CollectionsOpt.createHashMap("phoneNumber", PhoneNumber));
    }

    @Transactional
    public UserInfo getUserByUserWord(String userWord) {
        if (StringUtils.isBlank(userWord)) return null;
        return super.getObjectByProperties(CollectionsOpt.createHashMap("userWord", userWord));
    }

    @Transactional
    public UserInfo getUserByIdCardNo(String idCardNo) {
        if (StringUtils.isBlank(idCardNo)) return null;
        return super.getObjectByProperties(CollectionsOpt.createHashMap("idCardNo", idCardNo));
    }

    @Transactional
    public void deleteUserById(String userCode) {
        super.deleteObjectById(userCode);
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
        if(StringUtils.isBlank(userCode)){
            String sql = "select count(*) as usersCount from F_USER_INFO t " +
                    "where t.PHONE_NUMBER = ?";
            return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this, sql,
                    new Object[]{cellPhone}))>0;
        }
        String sql = "select count(*) as usersCount from F_USER_INFO t " +
            "where t.USER_CODE <> ? and t.PHONE_NUMBER = ?";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this, sql,
            new Object[]{userCode, cellPhone}))>0;
    }

    public boolean isExistsEmailId(String userCode, String email) {
        if(StringUtils.isBlank(userCode)){
            String sql = "select count(*) as usersCount from F_USER_INFO t " +
                    "where t.EMAIL_ID = ?";
            return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this, sql,
                    new Object[]{email}))>0;
        }
        String sql = "select count(*) as usersCount from F_USER_INFO t " +
            "where t.USER_CODE <> ? and t.EMAIL_ID = ?";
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
            map.put("PHONE_NUMBER", regPhone);
        }
        if (StringUtils.isNotBlank(regEmail)) {
            map.put("EMAIL_ID", regEmail);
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

}
