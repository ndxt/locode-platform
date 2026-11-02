package net.locode.platform.resource.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.resource.po.TablePublishLog;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("metaPublishLog")
public class MetaPublishLogDao extends BaseDaoImpl<TablePublishLog, String> {
    public List<TablePublishLog> listTableAttempts(String tableId) {
        return listObjectsBySql("select * from F_TABLE_PUBLISH_LOG where TABLE_ID=? order by PUBLISH_TIME desc,PUBLISH_ID",
                new Object[]{tableId});
    }

    public TablePublishLog lockAttempt(String id) {
        List<TablePublishLog> rows = listObjectsBySql("select * from F_TABLE_PUBLISH_LOG where PUBLISH_ID=? for update", new Object[]{id});
        return rows == null || rows.isEmpty() ? null : rows.get(0);
    }
}
