package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ImportMappingObjectKey;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.service.ProjectImportMappingManager.ExpectedMapping;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.po.UserInfo;

import java.util.*;

/** 服务端冻结的增量内容写入计划；不接受HTTP直接声明target证明或写入决定。 */
public interface ProjectImportApplyManager {
    JSONObject apply(String applicationId, FrozenPlan plan, UserInfo user);

    enum Decision { CREATE, UPDATE, REUSE, KEEP_TARGET, SKIP }

    /** Frozen native lineage lookup and global primary-key occupancy; neither replaces the typed source key. */
    record SourceIdentity(String sourceId, boolean matchedExisting, boolean originalIdOccupied) {
        public SourceIdentity { if (sourceId == null || sourceId.isBlank()) throw invalid(); }
    }

    record ObjectAction(TypedKey sourceKey, Decision decision, String mappingMode,
                        ExpectedMapping expectedMapping, boolean confirmedUpdate, SourceIdentity sourceIdentity) {
        public ObjectAction {
            if (sourceKey == null || decision == null || mappingMode != null && !Set.of("CREATED", "BOUND").contains(mappingMode)
                    || sourceIdentity != null && !Set.of("module", "page", "api", "flow", "table").contains(sourceKey.kind())
                    || decision == Decision.UPDATE && (!confirmedUpdate || !Set.of("catalog", "rule", "formula").contains(sourceKey.kind()) && expectedMapping == null
                        && ((sourceIdentity == null || !sourceIdentity.matchedExisting()) && !"ontology".equals(sourceKey.kind()) || !"BOUND".equals(mappingMode)))) throw invalid();
        }
    }

    record PreparedBinding(TypedKey source, TypedKey target, String targetDigest, boolean finalizeContent,
                           String chosenSourceTableId, boolean unverified, String targetDraftId, String draftFingerprint) {
        public PreparedBinding {
            if (source == null || target == null || !source.kind().equals(target.kind()) || targetDigest == null || !targetDigest.matches("[0-9a-f]{64}")
                    || !Set.of("module", "document", "directory", "file-node", "table").contains(source.kind())
                    || finalizeContent && !"module".equals(source.kind()) || chosenSourceTableId != null && (!"table".equals(source.kind()) || chosenSourceTableId.isBlank())
                    || unverified && !"table".equals(source.kind())
                    || "table".equals(source.kind()) && (targetDraftId == null || targetDraftId.isBlank() || draftFingerprint == null || !draftFingerprint.matches("[0-9a-f]{64}"))
                    || !"table".equals(source.kind()) && (targetDraftId != null || draftFingerprint != null)) throw invalid();
        }
    }

    record FrozenPlan(String operationId, String expectedProjectIdentity, Long expectedProjectRevision, Long expectedGeneration,
                      ProjectArchivePackage archive, List<TypedKey> selectedObjectKeys, ProjectImportBindingIndex bindings,
                      List<ObjectAction> actions,
                      String targetDirectoryId, String expectedTargetDirectoryDigest, List<PreparedBinding> preparedBindings) {
        public FrozenPlan {
            if (expectedProjectIdentity == null || !expectedProjectIdentity.matches("[A-Za-z0-9_-]{22}")
                    || expectedProjectRevision == null || expectedProjectRevision < 0 || expectedGeneration == null || expectedGeneration < 0
                    || archive == null || selectedObjectKeys == null || bindings == null || actions == null || preparedBindings == null
                    || selectedObjectKeys.size() > 10000 || new HashSet<>(selectedObjectKeys).size() != selectedObjectKeys.size()
                    || actions.stream().map(ObjectAction::sourceKey).distinct().count() != actions.size()
                    || !new HashSet<>(selectedObjectKeys).containsAll(actions.stream().map(ObjectAction::sourceKey).toList())
                    || preparedBindings.size() > 10000 || preparedBindings.stream().map(PreparedBinding::source).distinct().count() != preparedBindings.size()
                    || !new HashSet<>(selectedObjectKeys).containsAll(preparedBindings.stream().map(PreparedBinding::source).toList())
                    || (targetDirectoryId == null) != (expectedTargetDirectoryDigest == null)
                    || targetDirectoryId != null && (targetDirectoryId.isBlank() || targetDirectoryId.length() > 160 || !expectedTargetDirectoryDigest.matches("[0-9a-f]{64}"))) throw invalid();
            selectedObjectKeys = List.copyOf(selectedObjectKeys); actions = List.copyOf(actions); preparedBindings = List.copyOf(preparedBindings);
        }

        public FrozenPlan withOperationId(String value) {
            return new FrozenPlan(value, expectedProjectIdentity, expectedProjectRevision, expectedGeneration, archive,
                    selectedObjectKeys, bindings, actions, targetDirectoryId, expectedTargetDirectoryDigest, preparedBindings);
        }

        /** 只保存键、决策与CAS事实；正文在持久ZIP中，operationId不参与指纹。 */
        public JSONObject toFacts() {
            JSONObject facts = facts(); facts.put("applyPlanDigest", digest()); return facts;
        }

        public String digest() { return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts())); }

        private JSONObject facts() {
            JSONArray keys = new JSONArray(), bindingFacts = new JSONArray(), actionFacts = new JSONArray();
            selectedObjectKeys.stream().sorted(Comparator.comparing(FrozenPlan::token)).forEach(value -> keys.add(key(value)));
            bindings.bindings().values().stream().sorted(Comparator.comparing(value -> token(value.source()))).forEach(value -> bindingFacts.add(JSONObject.of(
                    "source", key(value.source()), "target", key(value.target()), "mode", value.mode(), "requiredAccess", value.requiredAccess(),
                    "expectedTargetDigest", value.expectedTargetDigest())));
            actions.stream().sorted(Comparator.comparing(value -> token(value.sourceKey()))).forEach(value -> actionFacts.add(JSONObject.of(
                    "sourceKey", key(value.sourceKey()), "decision", value.decision().name(), "mappingMode", value.mappingMode(),
                    "expectedMapping", value.expectedMapping() == null ? null : JSONObject.of("mappingId", value.expectedMapping().mappingId(),
                            "lastSourceDigest", value.expectedMapping().lastSourceDigest(), "lastImportedTargetDigest", value.expectedMapping().lastImportedTargetDigest(),
                            "lastOperationId", value.expectedMapping().lastOperationId(), "targetKey", key(new TypedKey(value.expectedMapping().targetKey().kind(), value.expectedMapping().targetKey().keyJson())),
                            "mappingMode", value.expectedMapping().mappingMode()), "confirmedUpdate", value.confirmedUpdate(),
                    "sourceIdentity", value.sourceIdentity() == null ? null : JSONObject.of("sourceId", value.sourceIdentity().sourceId(),
                            "matchedExisting", value.sourceIdentity().matchedExisting(), "originalIdOccupied", value.sourceIdentity().originalIdOccupied()))));
            return JSONObject.of("expectedProjectIdentity", expectedProjectIdentity, "expectedProjectRevision", expectedProjectRevision.toString(),
                    "expectedGeneration", expectedGeneration.toString(), "contentDigest", archive.manifest().getString("contentDigest"),
                    "selectedObjectKeys", keys, "bindings", bindingFacts, "actions", actionFacts,
                    "targetDirectoryId", targetDirectoryId, "expectedTargetDirectoryDigest", expectedTargetDirectoryDigest,
                    "preparedBindings", preparedBindings.stream().sorted(Comparator.comparing(value -> token(value.source()))).map(value -> JSONObject.of(
                            "source", key(value.source()), "target", key(value.target()), "targetDigest", value.targetDigest(), "finalize", value.finalizeContent(),
                            "chosenSourceTableId", value.chosenSourceTableId(), "unverified", value.unverified(),
                            "targetDraftId", value.targetDraftId(), "draftFingerprint", value.draftFingerprint())).toList());
        }

        public static FrozenPlan fromFacts(JSONObject facts, ProjectArchivePackage archive) {
            try {
                if (facts == null || archive == null || !facts.keySet().equals(Set.of("expectedProjectIdentity", "expectedProjectRevision", "expectedGeneration",
                        "contentDigest", "selectedObjectKeys", "bindings", "actions", "targetDirectoryId", "expectedTargetDirectoryDigest", "preparedBindings", "applyPlanDigest"))
                        || !archive.manifest().getString("contentDigest").equals(facts.getString("contentDigest"))) throw invalid();
                List<TypedKey> keys = new ArrayList<>(); for (Object value : facts.getJSONArray("selectedObjectKeys")) keys.add(readKey((JSONObject) value));
                List<Binding> bindings = new ArrayList<>();
                for (Object value : facts.getJSONArray("bindings")) {
                    JSONObject row = (JSONObject) value;
                    if (!row.keySet().equals(Set.of("source", "target", "mode", "requiredAccess", "expectedTargetDigest"))) throw invalid();
                    bindings.add(new Binding(readKey(row.getJSONObject("source")), readKey(row.getJSONObject("target")), row.getString("mode"), row.getString("requiredAccess"), row.getString("expectedTargetDigest")));
                }
                List<ObjectAction> actions = new ArrayList<>();
                for (Object value : facts.getJSONArray("actions")) {
                    JSONObject row = (JSONObject) value, prior = row.getJSONObject("expectedMapping");
                    if (prior != null && !prior.keySet().equals(Set.of("mappingId", "lastSourceDigest", "lastImportedTargetDigest", "lastOperationId", "targetKey", "mappingMode"))) throw invalid();
                    TypedKey previousTarget = prior == null ? null : readKey(prior.getJSONObject("targetKey"));
                    ExpectedMapping expected = prior == null ? null : new ExpectedMapping(prior.getString("mappingId"), prior.getString("lastSourceDigest"), prior.getString("lastImportedTargetDigest"), prior.getString("lastOperationId"),
                            new ImportMappingObjectKey(previousTarget.kind(), previousTarget.keyJson()), prior.getString("mappingMode"));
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
                List<PreparedBinding> prepared = new ArrayList<>();
                for (Object value : facts.getJSONArray("preparedBindings")) {
                    JSONObject row = (JSONObject) value;
                    if (!row.keySet().equals(Set.of("source", "target", "targetDigest", "finalize", "chosenSourceTableId", "unverified", "targetDraftId", "draftFingerprint"))
                            || !(row.get("finalize") instanceof Boolean finish) || !(row.get("unverified") instanceof Boolean unknown)) throw invalid();
                    prepared.add(new PreparedBinding(readKey(row.getJSONObject("source")), readKey(row.getJSONObject("target")), row.getString("targetDigest"), finish, row.getString("chosenSourceTableId"), unknown, row.getString("targetDraftId"), row.getString("draftFingerprint")));
                }
                FrozenPlan result = new FrozenPlan(null, facts.getString("expectedProjectIdentity"), revision(facts.get("expectedProjectRevision")), revision(facts.get("expectedGeneration")),
                        archive, keys, new ProjectImportBindingIndex(bindings), actions, facts.getString("targetDirectoryId"), facts.getString("expectedTargetDirectoryDigest"), prepared);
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
