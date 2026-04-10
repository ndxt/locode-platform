package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.workflow.po.FlowInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Repository
public class FlowInfoDao extends BaseDaoImpl<FlowInfo, JSONObject> {
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("flowName" , CodeBook.LIKE_HQL_ID);
        filterField.put("flowDesc" , CodeBook.LIKE_HQL_ID);
        filterField.put(CodeBook.SELF_ORDER_BY, "flowVersion DESC, flowPublishTime DESC, flowCode DESC");
        return filterField;
    }

    public int getLastVersion(String flowCode){
        String sql = "select max(t.FLOW_VERSION) from f_flow_define t where t.FLOW_CODE = ?";
        Object obj = DatabaseOptUtils.getScalarObjectQuery(this, sql, new Object[]{flowCode});
        return NumberBaseOpt.castObjectToInteger(obj, 0);
    }

    public List<FlowInfo> getAllVersionFlowsByCode(String wfCode, PageDesc pageDesc){
        return this.listObjectsByProperties(
                CollectionsOpt.createHashMap("flowCode", wfCode,
                "flowState_ne", "D"), pageDesc  );
    }

    public FlowInfo getLastVersionFlowByCode(String flowCode){
        int lVer = getLastVersion(flowCode);
        return this.getObjectById(CollectionsOpt.createHashMap(
                "flowVersion", lVer, "flowCode", flowCode));
    }

    public FlowInfo getFlowDefineById(String flowCode, Integer version)
    {
        return super.getObjectById(CollectionsOpt.createHashMap(
                "flowVersion", version, "flowCode", flowCode));
    }

    public FlowInfo getFlowDefineWithReferencesById(String flowCode, Integer version)
    {
        return super.getObjectWithReferences(CollectionsOpt.createHashMap(
                "flowVersion", version, "flowCode", flowCode));
    }


    public List<FlowInfo> listFlowsByAppId(String applicationId, String wfstate){
        return this.listObjectsByProperties(
                Map.of("applicationId", applicationId, "flowState", wfstate));
    }


    public Map<String, String> listFlowCodeNameMap(){
        String sql = "SELECT FLOW_CODE, FLOW_NAME FROM f_flow_define where flow_version=0" ;
        List<Object[]> codeNameData = DatabaseOptUtils.listObjectsBySql(this, sql);
        Map<String, String> codeNameMap = new HashMap<>();
        if(codeNameData!=null){
            for(Object[] codeName : codeNameData){
                codeNameMap.put(StringBaseOpt.castObjectToString(codeName[0]),
                    StringBaseOpt.castObjectToString(codeName[1]));
            }
        }
        return codeNameMap;
    }

    public List<FlowInfo> listFlowDraftByModule(String moduleId){
        String sql = " WHERE f.module_id = ? and f.flow_version = 0 AND f.IS_DELETED = 'F'  order by f.FLOW_NAME" ;
        return this.listObjectsByFilter(sql, new Object[] {moduleId}, "f");
    }

    public List<FlowInfo> listLastVersionFlowByModule(String moduleId){
        String sql =  " join (select flow_code, max(flow_version) as flow_version from" +
                " f_flow_define) fm on (f.flow_code = fm.flow_code and f.flow_version = fm.flow_version)" +
                " WHERE f.module_id = ? AND f.IS_DELETED = 'F' order by f.FLOW_NAME" ;
        return this.listObjectsByFilter(sql, new Object[] {moduleId}, "f");
    }

    public JSONArray listFlowViewByModule(String moduleId, String flowName, PageDesc pageDesc) {
        if(StringUtils.isBlank(flowName)) {
            return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                    "select flow_code, flow_version, FLOW_NAME, FLOW_STATE, IS_DELETED, FLOW_DESC, " +
                            "last_updator, last_update_time from f_flow_define " +
                            "where module_id = ? and IS_DELETED = 'F' and flow_version = 0 order by last_update_time desc",
                    new Object[]{moduleId}, pageDesc);
        }
        return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "select flow_code, flow_version, FLOW_NAME, FLOW_STATE, IS_DELETED, FLOW_DESC, " +
                        "last_updator, last_update_time from f_flow_define " +
                        "where module_id = ? and IS_DELETED = 'F' and FLOW_NAME like ?" +
                        " and flow_version = 0 order by last_update_time desc",
                new Object[]{moduleId, QueryUtils.getMatchString(flowName)}, pageDesc);
    }

    public JSONArray listFlowMapByModules(Set<String> moduleIds) {
        return DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
                "select flow_code, flow_version, FLOW_NAME, FLOW_STATE, IS_DELETED, FLOW_DESC, " +
                        " MODULE_ID, last_updator, last_update_time from f_flow_define " +
                        "where module_id in (:moduleIds) and flow_version = 0 ",
                Map.of("moduleIds", moduleIds) );
    }

    /**
     * 删除流程定义, 只有回收站中的流程才能被删除
     * @param applicationId 应用ID
     * @param flowCode 流程编号
     */
    public void deleteFlowByCode(String applicationId, String flowCode){
        this.deleteObjectsByProperties(CollectionsOpt.createHashMap(
                "applicationId", applicationId, "deleted", "T", "flowCode", flowCode));
    }

    public void moveToRecycleBin(String flowCode){
         DatabaseOptUtils.doExecuteSql(this,
                 "update f_flow_define set IS_DELETED = 'T' where FLOW_CODE = ?",
                 new Object[]{flowCode});
    }

    public void recoverFromRecycleBin(String flowCode){
        DatabaseOptUtils.doExecuteSql(this,
                "update f_flow_define set IS_DELETED = 'F' where FLOW_CODE = ?",
                new Object[]{flowCode});
    }

    public void updateSourceId(String applicationId) {
        DatabaseOptUtils.doExecuteSql(this,
                "update f_flow_define set SOURCE_ID = FLOW_CODE where APPLICATION_ID = ? and SOURCE_ID is null",
                new Object[]{applicationId});
    }

    public void updateSourceIdByModule(String moduleId) {
        DatabaseOptUtils.doExecuteSql(this,
                "update f_flow_define set SOURCE_ID = FLOW_CODE where MODULE_ID = ? and SOURCE_ID is null",
                new Object[]{moduleId});
    }

    public String findSimilarFlow(String applicationId, String moduleId, String sourceId, String flowName) {
        String flowCode = StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select FLOW_CODE from f_flow_define where APPLICATION_ID = ? and SOURCE_ID = ?",
                new Object[]{applicationId, sourceId}));
        if(StringUtils.isNotBlank(flowCode)){
            return flowCode;
        }
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select FLOW_CODE from f_flow_define where APPLICATION_ID = ? " +
                        " and MODULE_ID = ? and SOURCE_ID is null and FLOW_NAME = ?",
                new Object[]{applicationId, moduleId, flowName}));
    }

    public String findApplicationId(String flowCode) {
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select APPLICATION_ID from f_flow_define where FLOW_CODE = ? and flow_version = 0",
                new Object[]{flowCode}));
    }
}
