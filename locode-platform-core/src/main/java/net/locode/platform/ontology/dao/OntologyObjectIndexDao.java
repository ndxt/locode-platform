package net.locode.platform.ontology.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.ontology.po.OntologyObjectIndex;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("ontologyObjectIndexDao")
public class OntologyObjectIndexDao extends BaseDaoImpl<OntologyObjectIndex, JSONObject> {

    public List<OntologyObjectIndex> listIndex(String ontologyId, int version) {
        return listObjectsByProperties(CollectionsOpt.createHashMap(
                "ontologyId", ontologyId, "version", version));
    }

    /**
     * 来源反查：某张表/工件被哪些本体对象绑定（漂移与影响分析）
     */
    public List<OntologyObjectIndex> listBySource(String sourceType, String sourceId) {
        return listObjectsByProperties(CollectionsOpt.createHashMap(
                "sourceType", sourceType, "sourceId", sourceId));
    }

    public void saveIndexBatch(List<OntologyObjectIndex> rows) {
        if (rows == null) {
            return;
        }
        for (OntologyObjectIndex row : rows) {
            super.saveNewObject(row);
        }
    }

    public void deleteIndex(String ontologyId, int version) {
        DatabaseOptUtils.doExecuteSql(this,
                "delete from F_ONTOLOGY_OBJECT_INDEX where ONTOLOGY_ID = ? and VERSION = ?",
                new Object[]{ontologyId, version});
    }
}
