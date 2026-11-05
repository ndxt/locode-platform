package net.locode.platform.ontology.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import net.locode.platform.framework.dao.JsonTextJdbcWriter;
import net.locode.platform.ontology.po.OntologyDefine;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("ontologyDefineDao")
public class OntologyDefineDao extends BaseDaoImpl<OntologyDefine, JSONObject> {

    @Override
    public void saveNewObject(OntologyDefine define) {
        jdbcTemplate.execute((ConnectionCallback<Void>) connection -> {
            JsonTextJdbcWriter.insert(connection, define, List.of("definitionJson"));
            return null;
        });
    }

    /**
     * 最新已发布版本（PUBLISH_STATE=published），不存在返回 null
     */
    public OntologyDefine getLatestPublished(String ontologyId) {
        List<OntologyDefine> defines = listObjectsBySql(
                "select * from F_ONTOLOGY_DEFINE where ONTOLOGY_ID = ? and PUBLISH_STATE = ? "
                        + "and VERSION = (select max(VERSION) from F_ONTOLOGY_DEFINE where ONTOLOGY_ID = ? and PUBLISH_STATE = ?)",
                new Object[]{ontologyId, OntologyDefine.PUBLISH_STATE_PUBLISHED,
                        ontologyId, OntologyDefine.PUBLISH_STATE_PUBLISHED});
        return defines == null || defines.isEmpty() ? null : defines.get(0);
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

    public List<OntologyDefine> listLatestPublishedByScope(String applicationId, String moduleId) {
        return listObjectsBySql(
                "select d.* from F_ONTOLOGY_DEFINE d where d.APPLICATION_ID = ? and d.MODULE_ID = ? "
                        + "and d.PUBLISH_STATE = ? and d.VERSION = (select max(v.VERSION) from F_ONTOLOGY_DEFINE v "
                        + "where v.ONTOLOGY_ID = d.ONTOLOGY_ID and v.PUBLISH_STATE = d.PUBLISH_STATE) order by d.ONTOLOGY_ID",
                new Object[]{applicationId, moduleId, OntologyDefine.PUBLISH_STATE_PUBLISHED});
    }

    public void saveDefine(OntologyDefine define) {
        saveNewObject(define);
    }

    /** A confirmed formal import makes its exact archived version current and retains older snapshots. */
    public void deleteVersionsFrom(String ontologyId, int version) {
        jdbcTemplate.update("delete from F_ONTOLOGY_DEFINE where ONTOLOGY_ID = ? and VERSION >= ?", ontologyId, version);
    }
}
