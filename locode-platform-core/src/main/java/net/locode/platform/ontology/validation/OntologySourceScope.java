package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.utils.TableDesignJsonUtils;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.framework.common.I18nSupport;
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
    private enum SourceAccess { ALLOWED, DENIED, UNKNOWN }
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
                       Set<String> relations, Map<String, SourceAccess> decisions, List<OntologyDiagnostic> result) {
        if (value instanceof JSONObject object) {
            // Unrecognized tracking metadata is preserved, not interpreted as authorized references.
            Set<String> trackingFields = null;
            if (path.matches("\\$\\.actions\\[\\d+]\\.implementation")) {
                trackingFields = switch (StringUtils.defaultString(object.getString("kind"))) {
                    case "dde-api" -> Set.of("optApiId");
                    case "workflow" -> Set.of("flowCode", "startApiId");
                    default -> Set.of();
                };
            } else if (path.matches("\\$\\.functions\\[\\d+]\\.implementation")) {
                trackingFields = "dde-api".equals(object.getString("kind")) ? Set.of("optApiId") : Set.of();
            }
            for (String field : object.keySet()) {
                if (trackingFields != null && !trackingFields.contains(field)) { continue; }
                Object item = object.get(field);
                if (item instanceof String id && StringUtils.isNotBlank(id)) {
                    if (!SOURCE_FIELDS.contains(field)) continue;
                    String lookupKey = ("startApiId".equals(field) ? "optApiId" : field) + ":" + id;
                    SourceAccess decision = decisions.computeIfAbsent(lookupKey, ignored -> switch (field) {
                        // A missing scoped index entry is not proof that a resource was deleted.
                        case "tableId" -> tables.contains(id) ? SourceAccess.ALLOWED : SourceAccess.UNKNOWN;
                        case "relationId" -> relations.contains(id) ? SourceAccess.ALLOWED : SourceAccess.UNKNOWN;
                        case "optApiId", "startApiId" -> {
                            var api = apis.getObjectById(id);
                            yield api == null ? SourceAccess.UNKNOWN : applicationAccess(app, api.getApplicationId());
                        }
                        case "pageId" -> {
                            var page = pages.getObjectById(id);
                            yield page == null ? SourceAccess.UNKNOWN : applicationAccess(app, page.getApplicationId());
                        }
                        case "flowCode" -> {
                            var flow = flows.getLastVersionFlowByCode(id);
                            yield flow == null ? SourceAccess.UNKNOWN : applicationAccess(app, flow.getApplicationId());
                        }
                        case "docId" -> {
                            var doc = documents.getDocumentById(id);
                            if (doc == null) { yield SourceAccess.UNKNOWN; }
                            SourceAccess owner = applicationAccess(app, doc.getApplicationId());
                            if (owner != SourceAccess.ALLOWED) { yield owner; }
                            yield module.equals(doc.getModuleId()) || (doc.getModuleId() == null
                                    && ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(doc.getDocType()))
                                    ? SourceAccess.ALLOWED : SourceAccess.DENIED;
                        }
                        default -> SourceAccess.ALLOWED;
                    });
                    if (decision != SourceAccess.ALLOWED) {
                        boolean denied = decision == SourceAccess.DENIED;
                        result.add(new OntologyDiagnostic("error", denied ? "ONT-SEC-502" : "ONT-SEC-503",
                                path + "." + field, I18nSupport.getMessage(denied
                                        ? "error.ontology.source.denied" : "error.ontology.source.unknown"),
                                "OntologySourceScope"));
                    }
                }
                if (trackingFields == null) {
                    visit(item, path + "." + field, app, module, tables, relations, decisions, result);
                }
            }
        } else if (value instanceof List<?> list) {
            for (int i = 0; i < list.size(); i++) {
                visit(list.get(i), path + "[" + i + "]", app, module, tables, relations, decisions, result);
            }
        }
    }

    private SourceAccess applicationAccess(String applicationId, String sourceApplicationId) {
        if (StringUtils.isBlank(sourceApplicationId)) { return SourceAccess.UNKNOWN; }
        return applicationId.equals(sourceApplicationId) ? SourceAccess.ALLOWED : SourceAccess.DENIED;
    }

}
