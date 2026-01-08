package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.workflow.po.FlowOrganizeDefine;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository
public class FlowOrganizeDefineDao extends BaseDaoImpl<FlowOrganizeDefine, JSONObject> {

    public List<FlowOrganizeDefine> listFlowOrganizeByModule(String moduleId) {
        return listObjectsByProperties(Map.of("moduleId", moduleId));
    }
}
