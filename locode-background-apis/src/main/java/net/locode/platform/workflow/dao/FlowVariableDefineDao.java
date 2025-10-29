package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.workflow.po.FlowVariableDefine;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collections;
import java.util.List;
import java.util.Map;


@Repository
public class FlowVariableDefineDao extends BaseDaoImpl<FlowVariableDefine, String> {
    @Override
    public Map<String, String> getFilterField() {
        return null;
    }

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
}
