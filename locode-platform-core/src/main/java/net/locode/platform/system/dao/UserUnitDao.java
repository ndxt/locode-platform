package net.locode.platform.system.dao;

import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.orm.OrmDaoUtils;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.system.po.UserUnit;
import org.apache.commons.lang3.StringUtils;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("userUnitDao")
public class UserUnitDao extends BaseDaoImpl<UserUnit, String> {

    @Override
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>(20);
        filterField.put("unitCode", CodeBook.EQUAL_HQL_ID);
        filterField.put("userStation", CodeBook.EQUAL_HQL_ID);
        filterField.put("userRank", CodeBook.EQUAL_HQL_ID);
        filterField.put("userCode", CodeBook.EQUAL_HQL_ID);
        filterField.put("isPrimary", CodeBook.EQUAL_HQL_ID);
        filterField.put("unitName", CodeBook.LIKE_HQL_ID);
        filterField.put("topUnit", CodeBook.EQUAL_HQL_ID);
        filterField.put("relType", CodeBook.EQUAL_HQL_ID);
        filterField.put("(like)userName", "user_code in (select us.USER_CODE from F_USER_INFO us where" +
                " us.USER_NAME like :userName)");
        filterField.put("isValid", "user_code in (select us.USER_CODE from F_USER_INFO us where " +
                "us.IS_VALID = :isValid)");
        filterField.put("userType", "user_code in (select us.USER_CODE from F_USER_INFO us where " +
            "us.user_type = :userType)");
        filterField.put("(STARTWITH)unitPath","UNIT_CODE IN (select UNIT_CODE from F_UNIT_INFO where UNIT_PATH like :unitPath)]");
        filterField.put(CodeBook.SELF_ORDER_BY, "userOrder asc");
        return filterField;
    }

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

    @Transactional
    public boolean isInUnit(String unitCode, String userCode) {
       return NumberBaseOpt.castObjectToInteger(
               DatabaseOptUtils.getScalarObjectQuery(this, " SELECT COUNT(1) FROM F_USER_UNIT WHERE UNIT_CODE = ? AND USER_CODE = ? ",
               new Object[]{unitCode, userCode}) , 0) > 0;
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

    public List<UserUnit> querySubUserUnits(Map<String, Object> filterDescMap, PageDesc pageDesc) {
        String sql = "select count(*) FROM F_USER_UNIT WHERE 1=1 " +
            "[:(STARTWITH)unitPath | and UNIT_CODE IN (select UNIT_CODE from F_UNIT_INFO where UNIT_PATH like :unitPath)]"+
            "[:(like)userName | and USER_CODE in (select USER_CODE from F_USER_INFO where USER_NAME like :userName or LOGIN_NAME like :userName)]" +
            "[:isValid | and USER_CODE in (select us.USER_CODE from F_USER_INFO us where us.USER_STATUS = :isValid)]"+
            "[:userCode | and USER_CODE = :userCode]"+
            "[:relType | and rel_type = :relType]";

        QueryAndNamedParams qap = QueryUtils.translateQuery(sql, filterDescMap);
        Integer rowCount = jdbcTemplate.execute(
            (ConnectionCallback<Integer>) conn ->
                OrmDaoUtils.fetchObjectsCount(conn, qap.getQuery(), qap.getParams()));
        pageDesc.setTotalRows(rowCount);

        sql = "select USER_UNIT_ID, UNIT_CODE, USER_CODE, REL_TYPE, USER_STATION, USER_RANK, RANK_MEMO, USER_ORDER, " +
            "LAST_UPDATE_TIME, CREATE_TIME, CREATOR, LAST_UPDATOR " +
            "FROM F_USER_UNIT WHERE 1=1 " +
            "[:(STARTWITH)unitPath | and UNIT_CODE IN (select UNIT_CODE from F_UNIT_INFO where UNIT_PATH like :unitPath)]"+
            "[:(like)userName | and USER_CODE in (select USER_CODE from F_USER_INFO where USER_NAME like :userName or LOGIN_NAME like :userName)]" +
            "[:isValid | and USER_CODE in (select us.USER_CODE from F_USER_INFO us where us.USER_STATUS = :isValid)]"+
            "[:userCode | and USER_CODE = :userCode]"+
            "[:relType | and rel_type = :relType]";

        String selfOrderBy = GeneralJsonObjectDao.fetchSelfOrderSql(sql, filterDescMap);
        if (StringUtils.isNotBlank(selfOrderBy)) {
          sql = QueryUtils.removeOrderBy(sql) + " order by " + selfOrderBy;
        }
        QueryAndNamedParams qap2 = QueryUtils.translateQuery(sql, filterDescMap);
        return jdbcTemplate.execute(
          /** 这个地方可以用replaceField 已提高效率
           *  pageDesc.setTotalRows(OrmDaoUtils.fetchObjectsCount(conn,
           QueryUtils.buildGetCountSQLByReplaceFields(qap.getSql()),qap.getParams()));
           * */
          (ConnectionCallback<List<UserUnit>>) conn -> OrmDaoUtils
            .queryObjectsByNamedParamsSql(conn, qap2.getQuery(), qap2.getParams(), (Class<UserUnit>) getPoClass(),
              pageDesc.getRowStart(), pageDesc.getPageSize()));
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
        String sql = " SELECT DISTINCT TOP_UNIT FROM F_USER_UNIT WHERE USER_CODE = :userCode ";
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
