package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.workflow.po.FlowStageDefine;
import org.springframework.stereotype.Repository;


@Repository
public class FlowStageDefineDao extends BaseDaoImpl<FlowStageDefine, JSONObject> {

    public FlowStageDefine getStageDefineById(String moduleId, String stageCode){
        return this.getObjectByProperties(CollectionsOpt.createHashMap("moduleId", moduleId,
                 "stageCode",stageCode));
    }
}
