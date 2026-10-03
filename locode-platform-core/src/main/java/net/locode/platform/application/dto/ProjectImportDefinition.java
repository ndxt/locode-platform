package net.locode.platform.application.dto;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.common.I18nSupport;

import java.nio.charset.StandardCharsets;
import java.util.Set;

/** 来自已验证归档 reader 的原生定义；正式/草稿身份仍由同一个完整typed对象键标识。 */
public record ProjectImportDefinition(ProjectImportBindingIndex.TypedKey sourceKey, String state, String version,
                                      String scope, String fileType, String bodyJson) {
    public ProjectImportDefinition {
        if (sourceKey == null || bodyJson == null || state == null || !Set.of("DRAFT", "PUBLISHED", "CURRENT", "FORMAL_BASELINE").contains(state)
                || scope == null || !Set.of("PROJECT", "TENANT").contains(scope)) throw invalid();
        JSONObject body;
        try { body = JSON.parseObject(bodyJson); } catch (RuntimeException error) { throw invalid(); }
        if (body == null) throw invalid();
        bodyJson = new String(ProjectArchiveSupport.canonicalBytes(body), StandardCharsets.UTF_8);
    }
    public static ProjectImportDefinition of(String kind, JSONObject sourceKey, String state, String version,
                                             String scope, String fileType, JSONObject body) {
        if (body == null) throw invalid();
        return new ProjectImportDefinition(ProjectImportBindingIndex.TypedKey.of(kind, sourceKey), state, version, scope, fileType, JSON.toJSONString(body, JSONWriter.Feature.WriteMapNullValue));
    }
    public JSONObject body() { return JSON.parseObject(bodyJson); }
    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_reference.definition_invalid"));
    }
}
