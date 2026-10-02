package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ArchivePreflightReport;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.framework.common.I18nSupport;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** Format 2 only: bounded, database-free validation shared by Git trees and ZIP transport. */
public final class ProjectArchiveIO {
    public static final String MANIFEST_PATH = "project-manifest.json";
    public static final String WORKSPACE_PATH = ".locode/workspace.json";
    public static final Limits DEFAULT_LIMITS = new Limits(64L << 20, 32L << 20, 256L << 20, 10000);
    public record Limits(long maxZipBytes, long maxFileBytes, long maxTotalBytes, int maxEntries) {
        public Limits {
            if (maxZipBytes <= 0 || maxFileBytes <= 0 || maxTotalBytes <= 0 || maxEntries <= 0) {
                throw invalid("limits", "");
            }
        }
    }
    private static final Set<String> RESOURCE_KINDS = Set.of("service", "catalog", "rule", "formula");
    private static final Set<String> CONTEXT_FILES = Set.of(WORKSPACE_PATH, ".locode/application.json", ".locode/artifact-index.json",
        ".locode/config/modules.json", ".locode/config/roles.json", ".locode/config/permissions.json", ".locode/config/data-scopes.json",
        ".locode/config/flow-role.json", ".locode/config/flow-organize.json", ".locode/config/flow-stage.json", ".locode/config/flow-variable.json", ".locode/config/i18n.json");
    private static final Map<String, Set<String>> SOURCE_FIELDS = Map.ofEntries(
        Map.entry("application", Set.of("applicationId")), Map.entry("module", Set.of("moduleId")),
        Map.entry("page", Set.of("pageId")), Map.entry("api", Set.of("optApiId")),
        Map.entry("flow", Set.of("flowCode")), Map.entry("document", Set.of("docId")),
        Map.entry("ontology", Set.of("ontologyId")), Map.entry("table", Set.of("tableId")),
        Map.entry("relation", Set.of("relationId")), Map.entry("data-scope", Set.of("optScopeCode")),
        Map.entry("flow-role", Set.of("moduleId", "roleCode")), Map.entry("flow-organize", Set.of("moduleId", "roleCode")),
        Map.entry("flow-stage", Set.of("moduleId", "stageCode")), Map.entry("flow-variable", Set.of("moduleId", "varName")),
        Map.entry("i18n", Set.of("applicationId", "msgKey")), Map.entry("service", Set.of("serviceId")),
        Map.entry("catalog", Set.of("catalogCode")), Map.entry("rule", Set.of("ruleId")),
        Map.entry("formula", Set.of("formulaCode")), Map.entry("directory", Set.of("id")),
        Map.entry("file-node", Set.of("id")), Map.entry("resource-binding", Set.of("applicationId", "resourceId")));

    private ProjectArchiveIO() { }

    /** Recomputes byte facts, never repairs scope/selection/typed identities or unlisted files. */
    public static ProjectArchivePackage prepare(ProjectArchivePackage source) {
        if (source == null) throw invalid("context", "package");
        JSONObject manifest = source.manifest();
        Map<String, byte[]> files = source.files();
        if (manifest.getJSONArray("files") == null) throw invalid("schema", "files");
        for (Object value : manifest.getJSONArray("files")) {
            if (!(value instanceof JSONObject entry)) throw invalid("schema", "files");
            byte[] bytes = files.get(entry.getString("path"));
            if (bytes == null) throw invalid("file_missing", entry.getString("path"));
            entry.put("bytes", bytes.length);
            entry.put("sha256", ProjectArchiveSupport.sha256(bytes));
        }
        manifest.put("contentDigest", ProjectArchiveSupport.contentDigest(manifest));
        ProjectArchivePackage frozen = new ProjectArchivePackage(manifest, files);
        validate(frozen);
        return frozen;
    }

    public static void validate(ProjectArchivePackage archive) { validate(archive, DEFAULT_LIMITS); }

    public static ArchivePreflightReport preflight(ProjectArchivePackage archive) {
        try {
            validate(archive);
            JSONObject manifest = archive.manifest();
            List<ArchivePreflightReport.Diagnostic> diagnostics = new ArrayList<>();
            for (Object value : manifest.getJSONObject("coverage").getJSONArray("diagnostics")) {
                JSONObject diagnostic = (JSONObject) value;
                diagnostics.add(new ArchivePreflightReport.Diagnostic(diagnostic.getString("code"), diagnostic.getString("severity"), diagnostic.getString("message")));
            }
            return new ArchivePreflightReport(true, manifest.getString("packageScope"), manifest.getString("snapshotType"),
                manifest.getString("contentDigest"), archive.files().size(), manifest.getJSONArray("objects").size(),
                archive.files().values().stream().mapToLong(bytes -> bytes.length).sum(), diagnostics);
        } catch (ObjectException error) {
            return new ArchivePreflightReport(false, null, null, null, 0, 0, 0,
                List.of(new ArchivePreflightReport.Diagnostic("ARCHIVE_PRECHECK_FAILED", "ERROR", error.getMessage())));
        }
    }

    public static void validate(ProjectArchivePackage archive, Limits limits) {
        validatedArchive(archive, limits);
    }

    private record ValidatedArchive(JSONObject manifest, Map<String, byte[]> files, Map<String, Object> json) { }

    private static ValidatedArchive validatedArchive(ProjectArchivePackage archive, Limits limits) {
        if (archive == null || limits == null) throw invalid("context", "package");
        JSONObject manifest = archive.manifest();
        Map<String, byte[]> files = archive.files();
        ProjectArchiveSchema.validate(manifest);
        try { GitConfigValidator.parseRevision(manifest.getString("captureRevision")); }
        catch (ObjectException error) { throw invalid("schema", "captureRevision"); }
        if (files.size() + 1 > limits.maxEntries()) throw invalid("limits", "entries");
        long total = ProjectArchiveSupport.canonicalBytes(manifest).length;
        if (total > limits.maxFileBytes()) throw invalid("limits", MANIFEST_PATH);
        Map<String, JSONObject> listed = new LinkedHashMap<>();
        Map<String, Object> json = new HashMap<>();
        Set<String> folded = new HashSet<>();
        for (Object value : manifest.getJSONArray("files")) {
            JSONObject entry = (JSONObject) value;
            String path = entry.getString("path");
            validatePath(path);
            if (MANIFEST_PATH.equals(path)) throw invalid("path", "manifest is not a payload file");
            if (!folded.add(path.toLowerCase(Locale.ROOT)) || listed.putIfAbsent(path, entry) != null) throw invalid("duplicate_path", path);
            byte[] bytes = files.get(path);
            if (bytes == null) throw invalid("file_missing", path);
            total = boundedTotal(total, bytes.length, limits, path);
            if (entry.getLongValue("bytes") != bytes.length || !ProjectArchiveSupport.sha256(bytes).equals(entry.getString("sha256"))) {
                throw invalid("file_digest", path);
            }
            String text = utf8(bytes, path);
            if ("JSON".equals(entry.getString("mediaType"))) json.put(path, parseJson(text, path));
        }
        if (!files.keySet().equals(listed.keySet())) throw invalid("extra_entry", "files");
        rejectFileParents(listed.keySet());
        if (!(json.get(WORKSPACE_PATH) instanceof JSONObject workspace) || !(json.get(".locode/application.json") instanceof JSONObject application)) {
            throw invalid("context", "");
        }
        if (!Integer.valueOf(1).equals(workspace.get("version")) || !(workspace.get("nodes") instanceof JSONArray)
                || !manifest.get("sourceApplicationId").equals(workspace.get("applicationId"))
                || !manifest.get("sourceApplicationId").equals(application.get("applicationId"))) throw invalid("context", WORKSPACE_PATH);
        for (String field : List.of("gitConfig", "gitConfigRevision", "projectRevision", "generation", "projectIdentity", "imGroupId")) if (application.containsKey(field)) throw invalid("context", field);
        if (application.get("appSetUp") != null && !(application.get("appSetUp") instanceof JSONObject)) throw invalid("context", "appSetUp");
        JSONObject appSetUp = application.getJSONObject("appSetUp");
        Set<String> archiveRuntimeFields = new HashSet<>(ApplicationConfigurationFields.RUNTIME_FIELDS); archiveRuntimeFields.add("pageCode");
        if (appSetUp != null && (!archiveRuntimeFields.containsAll(appSetUp.keySet()) || appSetUp.get("pageCode") != null && !(appSetUp.get("pageCode") instanceof String))) throw invalid("context", "appSetUp classification");
        try { ApplicationConfigurationFields.validateRuntimePatch(appSetUp); }
        catch (ObjectException error) { throw invalid("context", "appSetUp"); }
        for (String field : List.of("workspaceSync", "archiveSources", "outbox", "recentOperations", "reconciliation")) if (workspace.containsKey(field)) throw invalid("context", field);
        for (Object value : workspace.getJSONArray("nodes")) if (value instanceof JSONObject node) {
            for (String field : List.of("nodeRevision", "contentRevision", "outbox", "dirty", "syncStatus")) if (node.containsKey(field)) throw invalid("context", field);
        }
        Map<String, String> nodePaths = workspacePaths(workspace);
        Map<String, JSONObject> objects = new LinkedHashMap<>();
        Map<String, List<JSONObject>> locationOwners = new HashMap<>();
        for (Object value : manifest.getJSONArray("objects")) {
            JSONObject object = (JSONObject) value;
            String kind = object.getJSONObject("objectKey").getString("kind");
            JSONObject sourceKey = object.getJSONObject("sourceKey");
            validateSourceKey(kind, sourceKey);
            if (!ProjectArchiveSupport.portableKey(kind, sourceKey).equals(object.getJSONObject("objectKey").getString("portableKey"))) throw invalid("object_key", kind);
            String identity = key(object.getJSONObject("objectKey"));
            if (objects.putIfAbsent(identity, object) != null) throw invalid("duplicate_object", kind);
            if (RESOURCE_KINDS.contains(kind) && !"TENANT".equals(object.getString("scope"))) throw invalid("scope", kind);
            if (!RESOURCE_KINDS.contains(kind) && !"role".equals(kind) && !"PROJECT".equals(object.getString("scope"))) throw invalid("scope", kind);
            Set<String> definitions = new HashSet<>();
            for (Object definitionValue : object.getJSONArray("definitions")) {
                JSONObject definition = (JSONObject) definitionValue;
                if (!definitions.add(key(JSONArray.of(definition.get("state"), definition.get("version"))))) throw invalid("duplicate_definition", kind);
                Set<String> locations = new HashSet<>();
                for (Object locationValue : definition.getJSONArray("locations")) {
                    JSONObject location = (JSONObject) locationValue;
                    if (!locations.add(key(location))) throw invalid("duplicate_definition", "locations");
                    String path = location.getString("path");
                    if (!listed.containsKey(path)) throw invalid("file_missing", path);
                    if (location.containsKey("pointer")) {
                        if (!json.containsKey(path)) throw invalid("pointer", path);
                        pointer(json.get(path), location.getString("pointer"), path);
                    }
                    if ("BODY".equals(location.getString("role")) && json.containsKey(path)) {
                        Object body = pointer(json.get(path), location.getString("pointer"), path);
                        if (body instanceof JSONObject entity && entity.keySet().containsAll(sourceKey.keySet())) {
                            for (String field : sourceKey.keySet()) if (!sourceKey.get(field).equals(entity.get(field))) throw invalid("source_key", kind);
                        }
                    }
                    locationOwners.computeIfAbsent(path, unused -> new ArrayList<>()).add(object);
                }
                validateCodecLocations(object, definition, files, json);
            }
        }
        for (String path : listed.keySet()) if (!CONTEXT_FILES.contains(path) && !locationOwners.containsKey(path)) throw invalid("extra_entry", path);
        validateWorkspace(workspace, nodePaths, objects, listed, locationOwners, manifest);
        validateClosure(manifest, objects, workspace);
        if (!ProjectArchiveSupport.contentDigest(manifest).equals(manifest.getString("contentDigest"))) throw invalid("content_digest", "");
        if ((long) files.size() + 1 + directories(files.keySet(), workspace, nodePaths).size() > limits.maxEntries()) throw invalid("limits", "entries");
        return new ValidatedArchive(manifest, files, json);
    }

    public static void validateSourceKey(String kind, JSONObject sourceKey) {
        Set<String> fields = SOURCE_FIELDS.get(kind);
        boolean role = "role".equals(kind) && (sourceKey.keySet().equals(Set.of("roleCode")) || sourceKey.keySet().equals(Set.of("roleCode", "optApiId")));
        if ((!role && (fields == null || !fields.equals(sourceKey.keySet())))
                || sourceKey.values().stream().anyMatch(value -> !(value instanceof String text) || text.isBlank())) throw invalid("source_key", kind);
    }

    public static void writeDirectory(Path root, ProjectArchivePackage source) throws IOException {
        ProjectArchivePackage archive = prepare(source);
        checkRoot(root);
        if (Files.exists(root, LinkOption.NOFOLLOW_LINKS)) {
            try (var children = Files.list(root)) { if (children.findAny().isPresent()) throw invalid("destination", ""); }
        } else Files.createDirectories(root);
        Map<String, byte[]> entries = allFiles(archive);
        for (String directory : directories(archive)) Files.createDirectories(checkedPath(root, directory));
        for (Map.Entry<String, byte[]> entry : entries.entrySet()) {
            Path file = checkedPath(root, entry.getKey());
            Files.createDirectories(file.getParent());
            Files.write(file, entry.getValue(), StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE, LinkOption.NOFOLLOW_LINKS);
        }
    }

    public static ProjectArchivePackage readDirectory(Path root) throws IOException { return readDirectory(root, DEFAULT_LIMITS); }

    public static ProjectArchivePackage readDirectory(Path root, Limits limits) throws IOException {
        checkRoot(root);
        if (!Files.isDirectory(root, LinkOption.NOFOLLOW_LINKS)) throw invalid("context", "directory");
        Map<String, byte[]> entries = new LinkedHashMap<>();
        Set<String> actualDirectories = new HashSet<>();
        long total = 0;
        int count = 0;
        try (var paths = Files.walk(root)) {
            for (var iterator = paths.iterator(); iterator.hasNext();) {
                Path path = iterator.next();
                if (path.equals(root)) continue;
                if (++count > limits.maxEntries()) throw invalid("limits", "entries");
                String relative = root.relativize(path).toString().replace('\\', '/');
                validatePath(relative);
                if (isLinkOrSpecial(path)) throw invalid("link", relative);
                if (Files.isDirectory(path, LinkOption.NOFOLLOW_LINKS)) { actualDirectories.add(relative); continue; }
                if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) throw invalid("link", relative);
                try (InputStream input = Files.newInputStream(path, StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS)) {
                    byte[] bytes = readBounded(input, limits.maxFileBytes(), relative);
                    total = boundedTotal(total, bytes.length, limits, relative);
                    entries.put(relative, bytes);
                }
            }
        }
        ProjectArchivePackage archive = packageEntries(entries, limits);
        if (!directories(archive).containsAll(actualDirectories)) throw invalid("extra_entry", "directory");
        return archive;
    }

    public static byte[] writeZip(ProjectArchivePackage source) throws IOException {
        ProjectArchivePackage archive = prepare(source);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(output, StandardCharsets.UTF_8)) {
            for (String directory : directories(archive)) { ZipEntry entry = new ZipEntry(directory + "/"); entry.setTime(0); zip.putNextEntry(entry); zip.closeEntry(); }
            for (Map.Entry<String, byte[]> file : allFiles(archive).entrySet()) {
                ZipEntry entry = new ZipEntry(file.getKey()); entry.setTime(0); zip.putNextEntry(entry); zip.write(file.getValue()); zip.closeEntry();
            }
        }
        byte[] bytes = output.toByteArray();
        if (bytes.length > DEFAULT_LIMITS.maxZipBytes()) throw invalid("limits", "zip");
        return bytes;
    }

    public static ProjectArchivePackage readZip(byte[] bytes) throws IOException { return readZip(bytes, DEFAULT_LIMITS); }

    public static ProjectArchivePackage readZip(byte[] bytes, Limits limits) throws IOException {
        if (bytes == null || bytes.length > limits.maxZipBytes()) throw invalid("limits", "zip");
        Map<String, ZipFact> central = zipDirectory(bytes, limits);
        Map<String, byte[]> files = new LinkedHashMap<>();
        Set<String> seen = new HashSet<>();
        Set<String> dirs = new HashSet<>();
        long total = 0;
        try (ZipInputStream input = new ZipInputStream(new ByteArrayInputStream(bytes), StandardCharsets.UTF_8)) {
            ZipEntry entry;
            while ((entry = input.getNextEntry()) != null) {
                String name = entry.getName();
                ZipFact fact = central.get(name);
                if (fact == null || !seen.add(name)) throw invalid("duplicate_path", name);
                byte[] content = readBounded(input, limits.maxFileBytes(), name);
                total = boundedTotal(total, content.length, limits, name);
                if (content.length != fact.size() || entry.getCrc() != fact.crc() || entry.getCompressedSize() != fact.compressed()) throw invalid("zip", name);
                if (entry.isDirectory()) { if (content.length != 0) throw invalid("zip", name); dirs.add(name.substring(0, name.length() - 1)); }
                else files.put(name, content);
                input.closeEntry();
            }
        } catch (IOException | IllegalArgumentException error) { throw invalid("zip", ""); }
        if (!seen.equals(central.keySet())) throw invalid("zip", "entries");
        ProjectArchivePackage archive = packageEntries(files, limits);
        if (!directories(archive).containsAll(dirs)) throw invalid("extra_entry", "directory");
        return archive;
    }

    /** Restores split React module sources into metadata before the existing domain codec runs. */
    public static JSONObject codecEntry(ProjectArchivePackage archive, JSONObject objectKey, String state, String version) {
        ValidatedArchive validated = validatedArchive(archive, DEFAULT_LIMITS);
        JSONObject object = findObject(validated.manifest(), objectKey);
        JSONObject definition = findDefinition(object, state, version);
        JSONObject entry = metadataEntry(definition, validated.json());
        if (entry == null || !entry.containsKey("fileType")) throw invalid("codec", objectKey.getString("kind"));
        entry = copy(entry);
        restoreModules(entry, definition, validated.files());
        return entry;
    }

    public static JSONObject decodeArtifact(ProjectArchivePackage archive, JSONObject objectKey, String state, String version) {
        ValidatedArchive validated = validatedArchive(archive, DEFAULT_LIMITS);
        JSONObject object = findObject(validated.manifest(), objectKey);
        JSONObject definition = findDefinition(object, state, version);
        JSONObject entry = metadataEntry(definition, validated.json());
        if (entry == null || !entry.containsKey("fileType")) throw invalid("codec", objectKey.getString("kind"));
        return decodeBody(object, definition, validated);
    }

    /** Native domain definitions, with one whole-package preflight and one JSON-file parse pass. */
    public static List<DecodedDefinition> decodeDefinitions(ProjectArchivePackage archive) {
        ValidatedArchive validated = validatedArchive(archive, DEFAULT_LIMITS);
        List<DecodedDefinition> result = new ArrayList<>();
        for (Object objectValue : validated.manifest().getJSONArray("objects")) {
            JSONObject object = (JSONObject) objectValue;
            for (Object definitionValue : object.getJSONArray("definitions")) {
                JSONObject definition = (JSONObject) definitionValue;
                JSONObject entry = metadataEntry(definition, validated.json());
                JSONObject body = decodeBody(object, definition, validated);
                if (entry != null && "flow".equals(entry.getString("fileType"))) {
                    // Offline import needs the source's declared native relationship evidence.
                    // The target draft writer owns clearing published relationships after rewriting.
                    JSONObject metadata = entry.getJSONObject("metadata");
                    for (String field : List.of("nodeList", "transList")) if (metadata.containsKey(field)) {
                        Object value = metadata.get(field);
                        if (value != null && !(value instanceof JSONArray)) throw invalid("codec", field);
                        body.put(field, JSON.parse(new String(ProjectArchiveSupport.canonicalBytes(value), StandardCharsets.UTF_8)));
                    }
                }
                result.add(new DecodedDefinition(object.getJSONObject("objectKey"), object.getJSONObject("sourceKey"),
                    definition.getString("state"), definition.getString("version"), object.getString("scope"),
                    entry == null ? null : entry.getString("fileType"), body));
            }
        }
        return List.copyOf(result);
    }

    public record DecodedDefinition(JSONObject objectKey, JSONObject sourceKey, String state, String version,
            String scope, String fileType, JSONObject body) {
        public DecodedDefinition {
            objectKey = copy(objectKey); sourceKey = copy(sourceKey); body = copy(body);
        }
        @Override public JSONObject objectKey() { return copy(objectKey); }
        @Override public JSONObject sourceKey() { return copy(sourceKey); }
        @Override public JSONObject body() { return copy(body); }
    }

    private static JSONObject decodeBody(JSONObject object, JSONObject definition, ValidatedArchive validated) {
        JSONObject entry = metadataEntry(definition, validated.json());
        if (entry != null && entry.containsKey("fileType")) {
            JSONObject restored = copy(entry); restoreModules(restored, definition, validated.files());
            String path = singleBody(definition);
            return WorkspaceArtifactCodec.decode(restored, utf8(validated.files().get(path), path));
        }
        JSONObject bodyLocation = bodyLocation(definition);
        String path = bodyLocation.getString("path");
        Object value = pointer(validated.json().get(path), bodyLocation.getString("pointer"), path);
        if (!(value instanceof JSONObject body)) throw invalid("codec", path);
        if (entry == null) {
            if (Set.of("page", "api", "flow", "document").contains(object.getJSONObject("objectKey").getString("kind"))) throw invalid("codec", "METADATA");
            return copy(body);
        }
        validateWorkspaceMetadata(object, definition, entry);
        JSONObject restored = copy(entry.getJSONObject("metadata"));
        restored.put("docContent", new String(ProjectArchiveSupport.canonicalBytes(JSONObject.of("fileTree", body)), StandardCharsets.UTF_8));
        return restored;
    }

    public static String metadataModulePath(String bodyPath, String fileType, String module) {
        String normalized = module.startsWith("./") ? module.substring(2) : module;
        validateRelativePath(normalized);
        String extension = WorkspaceFilePaths.extension(fileType);
        if (!bodyPath.endsWith(extension)) throw invalid("codec", bodyPath);
        return bodyPath.substring(0, bodyPath.length() - extension.length()) + ".modules/" + normalized;
    }

    private static void validateCodecLocations(JSONObject object, JSONObject definition, Map<String, byte[]> files, Map<String, Object> json) {
        JSONObject entry = metadataEntry(definition, json);
        if (entry == null) return; // Aggregate/raw entity definitions do not use a workspace codec.
        if (!entry.containsKey("fileType")) { validateWorkspaceMetadata(object, definition, entry); return; }
        String type = entry.getString("fileType");
        try { WorkspaceFilePaths.extension(type); } catch (ObjectException error) { throw invalid("codec", "fileType"); }
        String kind = object.getJSONObject("objectKey").getString("kind");
        String expectedKind = kindForFileType(type);
        String sourceId = object.getJSONObject("sourceKey").getString(sourceField(expectedKind));
        if (!kind.equals(expectedKind) || !java.util.Objects.equals(sourceId, entry.getString("remoteId")) || !(entry.get("metadata") instanceof JSONObject)) throw invalid("codec", kind);
        String body = singleBody(definition);
        if (!body.endsWith(WorkspaceFilePaths.extension(type))) throw invalid("codec", body);
        validateDocumentType(type, entry.getString("docType"));
        JSONObject restored = copy(entry);
        restoreModules(restored, definition, files);
        try { WorkspaceArtifactCodec.decode(restored, utf8(files.get(body), body)); }
        catch (ObjectException error) { throw invalid("codec", body); }
    }

    private static void restoreModules(JSONObject entry, JSONObject definition, Map<String, byte[]> files) {
        Set<String> sources = new HashSet<>();
        for (Object value : definition.getJSONArray("locations")) { JSONObject location = (JSONObject) value; if ("SOURCE".equals(location.getString("role"))) sources.add(location.getString("path")); }
        if (!"react-page".equals(entry.getString("fileType"))) { if (!sources.isEmpty()) throw invalid("codec", "SOURCE"); return; }
        JSONObject metadata = entry.getJSONObject("metadata");
        String definitionField = metadata == null ? null : metadata.getString("archiveDefinitionField");
        if (!"pageDefinition".equals(definitionField) && !"appPageDefinition".equals(definitionField)) throw invalid("codec", "archiveDefinitionField");
        JSONObject pageDefinition = metadata.getJSONObject(definitionField);
        JSONObject config = pageDefinition == null ? null : pageDefinition.getJSONObject("config");
        if (config == null || config.containsKey("source") || config.containsKey("modules")) throw invalid("codec", "React metadata");
        JSONArray keys = entry.getJSONArray("moduleKeys");
        JSONObject modules = new JSONObject();
        Set<String> expected = new HashSet<>();
        Set<String> folded = new HashSet<>();
        if (keys != null) for (Object value : keys) {
            if (!(value instanceof String module)) throw invalid("codec", "moduleKeys");
            String path = metadataModulePath(singleBody(definition), "react-page", module);
            if (!expected.add(path) || !sources.contains(path) || !folded.add(path.toLowerCase(Locale.ROOT))) throw invalid("codec", path);
            modules.put(module, utf8(files.get(path), path));
        }
        if (!sources.equals(expected)) throw invalid("codec", "SOURCE");
        if (keys != null) config.put("modules", modules);
    }

    private static JSONObject metadataEntry(JSONObject definition, Map<String, Object> json) {
        JSONObject result = null;
        for (Object value : definition.getJSONArray("locations")) {
            JSONObject location = (JSONObject) value;
            if (!"METADATA".equals(location.getString("role"))) continue;
            Object metadata = pointer(json.get(location.getString("path")), location.getString("pointer"), location.getString("path"));
            if (!(metadata instanceof JSONObject entry)) throw invalid("codec", location.getString("path"));
            if (result != null) throw invalid("codec", "METADATA"); result = entry;
        }
        return result;
    }

    private static void validateWorkspaceMetadata(JSONObject object, JSONObject definition, JSONObject entry) {
        JSONObject metadata = entry.getJSONObject("metadata");
        if (!"document".equals(object.getJSONObject("objectKey").getString("kind"))
                || !ApplicationDocument.DOC_TYPE_WORKSPACE.equals(entry.getString("docType"))
                || !WORKSPACE_PATH.equals(singleBody(definition)) || metadata == null
                || !ApplicationDocument.DOC_TYPE_WORKSPACE.equals(metadata.getString("docType"))
                || !java.util.Objects.equals(object.getJSONObject("sourceKey").getString("docId"), entry.getString("remoteId"))
                || !java.util.Objects.equals(entry.getString("remoteId"), metadata.getString("docId"))
                || metadata.containsKey("docContent")) throw invalid("codec", "workspace metadata");
    }

    private static JSONObject bodyLocation(JSONObject definition) {
        JSONObject result = null;
        for (Object value : definition.getJSONArray("locations")) {
            JSONObject location = (JSONObject) value;
            if (!"BODY".equals(location.getString("role"))) continue;
            if (result != null) throw invalid("codec", "BODY"); result = location;
        }
        if (result == null) throw invalid("codec", "BODY");
        return result;
    }

    private static JSONObject copy(JSONObject value) {
        return value == null ? null : JSON.parseObject(new String(ProjectArchiveSupport.canonicalBytes(value), StandardCharsets.UTF_8));
    }

    private static String singleBody(JSONObject definition) {
        String result = null;
        for (Object value : definition.getJSONArray("locations")) {
            JSONObject location = (JSONObject) value;
            if (!"BODY".equals(location.getString("role"))) continue;
            if (result != null || location.containsKey("pointer")) throw invalid("codec", "BODY");
            result = location.getString("path");
        }
        if (result == null) throw invalid("codec", "BODY");
        return result;
    }

    private static void validateWorkspace(JSONObject workspace, Map<String, String> paths, Map<String, JSONObject> objects,
            Map<String, JSONObject> files, Map<String, List<JSONObject>> owners, JSONObject manifest) {
        Set<String> foldedPaths = new HashSet<>(); for (String path : paths.values()) foldedPaths.add(("workspace/" + path).toLowerCase(Locale.ROOT));
        for (Object value : workspace.getJSONArray("nodes")) {
            JSONObject node = (JSONObject) value;
            if (!"file".equals(node.getString("type"))) continue;
            String type = node.getString("fileType");
            String kind = kindForFileType(type);
            validateDocumentType(type, node.getString("docType"));
            String path = "workspace/" + paths.get(node.getString("id"));
            if (!files.containsKey(path)) throw invalid("file_missing", path);
            if (owners.getOrDefault(path, List.of()).stream().noneMatch(object -> kind.equals(object.getJSONObject("objectKey").getString("kind"))
                    && node.getString("remoteId").equals(object.getJSONObject("sourceKey").getString(sourceField(kind))))) throw invalid("workspace", path);
            String expectedMedia = "md".equals(type) ? "MARKDOWN" : "react-page".equals(type) ? "SOURCE" : "JSON";
            if (!expectedMedia.equals(files.get(path).getString("mediaType"))) throw invalid("workspace", path);
            if ("react-page".equals(type)) {
                String modules = path.substring(0, path.length() - WorkspaceFilePaths.extension(type).length()) + ".modules";
                if (foldedPaths.contains(modules.toLowerCase(Locale.ROOT))) throw invalid("duplicate_path", modules);
            }
        }
        if (("PARTIAL".equals(manifest.getString("packageScope")) || "RELEASE".equals(manifest.getString("snapshotType")))
                && workspace.getJSONArray("tombstones") != null && !workspace.getJSONArray("tombstones").isEmpty()) throw invalid("scope", "tombstones");
        if ("RELEASE".equals(manifest.getString("snapshotType"))) for (JSONObject object : objects.values()) {
            for (Object value : object.getJSONArray("definitions")) if ("DRAFT".equals(((JSONObject) value).getString("state"))) throw invalid("scope", "DRAFT");
        }
    }

    private static void validateClosure(JSONObject manifest, Map<String, JSONObject> objects, JSONObject workspace) {
        for (Object value : manifest.getJSONObject("coverage").getJSONArray("diagnostics")) {
            if ("ERROR".equals(((JSONObject) value).getString("severity"))) throw invalid("coverage", "ERROR diagnostics");
        }
        for (Object value : manifest.getJSONArray("dependencies")) {
            JSONObject dependency = (JSONObject) value;
            if (!objects.containsKey(key(dependency.getJSONObject("fromObjectKey")))) throw invalid("closure", "source");
            String type = dependency.getString("dependencyType");
            String targetKind = dependency.getJSONObject("toObjectKey").getString("kind");
            boolean external = "external-file".equals(targetKind);
            if (external != "EXTERNAL_FILE".equals(type) || ("RESOURCE".equals(type) && !RESOURCE_KINDS.contains(targetKind))) throw invalid("closure", "type");
            JSONObject target = objects.get(key(dependency.getJSONObject("toObjectKey")));
            if (!external && target == null) throw invalid("closure", "target");
            String version = dependency.getString("version");
            // Flow versions identify historical definitions. Other native bindings can carry
            // receipts (for example ER snapshot MD5 or API publishTime), not artifact versions.
            if (Boolean.TRUE.equals(dependency.getBoolean("required")) && "flow".equals(targetKind) && version != null && target != null
                    && target.getJSONArray("definitions").stream().noneMatch(item -> version.equals(((JSONObject) item).getString("version")))) throw invalid("closure", "version");
        }
        Set<String> included = new HashSet<>();
        for (Object value : manifest.getJSONObject("coverage").getJSONArray("included")) included.add(key(value));
        if (!included.equals(objects.keySet())) throw invalid("coverage", "included");
        Set<String> excluded = new HashSet<>();
        for (Object value : manifest.getJSONObject("coverage").getJSONArray("excluded")) {
            String identity = key(((JSONObject) value).getJSONObject("objectKey"));
            if (!excluded.add(identity) || objects.containsKey(identity)) throw invalid("coverage", "excluded");
        }
        JSONObject selection = manifest.getJSONObject("selection");
        for (String field : List.of("requestedObjectKeys", "requiredObjectKeys")) for (Object value : selection.getJSONArray(field)) {
            if (!objects.containsKey(key(value))) throw invalid("selection", field);
        }
        Set<String> nodeIds = new HashSet<>();
        for (Object value : workspace.getJSONArray("nodes")) nodeIds.add(((JSONObject) value).getString("id"));
        for (String field : List.of("requestedNodeIds", "contextNodeIds")) for (Object value : selection.getJSONArray(field)) {
            if (!nodeIds.contains(value)) throw invalid("selection", field);
        }
        if ("FULL".equals(manifest.getString("packageScope")) && objects.values().stream().noneMatch(object -> "application".equals(object.getJSONObject("objectKey").getString("kind"))
                && manifest.getString("sourceApplicationId").equals(object.getJSONObject("sourceKey").getString("applicationId")))) throw invalid("context", "application");
    }

    private static Map<String, String> workspacePaths(JSONObject workspace) {
        try { return WorkspaceFilePaths.paths(workspace.getJSONArray("nodes")); }
        catch (ObjectException error) { throw invalid("workspace", "nodes"); }
    }

    private static void validateDocumentType(String fileType, String docType) {
        boolean document = Set.of("md", "db", "document", "ontology").contains(fileType);
        if (document && (docType == null || docType.isBlank() || ApplicationDocument.isSingletonDocType(docType))
                || !document && docType != null) throw invalid("codec", "docType");
    }

    private static String kindForFileType(String type) {
        return switch (type) {
            case "page", "mobile", "react-page" -> "page";
            case "api" -> "api";
            case "flow" -> "flow";
            case "md", "db", "document", "ontology" -> "document";
            default -> throw invalid("workspace", "fileType");
        };
    }

    private static String sourceField(String kind) { return switch (kind) { case "page" -> "pageId"; case "api" -> "optApiId"; case "flow" -> "flowCode"; case "document" -> "docId"; default -> throw invalid("codec", kind); }; }
    private static String key(Object value) { return new String(ProjectArchiveSupport.canonicalBytes(value), StandardCharsets.UTF_8); }

    private static JSONObject findObject(JSONObject manifest, JSONObject objectKey) {
        for (Object value : manifest.getJSONArray("objects")) if (key(((JSONObject) value).getJSONObject("objectKey")).equals(key(objectKey))) return (JSONObject) value;
        throw invalid("object_key", objectKey.getString("kind"));
    }

    private static JSONObject findDefinition(JSONObject object, String state, String version) {
        for (Object value : object.getJSONArray("definitions")) {
            JSONObject definition = (JSONObject) value;
            if (java.util.Objects.equals(state, definition.getString("state")) && java.util.Objects.equals(version, definition.getString("version"))) return definition;
        }
        throw invalid("duplicate_definition", "missing definition");
    }

    private static Object pointer(Object source, String pointer, String path) {
        if (pointer == null || pointer.isEmpty()) return source;
        if (!pointer.startsWith("/") || pointer.matches(".*~(?![01]).*")) throw invalid("pointer", path);
        Object value = source;
        for (String part : pointer.substring(1).split("/", -1)) {
            String field = part.replace("~1", "/").replace("~0", "~");
            if (value instanceof JSONObject object && object.containsKey(field)) value = object.get(field);
            else if (value instanceof JSONArray array && field.matches("0|[1-9][0-9]*")) {
                try { int index = Integer.parseInt(field); if (index >= array.size()) throw invalid("pointer", path); value = array.get(index); }
                catch (NumberFormatException error) { throw invalid("pointer", path); }
            } else throw invalid("pointer", path);
        }
        return value;
    }

    private static Object parseJson(String text, String path) {
        int depth = 0; boolean quoted = false; boolean escaped = false;
        for (char value : text.toCharArray()) {
            if (quoted) { if (escaped) escaped = false; else if (value == '\\') escaped = true; else if (value == '"') quoted = false; }
            else if (value == '"') quoted = true;
            else if (value == '{' || value == '[') { if (++depth > 128) throw invalid("json", path); }
            else if (value == '}' || value == ']') depth--;
        }
        ProjectArchiveSchema.validateJsonText(text, path);
        try { Object value = JSON.parse(text); if (!(value instanceof JSONObject) && !(value instanceof JSONArray)) throw invalid("json", path); return value; }
        catch (RuntimeException error) { throw invalid("json", path); }
    }

    private static String utf8(byte[] bytes, String path) {
        if (bytes == null) throw invalid("file_missing", path);
        try { return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString(); }
        catch (CharacterCodingException error) { throw invalid("encoding", path); }
    }

    private static void validatePath(String path) {
        validateRelativePath(path);
        if (!MANIFEST_PATH.equals(path) && !path.startsWith(".locode/") && !path.startsWith("workspace/")
                && !".locode".equals(path) && !"workspace".equals(path)) throw invalid("path", "");
    }

    private static void validateRelativePath(String path) {
        if (path == null || path.isBlank() || path.length() > 4096 || path.startsWith("/") || path.contains("\\") || path.indexOf(':') >= 0) throw invalid("path", "");
        for (String part : path.split("/", -1)) {
            if (part.isBlank() || ".".equals(part) || "..".equals(part) || ".git".equalsIgnoreCase(part)) throw invalid("path", "");
            try { WorkspaceFilePaths.validateName(part); } catch (ObjectException error) { throw invalid("path", ""); }
        }
    }

    private static void rejectFileParents(Set<String> files) {
        Set<String> folded = new HashSet<>(); for (String file : files) folded.add(file.toLowerCase(Locale.ROOT));
        for (String file : files) for (int index = file.lastIndexOf('/'); index >= 0; index = file.lastIndexOf('/', index - 1)) {
            if (folded.contains(file.substring(0, index).toLowerCase(Locale.ROOT))) throw invalid("duplicate_path", file);
        }
    }

    private static void checkRoot(Path root) {
        for (Path current = root.toAbsolutePath().normalize(); current != null; current = current.getParent()) {
            if (isLinkOrSpecial(current) || Files.exists(current, LinkOption.NOFOLLOW_LINKS) && !Files.isDirectory(current, LinkOption.NOFOLLOW_LINKS)) throw invalid("link", "root");
        }
    }

    private static Path checkedPath(Path root, String relative) {
        validatePath(relative);
        Path absolute = root.toAbsolutePath().normalize();
        Path path = absolute.resolve(relative).normalize();
        if (!path.startsWith(absolute) || path.equals(absolute)) throw invalid("path", "");
        for (Path current = path; current != null && current.startsWith(absolute); current = current.getParent()) if (isLinkOrSpecial(current)) throw invalid("link", relative);
        return path;
    }

    private static boolean isLinkOrSpecial(Path path) {
        if (!Files.exists(path, LinkOption.NOFOLLOW_LINKS)) return false;
        try {
            var attributes = Files.readAttributes(path, java.nio.file.attribute.BasicFileAttributes.class, LinkOption.NOFOLLOW_LINKS);
            return attributes.isSymbolicLink() || attributes.isOther();
        } catch (IOException error) { throw invalid("link", "path"); }
    }

    private static long boundedTotal(long total, long size, Limits limits, String path) {
        if (size > limits.maxFileBytes() || total > limits.maxTotalBytes() - size) throw invalid("limits", path);
        return total + size;
    }

    private static byte[] readBounded(InputStream input, long max, String path) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream(); byte[] buffer = new byte[8192]; int length;
        while ((length = input.read(buffer)) != -1) { if ((long) output.size() + length > max) throw invalid("limits", path); output.write(buffer, 0, length); }
        return output.toByteArray();
    }

    private static ProjectArchivePackage packageEntries(Map<String, byte[]> entries, Limits limits) {
        byte[] bytes = entries.remove(MANIFEST_PATH);
        Object parsed = parseJson(utf8(bytes, MANIFEST_PATH), MANIFEST_PATH);
        if (!(parsed instanceof JSONObject manifest)) throw invalid("schema", "");
        ProjectArchivePackage archive = new ProjectArchivePackage(manifest, entries); validate(archive, limits); return archive;
    }

    private static Map<String, byte[]> allFiles(ProjectArchivePackage archive) {
        Map<String, byte[]> result = new java.util.TreeMap<>(archive.files()); result.put(MANIFEST_PATH, ProjectArchiveSupport.canonicalBytes(archive.manifest())); return result;
    }

    private static Set<String> directories(ProjectArchivePackage archive) {
        Map<String, byte[]> files = archive.files();
        JSONObject workspace = JSON.parseObject(utf8(files.get(WORKSPACE_PATH), WORKSPACE_PATH));
        Map<String, String> paths = workspacePaths(workspace);
        return directories(files.keySet(), workspace, paths);
    }

    private static Set<String> directories(Set<String> files, JSONObject workspace, Map<String, String> paths) {
        Set<String> result = new TreeSet<>();
        for (String path : files) for (int index = path.lastIndexOf('/'); index >= 0; index = path.lastIndexOf('/', index - 1)) result.add(path.substring(0, index));
        for (Object value : workspace.getJSONArray("nodes")) { JSONObject node = (JSONObject) value; if ("directory".equals(node.getString("type"))) result.add("workspace/" + paths.get(node.getString("id"))); }
        return result;
    }

    private record ZipFact(long size, long crc, long compressed) { }

    /** JDK ZipEntry hides Unix mode: inspect the bounded central directory before reading content. */
    private static Map<String, ZipFact> zipDirectory(byte[] bytes, Limits limits) {
        ByteBuffer zip = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        int end = -1;
        for (int offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65557); offset--) {
            if (zip.getInt(offset) == 0x06054b50 && offset + 22 + unsignedShort(zip, offset + 20) == bytes.length) { end = offset; break; }
        }
        if (end < 0 || unsignedShort(zip, end + 4) != 0 || unsignedShort(zip, end + 6) != 0) throw invalid("zip", "");
        int count = unsignedShort(zip, end + 10);
        long size = unsignedInt(zip, end + 12), start = unsignedInt(zip, end + 16);
        if (count == 65535 || unsignedShort(zip, end + 8) != count || size == 0xffffffffL || start == 0xffffffffL
                || count > limits.maxEntries() || start + size != end) throw invalid("zip", "directory");
        int position = (int) start;
        Map<String, ZipFact> result = new LinkedHashMap<>(); Set<String> folded = new HashSet<>(); Set<Long> localOffsets = new HashSet<>(); long total = 0;
        for (int index = 0; index < count; index++) {
            if (position < 0 || position + 46 > end || zip.getInt(position) != 0x02014b50) throw invalid("zip", "entry");
            int flags = unsignedShort(zip, position + 8), method = unsignedShort(zip, position + 10);
            long compressed = unsignedInt(zip, position + 20), uncompressed = unsignedInt(zip, position + 24);
            int nameLength = unsignedShort(zip, position + 28), extraLength = unsignedShort(zip, position + 30), commentLength = unsignedShort(zip, position + 32);
            int next = position + 46 + nameLength + extraLength + commentLength;
            long localOffset = unsignedInt(zip, position + 42);
            if ((flags & 1) != 0 || (method != 0 && method != 8) || compressed == 0xffffffffL || uncompressed == 0xffffffffL
                    || unsignedInt(zip, position + 42) == 0xffffffffL || unsignedShort(zip, position + 34) != 0 || next > end) throw invalid("zip", "entry");
            String name = utf8(java.util.Arrays.copyOfRange(bytes, position + 46, position + 46 + nameLength), "zip entry");
            if (localOffset + 30 > start || !localOffsets.add(localOffset)) throw invalid("zip", "local header");
            int local = (int) localOffset;
            if (zip.getInt(local) != 0x04034b50 || unsignedShort(zip, local + 6) != flags || unsignedShort(zip, local + 8) != method) throw invalid("zip", "local header");
            int localName = unsignedShort(zip, local + 26), localExtra = unsignedShort(zip, local + 28);
            if (local + 30L + localName + localExtra + compressed > start || localName != nameLength
                    || !java.util.Arrays.equals(java.util.Arrays.copyOfRange(bytes, local + 30, local + 30 + localName), java.util.Arrays.copyOfRange(bytes, position + 46, position + 46 + nameLength))) throw invalid("zip", "local name");
            boolean directory = name.endsWith("/"); String path = directory ? name.substring(0, name.length() - 1) : name;
            validatePath(path);
            int mode = (int) (unsignedInt(zip, position + 38) >>> 16) & 0xf000;
            if (mode != 0 && mode != (directory ? 0x4000 : 0x8000)) throw invalid("link", path);
            if (!folded.add(path.toLowerCase(Locale.ROOT)) || result.putIfAbsent(name, new ZipFact(uncompressed, unsignedInt(zip, position + 16), compressed)) != null) throw invalid("duplicate_path", path);
            total = boundedTotal(total, uncompressed, limits, path);
            position = next;
        }
        if (position != end) throw invalid("zip", "directory");
        return result;
    }

    private static int unsignedShort(ByteBuffer value, int offset) { return Short.toUnsignedInt(value.getShort(offset)); }
    private static long unsignedInt(ByteBuffer value, int offset) { return Integer.toUnsignedLong(value.getInt(offset)); }
    private static ObjectException invalid(String key, Object detail) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_archive." + key, detail)); }
}
