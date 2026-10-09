package net.locode.platform.foundation.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.foundation.po.OptFlowNoPool;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Repository;

import java.util.Date;
import java.util.List;
import java.util.Map;

@Repository("optFlowNoPoolDao")
public class OptFlowNoPoolDao extends BaseDaoImpl<OptFlowNoPool, JSONObject> {

    public static final Logger logger = LoggerFactory.getLogger(OptFlowNoPoolDao.class);

    public OptFlowNoPool getFlowNoPoolById(String ownerCode, Date codeDate, String codeCode, Long curNo) {
        return super.getObjectById(CollectionsOpt.createHashMap(
                "ownerCode", ownerCode,
                "codeDate", codeDate,
                "codeCode", codeCode,
                "curNo", curNo
        ));
    }

    public void deleteObjectById(String ownerCode, Date codeDate, String codeCode, Long curNo) {
        super.deleteObjectById(CollectionsOpt.createHashMap(
                "ownerCode", ownerCode,
                "codeDate", codeDate,
                "codeCode", codeCode,
                "curNo", curNo
        ));
    }

    public long fetchFirstLsh(String ownerCode, String codeCode,
                              Date codeBaseDate) {
        Long lsh = NumberBaseOpt.castObjectToLong(DatabaseOptUtils.getScalarObjectQuery(this,
                "select min(CUR_NO) as MinNo from f_opt_flow_no_pool" +
                " where OWNER_CODE = ? and CODE_CODE = ? and CODE_DATE = ?",
                new Object[]{ownerCode,codeCode,codeBaseDate }));
        return lsh == null ? 0L: lsh;
    }


    public void saveNewFlowNoPool(OptFlowNoPool optFlowNoPool){
        super.saveNewObject(optFlowNoPool);
    }

    public List<OptFlowNoPool> listLshInPool(Map<String, Object> filterMap, PageDesc pageDesc){
        JSONArray jsonArray = listObjectsByPropertiesAsJson(filterMap, pageDesc);
        List<OptFlowNoPool> list = jsonArray.toList(OptFlowNoPool.class);
        if(list!=null && !list.isEmpty()){
            return  list;
        }
        return null;
    }
}
