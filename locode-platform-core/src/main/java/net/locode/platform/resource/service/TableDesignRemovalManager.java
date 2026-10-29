package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.MetaRelationDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.utils.TableStructureState;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/** Explicit removal of shared definitions whose physical table is confirmed absent; never executes DDL. */
@Service
@Transactional
public class TableDesignRemovalManager {
    @Autowired private ApplicationDocumentDao documents;
    @Autowired private ApplicationManager applications;
    @Autowired private ApplicationResourcesManager resources;
    @Autowired private TableStructDao drafts;
    @Autowired private MetaTableDao tables;
    @Autowired private MetaRelationDao relations;
    @Autowired private MetaDataManager metadata;
    @Autowired private TableBatchManager batch;

    private record Snapshot(JSONObject receipt, TableStruct draft, MetaTable metadata) { }

    @Transactional(readOnly = true)
    public JSONObject preview(JSONObject form, String userCode) {
        return inspect(form, userCode).receipt();
    }

    /** Called inside the existing project/resource write gate; all platform deletes share its transaction. */
    public JSONObject remove(JSONObject form, String userCode) {
        Snapshot snapshot = inspect(form, userCode);
        JSONObject receipt = snapshot.receipt();
        if (!receipt.getBooleanValue("canDelete")) throw rejected(receipt.getString("code"),
                "TABLE_DESIGN_CROSS_RESOURCE_RELATION".equals(receipt.getString("code")) ? "cross_resource_relation" : "referenced", receipt);
        if (StringUtils.isBlank(form.getString("expectedFingerprint"))
                || !Objects.equals(form.getString("expectedFingerprint"), receipt.getString("fingerprint"))) throw changed();
        MetaTable table = snapshot.metadata();
        if (table != null) {
            DatabaseOptUtils.doExecuteSql(tables,
                    "delete from F_META_RELATION where PARENT_TABLE_ID=? or CHILD_TABLE_ID=?",
                    new Object[]{table.getTableId(), table.getTableId()});
            DatabaseOptUtils.doExecuteSql(tables, "delete from F_META_COLUMN where TABLE_ID=?", new Object[]{table.getTableId()});
            tables.deleteObjectById(table.getTableId());
        }
        if (snapshot.draft() != null) drafts.deleteObjectById(snapshot.draft().getTableId());
        // Publish logs are historical audit records, not live table definitions.
        receipt.put("deleted", true);
        return receipt;
    }

    private Snapshot inspect(JSONObject form, String userCode) {
        if (form == null || StringUtils.isAnyBlank(form.getString("applicationId"), form.getString("resourceId"),
                form.getString("tableName"))) throw changed();
        String applicationId = form.getString("applicationId"), resourceId = form.getString("resourceId");
        String tableName = form.getString("tableName").trim(), documentId = StringUtils.trimToNull(form.getString("documentId"));
        var application = applications.getApplicationInfoById(applicationId);
        if (application == null) throw changed();
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), applicationId, userCode);
        resources.assertDataServicePower(resourceId, userCode);
        DataService database = metadata.getDatabaseInfo(resourceId);
        if (database == null || !Objects.equals(database.getTopUnit(), application.getTopUnit())
                || !DataService.TYPE_DATABASE.equals(database.getServiceType())
                || resources.listApplicationResources(applicationId, ApplicationResources.RES_TYPE_DATA_SERVICE, null).stream()
                .noneMatch(binding -> Objects.equals(applicationId, binding.getApplicationId()) && Objects.equals(resourceId, binding.getResourceId())))
            throw changed();
        ApplicationDocument current = null;
        if (documentId != null) {
            current = documents.getDocumentById(documentId);
            if (current == null || Boolean.TRUE.equals(current.isDeleted()) || !Objects.equals(applicationId, current.getApplicationId())
                    || !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(current.getDocType())) throw changed();
        }
        TableStruct draft = drafts.getTableByName(resourceId, tableName);
        if (draft != null) draft = drafts.getObjectById(draft.getTableId());
        MetaTable table = tables.getMetaTableByName(resourceId, tableName);
        if (table != null) table = tables.getMetaTableWithColumnsById(table.getTableId());
        if (draft == null && table == null
                || !Objects.equals(StringUtils.trimToNull(form.getString("draftTableId")), draft == null ? null : draft.getTableId())
                || !Objects.equals(StringUtils.trimToNull(form.getString("metadataTableId")), table == null ? null : table.getTableId())
                || draft != null && (!Objects.equals(resourceId, draft.getServiceId()) || !sameName(tableName, draft.getTableName()))
                || table != null && (!Objects.equals(resourceId, table.getServiceId()) || !sameName(tableName, table.getTableName()))) throw changed();
        // Never let request casing turn an existing native table into an apparent absence.
        tableName = table != null ? table.getTableName() : draft.getTableName();
        // Reuse strict absence evidence: an empty JDBC list alone is not permission to delete.
        MetaTable identity = new MetaTable(); identity.setServiceId(resourceId); identity.setTableName(tableName);
        batch.confirmMissing(resourceId, List.of(identity));
        List<MetaRelation> related = table == null ? List.of() : relations.listObjectsBySql(
                "select * from F_META_RELATION where PARENT_TABLE_ID=? or CHILD_TABLE_ID=? order by RELATION_ID",
                new Object[]{table.getTableId(), table.getTableId()});
        Set<String> relationIds = related.stream().map(MetaRelation::getRelationId).collect(Collectors.toSet());
        JSONArray blockedRelations = new JSONArray();
        Map<String, MetaTable> endpoints = new HashMap<>();
        for (MetaRelation relation : related) {
            for (String endpoint : new String[]{relation.getParentTableId(), relation.getChildTableId()}) {
                if (Objects.equals(endpoint, table.getTableId())) continue;
                MetaTable other = endpoint == null ? null : endpoints.computeIfAbsent(endpoint, tables::getObjectById);
                if (other == null || !Objects.equals(resourceId, other.getServiceId())) {
                    blockedRelations.add(JSONObject.of("relationId", relation.getRelationId(), "otherTableId", endpoint));
                    break;
                }
            }
        }
        JSONArray references = new JSONArray();
        for (ApplicationDocument candidate : documents.listActiveTableDesignsByTenant(application.getTopUnit())) {
            if (Objects.equals(documentId, candidate.getDocId()) || Boolean.TRUE.equals(candidate.isDeleted())) continue;
            if (references(candidate.getDocContent(), resourceId, tableName, draft, table, relationIds)) {
                references.add(referenceInfo(candidate, application.getTopUnit(), userCode));
            }
        }
        JSONObject receipt = JSONObject.of("applicationId", applicationId, "resourceId", resourceId, "tableName", tableName,
                "documentId", documentId, "draftTableId", draft == null ? null : draft.getTableId(),
                "metadataTableId", table == null ? null : table.getTableId(), "state", table == null ? "draft_new" : "db_missing",
                "canDelete", references.isEmpty() && blockedRelations.isEmpty(), "referencedDocuments", references);
        receipt.put("fingerprint", TableStructureState.hash(JSONObject.of("identity", receipt, "draft", draft, "metadata", table,
                "metadataColumns", table == null ? null : table.getColumns().stream().sorted(Comparator.comparing(MetaColumn::getColumnName)).toList(),
                "relations", related, "currentDocument", current == null ? null : current.getDocContent())));
        if (!references.isEmpty()) {
            receipt.put("code", "TABLE_DESIGN_REFERENCED");
            receipt.put("message", I18nSupport.getMessage("error.table_design.removal.referenced"));
        }
        if (!blockedRelations.isEmpty()) {
            receipt.put("code", "TABLE_DESIGN_CROSS_RESOURCE_RELATION");
            receipt.put("message", I18nSupport.getMessage("error.table_design.removal.cross_resource_relation"));
            receipt.put("blockedRelations", blockedRelations);
        }
        return new Snapshot(receipt, draft, table);
    }

    private static JSONObject referenceInfo(ApplicationDocument document, String topUnit, String userCode) {
        try {
            SecurityMetadata.assertAdminOrDeveloper(topUnit, document.getApplicationId(), userCode);
            return JSONObject.of("documentId", document.getDocId(), "applicationId", document.getApplicationId(), "docName", document.getDocName());
        } catch (ObjectException denied) {
            // Shared database access does not grant access to another application's file names.
            return JSONObject.of("documentId", "", "applicationId", "",
                    "docName", I18nSupport.getMessage("error.table_design.removal.restricted_reference"));
        }
    }

    private static boolean references(String content, String resourceId, String tableName, TableStruct draft,
                                      MetaTable metadata, Set<String> relationIds) {
        JSONObject document;
        try { document = JSON.parseObject(content); }
        catch (RuntimeException error) { throw rejected("TABLE_DESIGN_REFERENCES_UNREADABLE", "references_unreadable", null); }
        if (document == null || !(document.get("tables") instanceof JSONArray members))
            throw rejected("TABLE_DESIGN_REFERENCES_UNREADABLE", "references_unreadable", null);
        for (Object item : members) {
            if (!(item instanceof JSONObject member)) throw rejected("TABLE_DESIGN_REFERENCES_UNREADABLE", "references_unreadable", null);
            String memberResource = member.getString("resourceId");
            if (memberResource == null) memberResource = document.getString("resourceId");
            if (Objects.equals(resourceId, memberResource) && sameName(tableName, member.getString("tableName"))) return true;
            JSONObject sources = member.getJSONObject("sources");
            if (sources != null && (sourceMatches(sources, "draft", draft == null ? null : draft.getTableId())
                    || sourceMatches(sources, "metadata", metadata == null ? null : metadata.getTableId()))) return true;
        }
        JSONObject graph = document.getJSONObject("graph");
        return relationReference(document.getJSONArray("relations"), relationIds)
                || graph != null && relationReference(graph.getJSONArray("relations"), relationIds);
    }

    private static boolean sourceMatches(JSONObject sources, String layer, String id) {
        JSONObject source = sources.getJSONObject(layer);
        return id != null && source != null && Objects.equals(id, source.getString("id"));
    }

    private static boolean relationReference(JSONArray references, Set<String> ids) {
        if (references == null || ids.isEmpty()) return false;
        for (Object item : references) if (item instanceof JSONObject relation) {
            JSONObject data = relation.getJSONObject("data");
            if (ids.contains(relation.getString("metadataRelationId"))
                    || data != null && ids.contains(data.getString("metadataRelationId"))) return true;
        }
        return false;
    }

    private static boolean sameName(String left, String right) {
        return !TableStructureState.key(left).isEmpty() && TableStructureState.key(left).equals(TableStructureState.key(right));
    }

    private static ObjectException changed() {
        return rejected("TABLE_DESIGN_REMOVAL_CHANGED", "changed", null);
    }

    private static ObjectException rejected(String code, String reason, JSONObject details) {
        String message = I18nSupport.getMessage("error.table_design.removal." + reason);
        JSONObject data = details == null ? new JSONObject() : new JSONObject(details);
        data.putAll(Map.of("status", "rejected", "code", code, "message", message, "retryable", false));
        return new ObjectException(data, ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
