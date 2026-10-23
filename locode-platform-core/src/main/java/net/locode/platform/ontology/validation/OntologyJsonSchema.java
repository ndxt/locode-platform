package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONPath;
import com.alibaba.fastjson2.JSONWriter;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.networknt.schema.JsonSchema;
import com.networknt.schema.JsonSchemaFactory;
import com.networknt.schema.SpecVersion;
import net.locode.platform.framework.common.I18nSupport;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** The build packages the canonical document, rather than maintaining a second schema copy. */
public final class OntologyJsonSchema {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final byte[] SCHEMA_BYTES = loadSchemaBytes();
    private static final JsonSchema SCHEMA = loadSchema(false);
    private static final JsonSchema GROUP_SCHEMA = loadSchema(true);
    private static final JsonSchema ACTION_IMPLEMENTATION = loadActionImplementationSchema();
    private static final Pattern PATH_PART = Pattern.compile("\\.([A-Za-z0-9_-]+)|\\[(\\d+)\\]");
    private OntologyJsonSchema() { }

    private static byte[] loadSchemaBytes() {
        try (InputStream input = OntologyJsonSchema.class.getResourceAsStream("/ontology/ontology-schema-v1.json")) {
            if (input == null) {
                throw new IllegalStateException("Ontology schema resource missing");
            }
            return input.readAllBytes();
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Cannot load ontology schema", e);
        }
    }

    private static JsonSchema loadSchema(boolean groupFragment) {
        try {
            JSONObject schema = document();
            if (groupFragment) {
                // Group files supply only their declared fragment. Version is host-owned and
                // can contain a revision number alone; supplied values retain canonical types.
                schema.remove("required");
                schema.getJSONObject("properties").getJSONObject("version").remove("required");
            }
            removeDiagnosticAnnotations(schema);
            return JsonSchemaFactory.getInstance(SpecVersion.VersionFlag.V202012)
                    .getSchema(MAPPER.readTree(schema.toJSONString()));
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Cannot parse ontology schema", e);
        }
    }

    /** Returns a defensive copy of the exact schema used by server-side validation. */
    public static JSONObject document() {
        return JSONObject.parseObject(new String(SCHEMA_BYTES, StandardCharsets.UTF_8));
    }

    public static List<OntologyDiagnostic> validate(JSONObject definition) {
        return validate(definition, SCHEMA);
    }

    public static List<OntologyDiagnostic> validateGroup(JSONObject definition) {
        return validate(definition, GROUP_SCHEMA);
    }

    private static JsonSchema loadActionImplementationSchema() {
        try {
            JSONObject schema = document();
            removeDiagnosticAnnotations(schema);
            return JsonSchemaFactory.getInstance(SpecVersion.VersionFlag.V202012).getSchema(MAPPER.readTree(
                    JSONObject.of("$defs", schema.get("$defs"), "$ref",
                            "#/$defs/actionType/properties/implementation").toJSONString()));
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Cannot parse implementation schema", e);
        }
    }

    /** Validate known binding fields; descriptive metadata remains preserved and separately unverified. */
    public static boolean hasCanonicalActionBinding(JSONObject implementation) {
        if (implementation == null) { return false; }
        Set<String> fields = switch (String.valueOf(implementation.get("kind"))) {
            case "dde-api" -> Set.of("kind", "optApiId", "nodeId", "version");
            case "workflow" -> Set.of("kind", "flowCode", "startApiId", "version");
            case "function" -> Set.of("kind", "functionRef", "version");
            case "metaobject" -> Set.of("kind", "version");
            default -> Set.of();
        };
        if (fields.isEmpty()) { return false; }
        JSONObject binding = new JSONObject();
        JSONObject properties = document().getJSONObject("$defs").getJSONObject("actionType")
                .getJSONObject("properties").getJSONObject("implementation").getJSONObject("properties");
        for (String field : fields) {
            if (properties.containsKey(field) && implementation.containsKey(field)) {
                binding.put(field, implementation.get(field));
            }
        }
        try {
            return ACTION_IMPLEMENTATION.validate(MAPPER.readTree(
                    binding.toJSONString(JSONWriter.Feature.WriteNulls))).isEmpty();
        } catch (java.io.IOException e) {
            return false;
        }
    }

    private static List<OntologyDiagnostic> validate(JSONObject definition, JsonSchema schema) {
        List<OntologyDiagnostic> result = new ArrayList<>();
        Map<String, OntologyDiagnostic> tracking = new LinkedHashMap<>();
        JSONObject canonical = document();
        try {
            for (var message : schema.validate(MAPPER.readTree(definition.toJSONString(JSONWriter.Feature.WriteNulls)))) {
                String path = message.getInstanceLocation().toString();
                DiagnosticPolicy policy = diagnosticPolicy(canonical, path);
                if (policy == null || ("object".equals(policy.type())
                        && !(JSONPath.eval(definition, policy.path()) instanceof JSONObject))) {
                    result.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                            "ONT-SCH-101", path, message.getMessage(), "OntologyJsonSchema"));
                } else {
                    OntologyDiagnostic diagnostic = tracking.computeIfAbsent(policy.path(), ignored -> {
                        OntologyDiagnostic item = new OntologyDiagnostic(policy.severity(), policy.code(), policy.path(),
                                I18nSupport.getMessage("warning.ontology.tracking.review"), "OntologyJsonSchema");
                        item.getSource().put("details", new com.alibaba.fastjson2.JSONArray());
                        return item;
                    });
                    diagnostic.getSource().getJSONArray("details").add(message.getMessage());
                }
            }
            result.addAll(tracking.values());
        } catch (java.io.IOException e) {
            result.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                    "ONT-SCH-101", "$", "本体 JSON 无法解析", "OntologyJsonSchema"));
        }
        return result;
    }

    private record DiagnosticPolicy(String severity, String code, String path, String type) { }

    /** Annotation policy is inherited from the exact canonical subtree, never from a code prefix. */
    private static DiagnosticPolicy diagnosticPolicy(JSONObject root, String path) {
        JSONObject shape = root;
        DiagnosticPolicy policy = null;
        StringBuilder current = new StringBuilder("$");
        var matcher = PATH_PART.matcher(path);
        while (matcher.find()) {
            shape = resolve(shape, root);
            Object child = matcher.group(2) != null ? shape.get("items")
                    : shape.getJSONObject("properties") == null ? null
                    : shape.getJSONObject("properties").get(matcher.group(1));
            if (!(child instanceof JSONObject next)) { break; }
            current.append(matcher.group());
            shape = resolve(next, root);
            if (shape.containsKey("x-diagnostic-severity")) {
                policy = new DiagnosticPolicy(shape.getString("x-diagnostic-severity"),
                        shape.getString("x-diagnostic-code"), current.toString(), shape.getString("type"));
            }
        }
        return policy;
    }

    private static JSONObject resolve(JSONObject shape, JSONObject root) {
        String ref = shape.getString("$ref");
        return ref != null && ref.startsWith("#/$defs/")
                ? root.getJSONObject("$defs").getJSONObject(ref.substring("#/$defs/".length())) : shape;
    }

    private static void removeDiagnosticAnnotations(Object value) {
        if (value instanceof JSONObject object) {
            object.remove("x-diagnostic-severity");
            object.remove("x-diagnostic-code");
            for (Object child : object.values()) { removeDiagnosticAnnotations(child); }
        } else if (value instanceof List<?> list) {
            for (Object child : list) { removeDiagnosticAnnotations(child); }
        }
    }
}
