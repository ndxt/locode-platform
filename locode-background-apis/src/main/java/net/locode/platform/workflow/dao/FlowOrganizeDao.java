package net.locode.platform.workflow.dao;

import com.alibaba.fastjson.JSONObject;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.workflow.po.FlowOrganize;
import net.locode.platform.workflow.po.FlowVariable;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
public class FlowOrganizeDao extends BaseDaoImpl<FlowOrganize, JSONObject> {
    //public static final Logger logger = LoggerFactory.getLogger(WfOrganizeDao.class);

    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("authDesc", CodeBook.LIKE_HQL_ID);
        filterField.put(CodeBook.SELF_ORDER_BY, "unitOrder");
        return filterField;
    }

    @Transactional
    public FlowOrganize getFlowOrganizeById(String flowInstId, String unitCode, String roleCode){
        return this.getObjectById(CollectionsOpt.createHashMap(
                "flowInstId", flowInstId,  "unitCode" , unitCode, "roleCode" , roleCode));
    }

    @Transactional
    public void deleteFlowOrganizeById(String flowInstId, String unitCode, String roleCode){
        this.deleteObjectById(CollectionsOpt.createHashMap(
                "flowInstId", flowInstId,  "unitCode" , unitCode, "roleCode" , roleCode));
    }

    @Transactional
    public void deleteFlowOrganize(String flowInstId, String roleCode) {
        this.deleteObjectsByProperties(CollectionsOpt.createHashMap("flowInstId", flowInstId, "roleCode", roleCode));
    }


    @Transactional
    public List<FlowOrganize> listFlowOrganize(String flowInstId) {
        return this.listObjectsByFilter("where FLOW_INST_ID = ? order by UNIT_ORDER",
            new Object[]{flowInstId});
    }

    @Transactional
    public List<FlowOrganize> listFlowOrganize(List<String> flowInstIds) {
        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("flowInstIds", flowInstIds.toArray());
        return this.listObjectsByFilter("where FLOW_INST_ID in (:flowInstIds) order by UNIT_ORDER", filterMap);
    }

    @Transactional
    public List<FlowOrganize> listFlowOrganizeByRole(String flowInstId, String roleCode) {
        return this.listObjectsByFilter("where FLOW_INST_ID = ? and ROLE_CODE = ? order by UNIT_ORDER",
            new Object[]{flowInstId, roleCode});
    }

}
