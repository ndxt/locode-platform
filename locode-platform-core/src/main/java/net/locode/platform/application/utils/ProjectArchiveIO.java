package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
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
import java.util.*;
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
    private static final Set<String> CONTEXT_FILES = Set.of(WORKSPACE_PATH, ".locode/application.json", ".locode/workspace-nodes.json");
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

    /** Validates storage facts and native identities, not editor or runtime business rules. */
    public static void validate(ProjectArchivePackage archive, Limits limits) {
        validatedArchive(archive, limits);
    }

    private record ValidatedArchive(JSONObject manifest, Map<String, Object> json) { }

    private static ValidatedArchive validatedArchive(ProjectArchivePackage archive, Limits limits) {
        if (archive == null || limits == null) throw invalid("context", "package");
        JSONObject manifest = archive.manifest();
        Set<String> paths = archive.filePaths();
        ProjectArchiveSchema.validate(manifest);
        try { GitConfigValidator.parseRevision(manifest.getString("captureRevision")); }
        catch (ObjectException error) { throw invalid("schema", "captureRevision"); }
        if (paths.size() + 1 > limits.maxEntries()) throw capacity("entries", paths.size() + 1L, limits.maxEntries());
        long total = ProjectArchiveSupport.canonicalBytes(manifest).length;
        if (total > limits.maxFileBytes()) throw capacity(MANIFEST_PATH + " bytes", total, limits.maxFileBytes());
        Map<String, JSONObject> listed = new LinkedHashMap<>();
        Set<String> folded = new HashSet<>();
        for (Object value : manifest.getJSONArray("files")) {
            JSONObject entry = (JSONObject) value;
            String path = entry.getString("path");
            validatePath(path);
            if (MANIFEST_PATH.equals(path)) throw invalid("path", "manifest is not a payload file");
            String foldedPath = path.toLowerCase(Locale.ROOT);
            boolean staticFile = ProjectArchiveLayout.isStaticFile(path);
            if (ProjectArchiveLayout.STATIC_PREFIX.equals(foldedPath + "/")
                    || !staticFile && foldedPath.startsWith(ProjectArchiveLayout.STATIC_PREFIX)) throw invalid("path", path);
            String mediaType = staticFile ? ProjectArchiveLayout.STATIC_MEDIA_TYPE : "JSON";
            if (!mediaType.equals(entry.getString("mediaType"))) throw invalid("schema", path);
            if (!folded.add(foldedPath) || listed.putIfAbsent(path, entry) != null) throw invalid("duplicate_path", path);
            byte[] bytes = archive.file(path);
            if (bytes == null) throw invalid("file_missing", path);
            total = boundedTotal(total, bytes.length, limits, path);
            if (entry.getLongValue("bytes") != bytes.length || !ProjectArchiveSupport.sha256(bytes).equals(entry.getString("sha256"))) throw invalid("file_digest", path);
        }
        if (!paths.equals(listed.keySet())) throw invalid("extra_entry", "files");
        Set<String> directoryPaths = directories(listed.keySet());
        for (String path : directoryPaths) {
            if (!folded.add(path.toLowerCase(Locale.ROOT))) throw invalid("duplicate_path", path);
        }
        if (!listed.containsKey(".locode/workspace-nodes.json") || !listed.containsKey(".locode/application.json") || "PARTIAL".equals(manifest.getString("packageScope")) && listed.containsKey(WORKSPACE_PATH)) throw invalid("context", "");
        Map<String, Object> json = new HashMap<>();
        for (String path : paths) {
            if (!ProjectArchiveLayout.isStaticFile(path)) json.put(path, parseJson(utf8(archive.file(path), path), path));
        }
        validateNativeContext(manifest, json);
        Map<String, JSONObject> objects = new LinkedHashMap<>();
        Map<String, List<JSONObject>> locationOwners = new HashMap<>();
        Map<String, Set<String>> arrayRows = new HashMap<>();
        Set<String> roleCompanions = new HashSet<>();
        Set<String> ontologyFiles = new HashSet<>(), ontologyDependencyFiles = new HashSet<>();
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
                if (definition.getJSONArray("locations").size() != ("ontology".equals(kind) ? 2 : 1)) throw invalid("json", kind);
                Set<String> locations = new HashSet<>();
                for (Object locationValue : definition.getJSONArray("locations")) {
                    JSONObject location = (JSONObject) locationValue;
                    if (!locations.add(key(location))) throw invalid("duplicate_definition", "locations");
                    String path = location.getString("path");
                    if (!listed.containsKey(path)) throw invalid("file_missing", path);
                    if (ProjectArchiveLayout.isStaticFile(path)) throw invalid("json", path);
                    String pointer = location.getString("pointer");
                    if (pointer != null && (!pointer.isEmpty() && !pointer.startsWith("/") || pointer.matches(".*~(?![01]).*"))) throw invalid("pointer", path);
                    locationOwners.computeIfAbsent(path, unused -> new ArrayList<>()).add(object);
                }
                JSONObject location = bodyLocation(definition);
                String path = location.getString("path");
                Object nativeBody = pointer(json.get(path), location.getString("pointer"), path);
                if (!(nativeBody instanceof JSONObject body)) throw invalid("json", path);
                for (String field : sourceKey.keySet()) if (!sourceKey.get(field).equals(body.get(field))) throw invalid("source_key", kind);
                // Aggregate payloads contain exactly the declared native rows; partial exports cannot hide siblings.
                if (json.get(path) instanceof JSONArray && !CONTEXT_FILES.contains(path)) {
                    String pointer = location.getString("pointer");
                    if (pointer == null || !pointer.matches("/(0|[1-9][0-9]*)")
                            || !arrayRows.computeIfAbsent(path, ignored -> new HashSet<>()).add(pointer)) throw invalid("pointer", path);
                }
                if ("role".equals(kind)) {
                    String roleCode = sourceKey.getString("roleCode");
                    if (sourceKey.size() == 1 && ProjectArchiveLayout.roleInfoPath(roleCode).equals(path)
                            && location.get("pointer") == null) roleCompanions.add(ProjectArchiveLayout.rolePowerPath(roleCode));
                    if (sourceKey.size() == 2 && ProjectArchiveLayout.rolePowerPath(roleCode).equals(path)
                            && json.get(path) instanceof JSONArray) roleCompanions.add(ProjectArchiveLayout.roleInfoPath(roleCode));
                }
                if ("RELEASE".equals(manifest.getString("snapshotType")) && "DRAFT".equals(definition.getString("state"))
                        && !("flow".equals(kind) && "0".equals(definition.getString("version"))
                        && body.get("flowVersion") instanceof Number && "0".equals(body.getString("flowVersion"))
                        && object.getJSONArray("definitions").size() == 1)) throw invalid("scope", "DRAFT");
                if ("document".equals(kind)) {
                    ProjectDocumentArchiveFormat.validateArchive(body);
                    if (ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(body.getString("docType"))) {
                        if (!"DRAFT".equals(manifest.getString("snapshotType")) || !"CURRENT".equals(definition.getString("state"))
                                || !"0".equals(definition.getString("version")) || location.containsKey("pointer")
                                || !ProjectArchiveLayout.ontologyDraftPath(sourceKey.getString("docId")).equals(path))
                            throw invalid("json", path);
                        if (!ontologyFiles.add(path)) throw invalid("duplicate_definition", kind);
                    }
                }
                if ("ontology".equals(kind)) {
                    if (!"RELEASE".equals(manifest.getString("snapshotType")) || !"PUBLISHED".equals(definition.getString("state")))
                        throw invalid("scope", kind);
                    String dependencyPath = validateOntologyDefinition(sourceKey, definition, body, json);
                    if (!ontologyFiles.add(path) || !ontologyFiles.add(dependencyPath)) throw invalid("duplicate_definition", kind);
                    ontologyDependencyFiles.add(dependencyPath);
                }
            }
        }
        for (String path : roleCompanions) if (!listed.containsKey(path)) throw invalid("file_missing", path);
        for (String path : listed.keySet()) {
            if (CONTEXT_FILES.contains(path) || ProjectArchiveLayout.isStaticFile(path)) continue;
            Object body = json.get(path);
            boolean companion = roleCompanions.contains(path) && (body == null && path.endsWith("/roleinfo.json")
                    || body instanceof JSONArray rows && rows.isEmpty() && path.endsWith("/rolepower.json"));
            if (!locationOwners.containsKey(path) && !companion) throw invalid("extra_entry", path);
            if (ontologyFiles.contains(path) && locationOwners.get(path).size() != 1) throw invalid("duplicate_definition", path);
            if (body instanceof JSONArray rows && !ontologyDependencyFiles.contains(path) && arrayRows.getOrDefault(path, Set.of()).size() != rows.size())
                throw invalid("extra_entry", path);
        }
        validateInventory(manifest, objects);
        if (!ProjectArchiveSupport.contentDigest(manifest).equals(manifest.getString("contentDigest"))) throw invalid("content_digest", "");
        long entries = (long) paths.size() + 1 + directoryPaths.size();
        if (entries > limits.maxEntries()) throw capacity("entries", entries, limits.maxEntries());
        return new ValidatedArchive(manifest, json);
    }

    /** An ontology version owns both whole files; dependency rows cannot be shared with another definition. */
    private static String validateOntologyDefinition(JSONObject sourceKey, JSONObject definition, JSONObject info, Map<String, Object> json) {
        String version = definition.getString("version");
        JSONObject bodyLocation = bodyLocation(definition), dependencyLocation = definitionLocation(definition, "DEPENDENCIES");
        String infoPath = bodyLocation.getString("path"), dependencyPath = dependencyLocation.getString("path");
        if (!(info.get("version") instanceof Integer number) || number <= 0 || !number.toString().equals(version)
                || !ProjectArchiveLayout.systemPath("ontology", sourceKey, definition.getString("state"), version).equals(infoPath)
                || !ProjectArchiveLayout.ontologyDependencyPath(sourceKey, version).equals(dependencyPath)
                || bodyLocation.containsKey("pointer") || dependencyLocation.containsKey("pointer")
                || info.containsKey("dependencyEvidence") || info.get("definitionJson") != null && !(info.get("definitionJson") instanceof JSONObject))
            throw invalid("json", infoPath);
        if (!(json.get(dependencyPath) instanceof JSONArray rows)) throw invalid("json", dependencyPath);
        Set<String> identities = new HashSet<>();
        for (Object value : rows) {
            if (!(value instanceof JSONObject row) || !sourceKey.get("ontologyId").equals(row.get("ontologyId"))
                    || !info.get("version").equals(row.get("version"))) throw invalid("source_key", dependencyPath);
            JSONArray identity = new JSONArray();
            for (String field : List.of("fromType", "fromId", "toType", "toId", "dependencyKind")) {
                if (!(row.get(field) instanceof String text) || text.isBlank()) throw invalid("source_key", dependencyPath);
                identity.add(text);
            }
            if (!identities.add(key(identity))) throw invalid("duplicate_definition", dependencyPath);
        }
        return dependencyPath;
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
        if (source == null) throw invalid("context", "entries");
        if (source.size() > DEFAULT_LIMITS.maxEntries()) throw capacity("entries", source.size(), DEFAULT_LIMITS.maxEntries());
        Map<String, byte[]> files = new LinkedHashMap<>(); Set<String> folded = new HashSet<>(); long total = 0;
        for (Map.Entry<String, byte[]> entry : source.entrySet()) {
            validatePath(entry.getKey());
            if (!folded.add(entry.getKey().toLowerCase(Locale.ROOT))) throw invalid("duplicate_path", entry.getKey());
            if (entry.getValue() == null) throw invalid("file_missing", entry.getKey());
            total = boundedTotal(total, entry.getValue().length, DEFAULT_LIMITS, entry.getKey());
            files.put(entry.getKey(), entry.getValue().clone());
        }
        return packageEntries(files, DEFAULT_LIMITS);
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
                if (++count > limits.maxEntries()) throw capacity("entries", count, limits.maxEntries());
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
        if (bytes.length > DEFAULT_LIMITS.maxZipBytes()) throw capacity("zip bytes", bytes.length, DEFAULT_LIMITS.maxZipBytes());
        return bytes;
    }

    public static ProjectArchivePackage readZip(byte[] bytes) throws IOException { return readZip(bytes, DEFAULT_LIMITS); }

    public static ProjectArchivePackage readZip(byte[] bytes, Limits limits) throws IOException {
        if (bytes == null) throw invalid("context", "zip");
        if (bytes.length > limits.maxZipBytes()) throw capacity("zip bytes", bytes.length, limits.maxZipBytes());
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

    /** Document archive JSON values are decoded to database strings at this explicit native boundary. */
    public static List<DecodedDefinition> decodeDefinitions(ProjectArchivePackage archive) {
        return decodeDefinitions(validatedArchive(archive, DEFAULT_LIMITS));
    }

    /** Reads the current docType contract from a previously validated archive. */
    public static JSONArray workspaceNodes(ProjectArchivePackage archive) {
        return JSON.parseArray(new String(archive.file(".locode/workspace-nodes.json"), StandardCharsets.UTF_8));
    }

    private static List<DecodedDefinition> decodeDefinitions(ValidatedArchive validated) {
        List<DecodedDefinition> result = new ArrayList<>();
        for (Object objectValue : validated.manifest().getJSONArray("objects")) {
            JSONObject object = (JSONObject) objectValue;
            JSONObject sourceKey = object.getJSONObject("sourceKey");
            for (Object definitionValue : object.getJSONArray("definitions")) {
                JSONObject definition = (JSONObject) definitionValue;
                JSONObject location = bodyLocation(definition);
                String path = location.getString("path");
                JSONObject body = (JSONObject) pointer(validated.json().get(path), location.getString("pointer"), path);
                JSONObject databaseBody = "document".equals(object.getJSONObject("objectKey").getString("kind"))
                        ? ProjectDocumentArchiveFormat.toDatabase(body) : body;
                if ("ontology".equals(object.getJSONObject("objectKey").getString("kind"))) {
                    databaseBody = new JSONObject(body);
                    databaseBody.put("dependencyEvidence", validated.json().get(definitionLocation(definition, "DEPENDENCIES").getString("path")));
                }
                result.add(new DecodedDefinition(object.getJSONObject("objectKey"), sourceKey,
                    definition.getString("state"), definition.getString("version"), object.getString("scope"), null, databaseBody));
            }
        }
        return List.copyOf(result);
    }

    public record DecodedDefinition(JSONObject objectKey, JSONObject sourceKey, String state, String version,
            String scope, String docType, JSONObject body) {
        public DecodedDefinition {
            objectKey = copy(objectKey); sourceKey = copy(sourceKey); body = copy(body);
        }
        @Override public JSONObject objectKey() { return copy(objectKey); }
        @Override public JSONObject sourceKey() { return copy(sourceKey); }
        @Override public JSONObject body() { return copy(body); }
    }

    private static void validateNativeContext(JSONObject manifest, Map<String, Object> json) {
        if (!(json.get(".locode/application.json") instanceof JSONObject application) || !manifest.get("sourceApplicationId").equals(application.get("applicationId"))
                || !(json.get(".locode/workspace-nodes.json") instanceof JSONArray)) throw invalid("context", ".locode/application.json");
        validateWorkspaceNodes((JSONArray) json.get(".locode/workspace-nodes.json"), ".locode/workspace-nodes.json");
        if (json.containsKey(WORKSPACE_PATH)) {
            if ("PARTIAL".equals(manifest.getString("packageScope")) || !(json.get(WORKSPACE_PATH) instanceof JSONObject workspace)
                || !manifest.get("sourceApplicationId").equals(workspace.get("applicationId"))
                || !ApplicationDocument.DOC_TYPE_WORKSPACE.equals(workspace.getString("docType"))
                || !(workspace.get("docContent") instanceof JSONObject)) throw invalid("context", WORKSPACE_PATH);
            JSONObject tree = workspace.getJSONObject("docContent").getJSONObject("fileTree");
            if (tree != null) {
                validateWorkspaceNodes(tree.getJSONArray("nodes"), WORKSPACE_PATH);
                validateWorkspaceNodes(tree.getJSONArray("tombstones"), WORKSPACE_PATH);
            }
        }
        for (String field : List.of("gitConfig", "gitConfigRevision", "projectRevision", "generation", "projectIdentity", "imGroupId")) if (application.containsKey(field)) throw invalid("context", field);
        if (application.get("appSetUp") != null && !(application.get("appSetUp") instanceof JSONObject)) throw invalid("context", "appSetUp");
    }

    private static void validateWorkspaceNodes(JSONArray nodes, String path) {
        if (nodes == null) return;
        for (Object value : nodes) {
            if (!(value instanceof JSONObject node)) continue;
            String docType = node.getString("docType");
            if (node.containsKey("fileType") || ("file".equals(node.getString("type")) && (docType == null || docType.isBlank())))
                throw invalid("doc_type_contract", path);
        }
    }

    private static JSONObject bodyLocation(JSONObject definition) {
        return definitionLocation(definition, "BODY");
    }

    private static JSONObject definitionLocation(JSONObject definition, String role) {
        JSONObject result = null;
        for (Object value : definition.getJSONArray("locations")) {
            JSONObject location = (JSONObject) value;
            if (!role.equals(location.getString("role"))) continue;
            if (result != null) throw invalid("json", role); result = location;
        }
        if (result == null) throw invalid("json", role);
        return result;
    }

    private static JSONObject copy(JSONObject value) {
        return value == null ? null : JSON.parseObject(new String(ProjectArchiveSupport.canonicalBytes(value), StandardCharsets.UTF_8));
    }

    private static void validateInventory(JSONObject manifest, Map<String, JSONObject> objects) {
        for (Object value : manifest.getJSONArray("dependencies")) {
            JSONObject dependency = (JSONObject) value;
            if (!objects.containsKey(key(dependency.getJSONObject("fromObjectKey")))) throw invalid("dependency_inventory", "source");
            String type = dependency.getString("dependencyType");
            String targetKind = dependency.getJSONObject("toObjectKey").getString("kind");
            boolean external = "external-file".equals(targetKind);
            if (external != "EXTERNAL_FILE".equals(type) || ("RESOURCE".equals(type) && !RESOURCE_KINDS.contains(targetKind))) throw invalid("dependency_inventory", "type");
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
        try {
            Object value = JSON.parse(text);
            if (value == null && "null".equals(text.trim()) && path.matches("\\.locode/config/role/[^/]+/roleinfo\\.json")) return null;
            if (!(value instanceof JSONObject) && !(value instanceof JSONArray)) throw invalid("json", path);
            return value;
        }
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

    /**
     * 校验归档根目录本身不是符号链接或特殊文件、且若已存在则必须是真实目录。
     * 只约束 root 自身：祖先路径上的符号链接（如 macOS 的 /var）与数据安全无关；
     * root 内部的链接逃逸由 checkedPath 在逐条目读写时拦截。
     */
    private static void checkRoot(Path root) {
        Path absolute = root.toAbsolutePath().normalize();
        if (isLinkOrSpecial(absolute) || Files.exists(absolute, LinkOption.NOFOLLOW_LINKS) && !Files.isDirectory(absolute, LinkOption.NOFOLLOW_LINKS)) throw invalid("link", "root");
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
        if (size > limits.maxFileBytes()) throw capacity(path + " bytes", size, limits.maxFileBytes());
        if (total > limits.maxTotalBytes() - size) throw capacity("total bytes (" + path + ")", total + size, limits.maxTotalBytes());
        return total + size;
    }

    private static ObjectException capacity(String subject, long actual, long limit) {
        return invalid("limits", subject + ": " + actual + " > " + limit);
    }

    private static byte[] readBounded(InputStream input, long max, String path) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream(); byte[] buffer = new byte[8192]; int length;
        while ((length = input.read(buffer)) != -1) { if ((long) output.size() + length > max) throw capacity(path + " bytes", (long) output.size() + length, max); output.write(buffer, 0, length); }
        return output.toByteArray();
    }

    private static ProjectArchivePackage packageEntries(Map<String, byte[]> entries, Limits limits) {
        byte[] bytes = entries.remove(MANIFEST_PATH);
        Object parsed = parseJson(utf8(bytes, MANIFEST_PATH), MANIFEST_PATH);
        if (!(parsed instanceof JSONObject manifest)) throw invalid("schema", "");
        ProjectArchivePackage archive = new ProjectArchivePackage(manifest, entries);
        validate(archive, limits);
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

    private static Set<String> directories(ProjectArchivePackage archive) { return directories(archive.filePaths()); }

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
