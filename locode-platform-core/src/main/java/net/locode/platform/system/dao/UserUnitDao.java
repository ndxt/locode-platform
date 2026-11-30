package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.system.po.UserUnit;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

@Repository("userUnitDao")
public class UserUnitDao extends BaseDaoImpl<UserUnit, String> {

    @Transactional
    public List<UserUnit> listUserUnitsByTenant(String topUnit) {
        return listObjectsByProperties(CollectionsOpt.createHashMap("topUnit", topUnit));

    }
    @Transactional
    public List<UserUnit> listUnitUsersByUnitCode(String unitCode) {
        return listObjectsByProperties(CollectionsOpt.createHashMap("unitCode", unitCode));
    }

    @Transactional
    public boolean isInTenant(String topUnit, String userCode) {
       return NumberBaseOpt.castObjectToInteger(
               DatabaseOptUtils.getScalarObjectQuery(this, " SELECT COUNT(1) FROM F_USER_UNIT WHERE TOP_UNIT = ? AND USER_CODE = ? ",
               new Object[]{topUnit, userCode}) , 0) > 0;
    }

    /** Effective membership requires an active user and an active institution in this tenant. */
    public boolean hasActiveTenantMembership(String topUnit, String userCode) {
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(1) from F_USER_UNIT m"
                        + " join F_UNIT_INFO u on u.UNIT_CODE=m.UNIT_CODE and u.TOP_UNIT=m.TOP_UNIT"
                        + " join F_USER_INFO p on p.USER_CODE=m.USER_CODE"
                        + " where m.TOP_UNIT=? and m.USER_CODE=? and u.UNIT_STATUS='T' and p.USER_STATUS='T'",
                new Object[]{topUnit, userCode}), 0) > 0;
    }

    @Transactional
    public boolean isInUnit(String unitCode, String userCode) {
       return NumberBaseOpt.castObjectToInteger(
               DatabaseOptUtils.getScalarObjectQuery(this, " SELECT COUNT(1) FROM F_USER_UNIT WHERE UNIT_CODE = ? AND USER_CODE = ? ",
               new Object[]{unitCode, userCode}) , 0) > 0;
    }

    /** Active user and active institution, with an exact tenant-scoped direct relationship. */
    public boolean hasDirectMembership(String topUnit, String userCode, String unitCode) {
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(1) from F_USER_UNIT m"
                        + " join F_UNIT_INFO u on u.UNIT_CODE=m.UNIT_CODE and u.TOP_UNIT=m.TOP_UNIT"
                        + " join F_USER_INFO p on p.USER_CODE=m.USER_CODE"
                        + " where m.TOP_UNIT=? and m.USER_CODE=? and m.UNIT_CODE=?"
                        + " and u.UNIT_STATUS='T' and p.USER_STATUS='T'",
                new Object[]{topUnit, userCode, unitCode}), 0) > 0;
    }

    public List<UserUnit> listActiveUnitUsers(String topUnit, String unitCode) {
        return listObjectsBySql("select m.* from F_USER_UNIT m"
                        + " join F_UNIT_INFO u on u.UNIT_CODE=m.UNIT_CODE and u.TOP_UNIT=m.TOP_UNIT"
                        + " join F_USER_INFO p on p.USER_CODE=m.USER_CODE"
                        + " where m.TOP_UNIT=? and m.UNIT_CODE=? and u.UNIT_STATUS='T' and p.USER_STATUS='T'",
                new Object[]{topUnit, unitCode});
    }

    /** Lock the effective relationship during initialization; administrator roles are irrelevant. */
    public boolean lockDirectMembership(String topUnit, String userCode, String unitCode) {
        List<?> rows = DatabaseOptUtils.listObjectsBySql(this,
                "select m.USER_UNIT_ID from F_USER_UNIT m"
                        + " join F_UNIT_INFO u on u.UNIT_CODE=m.UNIT_CODE and u.TOP_UNIT=m.TOP_UNIT"
                        + " join F_USER_INFO p on p.USER_CODE=m.USER_CODE"
                        + " where m.TOP_UNIT=? and m.USER_CODE=? and m.UNIT_CODE=?"
                        + " and u.UNIT_STATUS='T' and p.USER_STATUS='T' order by m.USER_UNIT_ID for update",
                new Object[]{topUnit, userCode, unitCode});
        return rows != null && !rows.isEmpty();
    }

    @Transactional
    public List<UserUnit> listUserUnits(String topUnit, String userCode) {
        return listObjectsByProperties(CollectionsOpt.createHashMap("topUnit", topUnit,
                "userCode", userCode));

    }

    @Transactional
    public void deleteUserUnitByUser(String topUnit, String userCode) {
        super.deleteObjectsByProperties(CollectionsOpt.createHashMap("topUnit", topUnit,
                "userCode", userCode));
    }

    /**
     * 统计单位下的用户数量
     * @param topUnit 租户信息
     * @return 用户个数
     */
    public int countUserByTopUnit(String topUnit) {
        String sql = " SELECT COUNT(DISTINCT USER_CODE) as USER_COUNTS FROM F_USER_UNIT A WHERE A.TOP_UNIT = ? ";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                this, sql, new Object[]{topUnit}), 0);
    }

    @Transactional
    public int countUserUnitByUser(String topUnit, String userCode) {
        String sql = " SELECT COUNT(*) as USER_COUNTS FROM F_USER_UNIT A " +
                " WHERE A.TOP_UNIT = ? and  A.USER_CODE = ?";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                this, sql, new Object[]{topUnit, userCode}), 0);
    }

    @Transactional
    public int countUserUnitByUnit(String unitCode) {
        String sql = " SELECT COUNT(*) as USER_COUNTS FROM F_USER_UNIT A WHERE A.UNIT_CODE = ?";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                this, sql, new Object[]{unitCode}), 0);
    }

    public List<String> listUserTenantCodes(String userCode) {
        String sql = " SELECT DISTINCT TOP_UNIT FROM F_USER_UNIT WHERE USER_CODE = ? ";
        List<Object[]> objects =DatabaseOptUtils.listObjectsBySql(this, sql, new Object[]{userCode});
        List<String> topUnits = new ArrayList<>();
        if(objects != null && !objects.isEmpty()){
            for (Object[] obj : objects){
                String topUnit = StringBaseOpt.castObjectToString(obj[0]);
                if(StringUtils.isNotBlank(topUnit)) {
                    topUnits.add(topUnit);
                }
            }
        }
        return topUnits;
    }

}
