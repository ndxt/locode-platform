package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import net.locode.platform.application.po.ApplicationImportSession;
import org.springframework.stereotype.Repository;

import java.util.Date;
import java.util.List;
import java.util.HashMap;

@Repository("applicationImportSessionDao")
public class ApplicationImportSessionDao extends BaseDaoImpl<ApplicationImportSession, String> {
    public ApplicationImportSession findByKey(String appId, String identity, String user, String key) {
        List<ApplicationImportSession> rows = listObjectsBySql("select * from F_APPLICATION_IMPORT_SESSION "
                + "where APPLICATION_ID=? and PROJECT_IDENTITY=? and CREATOR=? and IDEMPOTENCY_KEY=?",
                new Object[]{appId, identity, user, key});
        return rows == null || rows.isEmpty() ? null : rows.get(0);
    }

    public ApplicationImportSession lock(String id) {
        List<ApplicationImportSession> rows = listObjectsBySql("select * from F_APPLICATION_IMPORT_SESSION where SESSION_ID=? for update", new Object[]{id});
        return rows == null || rows.isEmpty() ? null : rows.get(0);
    }

    public List<ApplicationImportSession> list(String appId, String identity, String user) {
        return ordered("APPLICATION_ID=? and PROJECT_IDENTITY=? and CREATOR=?", new Object[]{appId, identity, user});
    }

    public List<ApplicationImportSession> listForProject(String appId, String identity, String tenant) {
        return ordered("APPLICATION_ID=? and PROJECT_IDENTITY=? and TOP_UNIT=?", new Object[]{appId, identity, tenant});
    }

    private List<ApplicationImportSession> ordered(String scope, Object[] parameters) {
        // Large import facts must never be copied into the database sort tuples. Vastbase's
        // new_sort can fail even for one multi-megabyte session row. Sort the small keys,
        // read the scoped bodies without ORDER BY, then retain that deterministic key order.
        String query = " from F_APPLICATION_IMPORT_SESSION where " + scope;
        List<ApplicationImportSession> order = listObjectsBySql("select SESSION_ID" + query + " order by CREATE_TIME desc,SESSION_ID", parameters);
        if (order == null || order.isEmpty()) return List.of();
        var rows = new HashMap<String, ApplicationImportSession>();
        for (ApplicationImportSession row : listObjectsBySql("select *" + query, parameters)) rows.put(row.getSessionId(), row);
        return order.stream().map(row -> rows.get(row.getSessionId())).filter(java.util.Objects::nonNull).toList();
    }

    public int advance(ApplicationImportSession value, long expectedRevision) {
        return DatabaseOptUtils.doExecuteSql(this, "update F_APPLICATION_IMPORT_SESSION set SESSION_STATE=?,SESSION_REVISION=SESSION_REVISION+1,"
                + "CONTEXT_JSON=?,PLAN_JSON=?,RESULT_JSON=?,LAST_UPDATE_TIME=? where SESSION_ID=? and TOP_UNIT=? and APPLICATION_ID=? and PROJECT_IDENTITY=? and CREATOR=? and SESSION_REVISION=?",
                new Object[]{value.getSessionState(), text(value.getContextJson()), text(value.getPlanJson()), text(value.getResultJson()), new Date(),
                        value.getSessionId(), value.getTopUnit(), value.getApplicationId(), value.getProjectIdentity(), value.getCreator(), expectedRevision});
    }

    private static String text(JSONObject value) {
        return value == null ? null : JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue);
    }
}
