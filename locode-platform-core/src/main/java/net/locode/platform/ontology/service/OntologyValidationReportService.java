package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

/** One read-only report for saved modules and the current editor document. */
@Service
public class OntologyValidationReportService {
    public static final String RULES_VERSION = "2026-10-23.1";
    private static final Set<String> ARRAYS = Set.of("objects", "links", "actions", "policies", "lifecycles", "functions", "projections");
    @Autowired private OntologyAccess access;
    @Autowired private OntologyDocumentStore documents;
    @Autowired private OntologyDraftStore drafts;
    @Autowired private WorkspaceSyncManager workspace;
    @Autowired private OntologyValidationService validation;

    @Transactional(readOnly = true)
    public JSONObject validate(String applicationId, String moduleId, JSONObject input) {
        var app = access.requireModule(applicationId, moduleId);
        JSONObject before = workspace.getSnapshot(applicationId);
        String generation = String.valueOf(before.get("generation"));
        if ("null".equals(generation)) throw invalid("error.ontology.validation.snapshot");
        String fileId = input == null ? null : input.getString("fileId");
        if (input != null && input.containsKey("expectedGeneration")
                && !generation.equals(input.getString("expectedGeneration"))) throw changed();
        if (input != null && input.containsKey("content") && StringUtils.isBlank(fileId))
            throw invalid("error.ontology.validation.identity");
        JSONObject revisions = drafts.getRevisions(applicationId, moduleId);
        Map<String, JSONObject> groups = new TreeMap<>();
        JSONArray sources = new JSONArray();
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        boolean replaced = false;
        JSONArray nodes = before.get("fileTree") instanceof JSONObject tree && tree.get("nodes") instanceof JSONArray array ? array : new JSONArray();
        for (ApplicationDocument row : documents.scopedDocuments(applicationId, moduleId, OntologyDraftStore.DOC_TYPE)) {
            List<JSONObject> matches = nodes.stream().filter(JSONObject.class::isInstance).map(JSONObject.class::cast)
                    .filter(node -> row.getDocId().equals(node.getString("remoteId")) && "ontology".equals(node.getString("fileType"))
                            && node.get("deletedAt") == null).toList();
            if (matches.size() != 1) throw invalid("error.ontology.validation.identity");
            JSONObject node = matches.get(0);
            String sourceId = node.getString("id");
            if (StringUtils.isBlank(sourceId)) throw invalid("error.ontology.validation.identity");
            JSONObject saved = parse(row.getDocContent());
            if (saved == null) throw invalid("error.ontology.validation.saved");
            if (scopeShapeReadable(saved)) access.requireScope(saved, app, moduleId);
            String group = StringUtils.defaultString(saved.getString(OntologyDocumentStore.GROUP_KEY));
            JSONObject definition = saved;
            if (StringUtils.equals(fileId, sourceId)) {
                replaced = true;
                if (input.containsKey("content")) {
                    definition = parse(input.get("content"));
                    if (definition != null) {
                        if (scopeShapeReadable(definition)) access.requireScope(definition, app, moduleId);
                        if ((!(definition.get(OntologyDocumentStore.GROUP_KEY) instanceof String)
                                && !definition.containsKey(OntologyDocumentStore.GROUP_KEY)
                                && !group.isEmpty())
                                || (definition.get(OntologyDocumentStore.GROUP_KEY) instanceof String declaredGroup
                                    && !group.equals(declaredGroup))
                                || (definition.get("ontologyId") instanceof String identity
                                    && !StringUtils.equals(saved.getString("ontologyId"), identity)))
                            throw invalid("error.ontology.validation.identity");
                    }
                }
            }
            if (groups.containsKey(group)) throw invalid("error.ontology.validation.identity");
            groups.put(group, definition);
            sources.add(JSONObject.of("fileId", sourceId, "name", node.getString("name"), "group", group, "definition", definition == null ? new JSONObject() : definition));
        }
        if (StringUtils.isNotBlank(fileId) && !replaced) throw invalid("error.ontology.validation.identity");
        if (groups.isEmpty()) throw invalid("error.ontology.validation.saved");
        sources.sort(Comparator.comparing(source -> ((JSONObject) source).getString("group")));
        JSONObject definition = OntologyDraftStore.mergeDocuments(groups);
        diagnostics.addAll(validation.validateDocuments(groups));
        attribute(diagnostics, sources, definition);
        JSONObject afterRevisions = drafts.getRevisions(applicationId, moduleId);
        JSONObject after = workspace.getSnapshot(applicationId);
        if (!canonical(revisions).equals(canonical(afterRevisions))
                || !Objects.equals(before.get("revision"), after.get("revision"))
                || !generation.equals(String.valueOf(after.get("generation")))) throw changed();
        JSONObject checked = JSONObject.of("generation", generation, "draftRevisions", revisions,
                "sources", sources, "currentFileId", fileId,
                "content", input == null ? null : input.get("content"));
        return JSONObject.of("rulesVersion", RULES_VERSION, "inputHash", hash(canonical(checked)),
                "generation", generation, "draftRevisions", revisions, "definition", definition,
                "sources", sources, "diagnostics", diagnostics);
    }

    private static boolean scopeShapeReadable(JSONObject definition) {
        if (!(definition.get("scope") instanceof JSONObject scope)) return false;
        return scope.get("topUnit") instanceof String && scope.get("applicationId") instanceof String
                && (!scope.containsKey("moduleId") || scope.get("moduleId") instanceof String);
    }

    private static JSONObject parse(Object value) {
        try {
            Object parsed = value instanceof String text ? JSONObject.parse(text) : value;
            return parsed instanceof JSONObject object
                    ? JSONObject.parseObject(object.toJSONString(JSONWriter.Feature.WriteNulls)) : null;
        } catch (RuntimeException error) { return null; }
    }

    private record Origin(String fileId, String localPath) { }

    private static void attribute(List<OntologyDiagnostic> diagnostics, JSONArray sources, JSONObject merged) {
        Map<String, List<Origin>> origins = new LinkedHashMap<>();
        Map<String, Integer> offsets = new HashMap<>();
        List<JSONObject> ordered = sources.stream().map(JSONObject.class::cast)
                .sorted(Comparator.comparing(source -> source.getString("group"))).toList();
        String rootId = null;
        for (JSONObject source : ordered) {
            String id = source.getString("fileId");
            String group = source.getString("group");
            JSONObject body = source.getJSONObject("definition");
            if (group.isEmpty()) rootId = id;
            if (body == null) continue;
            for (String field : ARRAYS) {
                Object raw = body.get(field);
                if (!(merged.get(field) instanceof JSONArray)) {
                    if (body.containsKey(field) && !(raw instanceof JSONArray))
                        origins.putIfAbsent(field, List.of(new Origin(id, field)));
                    continue;
                }
                if (raw instanceof JSONArray array) {
                    int offset = offsets.getOrDefault(field, 0);
                    for (int i = 0; i < array.size(); i++) {
                        Origin origin = new Origin(id, field + "[" + i + "]");
                        origins.put(field + "[" + (offset + i) + "]", List.of(origin));
                        if (array.get(i) instanceof JSONObject entry && StringUtils.isNotBlank(entry.getString("id"))) {
                            origins.computeIfAbsent(field + "." + entry.getString("id"), ignored -> new ArrayList<>()).add(origin);
                        }
                    }
                    offsets.put(field, offset + array.size());
                } else if (body.containsKey(field)) {
                    origins.put(field, List.of(new Origin(id, field)));
                }
            }
            if (body.get("provenance") instanceof JSONObject provenance) {
                provenance.forEach((category, raw) -> {
                    if (raw instanceof JSONObject entries) entries.forEach((elementId, value) -> {
                        String path = "provenance." + category + "." + elementId;
                        origins.computeIfAbsent(path, ignored -> new ArrayList<>()).add(new Origin(id, path));
                    });
                });
            }
        }
        for (OntologyDiagnostic diagnostic : diagnostics) {
            if (diagnostic.getFileId() != null) continue;
            if (diagnostic.getSource() != null && diagnostic.getSource().containsKey("group")) {
                String group = diagnostic.getSource().getString("group");
                ordered.stream().filter(source -> group.equals(source.getString("group"))).findFirst().ifPresent(source -> {
                    diagnostic.setFileId(source.getString("fileId"));
                    diagnostic.setLocalPath(diagnostic.getPath());
                });
                if (diagnostic.getFileId() != null) continue;
            }
            String path = diagnostic.getPath();
            if (path == null) continue;
            String normalized = path.startsWith("$.") ? path.substring(2) : path;
            String prefix = origins.keySet().stream().filter(key -> normalized.equals(key)
                            || normalized.startsWith(key + ".") || normalized.startsWith(key + "["))
                    .max(Comparator.comparingInt(String::length)).orElse(null);
            List<Origin> owners = prefix == null ? List.of() : origins.get(prefix);
            if (owners.size() == 1) {
                diagnostic.setFileId(owners.get(0).fileId());
                diagnostic.setLocalPath(owners.get(0).localPath() + normalized.substring(prefix.length()));
                if ("ONT-SEM-001".equals(diagnostic.getCode())) {
                    for (String field : ARRAYS) {
                        String start = field + "[";
                        if (!normalized.startsWith(start) || !(merged.get(field) instanceof JSONArray array)) continue;
                        int end = normalized.indexOf(']', start.length());
                        if (end < 0) continue;
                        int index = Integer.parseInt(normalized.substring(start.length(), end));
                        if (index < array.size() && array.get(index) instanceof JSONObject entry) {
                            List<Origin> duplicates = origins.get(field + "." + entry.getString("id"));
                            if (duplicates != null && duplicates.size() > 1) addRelated(diagnostic, duplicates);
                        }
                    }
                }
            } else if (owners.size() > 1) {
                addRelated(diagnostic, owners);
            } else if (rootId != null) {
                diagnostic.setFileId(rootId);
                diagnostic.setLocalPath(path);
            }
        }
    }

    private static void addRelated(OntologyDiagnostic diagnostic, List<Origin> owners) {
        for (Origin owner : owners) {
            diagnostic.addRelated("ontology-file", owner.fileId());
            diagnostic.getRelated().getJSONObject(diagnostic.getRelated().size() - 1).put("localPath", owner.localPath());
        }
    }

    private static String canonical(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, String> sorted = new TreeMap<>();
            map.forEach((key, item) -> sorted.put(String.valueOf(key), canonical(item)));
            return sorted.entrySet().stream().map(entry -> JSONObject.toJSONString(entry.getKey()) + ":" + entry.getValue())
                    .collect(java.util.stream.Collectors.joining(",", "{", "}"));
        }
        if (value instanceof List<?> list) return list.stream().map(OntologyValidationReportService::canonical)
                .collect(java.util.stream.Collectors.joining(",", "[", "]"));
        return JSONObject.toJSONString(value);
    }

    private static String hash(String input) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
    }

    private static ObjectException invalid(String key) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage(key));
    }

    private static ObjectException changed() { return invalid("error.ontology.validation.changed"); }
}
