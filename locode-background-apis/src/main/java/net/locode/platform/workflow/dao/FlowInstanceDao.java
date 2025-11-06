package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.po.FlowInstance;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("flowInstanceDao")
public class FlowInstanceDao extends BaseDaoImpl<FlowInstance, String> {
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("flowInstIds" , "flow_Inst_Id in (:flowInstIds)");
        filterField.put("(date)createTimeBeg",
                " createTime>= :createTimeBeg");
        filterField.put("(date)createTimeEnd",
                " createTime<= createTimeEnd  ");
        filterField.put("(date)lastUpdateTime" , "lastUpdateTime = :lastUpdateTime");
        filterField.put("flowOptName" , CodeBook.LIKE_HQL_ID);
        filterField.put("flowOptTag" , CodeBook.LIKE_HQL_ID);
        filterField.put("(long)nodeId" , "flowInstId in (select flowInstId from NodeInstance where nodeState='N' and nodeId=:nodeId)" );
        filterField.put("optApiId", "flowInstId in "+
                "(select a.flowInstId from NodeInstance a,NodeInfo b where a.nodeId=b.nodeId and a.nodeState='N' and b.optApiId=:optApiId)" );

        filterField.put(CodeBook.SELF_ORDER_BY , "createTime desc, flowInstId desc");
        return filterField;
    }

    @Transactional
    public List<FlowInstance> listExpireFlowInstance() {
        return this.listObjectsByFilter(" where deadline_time < ? and inst_State='N'" +
                        " and (TIMER_STATUS='T' or TIMER_STATUS='W') ",
                new Object[]{DatetimeOpt.currentUtilDate()});
    }

    @Transactional
    public List<FlowInstance> listWarningFLowInstance() {
        return this.listObjectsByFilter(" where warning_time < ? and inst_State='N' and TIMER_STATUS='T'",
                new Object[]{DatetimeOpt.currentUtilDate()});
    }

    @Transactional
    public void updtFlowTimerStatus(String flowInstId, String state) {
        String sql = "update f_flow_instance set TIMER_STATUS = ? where FLOW_INST_ID = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{ state, flowInstId});
    }

    /**
     * 查询某人操作定时任务的流程
     * @param userCode
     * @param timerStatus
     * @return
     */
    @Transactional
    public List<FlowInstance> listFlowInstByTimerStatus(String userCode, String timerStatus, PageDesc pageDesc){
        return super.listObjectsByFilterAsJson(
                " where last_Update_User = ? and TIMER_STATUS =? order by last_Update_Time ",
                new Object[]{userCode,timerStatus},pageDesc).toJavaList(FlowInstance.class);
    }

    /**
     * 检查节点是否有其他没有提交的子流程
     * @param nodeInstId 父流程 ID
     * @param curSubFlowId 子流程ID
     * @return 数量
     */
    @Transactional
    public long calcOtherSubflowSum(String nodeInstId,String curSubFlowId){
        String baseSql = "select count(1) as otherFlows from f_flow_instance  "
                + "where INST_STATE='N' and IS_SUB_INST='Y' "
                + " and PRE_NODE_INST_ID = ? and FLOW_INST_ID <> ?";//大小于
        Object obj = DatabaseOptUtils.getScalarObjectQuery(this, baseSql, new Object[]{nodeInstId, curSubFlowId});
        return NumberBaseOpt.castObjectToLong(obj, 0L);
    }

    @Transactional
    public void updateFlowInstModuleInfo(String flowInstId, String flowOptName,String flowOptTag){
        String sql="update f_flow_instance set FLOW_OPT_NAME=?, FLOW_OPT_TAG=? where FLOW_INST_ID=?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{flowOptName,flowOptTag,flowInstId});
    }

    @Transactional
    public void updateFlowInstOptName(String flowInstId, String flowOptName){
        String sql="update f_flow_instance set FLOW_OPT_NAME=? where FLOW_INST_ID=?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{flowOptName,flowInstId});
    }

    @Transactional
    public void updateFlowInstModuleInfoAndUser(String flowInstId, String flowOptName,String flowOptTag,String userCode,String unitCode){
        String sql="update f_flow_instance set FLOW_OPT_NAME=?, FLOW_OPT_TAG=?, user_code=?, unit_code=? where FLOW_INST_ID=?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{flowOptName,flowOptTag,userCode,unitCode,flowInstId});
    }

    public List<FlowInstance> listAllFlowInstByOptTag(String flowOptTag) {
        return this.listObjectsByFilter("where FLOW_OPT_TAG=? ",
                new Object[]{flowOptTag});
    }

    public void updtFlowInstInfo(FlowInstance wfFlowInst) {
        String sql="update f_flow_instance set INST_STATE=?, " +
                "LAST_UPDATE_TIME=?, LAST_UPDATE_USER=? where FLOW_INST_ID=?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{wfFlowInst.getInstState(),
                wfFlowInst.getLastUpdateTime(),wfFlowInst.getLastUpdateUser(),wfFlowInst.getFlowInstId()});
    }

    /**
     * 统计工作流实例个数
     * @param flowCodes 流程代码
     * @return
     */
    public JSONArray countFlowInstances(List<String> flowCodes){
        String sql = "SELECT FLOW_CODE, count(1) as flow_count FROM f_flow_instance " +
                "WHERE FLOW_CODE in (:flowCode) GROUP BY FLOW_CODE";
        return DatabaseOptUtils.listObjectsByNamedSqlAsJson(this, sql,
                CollectionsOpt.createHashMap("flowCode", flowCodes));
    }
}
