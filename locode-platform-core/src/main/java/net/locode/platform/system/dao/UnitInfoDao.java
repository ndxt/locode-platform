package net.locode.platform.system.dao;

import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.orm.OrmDaoUtils;
import com.centit.support.database.utils.ParamsDrivenSQL;
import com.centit.support.database.utils.QueryAndParams;
import net.locode.platform.system.po.UnitInfo;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("unitInfoDao")
public class UnitInfoDao extends BaseDaoImpl<UnitInfo, String> {

    public static final Logger logger = LoggerFactory.getLogger(UnitInfoDao.class);

    /** Serialize first-open initialization for one real institution without another lock table. */
    public UnitInfo getUnitByIdForUpdate(String unitCode) {
        List<UnitInfo> rows = listObjectsBySql("select * from F_UNIT_INFO where UNIT_CODE=? for update",
                new Object[]{unitCode});
        return rows == null || rows.isEmpty() ? null : rows.get(0);
    }

    @Override
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>(10);
        filterField.put(CodeBook.SELF_ORDER_BY, " UNIT_ORDER, UNIT_CODE ");
        filterField.put("(STARTWITH)unitPath", CodeBook.LIKE_HQL_ID);
        return filterField;
    }

    @Transactional
    public void saveNewUnitInfo(UnitInfo unitInfo){
        super.saveNewObject(unitInfo);
        if(StringUtils.isNotBlank(unitInfo.getParentUnit())) {
            UnitInfo parentUnit = super.getObjectById(unitInfo.getParentUnit());
            if(parentUnit != null){
                unitInfo.setUnitPath(parentUnit.getUnitPath() + "/" + unitInfo.getUnitCode());
            } else {
                unitInfo.setUnitPath("/" + unitInfo.getUnitCode());
            }
        } else {
            unitInfo.setUnitPath("/" + unitInfo.getUnitCode());
        }
        super.updateObject(new String[] {"unitPath"} , unitInfo);
    }
    @Transactional
    public List<UnitInfo> listUserTopUnits(String userCode){
        String sql = "select a.* " +
                "from F_UNIT_INFO a join F_USER_UNIT b on (a.UNIT_CODE = b.UNIT_CODE) " +
                "where b.USER_CODE =? and CONCAT('/',a.UNIT_CODE) = a.UNIT_PATH";
        return getJdbcTemplate().execute(
                (ConnectionCallback<List<UnitInfo>>) conn ->
                        OrmDaoUtils.queryObjectsByParamsSql(conn, sql ,
                                new Object[]{userCode}, UnitInfo.class));
    }

    @Transactional
    public List<UnitInfo> listAllTopUnits() {
        String sql = "select a.* from F_UNIT_INFO a where CONCAT('/',a.UNIT_CODE) = a.UNIT_PATH";
        return getJdbcTemplate().execute(
                (ConnectionCallback<List<UnitInfo>>) conn ->
                        OrmDaoUtils.queryObjectsByParamsSql(conn, sql, null, UnitInfo.class));
    }

    @Transactional
    public UnitInfo getUnitByWord(String topUnit, String unitWord) {
        if(StringUtils.isBlank(unitWord)) return null;
        return super.getObjectByProperties(CollectionsOpt.createHashMap("topUnit", topUnit, "unitWord", unitWord));
    }

    @Transactional
    public List<UnitInfo> listSubUnits(String unitCode){
        if(StringUtils.isBlank(unitCode)) return null;
        return super.listObjectsByProperties(CollectionsOpt.createHashMap("parentUnit", unitCode));
    }

    @Transactional
    public List<UnitInfo> listSubUnitsByUnitPath(String unitPath){
        if(StringUtils.isBlank(unitPath)) return null;
        return listObjectsByProperties(CollectionsOpt.createHashMap("unitPath", unitPath+"/%" ));
    }

    /**
     * 根据名称获取同级机构
     * @param unitName 机构名称
     * @param parentCode 父类代码
     * @param unitCode 结构代码
     * @return UnitInfo 机构信息
     */
    public boolean isUniqueName(String unitName, String parentCode, String unitCode) {
        String sql = "select count(*) as hasSameNameUnit from F_UNIT_INFO u " +
                "where  u.UNIT_NAME = :unitName and" +
                " u.PARENT_UNIT = :parentUnit [ :unitCode | and u.UNIT_CODE <> :unitCode ]";
        Map<String, Object> filerMap = CollectionsOpt.createHashMap("unitName", unitName, "parentUnit", parentCode, "unitCode", unitCode);
        QueryAndParams queryAndParams = QueryAndParams.createFromQueryAndNamedParams(ParamsDrivenSQL.translateQuery(sql, filerMap));
        logger.info("sql: {},参数：unitName={},parentCode={},unitCode={}",queryAndParams.getQuery(),unitName,parentCode,unitCode);
        return NumberBaseOpt.castObjectToInteger(
                DatabaseOptUtils.getScalarObjectQuery(this, queryAndParams.getQuery(),queryAndParams.getParams()))>0;
    }

    /**
     * 根据PARENT_UNIT和UNIT_ORDER获取同级机构
     * @param parentUnit 机构名称
     * @param unitOrder 父类代码
     * @return UnitInfo 机构信息
     */
    public Integer isExistsUnitByParentAndOrder(String parentUnit, long unitOrder) {
        String sql = "select count(*) as existUnit " +
                "from F_UNIT_INFO u " +
                "where u.UNIT_ORDER = :unitOrder and u.PARENT_UNIT = :parentUnit ";
        Object object = DatabaseOptUtils.getScalarObjectQuery(this, sql, CollectionsOpt.createHashMap(
                "unitOrder", unitOrder, "parentUnit", parentUnit));
        return NumberBaseOpt.castObjectToInteger(object);
    }

    /**
     * 统计租户下机构个数
     * @param topUnit 用户租户
     * @return 机构个数
     */
    public int countUnitByTopUnit(String topUnit) {
        String sql = " SELECT COUNT(1) COUNT FROM F_UNIT_INFO WHERE 1=1 AND UNIT_STATUS = 'T'  [  :topUnit | AND TOP_UNIT = :topUnit ] ";
        Map<String, Object> params  = StringUtils.isBlank(topUnit)? new HashMap<>():CollectionsOpt.createHashMap("topUnit",topUnit);
        QueryAndParams queryAndParams = QueryAndParams.createFromQueryAndNamedParams(ParamsDrivenSQL.translateQuery(sql, params));
        logger.info("sql: {},参数：{}",queryAndParams.getQuery(),topUnit);
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this, queryAndParams.getQuery(),queryAndParams.getParams()));
    }

}
