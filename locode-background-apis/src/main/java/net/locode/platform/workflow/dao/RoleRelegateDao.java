package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.workflow.po.RoleRelegate;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
public class RoleRelegateDao extends BaseDaoImpl<RoleRelegate, String> {
    //public static final Logger logger = LoggerFactory.getLogger(RoleRelegateDao.class);

    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("(date)relegateTime", "relegateTime < :relegateTime");
        filterField.put("(date)expireTime", "expireTime > :expireTime");
        filterField.put("grantDesc", CodeBook.LIKE_HQL_ID);
        filterField.put(CodeBook.SELF_ORDER_BY, "recordDate desc");
        return filterField;
    }

    @Transactional
    public void saveObject(RoleRelegate roleRelegate) {
        if (StringUtils.isBlank(roleRelegate.getRelegateId())) {
            roleRelegate.setRelegateId(UuidOpt.getUuidAsString22());
        }
        super.mergeObject(roleRelegate);
    }

    public JSONArray listRelegateListByUser(Map<String, Object> filterMap, PageDesc pageDesc) {
        String querySql = "select a.RELEGATE_NO, a.GRANTOR, a.GRANTEE, a.IS_VALID, a.RELEGATE_TIME," +
            " a.EXPIRE_TIME, a.UNIT_CODE, a.ROLE_TYPE, a.ROLE_CODE, a.GRANT_DESC," +
            " a.RECORDER, a.RECORD_DATE, a.MODULE_ID, b.OPT_NAME, a.TOP_UNIT " +
                //f_opt_info --> F_MODULE_INFO
            "from f_role_relegate a left join F_MODULE_INFO b on a.MODULE_ID = b.MODULE_ID " +
            " where (a.EXPIRE_TIME is null or a.EXPIRE_TIME> :today) " +
            " [:grantor | and a.GRANTOR= :grantor ] " +
            " [:grantee | and a.GRANTEE= :grantee ] " +
            " [:roleType | and a.ROLE_TYPE= :roleType ] " +
            " [:roleCode | and a.ROLE_CODE= :roleCode ] " +
            " [:topUnit | and a.TOP_UNIT= :topUnit ] " +
            " [:moduleId | and a.MODULE_ID= :moduleId ] " +
            " ORDER BY a.GRANTEE, a.RELEGATE_TIME, a.EXPIRE_TIME, a.RECORD_DATE DESC ";

        QueryAndNamedParams qap = QueryUtils.translateQuery( querySql, filterMap);
        qap.addParam("today", DatetimeOpt.currentUtilDate());
        return DatabaseOptUtils.listObjectsByNamedSqlAsJson(this, qap.getQuery(),
            qap.getParams(), pageDesc);
    }

    public List<RoleRelegate> listGranteeListByRank(String grantor, String unitCode, String userRank) {
        return this.listObjectsByFilter(" where GRANTOR = ?  and (UNIT_CODE is null or UNIT_CODE = ?)" +
                "and (ROLE_CODE is null or ROLE_CODE = ?)  " +
                "and RELEGATE_TIME < ? and( EXPIRE_TIME is null or EXPIRE_TIME> ?)",
            new Object[]{grantor, unitCode, userRank, DatetimeOpt.currentUtilDate(), DatetimeOpt.currentUtilDate() });
    }

    public int checkGrantee(String grantor, String grantee, String unitCode, String userRank) {
        return NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery (
            this,"select count(*) as granted from f_role_relegate where " +
                "GRANTOR = ? and GRANTEE = ? and (UNIT_CODE is null or UNIT_CODE = ?)" +
                "and (ROLE_CODE is null or ROLE_CODE = ?)  " +
                "and RELEGATE_TIME < ? and( EXPIRE_TIME is null or EXPIRE_TIME> ?)",
            new Object[]{grantor, grantee, unitCode, userRank, DatetimeOpt.currentUtilDate(), DatetimeOpt.currentUtilDate()}), 0);
    }

    public void deleteOptRelegate(String grantor, String grantee) {
        DatabaseOptUtils.doExecuteSql(this,
            "delete from f_role_relegate where GRANTOR = ? and GRANTEE = ? " +
                " and( EXPIRE_TIME is null or EXPIRE_TIME> ?)",
            new Object[]{grantor, grantee, DatetimeOpt.currentUtilDate()});
    }
}
