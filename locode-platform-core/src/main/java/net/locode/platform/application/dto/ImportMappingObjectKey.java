package net.locode.platform.application.dto;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.common.I18nSupport;

import java.io.Serializable;
import java.nio.charset.StandardCharsets;
import java.util.Set;

/** 完整不可变领域键；索引摘要只用于查询，equals 始终比较 kind 与完整 canonical 元组。 */
public record ImportMappingObjectKey(String kind, String keyJson) implements Serializable {
    private static final Set<String> SHARED_RESOURCE_KINDS = Set.of("service", "catalog", "rule", "formula", "external-file");

    public ImportMappingObjectKey {
        JSONObject key;
        try { key = JSON.parseObject(keyJson); }
        catch (RuntimeException error) { throw invalid(); }
        if (key == null || kind == null || SHARED_RESOURCE_KINDS.contains(kind)) throw invalid();
        ProjectArchiveIO.validateSourceKey(kind, key);
        byte[] canonical = ProjectArchiveSupport.canonicalBytes(key);
        if (canonical.length > 65535) throw invalid();
        keyJson = new String(canonical, StandardCharsets.UTF_8);
    }

    public static ImportMappingObjectKey of(String kind, JSONObject key) {
        return new ImportMappingObjectKey(kind, key == null ? null : key.toJSONString());
    }

    public JSONObject key() { return JSON.parseObject(keyJson); }

    public String indexKey() { return ProjectArchiveSupport.portableKey(kind, key()); }

    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.project_import_mapping.key_invalid"));
    }
}
