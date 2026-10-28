package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationDocumentWriteGuard;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.application.service.impl.ApplicationDocumentManagerImpl;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;
import java.util.List;

/** Native reads are mocks: this is a real guard regression, never a field existence claim. */
class TableDesignDocumentWriteGuardTest {
    private static final String APP = "app";
    private static final String RESOURCE = "resource";
    private static final String DOC = "0123456789abcdef0123456789abcdef";
    private static final String SHARED = "actual-shared-id";
    private static final String TABLE = "PROBE";

    private static class Fixture {
        final ApplicationDocumentDao documents = Mockito.mock(ApplicationDocumentDao.class);
        final ApplicationResourcesManager resources = Mockito.mock(ApplicationResourcesManager.class);
        final ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        final TableStructManager drafts = Mockito.mock(TableStructManager.class);
        final MetaDataManager metadata = Mockito.mock(MetaDataManager.class);
        final ProjectWriteTargetResolver scopes = Mockito.mock(ProjectWriteTargetResolver.class);
        final TableDesignDocumentWriteGuard guard = new TableDesignDocumentWriteGuard();
        final TableStruct draft = new TableStruct();
        Fixture() {
            ReflectionTestUtils.setField(guard, "documents", documents);
            ReflectionTestUtils.setField(guard, "resources", resources);
            ReflectionTestUtils.setField(guard, "applications", applications);
            ReflectionTestUtils.setField(guard, "drafts", drafts);
            ReflectionTestUtils.setField(guard, "metadata", metadata);
            ReflectionTestUtils.setField(guard, "scopes", scopes);
            ApplicationInfo app = new ApplicationInfo(); app.setApplicationId(APP); app.setTopUnit("tenant");
            Mockito.when(applications.getApplicationInfoById(APP)).thenReturn(app);
            ApplicationResources binding = new ApplicationResources();
            binding.setApplicationId(APP); binding.setResourceId(RESOURCE);
            Mockito.when(resources.listApplicationResources(APP, ApplicationResources.RES_TYPE_DATA_SERVICE, null))
                    .thenReturn(List.of(binding));
            DataService database = new DataService(); database.setServiceId(RESOURCE); database.setServiceType(DataService.TYPE_DATABASE);
            Mockito.when(metadata.getDatabaseInfo(RESOURCE)).thenReturn(database);
            draft.setTableId(SHARED); draft.setServiceId(RESOURCE); draft.setTableName(TABLE);
            draft.setMetadataJson(JSONObject.of("columns", JSONArray.of(
                    JSONObject.of("columnName", "ID", "fieldType", "string", "maxLength", 32, "primaryKey", true, "mandatory", true),
                    JSONObject.of("columnName", "NAME", "fieldType", "string", "maxLength", 100))));
            Mockito.when(drafts.getTableStruct(SHARED)).thenReturn(draft);
        }
        JSONObject content() {
            return JSONObject.of("type", "database-er-module-table-design", "format", "unified", "version", 2,
                    "resources", JSONArray.of(JSONObject.of("resourceId", RESOURCE)),
                    "tables", JSONArray.of(JSONObject.of("id", "separate-canvas-id", "resourceId", RESOURCE, "tableName", TABLE,
                            "sources", JSONObject.of("draft", JSONObject.of("id", SHARED, "draftFingerprint", draft.getDraftFingerprint(),
                                    "columns", JSONArray.of(
                                            JSONObject.of("name", "ID", "type", "string", "length", 32, "isPrimaryKey", true, "notNull", true),
                                            JSONObject.of("name", "NAME", "type", "string", "length", 100)))))),
                    "graph", JSONObject.of("tables", JSONArray.of(JSONObject.of("id", "separate-canvas-id", "position", JSONObject.of("x", 1, "y", 2)))),
                    "extension", JSONObject.of("untouched", true));
        }
        ApplicationDocument target(String content) {
            ApplicationDocument target = new ApplicationDocument(); target.setApplicationId(APP); target.setModuleId("module");
            target.setDocId(DOC); target.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN); target.setDocContent(content);
            return target;
        }
        JSONObject source(JSONObject content) { return content.getJSONArray("tables").getJSONObject(0).getJSONObject("sources").getJSONObject("draft"); }
    }

    @Test
    void importMayMoveAnOwnedDesignButStillProvesTheNewModuleResourcesAndDraftFingerprint() {
        Fixture f = new Fixture();
        JSONObject empty = f.content(); empty.put("tables", new JSONArray()); empty.put("graph", JSONObject.of("tables", new JSONArray()));
        ApplicationDocument previous = f.target(empty.toJSONString()); previous.setModuleId("previous-module");
        Mockito.when(f.documents.getDocumentById(DOC)).thenReturn(previous);
        ApplicationDocument target = f.target(null); target.setModuleId("new-module");
        JSONObject content = f.content();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(target, content.toJSONString(), "user"));
            Assertions.assertTrue(f.guard.previewImport(target, content.toJSONString(), "user", false).getBooleanValue("ok"));
            Mockito.verify(f.scopes).assertCreationScope(APP, APP, "new-module");
            f.source(content).put("draftFingerprint", "changed");
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.previewImport(target, content.toJSONString(), "user", false));
            f.source(content).put("draftFingerprint", f.draft.getDraftFingerprint());
            Mockito.doThrow(new IllegalArgumentException("real resource access denied")).when(f.resources).assertDataServicePower(RESOURCE, "user");
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.previewImport(target, content.toJSONString(), "user", false));
            previous.setApplicationId("foreign");
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.previewImport(target, content.toJSONString(), "user", false));
        }
    }

    @Test
    void existingEmptyV1IsAReadOnlyBaselineForCanonicalSaveToTheSameDocument() {
        Fixture f = new Fixture();
        String stored = JSONObject.of("type", "database-er-module-table-design", "version", 1,
                "resourceId", RESOURCE, "tables", new JSONArray(), "views", new JSONArray(),
                "relations", new JSONArray(), "graph", JSONObject.of("nodes", new JSONArray(), "edges", new JSONArray())).toJSONString();
        ApplicationDocument previous = f.target(stored);
        Mockito.when(f.documents.getDocumentById(DOC)).thenReturn(previous);
        String proposed = f.content().toJSONString();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertEquals(proposed, f.guard.beforeWrite(f.target(null), proposed, "user"));
            Assertions.assertEquals(stored, previous.getDocContent());
            Mockito.verify(f.drafts).getTableStruct(SHARED);
            Mockito.verifyNoMoreInteractions(f.drafts);
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), stored, "user"));
        }
    }

    @Test
    void existingV1SourcesRemainBaselinesWhileASecondResourceIsAddedWithFreshProof() {
        Fixture f = new Fixture();
        JSONObject proposed = f.content();
        proposed.getJSONArray("resources").getJSONObject(0).put("resourceName", RESOURCE);
        JSONObject stored = JSONObject.parseObject(proposed.toJSONString());
        stored.put("version", 1); stored.put("resourceId", RESOURCE); stored.put("resourceName", RESOURCE);
        stored.remove("resources"); stored.getJSONArray("tables").getJSONObject(0).remove("resourceId");
        String original = stored.toJSONString();
        Mockito.when(f.documents.getDocumentById(DOC)).thenReturn(f.target(original));
        String secondResource = "second-db"; String secondDraftId = "actual-second-draft";
        ApplicationResources binding = new ApplicationResources(); binding.setApplicationId(APP); binding.setResourceId(secondResource);
        Mockito.when(f.resources.listApplicationResources(APP, ApplicationResources.RES_TYPE_DATA_SERVICE, null))
                .thenReturn(List.of(binding));
        TableStruct secondDraft = new TableStruct(); secondDraft.setTableId(secondDraftId);
        secondDraft.setServiceId(secondResource); secondDraft.setTableName("SECOND_TABLE");
        secondDraft.setMetadataJson(JSONObject.parseObject(f.draft.getMetadataJson().toJSONString()));
        Mockito.when(f.drafts.getTableStruct(secondDraftId)).thenReturn(secondDraft);
        DataService database = new DataService(); database.setServiceId(secondResource); database.setServiceType(DataService.TYPE_DATABASE);
        Mockito.when(f.metadata.getDatabaseInfo(secondResource)).thenReturn(database);
        JSONObject second = JSONObject.parseObject(proposed.getJSONArray("tables").getJSONObject(0).toJSONString());
        second.put("id", "second-node"); second.put("resourceId", secondResource); second.put("tableName", "SECOND_TABLE");
        second.getJSONObject("sources").getJSONObject("draft").put("id", secondDraftId);
        second.getJSONObject("sources").getJSONObject("draft").put("draftFingerprint", secondDraft.getDraftFingerprint());
        proposed.getJSONArray("resources").add(JSONObject.of("resourceId", secondResource));
        proposed.getJSONArray("tables").add(second);
        proposed.getJSONObject("graph").getJSONArray("tables").add(JSONObject.of("id", "second-node", "position", JSONObject.of("x", 3, "y", 4)));
        String submitted = proposed.toJSONString();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertEquals(submitted, f.guard.beforeWrite(f.target(null), submitted, "user"));
            Assertions.assertEquals(original, f.documents.getDocumentById(DOC).getDocContent());
            Mockito.verify(f.drafts).getTableStruct(secondDraftId);
            Mockito.verify(f.drafts, Mockito.never()).getTableStruct(SHARED);
            Mockito.verifyNoMoreInteractions(f.drafts);
            f.source(proposed).put("draftFingerprint", "forged-change");
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), proposed.toJSONString(), "user"));
        }
    }

    @Test
    void unknownNonemptyV1ShapeCannotBeTreatedAsAnEmptyBaseline() {
        Fixture f = new Fixture();
        JSONObject stored = JSONObject.of("type", "database-er-module-table-design", "version", 1,
                "resourceId", RESOURCE, "tables", new JSONArray(),
                "graph", JSONObject.of("nodes", JSONArray.of(JSONObject.of("id", "unmapped")), "edges", new JSONArray()));
        Mockito.when(f.documents.getDocumentById(DOC)).thenReturn(f.target(stored.toJSONString()));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), f.content().toJSONString(), "user"));
            Mockito.verifyNoInteractions(f.drafts, f.metadata);
        }
    }

    @Test
    void metadataUsesPublicWireColumnsIncludingDatesAndRejectsForeignNativeOwnership() {
        Fixture f = new Fixture(); JSONObject content = f.content(); String metadataId = "native-metadata";
        MetaTable nativeTable = new MetaTable(); nativeTable.setTableId(metadataId);
        nativeTable.setServiceId(RESOURCE); nativeTable.setTableName(TABLE);
        MetaColumn id = new MetaColumn(metadataId, "ID"); id.setColumnType("VARCHAR"); id.setFieldType("string");
        id.setColumnLength(32); id.setScale(0); id.setPrimaryKey(true); id.setMandatory(true);
        id.setLastUpdateTime(new Date(0)); id.setReferenceType("1"); id.setReferenceData("userCode");
        nativeTable.addColumn(id);
        Mockito.when(f.metadata.getMetaTableWithReferences(metadataId)).thenReturn(nativeTable);
        JSONObject wire = JSONObject.parseObject(PageQueryResult.createResult(nativeTable.getColumns(), null).toResponseData().toJSONString());
        JSONObject raw = wire.getJSONObject("data").getJSONArray("objList").getJSONObject(0);
        JSONObject column = JSONObject.of("name", "ID", "type", "VARCHAR", "length", 32, "scale", 0,
                "fieldType", "string", "isPrimaryKey", true, "notNull", true, "raw", raw,
                "referenceType", "1", "referenceData", "userCode",
                "reference", JSONObject.of("type", "1", "kind", "user", "catalogCode", "userCode", "displayPropertyName", "idDesc"));
        if (raw.get("propertyName") instanceof String property && !property.isBlank()) column.put("propertyName", property.trim());
        content.getJSONArray("tables").getJSONObject(0).put("sources", JSONObject.of("metadata",
                JSONObject.of("id", metadataId, "columns", JSONArray.of(column))));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            String proposed = content.toJSONString();
            Assertions.assertEquals(proposed, f.guard.beforeWrite(f.target(null), proposed, "user"));
            Mockito.verifyNoInteractions(f.drafts);
            nativeTable.setServiceId("foreign-resource");
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), proposed, "user"));
        }
    }

    @Test
    void physicalPrecisionZeroRemainsPresentAndPhysicalIdMatchesTheActualNativeNameExactly() {
        Fixture f = new Fixture(); JSONObject content = f.content();
        JSONObject raw = JSONObject.of("columnName", "ID", "columnType", "DECIMAL", "maxLength", 0, "scale", 0);
        JSONObject nativeTable = JSONObject.of("tableName", "probe", "columns", JSONArray.of(raw));
        Mockito.when(f.metadata.getRealTableDetails(RESOURCE, "probe")).thenReturn(nativeTable);
        JSONObject source = JSONObject.of("id", RESOURCE + ":probe", "tableName", "probe", "columns", JSONArray.of(
                JSONObject.of("name", "ID", "type", "DECIMAL", "length", 0, "scale", 0, "raw", raw)));
        content.getJSONArray("tables").getJSONObject(0).put("sources", JSONObject.of("physical", source));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            String proposed = content.toJSONString();
            Assertions.assertEquals(proposed, f.guard.beforeWrite(f.target(null), proposed, "user"));
            source.put("id", RESOURCE + ":PROBE");
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), content.toJSONString(), "user"));
            Mockito.verifyNoInteractions(f.drafts);
        }
    }

    @Test
    void signedNumericScaleMustStillMatchTheNativeSourceWithoutRewritingIt() {
        for (int scale : new int[]{-127, -2}) {
            Fixture f = new Fixture();
            JSONObject content = f.content();
            JSONObject raw = JSONObject.of("columnName", "ID", "columnType", "NUMBER", "maxLength", 0, "scale", scale);
            JSONObject nativeTable = JSONObject.of("tableName", "probe", "columns", JSONArray.of(raw));
            Mockito.when(f.metadata.getRealTableDetails(RESOURCE, "probe")).thenReturn(nativeTable);
            JSONObject column = JSONObject.of("name", "ID", "type", "NUMBER", "length", 0, "scale", scale, "raw", raw);
            JSONObject source = JSONObject.of("id", RESOURCE + ":probe", "tableName", "probe", "columns", JSONArray.of(column));
            content.getJSONArray("tables").getJSONObject(0).put("sources", JSONObject.of("physical", source));
            String nativeBefore = nativeTable.toJSONString();
            try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                String proposed = content.toJSONString();
                Assertions.assertEquals(proposed, f.guard.beforeWrite(f.target(null), proposed, "user"));
                Assertions.assertEquals(nativeBefore, nativeTable.toJSONString());
                column.put("scale", scale - 1);
                Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), content.toJSONString(), "user"));
                column.put("scale", scale);
                column.put("length", -1);
                Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), content.toJSONString(), "user"));
                column.put("length", 0);
                column.put("scale", -9007199254740992d);
                Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), content.toJSONString(), "user"));
                Mockito.verifyNoInteractions(f.drafts);
            }
        }
    }

    @Test
    void actualSharedReadAndCompleteCanonicalColumnsPassWithoutMutatingAnyInputOrSharedTable() {
        Fixture f = new Fixture(); String content = f.content().toJSONString();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertEquals(content, f.guard.beforeWrite(f.target(content), content, "user"));
            Mockito.verify(f.drafts).getTableStruct(SHARED);
            Mockito.verify(f.scopes).assertCreationScope(APP, APP, "module");
            security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", APP, "user"));
            Mockito.verifyNoMoreInteractions(f.drafts);
            Mockito.verify(f.documents).getDocumentById(DOC);
            Mockito.verifyNoMoreInteractions(f.documents);
        }
    }

    @Test
    void identitySourcesKeepTheSeparateDraftAndMetadataWireProjections() {
        Fixture f = new Fixture(); JSONObject content = f.content();
        JSONObject draftId = JSONObject.of("columnName", "ID", "fieldType", "identity",
                "primaryKey", true, "mandatory", true, "columnComment", "identity key");
        f.draft.setMetadataJson(JSONObject.of("columns", JSONArray.of(draftId)));
        JSONObject draftColumn = JSONObject.of("name", "ID", "type", "identity", "isPrimaryKey", true,
                "notNull", true, "comment", "identity key", "raw", draftId);
        JSONObject draftSource = f.source(content);
        draftSource.put("draftFingerprint", f.draft.getDraftFingerprint());
        draftSource.put("columns", JSONArray.of(draftColumn));

        String metadataId = "native-identity-metadata";
        MetaTable nativeTable = new MetaTable(); nativeTable.setTableId(metadataId);
        nativeTable.setServiceId(RESOURCE); nativeTable.setTableName(TABLE);
        MetaColumn id = new MetaColumn(metadataId, "ID"); id.setColumnType("BIGINT"); id.setFieldType("identity");
        id.setPrimaryKey(true); id.setMandatory(true); nativeTable.addColumn(id);
        Mockito.when(f.metadata.getMetaTableWithReferences(metadataId)).thenReturn(nativeTable);
        JSONObject wire = JSONObject.parseObject(PageQueryResult.createResult(nativeTable.getColumns(), null).toResponseData().toJSONString());
        JSONObject metadataRaw = wire.getJSONObject("data").getJSONArray("objList").getJSONObject(0);
        Assertions.assertFalse(draftId.containsKey("autoIncrement"));
        Assertions.assertFalse(draftId.containsKey("propertyName"));
        Assertions.assertEquals(Boolean.TRUE, metadataRaw.get("autoIncrement"));
        JSONObject metadataColumn = JSONObject.of("name", "ID", "type", "BIGINT", "fieldType", "identity",
                "length", 0, "scale", 0, "propertyName", metadataRaw.get("propertyName"),
                "isPrimaryKey", true, "notNull", true, "autoIncrement", true, "raw", metadataRaw);
        content.getJSONArray("tables").getJSONObject(0).getJSONObject("sources").put("metadata",
                JSONObject.of("id", metadataId, "columns", JSONArray.of(metadataColumn)));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            String proposed = content.toJSONString();
            Assertions.assertEquals(proposed, f.guard.beforeWrite(f.target(null), proposed, "user"));
            for (String mutation : List.of("draftAutoIncrement", "draftPropertyName", "metadataLogicalType", "fingerprintKey")) {
                JSONObject changed = JSONObject.parseObject(proposed);
                JSONObject sources = changed.getJSONArray("tables").getJSONObject(0).getJSONObject("sources");
                JSONObject changedDraft = sources.getJSONObject("draft");
                switch (mutation) {
                    case "draftAutoIncrement" -> changedDraft.getJSONArray("columns").getJSONObject(0).put("autoIncrement", true);
                    case "draftPropertyName" -> changedDraft.getJSONArray("columns").getJSONObject(0).put("propertyName", "id");
                    case "metadataLogicalType" -> sources.getJSONObject("metadata").getJSONArray("columns").getJSONObject(0).put("type", "identity");
                    case "fingerprintKey" -> changedDraft.put("fingerprint", changedDraft.remove("draftFingerprint"));
                }
                Assertions.assertThrows(RuntimeException.class,
                        () -> f.guard.beforeWrite(f.target(null), changed.toJSONString(), "user"), mutation);
            }
        }
    }

    @Test
    void existingUpdatePreviewChecksCurrentStoredModuleOwnershipBeforeSourceProof() {
        for (String moduleId : List.of("missing-module", "foreign-module", APP)) {
            Fixture f = new Fixture(); String content = f.content().toJSONString();
            ApplicationDocument previous = f.target(content); previous.setModuleId(moduleId);
            Mockito.when(f.documents.getDocumentById(DOC)).thenReturn(previous);
            Mockito.doThrow(new IllegalStateException("module scope rejected")).when(f.scopes)
                    .assertCreationScope(APP, APP, moduleId);
            try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                Assertions.assertThrows(IllegalStateException.class,
                        () -> f.guard.preview(previous, content, "user", false), moduleId);
                Mockito.verifyNoInteractions(f.drafts, f.metadata, f.resources);
                Assertions.assertEquals(content, previous.getDocContent());
                Assertions.assertEquals(moduleId, previous.getModuleId());
            }
        }
    }

    @Test
    void existingApplicationScopedUpdatePreviewKeepsTheUnboundNativeDocument() {
        Fixture f = new Fixture(); String content = f.content().toJSONString();
        ApplicationDocument previous = f.target(content); previous.setModuleId(null);
        Mockito.when(f.documents.getDocumentById(DOC)).thenReturn(previous);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject result = f.guard.preview(previous, content, "user", false);
            Assertions.assertTrue(result.getBooleanValue("ok"));
            Assertions.assertFalse(result.getBooleanValue("persisted"));
            Mockito.verify(f.scopes).assertCreationScope(APP, APP, null);
            Assertions.assertEquals(content, previous.getDocContent());
            Assertions.assertEquals(DOC, previous.getDocId());
            Assertions.assertNull(previous.getModuleId());
        }
    }

    @Test
    void createWithoutDocumentIdIsValidButExplicitOccupiedIdAndMissingUpdateAreRejected() {
        Fixture f = new Fixture(); JSONObject content = f.content(); ApplicationDocument target = f.target(null);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            target.setDocId(null);
            JSONObject receipt = f.guard.preview(target, content.toJSONString(), "user", true);
            Assertions.assertTrue(receipt.getBooleanValue("ok")); Assertions.assertNull(receipt.get("docId"));
            Assertions.assertFalse(receipt.getBooleanValue("persisted"));
            target.setDocId(DOC);
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.preview(target, content.toJSONString(), "user", false));
            Mockito.when(f.documents.getDocumentById(DOC)).thenReturn(f.target(content.toJSONString()));
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.preview(target, content.toJSONString(), "user", true));
        }
    }

    @Test
    void arbitraryValidLookingIdCannotProveExistenceAndForeignNativeResourceCannotBeAttached() {
        Fixture f = new Fixture(); JSONObject content = f.content();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            f.source(content).put("id", "b03a20261013f02a5e1c000000000001");
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), content.toJSONString(), "user"));
            Mockito.verify(f.drafts).getTableStruct("b03a20261013f02a5e1c000000000001");
            f.source(content).put("id", SHARED); f.draft.setServiceId("foreign-resource");
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), content.toJSONString(), "user"));
        }
    }

    @Test
    void missingOrStaleFingerprintAndIncompleteOrWrongCanonicalColumnsAreRejected() {
        for (String mutation : List.of("missing", "stale", "empty", "type", "length", "mandatory", "foreignKey", "raw", "behavior", "reference")) {
            Fixture f = new Fixture(); JSONObject content = f.content(); JSONObject source = f.source(content);
            JSONObject column = source.getJSONArray("columns").getJSONObject(0);
            switch (mutation) {
                case "missing" -> source.remove("draftFingerprint");
                case "stale" -> source.put("draftFingerprint", "stale");
                case "empty" -> source.put("columns", new JSONArray());
                case "type" -> column.put("type", "number");
                case "length" -> column.put("length", 31);
                case "mandatory" -> column.put("notNull", false);
                case "foreignKey" -> column.put("isForeignKey", true);
                case "raw" -> column.put("raw", JSONObject.of("columnName", "ID"));
                case "behavior" -> column.put("autoCreateRule", "U");
                case "reference" -> column.put("reference", JSONObject.of("type", "1", "kind", "user", "catalogCode", "userCode"));
            }
            try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), content.toJSONString(), "user"), mutation);
            }
        }
    }

    @Test
    void observedMisplacedFieldsAndGraphSubstituteAreRejectedByTheFinalNativeGuard() {
        for (boolean graph : List.of(false, true)) {
            Fixture f = new Fixture(); JSONObject content = f.content();
            if (graph) content.getJSONObject("graph").getJSONArray("tables").getJSONObject(0).put("data", JSONObject.of("columns", new JSONArray()));
            else content.getJSONArray("tables").getJSONObject(0).put("columns", JSONArray.of(JSONObject.of("columnName", "ID", "fieldType", "string")));
            try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), content.toJSONString(), "user"));
                Mockito.verifyNoInteractions(f.drafts);
            }
        }
    }

    @Test
    void exactHistoricalSourceMayBePreservedButCannotAuthorizeANewSourceOrResource() {
        Fixture f = new Fixture(); JSONObject original = f.content();
        f.source(original).remove("columns"); f.source(original).remove("draftFingerprint");
        String old = original.toJSONString(); Mockito.when(f.documents.getDocumentById(DOC)).thenReturn(f.target(old));
        Mockito.when(f.resources.listApplicationResources(APP, ApplicationResources.RES_TYPE_DATA_SERVICE, null)).thenReturn(List.of());
        original.getJSONObject("graph").put("viewport", JSONObject.of("x", 2, "y", 3));
        String proposed = original.toJSONString();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertEquals(proposed, f.guard.beforeWrite(f.target(proposed), proposed, "user"));
            Mockito.verifyNoInteractions(f.drafts, f.metadata);
            f.source(original).put("id", "different-id");
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(original.toJSONString()), original.toJSONString(), "user"));
        }
    }

    @Test
    void independentlyReadOriginalPreventsMutatedControllerObjectFromBlessingAFakeSource() {
        Fixture f = new Fixture(); String old = f.content().toJSONString();
        Mockito.when(f.documents.getDocumentById(DOC)).thenReturn(f.target(old));
        JSONObject proposed = f.content(); f.source(proposed).put("id", "invented-id"); String changed = proposed.toJSONString();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(changed), changed, "user"));
            Mockito.verify(f.drafts).getTableStruct("invented-id");
        }
    }

    @Test
    void ordinaryWorkspaceSaveUsesTheRegisteredGuardBeforeAnyDocumentWrite() {
        Fixture f = new Fixture();
        ApplicationDocumentManagerImpl manager = new ApplicationDocumentManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationDocumentDao", f.documents);
        ReflectionTestUtils.setField(manager, "projectWriteTargetResolver", f.scopes);
        StaticListableBeanFactory factory = new StaticListableBeanFactory(); factory.addBean("tableDesign", f.guard);
        ReflectionTestUtils.setField(manager, "writeGuards", factory.getBeanProvider(ApplicationDocumentWriteGuard.class));
        JSONObject content = f.content(); f.source(content).put("id", "invented-id");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(RuntimeException.class, () -> manager.saveWorkspaceDocument(f.target(content.toJSONString()), "user"));
            Mockito.verify(f.documents, Mockito.never()).saveDocument(Mockito.any());
            Mockito.verify(f.documents, Mockito.never()).updateDocumentContent(Mockito.any());
            Mockito.verify(f.drafts).getTableStruct("invented-id");
            Mockito.verify(f.documents, Mockito.never()).getDocumentById("f57f68e259323e623ad0b5e256174a1f");
        }
    }

    @Test
    void nativeNullSerializationDoesNotDiscardUnknownOrNestedRawFields() {
        Fixture f = new Fixture(); JSONObject content = f.content();
        JSONObject raw = f.draft.getMetadataJson().getJSONArray("columns").getJSONObject(0);
        raw.put("columnComment", null);
        f.source(content).put("draftFingerprint", f.draft.getDraftFingerprint());
        JSONObject captured = JSONObject.parseObject(raw.toJSONString());
        captured.remove("columnComment");
        f.source(content).getJSONArray("columns").getJSONObject(0).put("raw", captured);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            f.guard.beforeWrite(f.target(null), content.toJSONString(), "user");
            captured.put("unknown", true);
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), content.toJSONString(), "user"));
        }
    }

    @Test
    void currentErCanonicalCodeProjectionDoesNotRenameNativeSourceIdentity() {
        Fixture f = new Fixture(); JSONObject content = f.content();
        f.draft.setTableName("probe");
        f.draft.getMetadataJson().getJSONArray("columns").getJSONObject(0).put("columnName", "id");
        f.source(content).put("tableName", "PROBE"); f.source(content).put("draftFingerprint", f.draft.getDraftFingerprint());
        String proposed = content.toJSONString();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertEquals(proposed, f.guard.beforeWrite(f.target(null), proposed, "user"));
            Assertions.assertEquals("probe", f.draft.getTableName());
            Mockito.verify(f.drafts).getTableStruct(SHARED);
            Mockito.verifyNoMoreInteractions(f.drafts);
        }
    }

    @Test
    void developerAndResourceAuthorizationFailBeforeAProofRead() {
        Fixture f = new Fixture(); String content = f.content().toJSONString();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", APP, "user"))
                    .thenThrow(new IllegalStateException("denied"));
            Assertions.assertThrows(RuntimeException.class, () -> f.guard.beforeWrite(f.target(null), content, "user"));
            Mockito.verifyNoInteractions(f.documents, f.drafts, f.resources);
        }
        Fixture denied = new Fixture();
        Mockito.doThrow(new IllegalStateException("denied")).when(denied.resources).assertDataServicePower(RESOURCE, "user");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(RuntimeException.class, () -> denied.guard.beforeWrite(denied.target(null), denied.content().toJSONString(), "user"));
            Mockito.verifyNoInteractions(denied.drafts, denied.metadata);
        }
    }
}
