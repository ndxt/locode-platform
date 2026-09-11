package net.locode.platform.ontology.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.ontology.po.OntologyDefine;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("ontologyDefineDao")
public class OntologyDefineDao extends BaseDaoImpl<OntologyDefine, JSONObject> {

    /**
     * 最新已发布版本（PUBLISH_STATE=published），不存在返回 null
     */
    public OntologyDefine getLatestPublished(String ontologyId) {
        List<OntologyDefine> defines = listObjectsBySql(
                "select * from F_ONTOLOGY_DEFINE where ONTOLOGY_ID = ? and PUBLISH_STATE = ? "
                        + "order by VERSION desc",
                new Object[]{ontologyId, OntologyDefine.PUBLISH_STATE_PUBLISHED});
        return defines == null || defines.isEmpty() ? null : defines.get(0);
    }

    public OntologyDefine getDefine(String ontologyId, int version) {
        return getObjectByProperties(CollectionsOpt.createHashMap(
                "ontologyId", ontologyId, "version", version));
    }

    public List<OntologyDefine> listVersions(String ontologyId) {
        return listObjectsBySql(
                "select * from F_ONTOLOGY_DEFINE where ONTOLOGY_ID = ? order by VERSION desc",
                new Object[]{ontologyId});
    }

    public int nextVersion(String ontologyId) {
        Object max = DatabaseOptUtils.getScalarObjectQuery(this,
                "select max(VERSION) from F_ONTOLOGY_DEFINE where ONTOLOGY_ID = ?",
                new Object[]{ontologyId});
        return max == null ? 1 : Integer.parseInt(max.toString()) + 1;
    }

    public List<OntologyDefine> listPublishedByScope(String applicationId, String moduleId) {
        return listObjectsBySql(
                "select * from F_ONTOLOGY_DEFINE where APPLICATION_ID = ? and MODULE_ID = ? "
                        + "and PUBLISH_STATE = ? order by ONTOLOGY_ID, VERSION desc",
                new Object[]{applicationId, moduleId, OntologyDefine.PUBLISH_STATE_PUBLISHED});
    }

    public boolean hasLegacyIdentity(String applicationId, String moduleId, String slug, String storageId) {
        List<OntologyDefine> definitions = listObjectsByProperties(CollectionsOpt.createHashMap(
                "applicationId", applicationId, "moduleId", moduleId));
        return definitions.stream().anyMatch(define -> !storageId.equals(define.getOntologyId())
                && slug.equals(JSONObject.parseObject(define.getDefinitionJson()).getString("ontologyId")));
    }

    public void saveDefine(OntologyDefine define) {
        super.saveNewObject(define);
    }
}
