package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.service.ProjectImportMappingManager.ExpectedMapping;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.po.UserInfo;

import java.util.*;

/** 服务端冻结的增量草稿写入计划；不接受HTTP直接声明target证明或写入决定。 */
public interface ProjectImportApplyManager {
    JSONObject apply(String applicationId, FrozenPlan plan, UserInfo user);

    enum Decision { CREATE, UPDATE, REUSE, KEEP_TARGET }

    /** Frozen native lineage lookup and global primary-key occupancy; neither replaces the typed source key. */
    record SourceIdentity(String sourceId, boolean matchedExisting, boolean originalIdOccupied) {
        public SourceIdentity { if (sourceId == null || sourceId.isBlank()) throw invalid(); }
    }

    record ObjectAction(TypedKey sourceKey, Decision decision, String mappingMode,
                        ExpectedMapping expectedMapping, boolean confirmedUpdate, SourceIdentity sourceIdentity) {
        public ObjectAction {
            if (sourceKey == null || decision == null || mappingMode != null && !Set.of("CREATED", "BOUND").contains(mappingMode)
                    || sourceIdentity != null && !Set.of("module", "page", "api", "flow", "table").contains(sourceKey.kind())
                    || decision == Decision.UPDATE && (!confirmedUpdate || expectedMapping == null
                        && (sourceIdentity == null || !sourceIdentity.matchedExisting() || !"BOUND".equals(mappingMode)))) throw invalid();
        }
    }

    /** 关联来自真实OntologyDefine.sourceDraftId；不生成不存在的来源文档身份。 */
    record OntologyShadow(TypedKey ontologySource, TypedKey documentSource) {
        public OntologyShadow {
            if (ontologySource == null || documentSource == null || !"ontology".equals(ontologySource.kind()) || !"document".equals(documentSource.kind())) throw invalid();
        }
    }

    record FrozenPlan(String operationId, String expectedProjectIdentity, Long expectedProjectRevision, Long expectedGeneration,
                      ProjectArchivePackage archive, List<TypedKey> selectedObjectKeys, ProjectImportBindingIndex bindings,
                      List<ObjectAction> actions, List<OntologyShadow> ontologyShadows,
                      String targetDirectoryId, String expectedTargetDirectoryDigest) {
        public FrozenPlan {
            if (expectedProjectIdentity == null || !expectedProjectIdentity.matches("[A-Za-z0-9_-]{22}")
                    || expectedProjectRevision == null || expectedProjectRevision < 0 || expectedGeneration == null || expectedGeneration < 0
                    || archive == null || selectedObjectKeys == null || bindings == null || actions == null || ontologyShadows == null
                    || selectedObjectKeys.size() > 10000 || new HashSet<>(selectedObjectKeys).size() != selectedObjectKeys.size()
                    || actions.stream().map(ObjectAction::sourceKey).distinct().count() != actions.size()
                    || !new HashSet<>(selectedObjectKeys).containsAll(actions.stream().map(ObjectAction::sourceKey).toList())
                    || ontologyShadows.stream().map(OntologyShadow::ontologySource).distinct().count() != ontologyShadows.size()
                    || ontologyShadows.stream().map(OntologyShadow::documentSource).distinct().count() != ontologyShadows.size()
                    || (targetDirectoryId == null) != (expectedTargetDirectoryDigest == null)
                    || targetDirectoryId != null && (targetDirectoryId.isBlank() || targetDirectoryId.length() > 160 || !expectedTargetDirectoryDigest.matches("[0-9a-f]{64}"))) throw invalid();
            selectedObjectKeys = List.copyOf(selectedObjectKeys); actions = List.copyOf(actions); ontologyShadows = List.copyOf(ontologyShadows);
        }

        public FrozenPlan withOperationId(String value) {
            return new FrozenPlan(value, expectedProjectIdentity, expectedProjectRevision, expectedGeneration, archive,
                    selectedObjectKeys, bindings, actions, ontologyShadows, targetDirectoryId, expectedTargetDirectoryDigest);
        }

        /** 只保存键、决策与CAS事实；正文在持久ZIP中，operationId不参与指纹。 */
        public JSONObject toFacts() {
            JSONObject facts = facts(); facts.put("applyPlanDigest", digest()); return facts;
        }

        public String digest() { return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts())); }

        private JSONObject facts() {
            JSONArray keys = new JSONArray(), bindingFacts = new JSONArray(), actionFacts = new JSONArray(), shadows = new JSONArray();
            selectedObjectKeys.stream().sorted(Comparator.comparing(FrozenPlan::token)).forEach(value -> keys.add(key(value)));
            bindings.bindings().values().stream().sorted(Comparator.comparing(value -> token(value.source()))).forEach(value -> bindingFacts.add(JSONObject.of(
                    "source", key(value.source()), "target", key(value.target()), "mode", value.mode(), "requiredAccess", value.requiredAccess(),
                    "expectedTargetDigest", value.expectedTargetDigest(), "exactVersions", value.exactVersions())));
            actions.stream().sorted(Comparator.comparing(value -> token(value.sourceKey()))).forEach(value -> actionFacts.add(JSONObject.of(
                    "sourceKey", key(value.sourceKey()), "decision", value.decision().name(), "mappingMode", value.mappingMode(),
                    "expectedMapping", value.expectedMapping() == null ? null : JSONObject.of("mappingId", value.expectedMapping().mappingId(),
                            "lastSourceDigest", value.expectedMapping().lastSourceDigest(), "lastImportedTargetDigest", value.expectedMapping().lastImportedTargetDigest(),
                            "lastOperationId", value.expectedMapping().lastOperationId()), "confirmedUpdate", value.confirmedUpdate(),
                    "sourceIdentity", value.sourceIdentity() == null ? null : JSONObject.of("sourceId", value.sourceIdentity().sourceId(),
                            "matchedExisting", value.sourceIdentity().matchedExisting(), "originalIdOccupied", value.sourceIdentity().originalIdOccupied()))));
            ontologyShadows.stream().sorted(Comparator.comparing(value -> token(value.ontologySource()))).forEach(value -> shadows.add(JSONObject.of(
                    "ontologySource", key(value.ontologySource()), "documentSource", key(value.documentSource()))));
            return JSONObject.of("expectedProjectIdentity", expectedProjectIdentity, "expectedProjectRevision", expectedProjectRevision.toString(),
                    "expectedGeneration", expectedGeneration.toString(), "contentDigest", archive.manifest().getString("contentDigest"),
                    "selectedObjectKeys", keys, "bindings", bindingFacts, "actions", actionFacts, "ontologyShadows", shadows,
                    "targetDirectoryId", targetDirectoryId, "expectedTargetDirectoryDigest", expectedTargetDirectoryDigest);
        }

        public static FrozenPlan fromFacts(JSONObject facts, ProjectArchivePackage archive) {
            try {
                if (facts == null || archive == null || !facts.keySet().equals(Set.of("expectedProjectIdentity", "expectedProjectRevision", "expectedGeneration",
                        "contentDigest", "selectedObjectKeys", "bindings", "actions", "ontologyShadows", "targetDirectoryId", "expectedTargetDirectoryDigest", "applyPlanDigest"))
                        || !archive.manifest().getString("contentDigest").equals(facts.getString("contentDigest"))) throw invalid();
                List<TypedKey> keys = new ArrayList<>(); for (Object value : facts.getJSONArray("selectedObjectKeys")) keys.add(readKey((JSONObject) value));
                List<Binding> bindings = new ArrayList<>();
                for (Object value : facts.getJSONArray("bindings")) {
                    JSONObject row = (JSONObject) value; Map<String, String> versions = new LinkedHashMap<>();
                    for (Map.Entry<String, Object> version : row.getJSONObject("exactVersions").entrySet()) versions.put(version.getKey(), (String) version.getValue());
                    bindings.add(new Binding(readKey(row.getJSONObject("source")), readKey(row.getJSONObject("target")), row.getString("mode"), row.getString("requiredAccess"), row.getString("expectedTargetDigest"), versions));
                }
                List<ObjectAction> actions = new ArrayList<>();
                for (Object value : facts.getJSONArray("actions")) {
                    JSONObject row = (JSONObject) value, prior = row.getJSONObject("expectedMapping");
                    ExpectedMapping expected = prior == null ? null : new ExpectedMapping(prior.getString("mappingId"), prior.getString("lastSourceDigest"), prior.getString("lastImportedTargetDigest"), prior.getString("lastOperationId"));
                    if (!(row.get("confirmedUpdate") instanceof Boolean confirmation)) throw invalid();
                    JSONObject provenance = row.getJSONObject("sourceIdentity");
                    SourceIdentity sourceIdentity = null;
                    if (provenance != null) {
                        if (!provenance.keySet().equals(Set.of("sourceId", "matchedExisting", "originalIdOccupied"))
                                || !(provenance.get("matchedExisting") instanceof Boolean matched) || !(provenance.get("originalIdOccupied") instanceof Boolean occupied)) throw invalid();
                        sourceIdentity = new SourceIdentity(provenance.getString("sourceId"), matched, occupied);
                    }
                    actions.add(new ObjectAction(readKey(row.getJSONObject("sourceKey")), Decision.valueOf(row.getString("decision")), row.getString("mappingMode"), expected, confirmation, sourceIdentity));
                }
                List<OntologyShadow> shadows = new ArrayList<>(); for (Object value : facts.getJSONArray("ontologyShadows")) {
                    JSONObject row = (JSONObject) value; shadows.add(new OntologyShadow(readKey(row.getJSONObject("ontologySource")), readKey(row.getJSONObject("documentSource"))));
                }
                FrozenPlan result = new FrozenPlan(null, facts.getString("expectedProjectIdentity"), revision(facts.get("expectedProjectRevision")), revision(facts.get("expectedGeneration")),
                        archive, keys, new ProjectImportBindingIndex(bindings), actions, shadows, facts.getString("targetDirectoryId"), facts.getString("expectedTargetDirectoryDigest"));
                if (!result.digest().equals(facts.getString("applyPlanDigest"))) throw invalid(); return result;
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

    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_apply.plan_invalid")); }
}
