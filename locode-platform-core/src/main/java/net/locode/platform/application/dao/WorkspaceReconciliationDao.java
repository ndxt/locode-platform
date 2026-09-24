package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Repository;

/** Application-wide inventory. Never derives ownership or folders from legacy MODULE_ID. */
@Repository
public class WorkspaceReconciliationDao {
    @Autowired private ApplicationDocumentDao documents;

    public JSONArray listArtifacts(String applicationId) {
        JSONArray result = new JSONArray();
        append(result, "page", "select PAGE_ID as remote_id, PAGE_NAME as name, IS_DELETED as deleted, "
            + "PAGE_DEFINITION as content, APP_PAGE_DEFINITION as mobile_content, LAST_UPDATE_TIME as updated_at "
            + "from F_PAGE_DRAFT where APPLICATION_ID=?", applicationId, false);
        append(result, "api", "select OPT_API_ID as remote_id, OPT_NAME as name, IS_DELETED as deleted, "
            + "DATA_OPT_DESC_JSON as content, SCHEMA_PROPS as schema_props, TASK_TYPE as api_task_type, LAST_UPDATE_TIME as updated_at "
            + "from F_OPT_API_DRAFT where APPLICATION_ID=?", applicationId, false);
        append(result, "flow", "select FLOW_CODE as remote_id, FLOW_NAME as name, IS_DELETED as deleted, "
            + "FLOW_JSON_DESC as content, LAST_UPDATE_TIME as updated_at from F_FLOW_DEFINE "
            + "where APPLICATION_ID=? and FLOW_VERSION=0", applicationId, false);
        append(result, "document", "select DOC_ID as remote_id, DOC_NAME as name, DOC_TYPE as doc_type, "
            + "IS_DELETED as deleted, DOC_CONTENT as content, LAST_UPDATE_TIME as updated_at "
            + "from F_APPLICATION_DOCUMENT where APPLICATION_ID=? "
            + "and DOC_TYPE not in ('workspace','testStats','applicationMap')", applicationId, false);
        append(result, "page", "select p.PAGE_ID as remote_id, p.PAGE_NAME as name, p.IS_DELETED as deleted "
            + "from F_PAGE_DEFINE p where p.APPLICATION_ID=? and not exists "
            + "(select 1 from F_PAGE_DRAFT d where d.PAGE_ID=p.PAGE_ID)", applicationId, true);
        append(result, "api", "select p.OPT_API_ID as remote_id, p.OPT_NAME as name, p.IS_DELETED as deleted "
            + "from F_OPT_API_INFO p where p.APPLICATION_ID=? and not exists "
            + "(select 1 from F_OPT_API_DRAFT d where d.OPT_API_ID=p.OPT_API_ID)", applicationId, true);
        append(result, "flow", "select p.FLOW_CODE as remote_id, p.FLOW_NAME as name, p.IS_DELETED as deleted "
            + "from F_FLOW_DEFINE p where p.APPLICATION_ID=? and p.FLOW_VERSION>0 and p.FLOW_VERSION="
            + "(select max(v.FLOW_VERSION) from F_FLOW_DEFINE v where v.FLOW_CODE=p.FLOW_CODE) "
            + "and not exists (select 1 from F_FLOW_DEFINE d where d.FLOW_CODE=p.FLOW_CODE and d.FLOW_VERSION=0)",
            applicationId, true);
        return result;
    }

    /** Metadata-only inventory for consistency checks; no draft bodies are materialized. */
    public JSONArray listArtifactMetadata(String applicationId) {
        JSONArray result = new JSONArray();
        appendRequired(result, "page", "select PAGE_ID as remote_id, PAGE_NAME as name, IS_DELETED as deleted, LAST_UPDATE_TIME as updated_at from F_PAGE_DRAFT where APPLICATION_ID=?", applicationId, false);
        appendRequired(result, "api", "select OPT_API_ID as remote_id, OPT_NAME as name, IS_DELETED as deleted, TASK_TYPE as api_task_type, LAST_UPDATE_TIME as updated_at from F_OPT_API_DRAFT where APPLICATION_ID=?", applicationId, false);
        appendRequired(result, "flow", "select FLOW_CODE as remote_id, FLOW_NAME as name, IS_DELETED as deleted, LAST_UPDATE_TIME as updated_at from F_FLOW_DEFINE where APPLICATION_ID=? and FLOW_VERSION=0", applicationId, false);
        appendRequired(result, "document", "select DOC_ID as remote_id, DOC_NAME as name, DOC_TYPE as doc_type, IS_DELETED as deleted, LAST_UPDATE_TIME as updated_at from F_APPLICATION_DOCUMENT where APPLICATION_ID=? and DOC_TYPE not in ('workspace','testStats','applicationMap')", applicationId, false);
        appendRequired(result, "page", "select p.PAGE_ID as remote_id, p.PAGE_NAME as name, p.IS_DELETED as deleted from F_PAGE_DEFINE p where p.APPLICATION_ID=? and not exists (select 1 from F_PAGE_DRAFT d where d.PAGE_ID=p.PAGE_ID and d.APPLICATION_ID=p.APPLICATION_ID)", applicationId, true);
        appendRequired(result, "api", "select p.OPT_API_ID as remote_id, p.OPT_NAME as name, p.IS_DELETED as deleted from F_OPT_API_INFO p where p.APPLICATION_ID=? and not exists (select 1 from F_OPT_API_DRAFT d where d.OPT_API_ID=p.OPT_API_ID and d.APPLICATION_ID=p.APPLICATION_ID)", applicationId, true);
        appendRequired(result, "flow", "select p.FLOW_CODE as remote_id, p.FLOW_NAME as name, p.IS_DELETED as deleted from F_FLOW_DEFINE p where p.APPLICATION_ID=? and p.FLOW_VERSION>0 and p.FLOW_VERSION=(select max(v.FLOW_VERSION) from F_FLOW_DEFINE v where v.FLOW_CODE=p.FLOW_CODE and v.APPLICATION_ID=p.APPLICATION_ID) and not exists (select 1 from F_FLOW_DEFINE d where d.FLOW_CODE=p.FLOW_CODE and d.FLOW_VERSION=0 and d.APPLICATION_ID=p.APPLICATION_ID)", applicationId, true);
        return result;
    }

    public JSONObject readPageTypeSource(String applicationId, String remoteId) {
        JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(documents,
            "select PAGE_DEFINITION as content, APP_PAGE_DEFINITION as mobile_content from F_PAGE_DRAFT where APPLICATION_ID=? and PAGE_ID=?",
            new Object[]{applicationId, remoteId});
        return rows == null || rows.isEmpty() ? null : rows.getJSONObject(0);
    }

    private void appendRequired(JSONArray result, String family, String sql, String applicationId, boolean publishedOnly) {
        JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(documents, sql, new Object[]{applicationId});
        if (rows == null) throw new IllegalStateException("Artifact inventory query returned no result set");
        for (Object value : rows) {
            JSONObject row = (JSONObject) value;
            row.put("family", family);
            row.put("publishedOnly", publishedOnly);
            result.add(row);
        }
    }

    private void append(JSONArray result, String family, String sql, String applicationId, boolean publishedOnly) {
        JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(documents, sql, new Object[]{applicationId});
        if (rows == null) return;
        for (Object value : rows) {
            JSONObject row = (JSONObject) value;
            // JDBC JSON labels follow the platform's underscore-to-camelCase convention.
            row.put("family", family);
            row.put("publishedOnly", publishedOnly);
            result.add(row);
        }
    }
}
