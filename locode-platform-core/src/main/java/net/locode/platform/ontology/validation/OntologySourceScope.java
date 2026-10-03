package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.utils.TableDesignJsonUtils;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.workflow.dao.FlowInfoDao;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.*;

/** Check ownership before looking up implementation contracts or drift details. */
@Component
public class OntologySourceScope {
    private static final Set<String> SOURCE_FIELDS = Set.of("tableId", "relationId", "optApiId", "startApiId", "pageId", "flowCode", "docId");
    @Autowired private ApplicationDocumentManager documents;
    @Autowired private OptApiInfoDao apis;
    @Autowired private PageDefineDao pages;
    @Autowired private FlowInfoDao flows;
    @Autowired private OntologyAccess access;

    public List<OntologyDiagnostic> validate(JSONObject definition) {
        JSONObject scope = definition.getJSONObject("scope");
        String app = scope.getString("applicationId");
        String module = scope.getString("moduleId");
        access.requireScope(definition, access.requireModule(app, module), module);
        Set<String> tables = new HashSet<>();
        Set<String> relations = new HashSet<>();
        for (JSONObject design : documents.listDocumentJsons(app, module, ApplicationDocument.DOC_TYPE_TABLE_DESIGN).values()) {
            tables.addAll(TableDesignJsonUtils.extraUnifiedTableSnapshots(design).keySet());
            var legacy = TableDesignJsonUtils.extraReferenceTables(design, "TV");
            if (legacy != null) { tables.addAll(legacy); }
            var links = TableDesignJsonUtils.extraReferenceRelations(design);
            if (links != null) { links.forEach(link -> relations.add(link.getRelationId())); }
        }
        List<OntologyDiagnostic> result = new ArrayList<>();
        visit(definition, "$", app, module, tables, relations, new HashMap<>(), result);
        return result;
    }

    private void visit(Object value, String path, String app, String module, Set<String> tables,
                       Set<String> relations, Map<String, Boolean> decisions, List<OntologyDiagnostic> result) {
        if (value instanceof JSONObject object) {
            for (String field : object.keySet()) {
                Object item = object.get(field);
                if (item instanceof String id && StringUtils.isNotBlank(id)) {
                    if (!SOURCE_FIELDS.contains(field)) continue;
                    String lookupKey = ("startApiId".equals(field) ? "optApiId" : field) + ":" + id;
                    boolean allowed = decisions.computeIfAbsent(lookupKey, ignored -> switch (field) {
                        case "tableId" -> tables.contains(id);
                        case "relationId" -> relations.contains(id);
                        case "optApiId", "startApiId" -> {
                            var api = apis.getObjectById(id);
                            yield api != null && app.equals(api.getApplicationId());
                        }
                        case "pageId" -> {
                            var page = pages.getObjectById(id);
                            yield page != null && app.equals(page.getApplicationId());
                        }
                        case "flowCode" -> {
                            var flow = flows.getLastVersionFlowByCode(id);
                            yield flow != null && app.equals(flow.getApplicationId());
                        }
                        case "docId" -> {
                            var doc = documents.getDocumentById(id);
                            yield doc == null || (app.equals(doc.getApplicationId())
                                    && (module.equals(doc.getModuleId())
                                    || (doc.getModuleId() == null
                                    && ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(doc.getDocType()))));
                        }
                        default -> true;
                    });
                    if (!allowed) {
                        result.add(new OntologyDiagnostic("error", "ONT-SEC-502", path + "." + field,
                                "来源不存在或不在授权范围内", "OntologySourceScope"));
                    }
                }
                visit(item, path + "." + field, app, module, tables, relations, decisions, result);
            }
        } else if (value instanceof List<?> list) {
            for (int i = 0; i < list.size(); i++) {
                visit(list.get(i), path + "[" + i + "]", app, module, tables, relations, decisions, result);
            }
        }
    }
}
