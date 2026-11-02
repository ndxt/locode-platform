package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;
import java.util.Set;

class ProjectImportAssignmentReferencesTest {
    private final DataCatalogDao catalogs = Mockito.mock(DataCatalogDao.class);
    private final DataDictionaryDao dictionaries = Mockito.mock(DataDictionaryDao.class);
    private final ProjectImportAssignmentReferences references = new ProjectImportAssignmentReferences(catalogs, dictionaries);

    @Test
    void existingStationAndRankCodesAreCheckedOncePerCatalogAndNotTreatedAsSystemRoles() {
        target("-ST", "REVIEWER"); target("-RT", "MANAGER");
        ProjectImportDefinition flow = flow(node("one", "GW", "REVIEWER"), node("two", "GW", "REVIEWER"), node("three", "XZ", "MANAGER"));
        Assertions.assertTrue(references.inspect(app(), List.of(flow), new ProjectImportBindingIndex(List.of()), Set.of(flow.sourceKey())).isEmpty());
        Mockito.verify(dictionaries, Mockito.times(1)).listDataDictionary("tenant-ST");
        Mockito.verify(dictionaries, Mockito.times(1)).listDataDictionary("tenant-RT");
    }

    @Test
    void missingAssignmentNamesOnlyTheActualCategoryCodeAndNodeWithoutBlockingImport() {
        ProjectImportDefinition flow = flow(node("one", "GW", "REVIEWER"), node("two", "XZ", "MANAGER"));
        var result = references.inspect(app(), List.of(flow), new ProjectImportBindingIndex(List.of()), Set.of(flow.sourceKey()));
        Assertions.assertEquals(2, result.size());
        Assertions.assertEquals("import.reference.assignment_station_missing", result.get(0).code());
        Assertions.assertEquals("import.reference.assignment_rank_missing", result.get(1).code());
        Assertions.assertTrue(result.stream().allMatch(item -> "WARN".equals(item.severity())));
        Assertions.assertEquals("one", result.get(0).referenceContext().getString("nodeId"));
        Assertions.assertEquals("Node one", result.get(0).referenceContext().getString("nodeName"));
        Assertions.assertEquals("REVIEWER", result.get(0).referenceContext().getString("roleCode"));
        Assertions.assertEquals("tenant-ST", result.get(0).referenceContext().getString("catalogCode"));
        Assertions.assertEquals("$.nodeList[0].roleCode", result.get(0).referencePath());
    }

    @Test
    void onlySelectedVerifiedWritableBuiltinEntriesAugmentTheActualTargetDictionary() {
        target("-ST", "TARGET_ONLY");
        ProjectImportDefinition flow = flow(node("one", "GW", "REVIEWER"), node("two", "GW", "TARGET_ONLY"));
        ProjectImportDefinition source = catalog("source-ST", "source", "REVIEWER");
        Binding binding = binding(source, "tenant-ST", "RESOURCE", "W");
        var index = new ProjectImportBindingIndex(List.of(binding));
        var selected = List.of(flow, source);
        Assertions.assertTrue(references.inspect(app(), selected, index, Set.of(flow.sourceKey(), source.sourceKey())).isEmpty());
        Assertions.assertEquals(1, references.inspect(app(), selected, index, Set.of(flow.sourceKey())).size());
        Assertions.assertEquals(1, references.inspect(app(), List.of(flow), index, Set.of(flow.sourceKey(), source.sourceKey())).size());
        Assertions.assertEquals(1, references.inspect(app(), selected, new ProjectImportBindingIndex(List.of(binding(source, "tenant-ST", "RESOURCE", "R"))),
                Set.of(flow.sourceKey(), source.sourceKey())).size());
    }

    @Test
    void newBuiltinGetsNativeDefaultsAndSourceEntriesButNoDefaultsBeforeAProvenCreation() {
        ProjectImportDefinition flow = flow(node("one", "GW", "PT"), node("two", "GW", "REVIEWER"));
        ProjectImportDefinition source = catalog("source-ST", "source", "REVIEWER");
        var index = new ProjectImportBindingIndex(List.of(binding(source, "tenant-ST", "NEW", "W")));
        Assertions.assertTrue(references.inspect(app(), List.of(flow, source), index, Set.of(flow.sourceKey(), source.sourceKey())).isEmpty());
        Assertions.assertEquals(2, references.inspect(app(), List.of(flow, source), index, Set.of(flow.sourceKey())).size());
    }

    @Test
    void wrongTenantOrOrdinarySourceDictionaryCannotSatisfyStationCodes() {
        target("-ST", "REVIEWER");
        DataCatalog wrongTenant = catalogs.getObjectById("tenant-ST"); wrongTenant.setTopUnit("other-tenant");
        ProjectImportDefinition flow = flow(node("one", "GW", "REVIEWER"));
        Assertions.assertEquals(1, references.inspect(app(), List.of(flow), new ProjectImportBindingIndex(List.of()), Set.of(flow.sourceKey())).size());
        ProjectImportDefinition ordinary = catalog("normal", "source", "REVIEWER");
        Assertions.assertEquals(1, references.inspect(app(), List.of(flow, ordinary),
                new ProjectImportBindingIndex(List.of(binding(ordinary, "tenant-ST", "NEW", "W"))), Set.of(flow.sourceKey(), ordinary.sourceKey())).size());
    }

    private void target(String suffix, String code) {
        DataCatalog catalog = new DataCatalog(); catalog.setCatalogCode("tenant" + suffix); catalog.setTopUnit("tenant");
        catalog.setCatalogStyle("F"); catalog.setCatalogType("L");
        Mockito.when(catalogs.getObjectById("tenant" + suffix)).thenReturn(catalog);
        DataDictionary entry = new DataDictionary(); entry.setCatalogCode(catalog.getCatalogCode()); entry.setDataCode(code);
        Mockito.when(dictionaries.listDataDictionary(catalog.getCatalogCode())).thenReturn(List.of(entry));
    }
    private static ProjectImportDefinition flow(JSONObject... nodes) {
        return ProjectImportDefinition.of("flow", JSONObject.of("flowCode", "flow"), "DRAFT", "0", "PROJECT", null,
                JSONObject.of("flowCode", "flow", "flowVersion", 0, "nodeList", new JSONArray(List.of(nodes))));
    }
    private static JSONObject node(String id, String type, String code) {
        return JSONObject.of("nodeId", id, "nodeName", "Node " + id, "roleType", type, "roleCode", code);
    }
    private static ProjectImportDefinition catalog(String code, String tenant, String entry) {
        return ProjectImportDefinition.of("catalog", JSONObject.of("catalogCode", code), "CURRENT", null, "TENANT", null,
                JSONObject.of("catalogCode", code, "topUnit", tenant, "catalogStyle", "F", "catalogType", "L",
                        "dataDictionaries", JSONArray.of(JSONObject.of("dataCode", entry))));
    }
    private static Binding binding(ProjectImportDefinition source, String target, String mode, String access) {
        return new Binding(source.sourceKey(), TypedKey.of("catalog", JSONObject.of("catalogCode", target)), mode, access,
                "NEW".equals(mode) ? null : "a".repeat(64));
    }
    private static ApplicationInfo app() {
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("target"); app.setTopUnit("tenant"); return app;
    }
}
