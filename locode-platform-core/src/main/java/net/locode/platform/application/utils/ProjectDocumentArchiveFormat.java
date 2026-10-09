package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.framework.common.I18nSupport;

/** Explicit database-string / archive-JSON boundary for ApplicationDocument.docContent. */
public final class ProjectDocumentArchiveFormat {
    private ProjectDocumentArchiveFormat() { }

    public static JSONObject toArchive(JSONObject databaseBody) {
        JSONObject body = copy(databaseBody);
        String type = type(body);
        Object content = body.get("docContent");
        if (markdown(type)) {
            if (content != null && !(content instanceof String)) throw invalid(body);
        } else if (content != null) {
            if (!(content instanceof String text) || text.isBlank()) throw invalid(body);
            try {
                ProjectArchiveSchema.validateJsonText(text, "docContent");
                body.put("docContent", JSON.parse(text));
            } catch (RuntimeException malformed) { throw invalid(body); }
        }
        return body;
    }

    /** Decoded native definitions are database-shaped; no archive string is parsed as a second JSON layer. */
    public static JSONObject toDatabase(JSONObject archiveBody) {
        validateArchive(archiveBody);
        JSONObject body = copy(archiveBody);
        if (!markdown(type(body)) && body.get("docContent") != null)
            body.put("docContent", JSON.toJSONString(body.get("docContent"), JSONWriter.Feature.WriteMapNullValue));
        return body;
    }

    public static void validateArchive(JSONObject body) {
        String type = type(body);
        if (!body.containsKey("docContent")) throw invalid(body);
        Object content = body.get("docContent");
        if (markdown(type) && content != null && !(content instanceof String)) throw invalid(body);
        if (ApplicationDocument.DOC_TYPE_WORKSPACE.equals(type) && !(content instanceof JSONObject)) throw invalid(body);
    }

    private static boolean markdown(String type) {
        return ApplicationDocument.DOC_TYPE_DEVELOP_PLAN.equals(type) || ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(type);
    }
    private static String type(JSONObject body) {
        if (body == null || !(body.get("docType") instanceof String type) || type.isBlank()) throw invalid(body);
        return type;
    }
    private static JSONObject copy(JSONObject body) {
        if (body == null) throw invalid(null);
        return JSON.parseObject(JSON.toJSONString(body, JSONWriter.Feature.WriteMapNullValue));
    }
    private static ObjectException invalid(JSONObject body) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.project_archive.document_content", body == null ? "" : body.getString("docId")));
    }
}
