package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.po.UserInfo;

import java.util.*;

/** 同项目FULL DRAFT原键研发恢复；源和保护正文只存在于既有原生归档包。 */
public interface ProjectRestoreApplyManager {
    FrozenPlan prepare(String applicationId, ProjectArchivePackage sourceArchive, ProjectArchivePackage protectionArchive, UserInfo user);
    JSONObject apply(String applicationId, FrozenPlan plan, UserInfo user);

    enum Decision { CREATE, UPDATE, REMOVE, REUSE }

    record Change(TypedKey objectKey, Decision decision, String expectedTargetDigest) {
        public Change {
            if (objectKey == null || decision == null || expectedTargetDigest != null && !expectedTargetDigest.matches("[0-9a-f]{64}")
                    || Set.of(Decision.UPDATE, Decision.REMOVE).contains(decision) && expectedTargetDigest == null) throw invalid();
        }
    }

    /** 来自服务端prepare的完整差异；HTTP不能自行声明授权、主键或移除事实。 */
    record FrozenPlan(String operationId, String expectedProjectIdentity, Long expectedProjectRevision, Long expectedGeneration,
                      ProjectArchivePackage sourceArchive, ProjectArchivePackage protectionArchive, List<Change> changes, List<Binding> bindings) {
        public FrozenPlan {
            if (expectedProjectIdentity == null || !expectedProjectIdentity.matches("[A-Za-z0-9_-]{22}")
                    || expectedProjectRevision == null || expectedProjectRevision < 0 || expectedGeneration == null || expectedGeneration < 0
                    || sourceArchive == null || protectionArchive == null || changes == null || bindings == null
                    || changes.size() > 10000 || bindings.size() > 10000 || changes.stream().map(Change::objectKey).distinct().count() != changes.size()) throw invalid();
            changes = List.copyOf(changes); bindings = List.copyOf(new ProjectImportBindingIndex(bindings).bindings().values());
            if (bindings.stream().anyMatch(value -> !value.source().equals(value.target()))) throw invalid();
        }
        public FrozenPlan withOperationId(String value) {
            return new FrozenPlan(value, expectedProjectIdentity, expectedProjectRevision, expectedGeneration, sourceArchive, protectionArchive, changes, bindings);
        }
        public String digest() { return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts())); }
        public JSONObject toFacts() { JSONObject result = facts(); result.put("restorePlanDigest", digest()); return result; }
        private JSONObject facts() {
            JSONArray changeRows = new JSONArray(), bindingRows = new JSONArray();
            changes.stream().sorted(Comparator.comparing(value -> token(value.objectKey()))).forEach(value -> changeRows.add(JSONObject.of(
                    "objectKey", key(value.objectKey()), "decision", value.decision().name(), "expectedTargetDigest", value.expectedTargetDigest())));
            bindings.stream().sorted(Comparator.comparing(value -> token(value.source()))).forEach(value -> bindingRows.add(JSONObject.of(
                    "source", key(value.source()), "target", key(value.target()), "mode", value.mode(), "requiredAccess", value.requiredAccess(),
                    "expectedTargetDigest", value.expectedTargetDigest(), "exactVersions", value.exactVersions())));
            return JSONObject.of("expectedProjectIdentity", expectedProjectIdentity, "expectedProjectRevision", expectedProjectRevision.toString(),
                    "expectedGeneration", expectedGeneration.toString(), "sourceContentDigest", sourceArchive.manifest().getString("contentDigest"),
                    "protectionContentDigest", protectionArchive.manifest().getString("contentDigest"), "changes", changeRows, "bindings", bindingRows);
        }
        public static FrozenPlan fromFacts(JSONObject facts, ProjectArchivePackage source, ProjectArchivePackage protection) {
            try {
                if (facts == null || source == null || protection == null || !facts.keySet().equals(Set.of("expectedProjectIdentity", "expectedProjectRevision", "expectedGeneration",
                        "sourceContentDigest", "protectionContentDigest", "changes", "bindings", "restorePlanDigest"))
                        || !source.manifest().getString("contentDigest").equals(facts.getString("sourceContentDigest"))
                        || !protection.manifest().getString("contentDigest").equals(facts.getString("protectionContentDigest"))) throw invalid();
                List<Change> changes = new ArrayList<>();
                for (Object value : facts.getJSONArray("changes")) {
                    JSONObject row = (JSONObject) value;
                    if (!row.keySet().equals(Set.of("objectKey", "decision", "expectedTargetDigest"))) throw invalid();
                    changes.add(new Change(readKey(row.getJSONObject("objectKey")), Decision.valueOf(row.getString("decision")), row.getString("expectedTargetDigest")));
                }
                List<Binding> bindings = new ArrayList<>();
                for (Object value : facts.getJSONArray("bindings")) {
                    JSONObject row = (JSONObject) value; Map<String, String> versions = new LinkedHashMap<>();
                    if (!row.keySet().equals(Set.of("source", "target", "mode", "requiredAccess", "expectedTargetDigest", "exactVersions"))) throw invalid();
                    for (Map.Entry<String, Object> version : row.getJSONObject("exactVersions").entrySet()) versions.put(version.getKey(), (String) version.getValue());
                    bindings.add(new Binding(readKey(row.getJSONObject("source")), readKey(row.getJSONObject("target")), row.getString("mode"), row.getString("requiredAccess"), row.getString("expectedTargetDigest"), versions));
                }
                FrozenPlan result = new FrozenPlan(null, facts.getString("expectedProjectIdentity"), revision(facts.get("expectedProjectRevision")), revision(facts.get("expectedGeneration")), source, protection, changes, bindings);
                if (!result.digest().equals(facts.getString("restorePlanDigest"))) throw invalid(); return result;
            } catch (RuntimeException error) { throw invalid(); }
        }
        private static Long revision(Object value) {
            if (!(value instanceof String text) || !text.matches("0|[1-9][0-9]*")) throw invalid(); return Long.valueOf(text);
        }
        private static JSONObject key(TypedKey value) { return JSONObject.of("kind", value.kind(), "key", value.key()); }
        private static TypedKey readKey(JSONObject value) {
            if (value == null || !value.keySet().equals(Set.of("kind", "key"))) throw invalid(); return TypedKey.of(value.getString("kind"), value.getJSONObject("key"));
        }
        private static String token(TypedKey value) { return value.kind() + ":" + value.keyJson(); }
    }
    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_restore.plan_invalid")); }
}
