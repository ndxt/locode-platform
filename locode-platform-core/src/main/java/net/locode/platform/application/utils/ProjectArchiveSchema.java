package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.networknt.schema.JsonSchema;
import com.networknt.schema.JsonSchemaFactory;
import com.networknt.schema.SpecVersion;
import net.locode.platform.framework.common.I18nSupport;

import java.io.IOException;
import java.io.InputStream;

/** Loads the single S01 contract packaged by Maven from document/, without a copied schema. */
final class ProjectArchiveSchema {
    private static final ObjectMapper MAPPER = new ObjectMapper().enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
        .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
    private static final JsonSchema SCHEMA = load();

    private ProjectArchiveSchema() { }

    private static JsonSchema load() {
        try (InputStream input = ProjectArchiveSchema.class.getResourceAsStream("/project-version/project-manifest-v2.schema.json")) {
            if (input == null) throw invalid("error.project_archive.schema_resource");
            return JsonSchemaFactory.getInstance(SpecVersion.VersionFlag.V7).getSchema(MAPPER.readTree(input));
        } catch (IOException error) {
            throw invalid("error.project_archive.schema_resource");
        }
    }

    static void validate(JSONObject manifest) {
        try {
            if (!SCHEMA.validate(MAPPER.readTree(manifest.toJSONString(JSONWriter.Feature.WriteMapNullValue))).isEmpty()) {
                throw invalid("error.project_archive.schema");
            }
        } catch (IOException error) {
            throw invalid("error.project_archive.schema");
        }
    }

    /** Strict syntax at the schema adapter boundary; domain objects continue to use Fastjson. */
    static void validateJsonText(String text, String path) {
        try { MAPPER.readTree(text); }
        catch (IOException error) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_archive.json", path));
        }
    }

    private static ObjectException invalid(String key) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage(key));
    }
}
