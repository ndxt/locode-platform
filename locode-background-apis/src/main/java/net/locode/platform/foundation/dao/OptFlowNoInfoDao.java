package net.locode.platform.foundation.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.foundation.po.OptFlowNoInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Repository;

import java.util.Date;

@Repository("optFlowNoInfoDao")
public class OptFlowNoInfoDao extends BaseDaoImpl<OptFlowNoInfo, JSONObject> {

    public static final Logger logger = LoggerFactory.getLogger(OptFlowNoInfoDao.class);
    public OptFlowNoInfo getFlowNoById(String ownerCode, Date codeDate, String codeCode) {
        return super.getObjectById(CollectionsOpt.createHashMap(
                "ownerCode", ownerCode,
                "codeDate", codeDate,
                "codeCode", codeCode
        ));
    }

    public void deleteFlowNoById(String ownerCode, Date codeDate, String codeCode) {
        super.deleteObjectById(CollectionsOpt.createHashMap(
                "ownerCode", ownerCode,
                "codeDate", codeDate,
                "codeCode", codeCode
        ));
    }

    public void saveNewOptFlowNoInfo(OptFlowNoInfo optFlowNoInfo){
        super.saveNewObject(optFlowNoInfo);
    }

    public void updateOptFlowNoInfo(OptFlowNoInfo optFlowNoInfo){
        super.updateObject(optFlowNoInfo);
    }

}
