package net.locode.platform.workflow.dao;

import com.alibaba.fastjson.JSONObject;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.workflow.po.FlowOrganize;
import net.locode.platform.workflow.po.FlowWorkTeam;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
public class FlowWorkTeamDao extends BaseDaoImpl<FlowWorkTeam, JSONObject> {
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("authDesc", CodeBook.LIKE_HQL_ID);
        filterField.put(CodeBook.SELF_ORDER_BY, "userOrder");
        return filterField;
    }

    public FlowWorkTeam getFlowWorkTeamById(String flowInstId, String userCode, String roleCode){
        return this.getObjectById(CollectionsOpt.createHashMap(
                "flowInstId", flowInstId,  "userCode" , userCode, "roleCode" , roleCode));
    }

    @Transactional
    public void deleteFlowWorkTeam(String flowInstId, String roleCode) {
        List<FlowWorkTeam> team = listFlowWorkTeamByRole(flowInstId, roleCode);
        if (team == null || team.isEmpty())
            return;
        for (FlowWorkTeam t : team)
            this.deleteObject(t);
        //DatabaseOptUtils.doExecuteHql(this,"delete WfTeam where id.flowInstId=? and id.roleCode=?",new Object[]{flowInstId, roleCode});
    }

    @Transactional
    public List<FlowWorkTeam> listFlowWorkTeam(String flowInstId) {
        return this.listObjectsByFilter("where flow_Inst_Id = ? order by role_Code, user_Order",
            new Object[]{flowInstId});
    }

    @Transactional
    public List<FlowWorkTeam> listFlowWorkTeam(List<String> flowInstIds) {
        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("flowInstIds", flowInstIds.toArray());
        return this.listObjectsByFilter("where FLOW_INST_ID in (:flowInstIds) order by role_Code, user_Order", filterMap);
    }

    /**
     * 链接 F_Userinfo 是为了排序
     *
     * @param flowInstId
     * @param roleCode
     * @return
     */
    @SuppressWarnings("unchecked")
    @Transactional
    public List<FlowWorkTeam> listFlowWorkTeamByRole(String flowInstId, String roleCode) {
        return this.listObjectsByFilter("where flow_Inst_Id = ? and role_Code = ? order by user_Order", new Object[]{flowInstId, roleCode});
    }

    @Transactional
    public List<FlowWorkTeam> listFlowWorkTeamByRole(String flowInstId, String roleCode, String runToken) {
        return this.listObjectsByFilter("where flow_Inst_Id = ? and role_Code = ? and RUN_TOKEN = ? " +
            "order by user_Order", new Object[]{flowInstId, roleCode, runToken});
    }


    /**
     * 链接 F_Userinfo 是为了排序
     *
     * @param flowInstId
     * @param roleCode
     * @param authdesc
     * @return
     */
    @SuppressWarnings("unchecked")
    @Transactional
    public List<FlowWorkTeam> listFlowWorkTeam(String flowInstId, String roleCode, String authdesc) {
        return this.listObjectsByFilter("where flow_Inst_Id = ? and role_Code = ? and auth_Desc = ? " +
            "order by user_Order", new Object[]{flowInstId, roleCode, authdesc});
    }
}
