package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONObject;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.networknt.schema.JsonSchema;
import com.networknt.schema.JsonSchemaFactory;
import com.networknt.schema.SpecVersion;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/** The build packages the canonical document, rather than maintaining a second schema copy. */
public final class OntologyJsonSchema {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final JsonSchema SCHEMA = load();
    private OntologyJsonSchema() { }

    private static JsonSchema load() {
        try (InputStream input = OntologyJsonSchema.class.getResourceAsStream("/ontology/ontology-schema-v1.json")) {
            if (input == null) {
                throw new IllegalStateException("Ontology schema resource missing");
            }
            return JsonSchemaFactory.getInstance(SpecVersion.VersionFlag.V202012).getSchema(input);
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Cannot load ontology schema", e);
        }
    }

    public static List<OntologyDiagnostic> validate(JSONObject definition) {
        List<OntologyDiagnostic> result = new ArrayList<>();
        try {
            for (var message : SCHEMA.validate(MAPPER.readTree(definition.toJSONString()))) {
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
