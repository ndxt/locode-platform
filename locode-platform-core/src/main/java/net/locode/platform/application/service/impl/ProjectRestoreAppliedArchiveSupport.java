package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.common.I18nSupport;

import java.io.IOException;
import java.util.Base64;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;

/** Internal compressed native evidence. No Git, filesystem or current-project read belongs here. */
final class ProjectRestoreAppliedArchiveSupport {
    static final String ARCHIVE_FIELD = "restoreAppliedArchive";

    private ProjectRestoreAppliedArchiveSupport() { }

    static JSONObject checkpoint(ProjectArchivePackage archive) {
        Map<String, byte[]> files = ProjectArchiveIO.versionTreeFiles(archive);
        JSONObject manifest = archive.manifest();
        assertFullDraft(manifest);
        try {
            String zip = Base64.getEncoder().encodeToString(ProjectArchiveIO.writeVersionZip(archive));
            return JSONObject.of(ARCHIVE_FIELD, JSONObject.of("zipBase64", zip, "treeDigest", treeDigest(files)),
                    "restoreContentDigest", manifest.getString("contentDigest"), "restoreCaptureRevision", manifest.getString("captureRevision"));
        } catch (IOException failure) { throw invalid(); }
    }

    static ProjectArchivePackage read(ApplicationVersionOperation operation) {
        try {
            if (operation == null || operation.getType() != ApplicationVersionOperation.Type.RESTORE
                    || Set.of(ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY).contains(operation.getPhase())) throw invalid();
            JSONObject checkpoint = operation.getCheckpointJson(), receipt = operation.getResultJson();
            if (checkpoint == null || receipt == null || !Boolean.TRUE.equals(checkpoint.get("dbApplied"))
                    || !(checkpoint.get(ARCHIVE_FIELD) instanceof JSONObject frozen)
                    || !frozen.keySet().equals(Set.of("zipBase64", "treeDigest")) || !(frozen.get("zipBase64") instanceof String zip)
                    || zip.isEmpty() || zip.length() > 4L * ((ProjectArchiveIO.DEFAULT_LIMITS.maxZipBytes() + 2) / 3)) throw invalid();
            byte[] encoded = Base64.getDecoder().decode(zip);
            if (!Base64.getEncoder().encodeToString(encoded).equals(zip)) throw invalid();
            ProjectArchivePackage archive = ProjectArchiveIO.readVersionZip(encoded);
            Map<String, byte[]> tree = ProjectArchiveIO.versionTreeFiles(archive);
            if (!Objects.equals(treeDigest(tree), string(frozen, "treeDigest"))) throw invalid();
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
        } catch (RuntimeException | IOException error) { throw invalid(); }
    }

    private static String treeDigest(Map<String, byte[]> files) {
        Map<String, String> facts = new TreeMap<>();
        files.forEach((path, bytes) -> facts.put(path, ProjectArchiveSupport.sha256(bytes)));
        return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts));
    }

    private static void assertFullDraft(JSONObject manifest) {
        if (!"FULL".equals(manifest.get("packageScope")) || !"DRAFT".equals(manifest.get("snapshotType"))) throw invalid();
    }

    private static String string(JSONObject object, String field) { if (!(object.get(field) instanceof String text)) throw invalid(); return text; }
    private static long counter(JSONObject object, String field) { String value = string(object, field); if (!value.matches("0|[1-9][0-9]*")) throw invalid(); return Long.parseLong(value); }
    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_restore.plan_invalid")); }
}
