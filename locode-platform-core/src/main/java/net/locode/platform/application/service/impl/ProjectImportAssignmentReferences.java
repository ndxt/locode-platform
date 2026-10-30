package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportReferenceManager.Diagnostic;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.system.utils.TenantBuiltinCatalogs;
import org.springframework.stereotype.Component;

import java.util.*;

/** Assignment codes are tenant dictionary values, not F_ROLE_INFO identities or user appointments. */
@Component
public class ProjectImportAssignmentReferences {
    private final DataCatalogDao catalogs;
    private final DataDictionaryDao dictionaries;

    public ProjectImportAssignmentReferences(DataCatalogDao catalogs, DataDictionaryDao dictionaries) {
        this.catalogs = catalogs; this.dictionaries = dictionaries;
    }

    static boolean hasReferences(List<ProjectImportDefinition> definitions) {
        return !assignments(definitions, null).isEmpty();
    }

    List<Diagnostic> inspect(ApplicationInfo application, List<ProjectImportDefinition> definitions,
                             ProjectImportBindingIndex index, Set<TypedKey> verified) {
        List<Assignment> assignments = assignments(definitions, verified);
        if (assignments.isEmpty()) return List.of();
        Map<String, Set<String>> codes = new HashMap<>();
        for (Assignment assignment : assignments) {
            String catalogCode = application.getTopUnit() + suffix(assignment.roleType());
            codes.computeIfAbsent(catalogCode, code -> availableCodes(code, application, definitions, index, verified));
        }
        List<Diagnostic> result = new ArrayList<>();
        for (Assignment assignment : assignments) {
            String catalogCode = application.getTopUnit() + suffix(assignment.roleType());
            if (codes.get(catalogCode).contains(assignment.roleCode())) continue;
            String code = "import.reference.assignment_" + ("GW".equals(assignment.roleType()) ? "station" : "rank") + "_missing";
            JSONObject context = JSONObject.of("kind", "flow-assignee", "roleType", assignment.roleType(),
                    "roleCode", assignment.roleCode(), "nodeId", assignment.node().getString("nodeId"),
                    "nodeCode", assignment.node().getString("nodeCode"), "nodeName", assignment.node().getString("nodeName"),
                    "catalogCode", catalogCode);
            result.add(new Diagnostic(code, "WARN", assignment.source(), assignment.path() + ".roleCode",
                    I18nSupport.getMessage(code, assignment.roleCode(), catalogCode), context));
        }
        return List.copyOf(result);
    }

    private static List<Assignment> assignments(List<ProjectImportDefinition> definitions, Set<TypedKey> verified) {
        List<Assignment> assignments = new ArrayList<>();
        for (ProjectImportDefinition definition : definitions) {
            if (!"flow".equals(definition.sourceKey().kind()) || verified != null && !verified.contains(definition.sourceKey())) continue;
            JSONObject body = definition.body();
            collect(definition.sourceKey(), body.get("nodeList"), "$.nodeList", assignments);
            Object graphValue = body.get("flowJsonDesc");
            JSONObject graph = graphValue instanceof JSONObject json ? json
                    : graphValue instanceof String text && JSON.isValidObject(text) ? JSON.parseObject(text) : null;
            if (graph != null) collect(definition.sourceKey(), graph.get("nodeList"), "$.flowJsonDesc.nodeList", assignments);
        }
        return assignments;
    }

    private Set<String> availableCodes(String targetCode, ApplicationInfo application,
                                       List<ProjectImportDefinition> definitions, ProjectImportBindingIndex index,
                                       Set<TypedKey> verified) {
        Set<String> codes = new HashSet<>();
        DataCatalog target = catalogs.getObjectById(targetCode);
        boolean targetValid = target != null && application.getTopUnit().equals(target.getTopUnit())
                && "F".equals(target.getCatalogStyle()) && "L".equals(target.getCatalogType());
        if (targetValid) {
            for (DataDictionary entry : dictionaries.listDataDictionary(targetCode)) codes.add(entry.getDataCode());
        }
        for (ProjectImportDefinition definition : definitions) {
            if (!"catalog".equals(definition.sourceKey().kind()) || !verified.contains(definition.sourceKey())) continue;
            var binding = index.get(definition.sourceKey());
            JSONObject source = definition.body();
            if (binding == null || !"W".equals(binding.requiredAccess())
                    || !targetCode.equals(binding.target().key().getString("catalogCode"))
                    || !targetCode.equals(ProjectImportCatalogs.tenantContextTarget(source, application.getTopUnit()))
                    || !(source.get("dataDictionaries") instanceof List<?> entries)) continue;
            if (!targetValid && !"NEW".equals(binding.mode())) continue;
            if ("NEW".equals(binding.mode())) {
                var builtin = TenantBuiltinCatalogs.find(application.getTopUnit(), targetCode);
                for (DataDictionary entry : builtin.create(application.getTopUnit(), null).getDataDictionaries()) codes.add(entry.getDataCode());
            }
            for (Object item : entries) {
                if (item instanceof JSONObject entry && entry.get("dataCode") instanceof String code && !code.isBlank()) codes.add(code);
            }
        }
        return codes;
    }

    private static String suffix(String roleType) {
        return "GW".equals(roleType) ? ConstValueRepo.DATA_CATALOG_STATION_SUFFIX : ConstValueRepo.DATA_CATALOG_RANK_SUFFIX;
    }

    private static void collect(TypedKey source, Object value, String path, List<Assignment> result) {
        if (!(value instanceof JSONArray nodes)) return;
        for (int i = 0; i < nodes.size(); i++) {
            if (!(nodes.get(i) instanceof JSONObject node) || !(node.get("roleType") instanceof String type)
                    || !Set.of("GW", "XZ").contains(type) || !(node.get("roleCode") instanceof String code) || code.isBlank()) continue;
            result.add(new Assignment(source, type, code, path + "[" + i + "]", node));
        }
    }

    private record Assignment(TypedKey source, String roleType, String roleCode, String path, JSONObject node) { }
}
