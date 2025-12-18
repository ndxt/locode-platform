package net.locode.platform.resource.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.resource.po.MetaRelation;
import org.springframework.stereotype.Repository;

import java.util.Map;

@Repository("metaRelationDao")
public class MetaRelationDao extends BaseDaoImpl<MetaRelation, String> {

    public MetaRelation getRelationByName(String parentTableId, String childTableId, String relationName) {
        return this.getObjectByProperties(Map.of("parentTableId", parentTableId,
              "childTableId",  childTableId, "relationName", relationName ));
    }

}
