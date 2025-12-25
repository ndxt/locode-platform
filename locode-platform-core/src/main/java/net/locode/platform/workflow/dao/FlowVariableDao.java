package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.workflow.po.FlowVariable;
import net.locode.platform.workflow.po.NodeInstance;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

@Repository("flowVariableDao")
public class FlowVariableDao extends BaseDaoImpl<FlowVariable, JSONObject> {

    public FlowVariable getFlowVariableById(String flowInstId, String runToken, String varName){
        return this.getObjectById(CollectionsOpt.createHashMap(
                "flowInstId", flowInstId,  "runToken" , runToken, "varName" , varName));
    }

    @Transactional
    public List<FlowVariable> listFlowVariables(String flowInstId){
        return this.listObjectsByFilter("where FLOW_INST_ID = ? order by run_Token",new Object[]{flowInstId});
    }

    @Transactional
    public List<FlowVariable> viewFlowVariablesByVarName(String flowInstId,
                                                         String varName) {
        return this.listObjectsByFilter("where FLOW_INST_ID = ? and var_Name = ? order by run_Token",
                new Object[] { flowInstId, varName });
    }

    @Transactional
    public List<FlowVariable> listFlowDefaultVariables(String flowInstId, String moduleId){
        List<Object[]>  ja = DatabaseOptUtils.listObjectsBySql(this,
                " select VAR_NAME, VAR_TYPE, DEFAULT_VALUE" +
                        " from f_flow_variable_define" +
                        " where MODULE_ID = ?", new Object[]{moduleId});
        if(ja == null || ja.isEmpty()){
            return null;
        }
        List<FlowVariable> variables = new ArrayList<>(ja.size());
        for(Object[] json : ja){
            String varValue = StringBaseOpt.castObjectToString(json[2]);
            if(StringUtils.isNotBlank(varValue)) {
                variables.add(new FlowVariable(flowInstId, NodeInstance.RUN_TOKEN_GLOBAL,
                        StringBaseOpt.castObjectToString(json[0]),
                        StringBaseOpt.castObjectToString(json[1]),
                        varValue));
            }
        }
        return variables;
    }
}
