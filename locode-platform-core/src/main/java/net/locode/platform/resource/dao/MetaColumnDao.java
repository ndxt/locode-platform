package net.locode.platform.resource.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.resource.po.MetaColumn;
import org.springframework.stereotype.Repository;

@Repository("metaColumnDao")
public class MetaColumnDao extends BaseDaoImpl<MetaColumn, JSONObject> {

    public MetaColumn getMetaColumnById(String tableId, String columnName) {
        return super.getObjectById(CollectionsOpt.createHashMap("tableId", tableId, "columnName", columnName));
    }
}
