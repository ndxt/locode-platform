package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 结构与禁止内容校验器（ONT-M2-101/ONT-SEC）：
 * 结构校验（ONT-SCH-101）按 ontology-schema-v1.json 的关键约束手写映射
 *（必填、枚举、ID 模式）；禁止内容扫描（ONT-SEC-501）覆盖表达式中的
 * 原始 SQL、任意脚本、凭据形态与保留标识符（m1/ontology-expression-contract.md §6）。
 * 说明：不引入 JSON Schema 库——诊断直接产出平台 DTO 格式，避免二次映射。
 */
@Component
public class DefinitionSchemaValidator {

    public static final String CODE_SCHEMA = "ONT-SCH-101";
    public static final String CODE_SECURITY = "ONT-SEC-501";

    private static final Pattern SEMANTIC_ID = Pattern.compile("^[a-z][a-zA-Z0-9._-]*$");
    private static final Pattern ONTOLOGY_ID = Pattern.compile("^[a-z][a-zA-Z0-9_-]*$");
    private static final Set<String> PROPERTY_TYPES = Set.of(
            "string", "text", "integer", "number", "boolean",
            "date", "datetime", "enum", "money", "objectKey", "json");
    private static final Set<String> VERSION_STATES = Set.of(
            "draft", "validated", "staged", "approved", "published", "deprecated");
    private static final Set<String> CARDINALITIES = Set.of(
            "one-to-one", "one-to-many", "many-to-one", "many-to-many");
    private static final Set<String> ACTION_KINDS = Set.of("query", "command", "function-backed");
    private static final Set<String> RISKS = Set.of(
            "read", "proposal", "reversible-write", "approval", "irreversible-write");
    private static final Set<String> CONFIRMATIONS = Set.of(
            "none", "required", "human-approval", "explicit-authorization");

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
        validateTopLevel(definition, diagnostics);
        validateObjects(definition, diagnostics);
        validateLinks(definition, diagnostics);
        validateActions(definition, diagnostics);
        validateVersion(definition, diagnostics);
        scanBannedContent(definition, diagnostics);
        return diagnostics;
    }

    private void validateTopLevel(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        String schema = definition.getString("$schema");
        if (!"locode.business-ontology/v1".equals(schema)) {
            error(diagnostics, "$schema", "结构校验失败：$schema 必须是 locode.business-ontology/v1");
        }
        String ontologyId = definition.getString("ontologyId");
        if (StringUtils.isBlank(ontologyId)) {
            error(diagnostics, "ontologyId", "结构校验失败：缺少 ontologyId");
        } else if (!ONTOLOGY_ID.matcher(ontologyId).matches()) {
            error(diagnostics, "ontologyId",
                    "结构校验失败：ontologyId 必须是语义 slug（小写字母开头，字母/数字/下划线/连字符）");
        }
        if (StringUtils.isBlank(definition.getString("displayName"))) {
            error(diagnostics, "displayName", "结构校验失败：缺少 displayName");
        }
        JSONObject scope = definition.getJSONObject("scope");
        if (scope == null) {
            error(diagnostics, "scope", "结构校验失败：缺少 scope");
        } else {
            if (StringUtils.isBlank(scope.getString("topUnit"))) {
                error(diagnostics, "scope.topUnit", "结构校验失败：缺少 scope.topUnit");
            }
            if (StringUtils.isBlank(scope.getString("applicationId"))) {
                error(diagnostics, "scope.applicationId", "结构校验失败：缺少 scope.applicationId");
            }
        }
    }

    private void validateVersion(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        JSONObject version = definition.getJSONObject("version");
        if (version == null) {
            error(diagnostics, "version", "结构校验失败：缺少 version");
            return;
        }
        if (version.getInteger("number") == null) {
            error(diagnostics, "version.number", "结构校验失败：缺少 version.number");
        }
        String state = version.getString("state");
        if (StringUtils.isNotBlank(state) && !VERSION_STATES.contains(state)) {
            error(diagnostics, "version.state",
                    "结构校验失败：version.state 必须是 " + VERSION_STATES + " 之一");
        }
    }

    private void validateObjects(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        JSONArray objects = definition.getJSONArray("objects");
        if (objects == null || objects.isEmpty()) {
            error(diagnostics, "objects", "结构校验失败：objects 为空");
            return;
        }
        for (int i = 0; i < objects.size(); i++) {
            JSONObject object = objects.getJSONObject(i);
            String objectId = object.getString("id");
            String path = "objects." + (StringUtils.isBlank(objectId) ? "[" + i + "]" : objectId);
            validateSemanticId(diagnostics, objectId, path + ".id");
            if (StringUtils.isBlank(object.getString("displayName"))) {
                error(diagnostics, path + ".displayName", "结构校验失败：缺少 displayName");
            }
            JSONArray properties = object.getJSONArray("properties");
            if (properties == null || properties.isEmpty()) {
                error(diagnostics, path + ".properties", "结构校验失败：properties 为空");
                continue;
            }
            for (int j = 0; j < properties.size(); j++) {
                JSONObject property = properties.getJSONObject(j);
                String propPath = path + ".properties." + property.getString("id");
                validateSemanticId(diagnostics, property.getString("id"), propPath + ".id");
                String type = property.getString("type");
                if (StringUtils.isBlank(type) || !PROPERTY_TYPES.contains(type)) {
                    error(diagnostics, propPath + ".type",
                            "结构校验失败：type 必须是 " + PROPERTY_TYPES + " 之一");
                }
                String sensitive = property.getString("sensitive");
                if (StringUtils.isNotBlank(sensitive) && !Set.of("none", "mask", "hide").contains(sensitive)) {
                    error(diagnostics, propPath + ".sensitive",
                            "结构校验失败：sensitive 必须是 none/mask/hide 之一");
                }
                if ("enum".equals(type) && StringUtils.isBlank(property.getString("enumRef"))) {
                    diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                            CODE_SCHEMA, propPath,
                            "枚举属性 " + propPath + " 缺少 enumRef（值类型绑定）",
                            "DefinitionSchemaValidator"));
                }
            }
        }
    }

    private void validateLinks(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        JSONArray links = definition.getJSONArray("links");
        if (links == null) {
            return;
        }
        for (int i = 0; i < links.size(); i++) {
            JSONObject link = links.getJSONObject(i);
            String path = "links." + link.getString("id");
            validateSemanticId(diagnostics, link.getString("id"), path + ".id");
            String cardinality = link.getString("cardinality");
            if (StringUtils.isBlank(cardinality) || !CARDINALITIES.contains(cardinality)) {
                error(diagnostics, path + ".cardinality",
                        "结构校验失败：cardinality 必须是 " + CARDINALITIES + " 之一");
            }
        }
    }

    private void validateActions(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        JSONArray actions = definition.getJSONArray("actions");
        if (actions == null) {
            return;
        }
        for (int i = 0; i < actions.size(); i++) {
            JSONObject action = actions.getJSONObject(i);
            String path = "actions." + action.getString("id");
            validateSemanticId(diagnostics, action.getString("id"), path + ".id");
            String kind = action.getString("kind");
            if (StringUtils.isBlank(kind) || !ACTION_KINDS.contains(kind)) {
                error(diagnostics, path + ".kind",
                        "结构校验失败：kind 必须是 " + ACTION_KINDS + " 之一");
            }
            JSONObject security = action.getJSONObject("security");
            if (security == null) {
                error(diagnostics, path + ".security", "结构校验失败：动作缺少 security（风险分级必须显式声明）");
            } else {
                String risk = security.getString("risk");
                if (StringUtils.isBlank(risk) || !RISKS.contains(risk)) {
                    error(diagnostics, path + ".security.risk",
                            "结构校验失败：risk 必须是 " + RISKS + " 之一");
                }
                String confirmation = security.getString("confirmation");
                if (StringUtils.isNotBlank(confirmation) && !CONFIRMATIONS.contains(confirmation)) {
                    error(diagnostics, path + ".security.confirmation",
                            "结构校验失败：confirmation 必须是 " + CONFIRMATIONS + " 之一");
                }
            }
        }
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

    private void validateSemanticId(List<OntologyDiagnostic> diagnostics, String id, String path) {
        if (StringUtils.isBlank(id)) {
            error(diagnostics, path, "结构校验失败：缺少 id");
        } else if (!SEMANTIC_ID.matcher(id).matches()) {
            error(diagnostics, path,
                    "结构校验失败：id 必须是语义 slug（小写字母开头，允许字母/数字/点/下划线/连字符）");
        }
    }

    private void error(List<OntologyDiagnostic> diagnostics, String path, String message) {
        diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                CODE_SCHEMA, path, message, "DefinitionSchemaValidator"));
    }
}
