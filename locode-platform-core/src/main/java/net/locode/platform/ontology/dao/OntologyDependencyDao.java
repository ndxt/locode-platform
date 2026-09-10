package net.locode.platform.ontology.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.ontology.po.OntologyDependency;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("ontologyDependencyDao")
public class OntologyDependencyDao extends BaseDaoImpl<OntologyDependency, JSONObject> {

    public List<OntologyDependency> listIndex(String ontologyId, int version) {
        return listObjectsByProperties(CollectionsOpt.createHashMap(
                "ontologyId", ontologyId, "version", version));
    }

    /**
     * 反向查询：来源工件变更影响哪些本体元素（ind_to）
     */
    public List<OntologyDependency> listByTarget(String ontologyId, int version, String toType, String toId) {
        return listObjectsByProperties(CollectionsOpt.createHashMap(
                "ontologyId", ontologyId, "version", version, "toType", toType, "toId", toId));
    }

    /**
     * 正向查询：某个动作/对象依赖哪些资源（ind_from）
     */
    public List<OntologyDependency> listByFrom(String ontologyId, int version, String fromType, String fromId) {
        return listObjectsByProperties(CollectionsOpt.createHashMap(
                "ontologyId", ontologyId, "version", version, "fromType", fromType, "fromId", fromId));
    }

    public void saveIndexBatch(List<OntologyDependency> rows) {
        if (rows == null) {
            return;
        }
        for (OntologyDependency row : rows) {
            super.saveNewObject(row);
        }
    }

    public void deleteIndex(String ontologyId, int version) {
        DatabaseOptUtils.doExecuteSql(this,
                "delete from F_ONTOLOGY_DEPENDENCY where ONTOLOGY_ID = ? and VERSION = ?",
                new Object[]{ontologyId, version});
    }
}
