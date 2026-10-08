package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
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
    public static final String MANIFEST_PATH = "manifest.json";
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
    private static final Set<String> CONTEXT_FILES = Set.of(WORKSPACE_PATH, ".locode/application.json", ".locode/workspace-nodes.json",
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
        return prepare(source, false);
    }

    public static ProjectArchivePackage prepareVersionArchive(ProjectArchivePackage source) {
        return prepare(source, true);
    }

    private static ProjectArchivePackage prepare(ProjectArchivePackage source, boolean versionStorage) {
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
        if (versionStorage) validateVersionArchive(frozen); else validate(frozen);
        return frozen;
    }

    public static void validate(ProjectArchivePackage archive) { validate(archive, DEFAULT_LIMITS); }

    /** Stores native version content without imposing editor business rules. */
    public static void validateVersionArchive(ProjectArchivePackage archive) {
        decodeDefinitions(validatedArchive(archive, DEFAULT_LIMITS, true), true);
    }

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

    private record ValidatedArchive(JSONObject manifest, Map<String, byte[]> files) { }

    private static ValidatedArchive validatedArchive(ProjectArchivePackage archive, Limits limits) {
        return validatedArchive(archive, limits, false);
    }

    private static ValidatedArchive validatedArchive(ProjectArchivePackage archive, Limits limits, boolean versionStorage) {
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
            if (entry.getLongValue("bytes") != bytes.length || !ProjectArchiveSupport.sha256(bytes).equals(entry.getString("sha256"))) throw invalid("file_digest", path);
        }
        if (!files.keySet().equals(listed.keySet())) throw invalid("extra_entry", "files");
        rejectFileParents(listed.keySet());
        if (!listed.containsKey(".locode/workspace-nodes.json") || !listed.containsKey(".locode/application.json") || "PARTIAL".equals(manifest.getString("packageScope")) && listed.containsKey(WORKSPACE_PATH)) throw invalid("context", "");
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
                    String pointer = location.getString("pointer");
                    if (pointer != null && (!pointer.isEmpty() && !pointer.startsWith("/") || pointer.matches(".*~(?![01]).*"))) throw invalid("pointer", path);
                    locationOwners.computeIfAbsent(path, unused -> new ArrayList<>()).add(object);
                }
                bodyLocation(definition);
                if ("document".equals(kind)) {
                    JSONObject location = bodyLocation(definition);
                    String path = location.getString("path");
                    Object nativeBody = pointer(parseJson(utf8(files.get(path), path), path), location.getString("pointer"), path);
                    if (!(nativeBody instanceof JSONObject document)) throw invalid("json", path);
                    ProjectDocumentArchiveFormat.validateArchive(document);
                }
            }
        }
        for (String path : listed.keySet()) if (!CONTEXT_FILES.contains(path) && !locationOwners.containsKey(path)) throw invalid("extra_entry", path);
        validateClosure(manifest, objects, versionStorage);
        if (!ProjectArchiveSupport.contentDigest(manifest).equals(manifest.getString("contentDigest"))) throw invalid("content_digest", "");
        if ((long) files.size() + 1 + directories(files.keySet()).size() > limits.maxEntries()) throw invalid("limits", "entries");
        return new ValidatedArchive(manifest, files);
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

    /** Git trees use the same bounded byte-level manifest and whole-package checks as ZIP input. */
    public static ProjectArchivePackage readTree(Map<String, byte[]> source) {
        return readTree(source, false);
    }

    public static ProjectArchivePackage readVersionTree(Map<String, byte[]> source) {
        return readTree(source, true);
    }

    private static ProjectArchivePackage readTree(Map<String, byte[]> source, boolean versionStorage) {
        if (source == null || source.size() > DEFAULT_LIMITS.maxEntries()) throw invalid("limits", "entries");
        Map<String, byte[]> files = new LinkedHashMap<>(); Set<String> folded = new HashSet<>(); long total = 0;
        for (Map.Entry<String, byte[]> entry : source.entrySet()) {
            validatePath(entry.getKey());
            if (!folded.add(entry.getKey().toLowerCase(Locale.ROOT))) throw invalid("duplicate_path", entry.getKey());
            if (entry.getValue() == null) throw invalid("file_missing", entry.getKey());
            total = boundedTotal(total, entry.getValue().length, DEFAULT_LIMITS, entry.getKey());
            files.put(entry.getKey(), entry.getValue().clone());
        }
        return packageEntries(files, DEFAULT_LIMITS, versionStorage);
    }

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
        return writeZip(source, false);
    }

    public static byte[] writeVersionZip(ProjectArchivePackage source) throws IOException {
        return writeZip(source, true);
    }

    private static byte[] writeZip(ProjectArchivePackage source, boolean versionStorage) throws IOException {
        ProjectArchivePackage archive = prepare(source, versionStorage);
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
        return readZip(bytes, limits, false);
    }

    public static ProjectArchivePackage readVersionZip(byte[] bytes) throws IOException {
        return readZip(bytes, DEFAULT_LIMITS, true);
    }

    private static ProjectArchivePackage readZip(byte[] bytes, Limits limits, boolean versionStorage) throws IOException {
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
        ProjectArchivePackage archive = packageEntries(files, limits, versionStorage);
        if (!directories(archive).containsAll(dirs)) throw invalid("extra_entry", "directory");
        return archive;
    }

    /** Document archive JSON values are decoded to database strings at this explicit native boundary. */
    public static List<DecodedDefinition> decodeDefinitions(ProjectArchivePackage archive) {
        return decodeDefinitions(validatedArchive(archive, DEFAULT_LIMITS), false);
    }

    public static List<DecodedDefinition> decodeVersionDefinitions(ProjectArchivePackage archive) {
        return decodeDefinitions(validatedArchive(archive, DEFAULT_LIMITS, true), true);
    }

    private static List<DecodedDefinition> decodeDefinitions(ValidatedArchive validated, boolean versionStorage) {
        Map<String, Object> json = new HashMap<>();
        for (Map.Entry<String, byte[]> file : validated.files().entrySet()) json.put(file.getKey(), parseJson(utf8(file.getValue(), file.getKey()), file.getKey()));
        validateNativeContext(validated.manifest(), json, versionStorage);
        List<DecodedDefinition> result = new ArrayList<>();
        for (Object objectValue : validated.manifest().getJSONArray("objects")) {
            JSONObject object = (JSONObject) objectValue;
            JSONObject sourceKey = object.getJSONObject("sourceKey");
            for (Object definitionValue : object.getJSONArray("definitions")) {
                JSONObject definition = (JSONObject) definitionValue;
                JSONObject location = bodyLocation(definition);
                String path = location.getString("path");
                Object value = pointer(json.get(path), location.getString("pointer"), path);
                if (!(value instanceof JSONObject body)) throw invalid("json", path);
                for (String field : sourceKey.keySet()) if (!sourceKey.get(field).equals(body.get(field))) throw invalid("source_key", object.getJSONObject("objectKey").getString("kind"));
                JSONObject databaseBody = "document".equals(object.getJSONObject("objectKey").getString("kind"))
                        ? ProjectDocumentArchiveFormat.toDatabase(body) : body;
                result.add(new DecodedDefinition(object.getJSONObject("objectKey"), sourceKey,
                    definition.getString("state"), definition.getString("version"), object.getString("scope"), null, databaseBody));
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

    private static void validateNativeContext(JSONObject manifest, Map<String, Object> json, boolean versionStorage) {
        if (!(json.get(".locode/application.json") instanceof JSONObject application) || !manifest.get("sourceApplicationId").equals(application.get("applicationId"))
                || !(json.get(".locode/workspace-nodes.json") instanceof JSONArray)) throw invalid("context", ".locode/application.json");
        if (json.containsKey(WORKSPACE_PATH)) {
            if ("PARTIAL".equals(manifest.getString("packageScope")) || !(json.get(WORKSPACE_PATH) instanceof JSONObject workspace)
                || !manifest.get("sourceApplicationId").equals(workspace.get("applicationId"))
                || !ApplicationDocument.DOC_TYPE_WORKSPACE.equals(workspace.getString("docType"))
                || !(workspace.get("docContent") instanceof JSONObject)) throw invalid("context", WORKSPACE_PATH);
        }
        for (String field : List.of("gitConfig", "gitConfigRevision", "projectRevision", "generation", "projectIdentity", "imGroupId")) if (application.containsKey(field)) throw invalid("context", field);
        if (application.get("appSetUp") != null && !(application.get("appSetUp") instanceof JSONObject)) throw invalid("context", "appSetUp");
        JSONObject appSetUp = application.getJSONObject("appSetUp");
        if (!versionStorage && appSetUp != null && !ApplicationConfigurationFields.RUNTIME_FIELDS.containsAll(appSetUp.keySet())) throw invalid("context", "appSetUp classification");
        try { if (!versionStorage) ApplicationConfigurationFields.validateRuntimePatch(appSetUp); }
        catch (ObjectException failure) { throw invalid("context", "appSetUp"); }
    }

    private static JSONObject bodyLocation(JSONObject definition) {
        JSONObject result = null;
        for (Object value : definition.getJSONArray("locations")) {
            JSONObject location = (JSONObject) value;
            if (!"BODY".equals(location.getString("role"))) continue;
            if (result != null) throw invalid("json", "BODY"); result = location;
        }
        if (result == null) throw invalid("json", "BODY");
        return result;
    }

    private static JSONObject copy(JSONObject value) {
        return value == null ? null : JSON.parseObject(new String(ProjectArchiveSupport.canonicalBytes(value), StandardCharsets.UTF_8));
    }

    private static void validateClosure(JSONObject manifest, Map<String, JSONObject> objects, boolean versionStorage) {
        for (Object value : manifest.getJSONObject("coverage").getJSONArray("diagnostics")) {
            if (!versionStorage && "ERROR".equals(((JSONObject) value).getString("severity"))) throw invalid("coverage", "ERROR diagnostics");
        }
        for (Object value : manifest.getJSONArray("dependencies")) {
            JSONObject dependency = (JSONObject) value;
            if (!objects.containsKey(key(dependency.getJSONObject("fromObjectKey")))) throw invalid("closure", "source");
            String type = dependency.getString("dependencyType");
            String targetKind = dependency.getJSONObject("toObjectKey").getString("kind");
            boolean external = "external-file".equals(targetKind);
            if (external != "EXTERNAL_FILE".equals(type) || ("RESOURCE".equals(type) && !RESOURCE_KINDS.contains(targetKind))) throw invalid("closure", "type");
            JSONObject target = objects.get(key(dependency.getJSONObject("toObjectKey")));
            if (!versionStorage && !external && target == null) throw invalid("closure", "target");
            String version = dependency.getString("version");
            // Flow versions identify historical definitions. Other native bindings can carry
            // receipts (for example ER snapshot MD5 or API publishTime), not artifact versions.
            if (!versionStorage && Boolean.TRUE.equals(dependency.getBoolean("required")) && "flow".equals(targetKind) && version != null && target != null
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
        if ("RELEASE".equals(manifest.getString("snapshotType"))) for (JSONObject object : objects.values())
            for (Object definition : object.getJSONArray("definitions")) if ("DRAFT".equals(((JSONObject) definition).getString("state"))) throw invalid("scope", "DRAFT");
        if ("FULL".equals(manifest.getString("packageScope")) && objects.values().stream().noneMatch(object -> "application".equals(object.getJSONObject("objectKey").getString("kind"))
                && manifest.getString("sourceApplicationId").equals(object.getJSONObject("sourceKey").getString("applicationId")))) throw invalid("context", "application");
    }

    private static String key(Object value) { return new String(ProjectArchiveSupport.canonicalBytes(value), StandardCharsets.UTF_8); }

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
        String root = path.split("/", 2)[0];
        if (!MANIFEST_PATH.equals(path) && !".locode".equals(root) && WorkspaceFilePaths.isReservedRoot(root)) {
            throw invalid("path", root);
        }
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
        return packageEntries(entries, limits, false);
    }

    private static ProjectArchivePackage packageEntries(Map<String, byte[]> entries, Limits limits, boolean versionStorage) {
        byte[] bytes = entries.remove(MANIFEST_PATH);
        Object parsed = parseJson(utf8(bytes, MANIFEST_PATH), MANIFEST_PATH);
        if (!(parsed instanceof JSONObject manifest)) throw invalid("schema", "");
        ProjectArchivePackage archive = new ProjectArchivePackage(manifest, entries);
        if (versionStorage) decodeDefinitions(validatedArchive(archive, limits, true), true); else validate(archive, limits);
        return archive;
    }

    private static Map<String, byte[]> allFiles(ProjectArchivePackage archive) {
        Map<String, byte[]> result = new java.util.TreeMap<>(archive.files());
        byte[] manifest = JSON.toJSONString(archive.manifest(), JSONWriter.Feature.WriteMapNullValue, JSONWriter.Feature.PrettyFormat).getBytes(StandardCharsets.UTF_8);
        long total = boundedTotal(0, manifest.length, DEFAULT_LIMITS, MANIFEST_PATH);
        for (Map.Entry<String, byte[]> file : result.entrySet()) total = boundedTotal(total, file.getValue().length, DEFAULT_LIMITS, file.getKey());
        result.put(MANIFEST_PATH, manifest);
        return result;
    }

    /** Writer's readable manifest plus untouched native payload bytes, shared by Git and ZIP. */
    public static Map<String, byte[]> treeFiles(ProjectArchivePackage archive) {
        validate(archive); return java.util.Collections.unmodifiableMap(allFiles(archive));
    }

    public static Map<String, byte[]> versionTreeFiles(ProjectArchivePackage archive) {
        validateVersionArchive(archive); return java.util.Collections.unmodifiableMap(allFiles(archive));
    }

    private static Set<String> directories(ProjectArchivePackage archive) { return directories(archive.files().keySet()); }

    private static Set<String> directories(Set<String> files) {
        Set<String> result = new TreeSet<>();
        for (String path : files) for (int index = path.lastIndexOf('/'); index >= 0; index = path.lastIndexOf('/', index - 1)) result.add(path.substring(0, index));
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
