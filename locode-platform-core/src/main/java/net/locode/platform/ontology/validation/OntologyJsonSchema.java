package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.networknt.schema.JsonSchema;
import com.networknt.schema.JsonSchemaFactory;
import com.networknt.schema.SpecVersion;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** The build packages the canonical document, rather than maintaining a second schema copy. */
public final class OntologyJsonSchema {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final byte[] SCHEMA_BYTES = loadSchemaBytes();
    private static final JsonSchema SCHEMA = loadSchema(false);
    private static final JsonSchema GROUP_SCHEMA = loadSchema(true);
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

    private static List<OntologyDiagnostic> validate(JSONObject definition, JsonSchema schema) {
        List<OntologyDiagnostic> result = new ArrayList<>();
        try {
            for (var message : schema.validate(MAPPER.readTree(definition.toJSONString(JSONWriter.Feature.WriteNulls)))) {
                result.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        "ONT-SCH-101", message.getInstanceLocation().toString(),
                        message.getMessage(), "OntologyJsonSchema"));
            }
        } catch (java.io.IOException e) {
            result.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                    "ONT-SCH-101", "$", "本体 JSON 无法解析", "OntologyJsonSchema"));
        }
        return result;
    }
}
