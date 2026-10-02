package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.common.I18nSupport;

import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;

/** Internal durable native tree. No ZIP, Git, filesystem or current-project read belongs here. */
final class ProjectRestoreAppliedArchiveSupport {
    static final String ARCHIVE_FIELD = "restoreAppliedArchive";

    private ProjectRestoreAppliedArchiveSupport() { }

    static JSONObject checkpoint(ProjectArchivePackage archive) {
        Map<String, byte[]> files = ProjectArchiveIO.treeFiles(archive);
        JSONObject tree = new JSONObject();
        new TreeMap<>(files).forEach((path, bytes) -> tree.put(path, text(bytes)));
        JSONObject manifest = archive.manifest();
        assertFullDraft(manifest);
        return JSONObject.of(ARCHIVE_FIELD, JSONObject.of("tree", tree, "treeDigest", treeDigest(files)),
                "restoreContentDigest", manifest.getString("contentDigest"), "restoreCaptureRevision", manifest.getString("captureRevision"));
    }

    static ProjectArchivePackage read(ApplicationVersionOperation operation) {
        try {
            if (operation == null || operation.getType() != ApplicationVersionOperation.Type.RESTORE
                    || Set.of(ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY).contains(operation.getPhase())) throw invalid();
            JSONObject checkpoint = operation.getCheckpointJson(), receipt = operation.getResultJson();
            if (checkpoint == null || receipt == null || !Boolean.TRUE.equals(checkpoint.get("dbApplied"))
                    || !(checkpoint.get(ARCHIVE_FIELD) instanceof JSONObject frozen)
                    || !frozen.keySet().equals(Set.of("tree", "treeDigest")) || !(frozen.get("tree") instanceof JSONObject texts)) throw invalid();
            Map<String, byte[]> tree = files(texts);
            if (!Objects.equals(treeDigest(tree), string(frozen, "treeDigest"))) throw invalid();
            ProjectArchivePackage archive = ProjectArchiveIO.readTree(tree);
            Map<String, byte[]> materialized = ProjectArchiveIO.treeFiles(archive);
            if (!tree.keySet().equals(materialized.keySet()) || tree.entrySet().stream().anyMatch(entry ->
                    !java.util.Arrays.equals(entry.getValue(), materialized.get(entry.getKey())))) throw invalid();
            JSONObject manifest = archive.manifest(); assertFullDraft(manifest);
            if (!Objects.equals(operation.getApplicationId(), manifest.get("sourceApplicationId"))
                    || !Objects.equals(operation.getTopUnit(), manifest.get("sourceTopUnit"))
                    || !Objects.equals(operation.getProjectIdentity(), manifest.get("sourceProjectIdentity"))) throw invalid();
            String capture = string(checkpoint, "restoreCaptureRevision"), digest = string(checkpoint, "restoreContentDigest");
            if (!Objects.equals(capture, manifest.get("captureRevision")) || !Objects.equals(digest, manifest.get("contentDigest"))
                    || !Objects.equals(capture, string(receipt, "appliedRevision")) || !Objects.equals(digest, string(receipt, "restoreContentDigest"))) throw invalid();
            long revision = counter(receipt, "appliedRevision"), generation = counter(receipt, "appliedGeneration");
            if (!(receipt.get("changed") instanceof Boolean changed) || operation.getExpectedRevision() == null || operation.getExpectedGeneration() == null
                    || operation.getExpectedRevision() < 0 || operation.getExpectedGeneration() < 0) throw invalid();
            if (revision != (changed ? Math.addExact(operation.getExpectedRevision(), 1) : operation.getExpectedRevision())
                    || generation != (changed ? Math.addExact(operation.getExpectedGeneration(), 1) : operation.getExpectedGeneration())
                    || !Objects.equals(string(checkpoint, "appliedRevision"), string(receipt, "appliedRevision"))
                    || !Objects.equals(string(checkpoint, "generation"), string(receipt, "appliedGeneration"))) throw invalid();
            if (receipt.containsKey("projectRevision") && !Objects.equals(receipt.get("projectRevision"), receipt.get("appliedRevision"))
                    || receipt.containsKey("generation") && !Objects.equals(receipt.get("generation"), receipt.get("appliedGeneration"))) throw invalid();
            return archive;
        } catch (RuntimeException error) { throw invalid(); }
    }

    private static Map<String, byte[]> files(JSONObject texts) {
        if (texts.isEmpty() || texts.size() > ProjectArchiveIO.DEFAULT_LIMITS.maxEntries()) throw invalid();
        Map<String, byte[]> files = new TreeMap<>(); long total = 0;
        for (Map.Entry<String, Object> entry : texts.entrySet()) {
            if (!(entry.getValue() instanceof String text) || text.length() > ProjectArchiveIO.DEFAULT_LIMITS.maxFileBytes()) throw invalid();
            byte[] bytes = bytes(text);
            total = Math.addExact(total, bytes.length);
            if (bytes.length > ProjectArchiveIO.DEFAULT_LIMITS.maxFileBytes() || total > ProjectArchiveIO.DEFAULT_LIMITS.maxTotalBytes()) throw invalid();
            files.put(entry.getKey(), bytes);
        }
        return files;
    }

    private static String treeDigest(Map<String, byte[]> files) {
        Map<String, String> facts = new TreeMap<>();
        files.forEach((path, bytes) -> facts.put(path, ProjectArchiveSupport.sha256(bytes)));
        return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts));
    }

    private static void assertFullDraft(JSONObject manifest) {
        if (!"FULL".equals(manifest.get("packageScope")) || !"DRAFT".equals(manifest.get("snapshotType"))) throw invalid();
    }

    private static String text(byte[] bytes) {
        try { return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString(); }
        catch (CharacterCodingException error) { throw invalid(); }
    }

    private static byte[] bytes(String text) {
        try {
            ByteBuffer encoded = StandardCharsets.UTF_8.newEncoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).encode(CharBuffer.wrap(text));
            byte[] result = new byte[encoded.remaining()]; encoded.get(result); return result;
        } catch (CharacterCodingException error) { throw invalid(); }
    }

    private static String string(JSONObject object, String field) { if (!(object.get(field) instanceof String text)) throw invalid(); return text; }
    private static long counter(JSONObject object, String field) { String value = string(object, field); if (!value.matches("0|[1-9][0-9]*")) throw invalid(); return Long.parseLong(value); }
    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_restore.plan_invalid")); }
}
