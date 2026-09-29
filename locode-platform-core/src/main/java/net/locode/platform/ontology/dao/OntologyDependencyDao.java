package net.locode.platform.ontology.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.ontology.po.OntologyDependency;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("ontologyDependencyDao")
public class OntologyDependencyDao extends BaseDaoImpl<OntologyDependency, JSONObject> {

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

    /**
     * 发布重建前清理：依赖索引仅服务最新版本检索（读取一律经 getLatestPublished
     * 取版本号），历史版本行无读取者，且可从 F_ONTOLOGY_DEFINE 快照重新发布再生成。
     * 只保留当前版本可减小索引规模、提升检索效率。
     */
    public void deleteByOntology(String ontologyId) {
        this.deleteObjectsByProperties(CollectionsOpt.createHashMap("ontologyId", ontologyId));
    }

}
