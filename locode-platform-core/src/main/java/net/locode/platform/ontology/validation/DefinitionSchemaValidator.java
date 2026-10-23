package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Pattern;

/** Canonical structure validation and credential-literal protection for analysis fields. */
@Component
public class DefinitionSchemaValidator {

    public static final String CODE_SCHEMA = "ONT-SCH-101";
    public static final String CODE_SECURITY = "ONT-SEC-501";

    /** 凭据字面量形态（password/token/secret/apiKey = "..."） */
    private static final Pattern CREDENTIAL_PATTERN = Pattern.compile(
            "(?i)(password|passwd|token|secret|apikey|api_key|privatekey)\\s*[=:]\\s*['\"]");

    public List<OntologyDiagnostic> validate(JSONObject definition) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        if (definition == null) {
            diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                    CODE_SCHEMA, "(root)", "本体定义为空", "DefinitionSchemaValidator"));
            return diagnostics;
        }
        diagnostics.addAll(OntologyJsonSchema.validate(definition));
        scanCredentialLiterals(readableDefinition(definition), diagnostics);
        return diagnostics;
    }

    /** Check each original source before merge can discard non-contributing metadata or bad collections. */
    public List<OntologyDiagnostic> validateSources(Map<String, JSONObject> documents) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        Map<String, JSONObject> ordered = new TreeMap<>(documents);
        if (!ordered.containsKey("")) { ordered.put("", null); }
        for (Map.Entry<String, JSONObject> source : ordered.entrySet()) {
            JSONObject definition = source.getValue();
            List<OntologyDiagnostic> sourceDiagnostics;
            if (definition == null) {
                sourceDiagnostics = new ArrayList<>(List.of(new OntologyDiagnostic("error", CODE_SCHEMA, "$",
                        I18nSupport.getMessage("error.ontology.validation.json"), "OntologyJsonSchema")));
            } else if (source.getKey().isEmpty()) {
                sourceDiagnostics = validate(definition);
            } else {
                sourceDiagnostics = OntologyJsonSchema.validateGroup(definition);
                scanCredentialLiterals(readableDefinition(definition), sourceDiagnostics);
            }
            for (OntologyDiagnostic diagnostic : sourceDiagnostics) {
                diagnostic.getSource().put("group", source.getKey());
                diagnostics.add(diagnostic);
            }
        }
        return diagnostics;
    }

    /**
     * 凭据字面量检查：表达式字段（expression/condition/idempotency.key/computed.expression）
     */
    private void scanCredentialLiterals(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        JSONArray objects = definition.getJSONArray("objects");
        if (objects != null) {
            for (int i = 0; i < objects.size(); i++) {
                JSONObject object = objects.getJSONObject(i);
                JSONArray properties = object.getJSONArray("properties");
                if (properties == null) {
                    continue;
                }
                for (int j = 0; j < properties.size(); j++) {
                    JSONObject property = properties.getJSONObject(j);
                    JSONObject computed = property.getJSONObject("computed");
                    if (computed != null) {
                        scanExpression(diagnostics, computed.getString("expression"),
                                "objects." + object.getString("id") + ".properties."
                                        + property.getString("id") + ".computed.expression");
                    }
                }
            }
        }
        JSONArray functions = definition.getJSONArray("functions");
        if (functions != null) {
            for (int i = 0; i < functions.size(); i++) {
                JSONObject function = functions.getJSONObject(i);
                JSONObject implementation = function.getJSONObject("implementation");
                if (implementation != null) {
                    scanTrackingLiterals(implementation, "functions." + function.getString("id")
                            + ".implementation", diagnostics);
                }
            }
        }
        JSONArray actions = definition.getJSONArray("actions");
        if (actions != null) {
            for (int i = 0; i < actions.size(); i++) {
                JSONObject action = actions.getJSONObject(i);
                String base = "actions." + action.getString("id");
                JSONArray preconditions = action.getJSONArray("preconditions");
                if (preconditions != null) {
                    for (int j = 0; j < preconditions.size(); j++) {
                        scanExpression(diagnostics, preconditions.getJSONObject(j).getString("expression"),
                                base + ".preconditions[" + j + "].expression");
                    }
                }
                for (String field : List.of("implementation", "security", "idempotency", "audit")) {
                    scanTrackingLiterals(action.get(field), base + "." + field, diagnostics);
                }
            }
        }
        JSONArray policies = definition.getJSONArray("policies");
        if (policies != null) {
            for (int i = 0; i < policies.size(); i++) {
                JSONObject policy = policies.getJSONObject(i);
                scanExpression(diagnostics, policy.getString("condition"),
                        "policies." + policy.getString("id") + ".condition");
            }
        }
    }

    private void scanTrackingLiterals(Object value, String path, List<OntologyDiagnostic> diagnostics) {
        if (value instanceof String text) {
            scanExpression(diagnostics, text, path);
        } else if (value instanceof JSONObject object) {
            for (String field : object.keySet()) {
                scanTrackingLiterals(object.get(field), path + "." + field, diagnostics);
            }
        } else if (value instanceof JSONArray array) {
            for (int i = 0; i < array.size(); i++) {
                scanTrackingLiterals(array.get(i), path + "[" + i + "]", diagnostics);
            }
        }
    }

    private void scanExpression(List<OntologyDiagnostic> diagnostics, String expression, String path) {
        if (StringUtils.isBlank(expression)) {
            return;
        }
        if (CREDENTIAL_PATTERN.matcher(expression).find()) {
            diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                    CODE_SECURITY, path,
                    "定义包含禁止内容：凭据字面量形态（" + path + "）",
                    "DefinitionSchemaValidator"));
        }
    }

    /**
     * Read only the shapes described by the canonical Schema. Invalid fields become null and
     * invalid array rows keep their original slot as an empty object. This view is never saved:
     * structural diagnostics still describe the untouched input, while independent rules can run.
     */
    public JSONObject readableDefinition(JSONObject definition) {
        if (definition == null) { return null; }
        JSONObject schema = OntologyJsonSchema.document();
        return (JSONObject) readableValue(definition, schema, schema);
    }

    private Object readableValue(Object value, JSONObject shape, JSONObject root) {
        shape = resolveShape(shape, root);
        String type = shape.getString("type");
        boolean valid = switch (type == null ? "" : type) {
            case "object" -> value instanceof JSONObject;
            case "array" -> value instanceof JSONArray;
            case "string" -> value instanceof String;
            case "boolean" -> value instanceof Boolean;
            case "number" -> value instanceof Number;
            case "integer" -> value instanceof Number number
                    && Double.isFinite(number.doubleValue())
                    && number.doubleValue() == Math.rint(number.doubleValue());
            default -> true;
        };
        JSONArray enumeration = shape.getJSONArray("enum");
        if (!valid || (enumeration != null && !enumeration.contains(value))) { return null; }
        if (value instanceof JSONObject object) {
            JSONObject result = new JSONObject();
            JSONObject properties = shape.getJSONObject("properties");
            for (String key : object.keySet()) {
                Object childShape = properties == null ? null : properties.get(key);
                if (!(childShape instanceof JSONObject)) { childShape = shape.get("additionalProperties"); }
                result.put(key, childShape instanceof JSONObject child
                        ? readableValue(object.get(key), child, root) : object.get(key));
            }
            return result;
        }
        if (value instanceof JSONArray array && shape.get("items") instanceof JSONObject itemShape) {
            JSONArray result = new JSONArray();
            boolean objectRows = "object".equals(resolveShape(itemShape, root).getString("type"));
            for (Object item : array) {
                Object readable = readableValue(item, itemShape, root);
                // Keep collection indexes without inventing a semantic identity for a bad row.
                result.add(readable == null && objectRows ? new JSONObject() : readable);
            }
            return result;
        }
        return value;
    }

    private JSONObject resolveShape(JSONObject shape, JSONObject root) {
        String ref = shape.getString("$ref");
        return ref != null && ref.startsWith("#/$defs/")
                ? root.getJSONObject("$defs").getJSONObject(ref.substring("#/$defs/".length())) : shape;
    }

}
