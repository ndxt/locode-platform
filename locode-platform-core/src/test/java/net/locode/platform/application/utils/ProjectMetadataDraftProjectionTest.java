package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.resource.service.TableDesignDocumentWriteGuard;
import net.locode.platform.resource.service.TableStructManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class ProjectMetadataDraftProjectionTest {
    @Test
    void derivedRichColumnsPassTheExistingDocumentGuardAgainstTheActualDraft() {
        JSONObject body = JSONObject.of("tableId", "source-metadata", "serviceId", "source-database", "tableName", "records", "tableType", "T",
                "columns", JSONArray.of(JSONObject.of("tableId", "source-metadata", "columnName", "record_id", "columnType", "INTEGER", "fieldType", "Integer",
                        "columnLength", 10, "scale", 0, "primaryKey", true, "mandatory", true, "fieldLabelName", " Record ",
                        "columnComment", "Comment", "propertyName", "recordId", "defaultValue", " 42 ",
                        "referenceType", "1", "referenceData", "status-values", "checkRuleId", "validation-rule", "autoCreateRule", "sequence")));
        JSONObject original = JSONObject.parseObject(body.toJSONString());
        TableStruct draft = ProjectMetadataDraftProjection.draft(body, "target-database", "actual-draft", null);
        Assertions.assertEquals(original, body); Assertions.assertEquals("N", draft.getPublishStatus());
        Assertions.assertEquals("RECORDS", draft.getTableName());
        Assertions.assertEquals("actual-draft", draft.getSourceId());
        JSONObject columns = draft.getMetadataJson().getJSONArray("columns").getJSONObject(0);
        Assertions.assertEquals("validation-rule", columns.getString("checkRuleId")); Assertions.assertFalse(columns.containsKey("tableId"));
        JSONObject content = JSONObject.of("type", "database-er-module-table-design", "format", "unified", "version", 2,
                "resources", JSONArray.of(JSONObject.of("resourceId", "target-database")), "tables", JSONArray.of(ProjectMetadataDraftProjection.designTable(draft)),
                "graph", JSONObject.of("tables", new JSONArray()));
        TableDesignDocumentWriteGuard guard = new TableDesignDocumentWriteGuard();
        ApplicationDocumentDao documents = Mockito.mock(ApplicationDocumentDao.class); ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        ApplicationResourcesManager resources = Mockito.mock(ApplicationResourcesManager.class); MetaDataManager metadata = Mockito.mock(MetaDataManager.class);
        TableStructManager drafts = Mockito.mock(TableStructManager.class);
        ReflectionTestUtils.setField(guard, "documents", documents); ReflectionTestUtils.setField(guard, "applications", applications);
        ReflectionTestUtils.setField(guard, "resources", resources); ReflectionTestUtils.setField(guard, "metadata", metadata);
        ReflectionTestUtils.setField(guard, "drafts", drafts); ReflectionTestUtils.setField(guard, "scopes", Mockito.mock(ProjectWriteTargetResolver.class));
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant"); Mockito.when(applications.getApplicationInfoById("app")).thenReturn(app);
        ApplicationResources binding = new ApplicationResources(); binding.setApplicationId("app"); binding.setResourceId("target-database");
        Mockito.when(resources.listApplicationResources("app", ApplicationResources.RES_TYPE_DATA_SERVICE, null)).thenReturn(List.of(binding));
        DataService service = new DataService(); service.setServiceId("target-database"); service.setServiceType("D"); Mockito.when(metadata.getDatabaseInfo("target-database")).thenReturn(service);
        Mockito.when(drafts.getTableStruct("actual-draft")).thenReturn(draft);
        ApplicationDocument target = new ApplicationDocument(); target.setApplicationId("app"); target.setDocId("design-doc"); target.setDocType("tableDesign");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertDoesNotThrow(() -> guard.validate(target, content.toJSONString(), "developer"));
            content.getJSONArray("tables").getJSONObject(0).getJSONObject("sources").getJSONObject("draft").put("id", "source-metadata");
            Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> guard.validate(target, content.toJSONString(), "developer"));
        }
        Mockito.verify(drafts).getTableStruct("actual-draft"); Mockito.verify(drafts).getTableStruct("source-metadata");
        Mockito.verifyNoMoreInteractions(drafts);
    }
}
