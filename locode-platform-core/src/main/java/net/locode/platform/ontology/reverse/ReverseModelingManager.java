package net.locode.platform.ontology.reverse;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.ontology.binding.DdeOntologyBindingAdapter;
import net.locode.platform.ontology.binding.MetaTableOntologyBindingAdapter;
import net.locode.platform.ontology.binding.PageOntologyBindingAdapter;
import net.locode.platform.ontology.binding.WorkflowOntologyBindingAdapter;
import net.locode.platform.ontology.service.OntologyValidationService;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 逆向建模编排（ONT-EXT-006 后端内核）：把模块的表结构候选（快速建模）、
 * 流程生命周期骨架、DDE API/页面存量清单装配为向导预览数据，并跑编译检查。
 * 产出全部为候选（inferred），不写草稿——确认入草稿由 OntologyManager.saveDraft 完成。
 * LLM 建模（业务语义补齐、宽表拆分、候选动作语义）由 Agent 在此基础上叠加（EXT-001）。
 */
@Service
public class ReverseModelingManager {

    @Autowired
    private MetaTableOntologyBindingAdapter tableAdapter;

    @Autowired
    private WorkflowOntologyBindingAdapter workflowAdapter;

    @Autowired
    private DdeOntologyBindingAdapter ddeAdapter;

    @Autowired
    private PageOntologyBindingAdapter pageAdapter;

    @Autowired
    private ApplicationDocumentManager documentManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private OntologyValidationService validationService;

    /**
     * 向导第二步"预览与精炼"数据：候选定义 + 编译检查诊断 + 存量清单。
     * serviceId 为空时取模块 ER 设计所属数据源（候选对象 key.source.serviceId 留空由前端补）。
     */
    @Transactional(readOnly = true)
    public JSONObject buildWizardPreview(String applicationId, String moduleId, String serviceId) {
        JSONObject preview = new JSONObject();
        ApplicationInfo application = applicationManager.getApplicationInfoById(applicationId);

        // 候选定义骨架（scope 先行，校验器需要顶层字段）
        JSONObject definition = new JSONObject();
        definition.put("$schema", "locode.business-ontology/v1");
        definition.put("ontologyId", toSemanticId(moduleId));
        definition.put("displayName", moduleId);
        definition.put("scope", new JSONObject()
                .fluentPut("topUnit", application == null ? "" : application.getTopUnit())
                .fluentPut("applicationId", applicationId)
                .fluentPut("moduleId", moduleId));
        definition.put("version", new JSONObject()
                .fluentPut("number", 1)
                .fluentPut("state", "draft")
                .fluentPut("baseVersion", 0));

        // 快速建模：表结构候选（事实源，置信度 1.0）
        JSONObject tableFragment = tableAdapter.buildTableCandidates(applicationId, moduleId, serviceId);
        if (tableFragment != null) {
            mergeFragment(definition, tableFragment, "objects");
            mergeFragment(definition, tableFragment, "links");
            mergeFragment(definition, tableFragment, "valueTypes");
            mergeProvenance(definition, tableFragment);
        }
        // 工作流生命周期骨架（结构事实）
        JSONObject lifecycleFragment = workflowAdapter.buildLifecycleCandidates(moduleId);
        if (lifecycleFragment != null) {
            mergeFragment(definition, lifecycleFragment, "lifecycles");
            mergeProvenance(definition, lifecycleFragment);
        }

        // 存量清单（供 Agent/用户绑定选择，不参与候选语义）
        JSONObject inventories = new JSONObject();
        // 需求文档由 workspace 组织，可有多份；Agent 按稳定 docId 选择并读取正文。
        JSONArray requirements = new JSONArray();
        for (ApplicationDocument document : documentManager.listDocumentSummaries(
                applicationId, null, "requirement")) {
            requirements.add(JSONObject.of("docId", document.getDocId(),
                    "docName", document.getDocName(), "lastUpdateTime", document.getLastUpdateTime()));
        }
        inventories.put("requirements", requirements);
        inventories.put("apis", ddeAdapter.listApiInventory(moduleId));
        inventories.put("pages", pageAdapter.listPageInventory(moduleId));
        preview.put("inventories", inventories);

        // 编译检查：复用结构/引用/语义校验器（候选不完整产生的诊断即向导的检查项）
        List<OntologyDiagnostic> diagnostics = validationService.validate(definition);
        preview.put("diagnostics", diagnostics);
        preview.put("definition", definition);
        return preview;
    }

    private void mergeFragment(JSONObject definition, JSONObject fragment, String field) {
        JSONArray source = fragment.getJSONArray(field);
        if (source == null || source.isEmpty()) {
            return;
        }
        JSONArray target = definition.getJSONArray(field);
        if (target == null) {
            target = new JSONArray();
            definition.put(field, target);
        }
        target.addAll(source);
    }

    private void mergeProvenance(JSONObject definition, JSONObject fragment) {
        JSONObject source = fragment.getJSONObject("provenance");
        if (source == null || source.isEmpty()) {
            return;
        }
        JSONObject target = definition.getJSONObject("provenance");
        if (target == null) {
            target = new JSONObject();
            definition.put("provenance", target);
        }
        for (String category : source.keySet()) {
            JSONObject categoryMap = source.getJSONObject(category);
            if (categoryMap == null) {
                continue;
            }
            JSONObject targetCategory = target.getJSONObject(category);
            if (targetCategory == null) {
                targetCategory = new JSONObject();
                target.put(category, targetCategory);
            }
            targetCategory.putAll(categoryMap);
        }
    }

    private String toSemanticId(String moduleId) {
        String id = com.centit.support.database.utils.FieldType.mapToHumpName(
                StringUtils.defaultString(moduleId), false, true);
        return StringUtils.isBlank(id) ? "ontology" : id;
    }
}
