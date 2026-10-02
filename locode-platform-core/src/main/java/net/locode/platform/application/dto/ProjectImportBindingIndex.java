package net.locode.platform.application.dto;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.common.I18nSupport;

import java.nio.charset.StandardCharsets;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** 导入计划的不可变 typed 绑定索引；共享资源/外部文件与项目来源映射分开，由实际目标证明授权。 */
public final class ProjectImportBindingIndex {
    private final Map<TypedKey, Binding> bindings;

    public ProjectImportBindingIndex(Collection<Binding> values) {
        if (values == null || values.size() > 10000) throw invalid();
        Map<TypedKey, Binding> result = new LinkedHashMap<>();
        Map<String, TypedKey> portable = new LinkedHashMap<>();
        Map<TypedKey, Binding> targets = new LinkedHashMap<>();
        for (Binding binding : values) {
            if (binding == null || result.putIfAbsent(binding.source(), binding) != null) throw invalid();
            String token = binding.source().kind() + ":" + binding.source().portableKey();
            TypedKey previous = portable.putIfAbsent(token, binding.source());
            if (previous != null && !previous.equals(binding.source())) throw invalid();
            Binding previousTarget = targets.putIfAbsent(binding.target(), binding);
            if (previousTarget != null && ("NEW".equals(binding.mode()) || "NEW".equals(previousTarget.mode()))) throw invalid();
        }
        bindings = Map.copyOf(result);
    }

    public Map<TypedKey, Binding> bindings() { return bindings; }
    public Binding get(TypedKey source) { return bindings.get(source); }

    public record TypedKey(String kind, String keyJson) {
        public TypedKey {
            JSONObject key;
            try { key = JSON.parseObject(keyJson); }
            catch (RuntimeException error) { throw invalid(); }
            if (key == null || kind == null) throw invalid();
            if ("external-file".equals(kind)) {
                if (!key.keySet().equals(Set.of("fileId")) || !(key.get("fileId") instanceof String id) || id.isBlank()) throw invalid();
            } else ProjectArchiveIO.validateSourceKey(kind, key);
            byte[] canonical = ProjectArchiveSupport.canonicalBytes(key);
            if (canonical.length > 65535) throw invalid();
            keyJson = new String(canonical, StandardCharsets.UTF_8);
        }
        public static TypedKey of(String kind, JSONObject key) { return new TypedKey(kind, key == null ? null : key.toJSONString()); }
        public JSONObject key() { return JSON.parseObject(keyJson); }
        public String portableKey() { return ProjectArchiveSupport.portableKey(kind, key()); }
        public ImportMappingObjectKey projectMappingKey() { return new ImportMappingObjectKey(kind, keyJson); }
    }

    public record Binding(TypedKey source, TypedKey target, String mode, String requiredAccess,
                          String expectedTargetDigest, Map<String, String> exactVersions) {
        public Binding {
            if (source == null || target == null || !source.kind().equals(target.kind())
                    || mode == null || !Set.of("NEW", "EXISTING", "RESOURCE", "EXTERNAL_FILE").contains(mode)
                    || requiredAccess == null || !Set.of("R", "W").contains(requiredAccess)) throw invalid();
            boolean resource = Set.of("service", "catalog", "rule", "formula").contains(source.kind());
            if (resource != "RESOURCE".equals(mode) || "external-file".equals(source.kind()) != "EXTERNAL_FILE".equals(mode)) throw invalid();
            if (!"NEW".equals(mode) && (expectedTargetDigest == null || !expectedTargetDigest.matches("[0-9a-f]{64}"))) throw invalid();
            if ("NEW".equals(mode) && expectedTargetDigest != null) throw invalid();
            exactVersions = exactVersions == null ? Map.of() : Map.copyOf(exactVersions);
            for (Map.Entry<String, String> version : exactVersions.entrySet())
                if (!nativeVersion(source.kind(), version.getKey()) || !nativeVersion(target.kind(), version.getValue())) throw invalid();
        }
    }

    private static boolean nativeVersion(String kind, String version) {
        if (version == null) return false;
        if ("flow".equals(kind)) {
            try { return version.matches("[1-9][0-9]*") && Integer.parseInt(version) > 0; }
            catch (NumberFormatException error) { return false; }
        }
        if (Set.of("page", "api", "table", "relation", "ontology").contains(kind))
            return version.matches("[1-9][0-9]{0,18}") || version.matches("[0-9a-f]{32}|[0-9a-f]{64}");
        return false;
    }

    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_reference.binding_invalid"));
    }
}
