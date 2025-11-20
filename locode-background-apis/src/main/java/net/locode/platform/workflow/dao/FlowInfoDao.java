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
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.workflow.po.FlowInfo;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
public class FlowInfoDao extends BaseDaoImpl<FlowInfo, JSONObject> {
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("flowName" , CodeBook.LIKE_HQL_ID);
        filterField.put("flowDesc" , CodeBook.LIKE_HQL_ID);
        filterField.put(CodeBook.SELF_ORDER_BY, "flowVersion DESC, flowPublishDate DESC, flowCode DESC");
        return filterField;
    }

    @Transactional
    public long getLastVersion(String flowCode){
        String sql = "select max(t.FLOW_VERSION) from f_flow_define t where t.FLOW_CODE = ?";
        Object obj = DatabaseOptUtils.getScalarObjectQuery(this, sql, new Object[]{flowCode});
        return NumberBaseOpt.castObjectToLong(obj, 0L);
    }

    @Transactional
    public List<FlowInfo> getAllVersionFlowsByCode(String wfCode, PageDesc pageDesc){
        return this.listObjectsByProperties(
                CollectionsOpt.createHashMap("flowCode", wfCode,
                "flowState_ne", "D"), pageDesc  );
    }
    @Transactional
    public FlowInfo getLastVersionFlowByCode(String flowCode){
        long lVer = getLastVersion(flowCode);
        return this.getObjectById(CollectionsOpt.createHashMap(
                "flowVersion", lVer, "flowCode", flowCode));
    }

    @Transactional
    public FlowInfo getFlowDefineById(String flowCode, Long version)
    {
        return super.getObjectById(CollectionsOpt.createHashMap(
                "flowVersion", version, "flowCode", flowCode));
    }
    @Transactional
    public FlowInfo getFlowDefineWithReferencesById(String flowCode, Long version)
    {
        return super.getObjectWithReferences(CollectionsOpt.createHashMap(
                "flowVersion", version, "flowCode", flowCode));
    }

    @Transactional
    public List<FlowInfo> listFlowsByAppId(String applicationId, String wfstate){
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("applicationId", applicationId,"flowState", wfstate));
    }

    @Transactional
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

    @Transactional
    public List<FlowInfo> listLastVersionFlowByModule(String moduleId){
        String sql =  " join (select flow_code, max(flow_version) as flow_version from" +
                " f_flow_define) fm on (f.flow_code = fm.flow_code and f.flow_version = fm.flow_code)" +
                " WHERE a.module_id = ? AND flow_state != 'D'  order by FLOW_NAME" ;
        return this.listObjectsByFilter(sql, new Object[] {moduleId}, "f");
    }

    @Transactional
    public List<FlowInfo> listLastVersionFlows(
            Map<String, Object> filterMap, PageDesc pageDesc) {

        String sql =  "select f.FLOW_VERSION, f.FLOW_CODE, f.FLOW_NAME, f0.FLOW_STATE, f.FLOW_DESC, f.FLOW_JSON_DESC," +
                "f. FLOW_PUBLISH_TIME, f.MODULE_ID, f.TIME_LIMIT " +
                " from f_flow_define f  join (select flow_code, max(flow_version) as flow_version from" +
                " f_flow_define) fm on (f.flow_code = fm.flow_code and f.flow_version = fm.flow_code)" +
                " left join f_flow_opt_define f0 on (f.flow_code = f0.flow_code and f0.flow_version = 0) " +
            " where 1=1 " +
            " [:flowState| and f0.FLOW_STATE = :flowState ] " +
            " [:(like)flowName| and f.FLOW_NAME like :flowName ] " +
            " [:flowCode| and f.FLOW_CODE = :flowCode ]" +
            " [:applicationId| and f.APPLICATION_ID = :applicationId ]" +
            " [:moduleId | and f.MODULE_ID = :moduleId ] order by f.MODULE_ID" ;
        QueryAndNamedParams queryAndNamedParams = QueryUtils.translateQuery(sql,filterMap);
        JSONArray dataList = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
                queryAndNamedParams.getQuery(),queryAndNamedParams.getParams(),pageDesc);
        List<FlowInfo> ls = new ArrayList<>();
        if(dataList != null) {
            for(Object obj : dataList) {
                if(obj instanceof JSONObject jo) {
                    FlowInfo lf = new FlowInfo();
                    lf.setFlowVersion(jo.getLong("flowVersion"));
                    lf.setFlowCode(jo.getString("flowCode"));
                    lf.setFlowName(jo.getString("flowName"));
                    lf.setFlowState(jo.getString("flowState"));
                    lf.setFlowDesc(jo.getString("flowDesc"));
                    lf.setFlowJsonDesc(jo.getString("flowJsonDesc"));
                    lf.setFlowPublishTime(jo.getDate("flowPublishTime"));
                    lf.setModuleId(jo.getString("moduleId"));
                    lf.setTimeLimit(jo.getString("timeLimit"));
                    ls.add(lf);
                }
            }
        }

        return ls;
    }

    @Transactional
    public void deleteObjectByFlowCode(String flowCode){
        this.deleteObjectsByProperties(CollectionsOpt.createHashMap("flowCode", flowCode));
    }

}
