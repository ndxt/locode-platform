package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.binding.DdeOntologyBindingAdapter;
import net.locode.platform.ontology.binding.PageOntologyBindingAdapter;
import net.locode.platform.workflow.dao.FlowInfoDao;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * 实现契约校验器（ONT-M2-103）：动作声明的实现工件必须真实存在
 *（DDE API/工作流/页面，ONT-REF-201 broken）；参数/返回契约的深度对账
 *（ONT-IMPL-401/402）在 M2 后续版本接入。
 */
@Component
public class ImplementationValidator {

    public static final String CODE_BROKEN = "ONT-REF-201";

    @Autowired
    private DdeOntologyBindingAdapter ddeOntologyBindingAdapter;

    @Autowired
    private PageOntologyBindingAdapter pageOntologyBindingAdapter;

    @Autowired
    private FlowInfoDao flowInfoDao;

    public List<OntologyDiagnostic> validate(JSONObject definition) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        if (definition == null) {
            return diagnostics;
        }
        validateActionImplementations(definition, diagnostics);
        validateLifecycleSources(definition, diagnostics);
        validateProjectionTargets(definition, diagnostics);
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
            JSONObject implementation = action.getJSONObject("implementation");
            if (implementation == null) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_BROKEN, "actions." + actionId + ".implementation",
                        "动作 " + actionId + " 缺少实现绑定", "ImplementationValidator"));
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
                    }
                }
                case "workflow" -> {
                    String flowCode = implementation.getString("flowCode");
                    if (StringUtils.isBlank(flowCode)) {
                        missing(diagnostics, path, actionId, "workflow");
                    } else if (flowInfoDao.getLastVersionFlowByCode(flowCode) == null) {
                        broken(diagnostics, path, "工作流", flowCode, actionId);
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
                    && flowInfoDao.getLastVersionFlowByCode(flowCode) == null) {
                String path = "lifecycles." + lifecycle.getString("id") + ".source";
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_BROKEN, path,
                        "引用的 工作流 " + flowCode + " 已删除（broken）", "ImplementationValidator")
                        .addRelated("workflow", flowCode));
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
                    && flowInfoDao.getLastVersionFlowByCode(projection.getString("flowCode")) == null) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_ERROR,
                        CODE_BROKEN, path + ".flowCode",
                        "引用的 工作流 " + projection.getString("flowCode") + " 已删除（broken）",
                        "ImplementationValidator")
                        .addRelated("workflow", projection.getString("flowCode")));
            }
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
