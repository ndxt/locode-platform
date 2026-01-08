package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.workflow.po.FlowVariableDefine;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;


@Repository
public class FlowVariableDefineDao extends BaseDaoImpl<FlowVariableDefine, JSONObject> {

    @Transactional
    public void saveNewVariableDefine(FlowVariableDefine o) {
        super.saveNewObject(o);
    }

    @Transactional
    public List<FlowVariableDefine> listOptVariableByFlowCode(String flowCode, long version) {
        String sql = "left join F_FLOW_DEFINE define " +
            "on var.MODULE_ID = define.MODULE_ID " +
            "where define.FLOW_CODE = ? and define.FLOW_VERSION= ?";
        return this.listObjectsByFilter(sql, new Object[]{flowCode, version}, "var");
    }

    @Transactional
    public List<FlowVariableDefine> listOptVariableByModuleId(String moduleId){
        return this.listObjectsByFilter("where MODULE_ID = ?",new Object[]{moduleId});
    }

    public List<FlowVariableDefine> listFlowVariableByModule(String moduleId) {
        return listObjectsByProperties(Map.of("moduleId", moduleId));
    }

}
