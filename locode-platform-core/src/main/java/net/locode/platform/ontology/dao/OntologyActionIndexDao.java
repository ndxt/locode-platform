package net.locode.platform.ontology.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.ontology.po.OntologyActionIndex;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("ontologyActionIndexDao")
public class OntologyActionIndexDao extends BaseDaoImpl<OntologyActionIndex, JSONObject> {

    public List<OntologyActionIndex> listIndex(String ontologyId, int version) {
        return listObjectsByProperties(CollectionsOpt.createHashMap(
                "ontologyId", ontologyId, "version", version));
    }

    /**
     * Agent 工具发现：某版本内可发现的动作（按风险过滤由调用方追加）
     */
    public List<OntologyActionIndex> listDiscoverable(String ontologyId, int version) {
        return listObjectsByProperties(CollectionsOpt.createHashMap(
                "ontologyId", ontologyId, "version", version, "discoverable", "Y"));
    }

    public void saveIndexBatch(List<OntologyActionIndex> rows) {
        if (rows == null) {
            return;
        }
        for (OntologyActionIndex row : rows) {
            super.saveNewObject(row);
        }
    }

    public void deleteIndex(String ontologyId, int version) {
        DatabaseOptUtils.doExecuteSql(this,
                "delete from F_ONTOLOGY_ACTION_INDEX where ONTOLOGY_ID = ? and VERSION = ?",
                new Object[]{ontologyId, version});
    }
}
