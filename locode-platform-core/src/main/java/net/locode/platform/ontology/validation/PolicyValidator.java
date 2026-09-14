package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 权限与安全校验器（ONT-M2-104）：approval 级动作缺确认配置（ONT-POL-031）、
 * irreversible-write 动作标记 executable（ONT-POL-032，硬性规则）、
 * 敏感属性（hide）出现在投影/AI 上下文（ONT-POL-033）、高风险动作缺策略或审计
 * （ONT-POL-034）、写动作缺幂等键提示（ONT-POL-035）。
 * 与 m0 权限矩阵 §1 硬性规则一致。
 */
@Component
public class PolicyValidator {

    public static final String CODE_MISSING_CONFIRMATION = "ONT-POL-031";
    public static final String CODE_IRREVERSIBLE_EXECUTABLE = "ONT-POL-032";
    public static final String CODE_SENSITIVE_EXPOSED = "ONT-POL-033";
    public static final String CODE_MISSING_SECURITY = "ONT-POL-034";
    public static final String CODE_MISSING_IDEMPOTENCY = "ONT-POL-035";

    public List<OntologyDiagnostic> validate(JSONObject definition) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        if (definition == null) {
            return diagnostics;
        }
        validateActionSecurity(definition, diagnostics);
        validateSensitiveExposure(definition, diagnostics);
        return diagnostics;
    }

    private void validateActionSecurity(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        JSONArray actions = definition.getJSONArray("actions");
        if (actions == null) {
            return;
        }
        for (int i = 0; i < actions.size(); i++) {
            JSONObject action = actions.getJSONObject(i);
            String actionId = action.getString("id");
            JSONObject security = action.getJSONObject("security");
            if (security == null) {
                continue;
            }
            String risk = security.getString("risk");
            String path = "actions." + actionId + ".security";
            boolean writeRisk = "reversible-write".equals(risk)
                    || "approval".equals(risk) || "irreversible-write".equals(risk);
            if (("approval".equals(risk) || "reversible-write".equals(risk)
                    || "irreversible-write".equals(risk))
                    && (StringUtils.isBlank(security.getString("confirmation"))
                        || "none".equals(security.getString("confirmation")))) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_MISSING_CONFIRMATION, path,
                        risk + " 级动作缺少确认配置（confirmation）", "PolicyValidator")
                        .addSuggestion("confirmation 置 required", "set-confirmation-required", null));
            }
            if (writeRisk && StringUtils.isBlank(security.getString("policy"))) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_MISSING_SECURITY, path + ".policy",
                        risk + " 级动作 " + actionId + " 缺少权限策略锚点",
                        "PolicyValidator")
                        .addRelated("action", actionId));
            }
            JSONObject audit = action.getJSONObject("audit");
            if (writeRisk && (audit == null || !audit.getBooleanValue("required", false))) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_MISSING_SECURITY, "actions." + actionId + ".audit",
                        risk + " 级动作 " + actionId + " 必须开启审计",
                        "PolicyValidator")
                        .addRelated("action", actionId));
            }
            JSONObject idempotency = action.getJSONObject("idempotency");
            if (("reversible-write".equals(risk) || "approval".equals(risk))
                    && (idempotency == null || StringUtils.isBlank(idempotency.getString("key")))) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                        CODE_MISSING_IDEMPOTENCY, "actions." + actionId + ".idempotency",
                        risk + " 级动作 " + actionId + " 未声明幂等键",
                        "PolicyValidator")
                        .addRelated("action", actionId)
                        .addSuggestion("补充 idempotency.key", "add-idempotency-key", null));
            }
            // 硬性规则：irreversible-write 不允许对 Agent 可执行（m0 权限矩阵 §2）
            if ("irreversible-write".equals(risk)
                    && action.getBooleanValue("executable", false)) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_IRREVERSIBLE_EXECUTABLE, path,
                        "irreversible-write 动作 " + actionId + " 不允许标记 executable",
                        "PolicyValidator"));
            }
        }
    }

    /**
     * sensitive=hide 的属性不得出现在页面投影的字段清单或 MCP 工具上下文中
     */
    private void validateSensitiveExposure(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        Set<String> hiddenProps = new HashSet<>();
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
                    if ("hide".equals(property.getString("sensitive"))) {
                        hiddenProps.add(object.getString("id") + "." + property.getString("id"));
                    }
                }
            }
        }
        if (hiddenProps.isEmpty()) {
            return;
        }
        JSONArray projections = definition.getJSONArray("projections");
        if (projections == null) {
            return;
        }
        for (int i = 0; i < projections.size(); i++) {
            JSONObject projection = projections.getJSONObject(i);
            JSONArray fields = projection.getJSONArray("fields");
            if (fields == null) {
                continue;
            }
            String object = projection.getString("object");
            for (int j = 0; j < fields.size(); j++) {
                String field = fields.getString(j);
                String fullId = object + "." + field;
                if (hiddenProps.contains(fullId)) {
                    diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                            CODE_SENSITIVE_EXPOSED, "projections[" + i + "].fields[" + j + "]",
                            "敏感属性 " + fullId + "（hide）出现在投影或 AI 上下文中",
                            "PolicyValidator")
                            .addSuggestion("从投影移除敏感属性", "remove-from-projection", null));
                }
            }
        }
    }
}
