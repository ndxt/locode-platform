package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.binding.DdeActionContractMapper;
import net.locode.platform.ontology.binding.DdeOntologyBindingAdapter;
import net.locode.platform.ontology.binding.PageOntologyBindingAdapter;
import net.locode.platform.ontology.binding.WorkflowOntologyBindingAdapter;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 实现契约校验器（ONT-M2-103）：动作声明的实现工件必须真实存在
 *（DDE API/工作流/页面，ONT-REF-201 broken）；DDE 参数契约做类型和必填对账
 *（ONT-IMPL-401）；工作流固定版本存在（ONT-IMPL-406）；读动作禁止写 effects
 *（ONT-IMPL-403）；Function 实现完整性（ONT-IMPL-405）。
 */
@Component
public class ImplementationValidator {

    public static final String CODE_BROKEN = "ONT-REF-201";
    public static final String CODE_DDE_PARAMETER = "ONT-IMPL-401";
    public static final String CODE_WORKFLOW_VERSION = "ONT-IMPL-406";
    public static final String CODE_READ_ACTION_EFFECT = "ONT-IMPL-403";
    public static final String CODE_FUNCTION_IMPLEMENTATION = "ONT-IMPL-405";

    @Autowired
    private DdeOntologyBindingAdapter ddeOntologyBindingAdapter;

    @Autowired
    private PageOntologyBindingAdapter pageOntologyBindingAdapter;

    @Autowired
    private WorkflowOntologyBindingAdapter workflowOntologyBindingAdapter;

    public List<OntologyDiagnostic> validate(JSONObject definition) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        if (definition == null) {
            return diagnostics;
        }
        validateActionImplementations(definition, diagnostics);
        validateLifecycleSources(definition, diagnostics);
        validateProjectionTargets(definition, diagnostics);
        validateFunctions(definition, diagnostics);
        return diagnostics;
    }

    private void validateActionImplementations(JSONObject definition,
                                               List<OntologyDiagnostic> diagnostics) {
        JSONArray actions = definition.getJSONArray("actions");
        if (actions == null) {
            return;
        }
        for (int i = 0; i < actions.size(); i++) {
            JSONObject action = actions.getJSONObject(i);
            String actionId = action.getString("id");
            validateReadActionEffects(action, "actions." + actionId, diagnostics);
            JSONObject implementation = action.getJSONObject("implementation");
            if (implementation == null) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                        "ONT-IMPL-407", "actions." + actionId + ".implementation",
                        "动作 " + actionId + " 待生成或绑定实现；模型发布不表示业务可执行", "ImplementationValidator"));
                continue;
            }
            String kind = implementation.getString("kind");
            String path = "actions." + actionId + ".implementation";
            switch (StringUtils.defaultString(kind)) {
                case "dde-api" -> {
                    String optApiId = implementation.getString("optApiId");
                    if (StringUtils.isBlank(optApiId)) {
                        missing(diagnostics, path, actionId, "dde-api");
                    } else if (!ddeOntologyBindingAdapter.isImplementationAvailable(optApiId)) {
                        broken(diagnostics, path, "DDE API", optApiId, actionId);
                    } else {
                        validateDdeParameters(action,
                                ddeOntologyBindingAdapter.getApiContract(optApiId),
                                path, diagnostics);
                    }
                }
                case "workflow" -> {
                    String flowCode = implementation.getString("flowCode");
                    if (StringUtils.isBlank(flowCode)) {
                        missing(diagnostics, path, actionId, "workflow");
                    } else if (!workflowOntologyBindingAdapter.isImplementationAvailable(flowCode)) {
                        broken(diagnostics, path, "工作流", flowCode, actionId);
                    } else if (StringUtils.isNotBlank(implementation.getString("version"))
                            && !workflowOntologyBindingAdapter.isVersionAvailable(
                                    flowCode, implementation.getString("version"))) {
                        diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                                CODE_WORKFLOW_VERSION, path + ".version",
                                "工作流 " + flowCode + " 的固定版本 "
                                        + implementation.getString("version") + " 不存在",
                                "ImplementationValidator")
                                .addRelated("workflow", flowCode));
                    }
                    validateMissingSubflows(flowCode, implementation.getString("version"),
                            path, actionId, diagnostics);
                    String startApiId = implementation.getString("startApiId");
                    if (StringUtils.isNotBlank(startApiId)
                            && !ddeOntologyBindingAdapter.isImplementationAvailable(startApiId)) {
                        broken(diagnostics, path + ".startApiId",
                                "DDE API", startApiId, actionId);
                    }
                }
                case "function", "metaobject", "manual" -> {
                    // function 引用由 ReferenceValidator 检查；manual 无需对账
                }
                default -> diagnostics.add(new OntologyDiagnostic(
                        OntologyDiagnostic.SEVERITY_ERROR, CODE_BROKEN, path,
                        "未知实现类型 " + kind, "ImplementationValidator"));
            }
        }
    }

    private void validateLifecycleSources(JSONObject definition,
                                          List<OntologyDiagnostic> diagnostics) {
        JSONArray lifecycles = definition.getJSONArray("lifecycles");
        if (lifecycles == null) {
            return;
        }
        for (int i = 0; i < lifecycles.size(); i++) {
            JSONObject lifecycle = lifecycles.getJSONObject(i);
            JSONObject source = lifecycle.getJSONObject("source");
            if (source == null || !"workflow".equals(source.getString("kind"))) {
                continue;
            }
            String flowCode = source.getString("flowCode");
            if (StringUtils.isNotBlank(flowCode)
                    && !workflowOntologyBindingAdapter.isImplementationAvailable(flowCode)) {
                String path = "lifecycles." + lifecycle.getString("id") + ".source";
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_BROKEN, path,
                        "引用的 工作流 " + flowCode + " 已删除（broken）", "ImplementationValidator")
                        .addRelated("workflow", flowCode));
            } else if (StringUtils.isNotBlank(flowCode)
                    && StringUtils.isNotBlank(source.getString("version"))
                    && !workflowOntologyBindingAdapter.isVersionAvailable(
                            flowCode, source.getString("version"))) {
                String path = "lifecycles." + lifecycle.getString("id") + ".source.version";
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_WORKFLOW_VERSION, path,
                        "工作流 " + flowCode + " 的固定版本 "
                                + source.getString("version") + " 不存在",
                        "ImplementationValidator")
                        .addRelated("workflow", flowCode));
            }
            if (StringUtils.isNotBlank(flowCode)) {
                validateMissingSubflows(flowCode, source.getString("version"),
                        "lifecycles." + lifecycle.getString("id") + ".source",
                        lifecycle.getString("id"), diagnostics);
            }
        }
    }

    private void validateProjectionTargets(JSONObject definition,
                                           List<OntologyDiagnostic> diagnostics) {
        JSONArray projections = definition.getJSONArray("projections");
        if (projections == null) {
            return;
        }
        for (int i = 0; i < projections.size(); i++) {
            JSONObject projection = projections.getJSONObject(i);
            String path = "projections[" + i + "]";
            if (StringUtils.isNotBlank(projection.getString("pageId"))
                    && !pageOntologyBindingAdapter.isProjectionAvailable(
                            projection.getString("pageId"))) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_BROKEN, path + ".pageId",
                        "引用的 页面 " + projection.getString("pageId") + " 已删除（broken）",
                        "ImplementationValidator")
                        .addRelated("page", projection.getString("pageId")));
            }
            if (StringUtils.isNotBlank(projection.getString("optApiId"))
                    && !ddeOntologyBindingAdapter.isImplementationAvailable(
                            projection.getString("optApiId"))) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_BROKEN, path + ".optApiId",
                        "引用的 DDE API " + projection.getString("optApiId") + " 已删除（broken）",
                        "ImplementationValidator")
                        .addRelated("dde-api", projection.getString("optApiId")));
            }
            if (StringUtils.isNotBlank(projection.getString("flowCode"))
                    && !workflowOntologyBindingAdapter.isImplementationAvailable(
                            projection.getString("flowCode"))) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_BROKEN, path + ".flowCode",
                        "引用的 工作流 " + projection.getString("flowCode") + " 已删除（broken）",
                        "ImplementationValidator")
                        .addRelated("workflow", projection.getString("flowCode")));
            }
        }
    }

    private void validateFunctions(JSONObject definition, List<OntologyDiagnostic> diagnostics) {
        JSONArray functions = definition.getJSONArray("functions");
        if (functions == null) {
            return;
        }
        for (int i = 0; i < functions.size(); i++) {
            JSONObject function = functions.getJSONObject(i);
            String functionId = function.getString("id");
            JSONObject implementation = function.getJSONObject("implementation");
            String path = "functions." + functionId + ".implementation";
            if (implementation == null) {
                continue;
            }
            String kind = implementation.getString("kind");
            switch (StringUtils.defaultString(kind)) {
                case "expression" -> {
                    if (StringUtils.isBlank(implementation.getString("expression"))) {
                        functionError(diagnostics, path + ".expression", functionId,
                                "expression 实现缺少表达式");
                    }
                }
                case "dde-api" -> {
                    String optApiId = implementation.getString("optApiId");
                    if (StringUtils.isBlank(optApiId)) {
                        functionError(diagnostics, path + ".optApiId", functionId,
                                "dde-api 实现缺少 optApiId");
                    } else if (!ddeOntologyBindingAdapter.isImplementationAvailable(optApiId)) {
                        functionError(diagnostics, path + ".optApiId", functionId,
                                "引用的 DDE API " + optApiId + " 不可用");
                    }
                }
                case "builtin" -> {
                    if (StringUtils.isBlank(implementation.getString("builtinName"))) {
                        functionError(diagnostics, path + ".builtinName", functionId,
                                "builtin 实现缺少登记的内置函数名");
                    }
                }
                default -> functionError(diagnostics, path, functionId,
                        "未知 Function 实现类型 " + kind);
            }
        }
    }

    private void validateDdeParameters(JSONObject action, JSONObject contract, String path,
                                       List<OntologyDiagnostic> diagnostics) {
        if (contract == null) {
            return;
        }
        JSONArray contractParameters = contract.getJSONArray("parameters");
        if (contractParameters == null || contractParameters.isEmpty()) {
            return;
        }
        Map<String, JSONObject> parametersById = new HashMap<>();
        for (int i = 0; i < contractParameters.size(); i++) {
            JSONObject parameter = contractParameters.getJSONObject(i);
            String id = parameter.getString("id");
            if (StringUtils.isNotBlank(id) && !"header".equalsIgnoreCase(parameter.getString("in"))) {
                parametersById.put(normalizeName(id), parameter);
            }
        }

        Map<String, JSONObject> actionParameters = actionParameters(action);
        for (JSONObject contractParameter : parametersById.values()) {
            if (!contractParameter.getBooleanValue("required", false)
                    || contractParameter.get("defaultValue") != null) {
                continue;
            }
            String parameterId = contractParameter.getString("id");
            if (!actionParameters.containsKey(normalizeName(parameterId))) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_DDE_PARAMETER, path,
                        "动作参数缺少实现要求的必填参数 " + parameterId,
                        "ImplementationValidator"));
            }
        }

        for (Map.Entry<String, JSONObject> entry : actionParameters.entrySet()) {
            JSONObject actionParameter = entry.getValue();
            JSONObject contractParameter = parametersById.get(entry.getKey());
            if (contractParameter == null) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_DDE_PARAMETER, path + ".parameters." + actionParameter.getString("id"),
                        "动作参数 " + actionParameter.getString("id") + " 未在实现契约中声明",
                        "ImplementationValidator"));
                continue;
            }
            String actionType = actionParameter.getString("type");
            String apiType = contractParameter.getString("type");
            if (!DdeActionContractMapper.isTypeCompatible(actionType, apiType)) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_DDE_PARAMETER, path + ".parameters." + actionParameter.getString("id"),
                        "参数 " + actionParameter.getString("id") + " 类型不兼容：本体 "
                                + actionType + "，实现 " + apiType,
                        "ImplementationValidator"));
            }
        }
    }

    private Map<String, JSONObject> actionParameters(JSONObject action) {
        Map<String, JSONObject> result = new HashMap<>();
        JSONArray parameters = action.getJSONArray("parameters");
        if (parameters == null) {
            return result;
        }
        for (int i = 0; i < parameters.size(); i++) {
            JSONObject parameter = parameters.getJSONObject(i);
            String id = parameter.getString("id");
            if (StringUtils.isNotBlank(id)) {
                result.put(normalizeName(id), parameter);
            }
        }
        return result;
    }

    private String normalizeName(String name) {
        return StringUtils.defaultString(name).toLowerCase(Locale.ROOT);
    }

    private void validateReadActionEffects(JSONObject action, String implementationPath,
                                           List<OntologyDiagnostic> diagnostics) {
        JSONObject security = action.getJSONObject("security");
        boolean readAction = "query".equals(action.getString("kind"))
                || (security != null && "read".equals(security.getString("risk")));
        JSONArray effects = action.getJSONArray("effects");
        if (!readAction || effects == null || effects.isEmpty()) {
            return;
        }
        for (int i = 0; i < effects.size(); i++) {
            String kind = effects.getJSONObject(i).getString("kind");
            if (Set.of("state", "property", "link").contains(kind)) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_READ_ACTION_EFFECT, "actions." + action.getString("id") + ".effects[" + i + "]",
                        "只读动作不得声明写入型 effect（" + kind + "）", "ImplementationValidator")
                        .addRelated("action", action.getString("id")));
            }
        }
    }

    private void functionError(List<OntologyDiagnostic> diagnostics, String path,
                               String functionId, String message) {
        diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                CODE_FUNCTION_IMPLEMENTATION, path,
                "Function " + functionId + " " + message, "ImplementationValidator")
                .addRelated("function", functionId));
    }

    private void validateMissingSubflows(String flowCode, String version, String path,
                                         String ownerId,
                                         List<OntologyDiagnostic> diagnostics) {
        JSONArray missing = workflowOntologyBindingAdapter.listMissingSubflows(flowCode, version);
        for (int i = 0; i < missing.size(); i++) {
            String subFlowCode = missing.getString(i);
            diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                    CODE_BROKEN, path,
                    ownerId + " 引用的子流程 " + subFlowCode + " 不存在或未发布",
                    "ImplementationValidator")
                    .addRelated("workflow", subFlowCode));
        }
    }

    private void missing(List<OntologyDiagnostic> diagnostics, String path,
                         String actionId, String implKind) {
        diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                CODE_BROKEN, path,
                "动作 " + actionId + " 的 " + implKind + " 实现缺少绑定 ID", "ImplementationValidator"));
    }

    private void broken(List<OntologyDiagnostic> diagnostics, String path,
                        String artifactType, String artifactId, String actionId) {
        diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                CODE_BROKEN, path,
                "引用的 " + artifactType + " " + artifactId + " 已删除（broken）",
                "ImplementationValidator")
                .addRelated(artifactType, artifactId)
                .addSuggestion("实现绑定降级为 manual 并标记待补", "remove-dangling-implementation", null));
    }
}
