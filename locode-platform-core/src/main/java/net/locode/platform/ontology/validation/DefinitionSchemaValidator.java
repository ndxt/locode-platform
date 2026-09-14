package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/** Canonical JSON Schema validation followed by independent expression safety checks. */
@Component
public class DefinitionSchemaValidator {

    public static final String CODE_SCHEMA = "ONT-SCH-101";
    public static final String CODE_SECURITY = "ONT-SEC-501";

    /** 禁止 token（作为独立标识符出现即拒绝）：SQL 关键字、JS/Java 脚本形态、保留标识符 */
    private static final Pattern BANNED_TOKEN = Pattern.compile(
            "(?i)(\\bselect\\b|\\binsert\\b|\\bupdate\\b|\\bdelete\\b|\\bdrop\\b|\\balter\\b"
                    + "|\\btruncate\\b|=>|\\bfunction\\s*\\(|\\bnew\\s+|\\.exec\\s*\\("
                    + "|\\bRuntime\\b|Class\\.forName|\\beval\\b|\\bexec\\b|\\bsql\\b|\\bquery\\s*\\()"
    );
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
        if (!diagnostics.isEmpty()) {
            return diagnostics;
        }
        scanBannedContent(definition, diagnostics);
        return diagnostics;
    }

    /**
     * 禁止内容扫描：表达式字段（expression/condition/idempotency.key/computed.expression）
     */
    private void scanBannedContent(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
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
                    scanExpression(diagnostics, implementation.getString("expression"),
                            "functions." + function.getString("id") + ".implementation.expression");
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
                JSONObject idempotency = action.getJSONObject("idempotency");
                if (idempotency != null) {
                    scanExpression(diagnostics, idempotency.getString("key"),
                            base + ".idempotency.key");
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

    private void scanExpression(List<OntologyDiagnostic> diagnostics, String expression, String path) {
        if (StringUtils.isBlank(expression)) {
            return;
        }
        if (BANNED_TOKEN.matcher(expression).find()) {
            diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                    CODE_SECURITY, path,
                    "定义包含禁止内容：原始 SQL/任意脚本/保留标识符（" + path + "）",
                    "DefinitionSchemaValidator"));
        }
        if (CREDENTIAL_PATTERN.matcher(expression).find()) {
            diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                    CODE_SECURITY, path,
                    "定义包含禁止内容：凭据字面量形态（" + path + "）",
                    "DefinitionSchemaValidator"));
        }
    }

}
