package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.impl.DictionaryManagerImpl;
import net.locode.platform.system.utils.TenantBuiltinCatalogs;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/** Actual planner, binding proof, conversion, transactional importer and dictionary DAO writes. */
class ProjectImportCatalogApplyH2Test {
    @Test
    void ordinaryCatalogCreatesAndRepeatedImportReusesItsIdentityAndReplacesEntries() {
        Fixture f = new Fixture(false);
        try (var security = Mockito.mockStatic(SecurityMetadata.class); var cache = Mockito.mockStatic(CodeRepositoryCache.class)) {
            JSONObject source = catalog("business", "D", "T", entry("parent", "Source parent", null), entry("child", "Source child", "parent"));
            FrozenPlan first = f.plan(source);
            Assertions.assertEquals("NEW", first.bindings().get(key("business")).mode());
            Assertions.assertEquals(Decision.CREATE, first.actions().stream().filter(row -> row.sourceKey().equals(key("business"))).findFirst().orElseThrow().decision());
            f.apply(first);
            Assertions.assertEquals("tenant", f.catalogs.getObjectById("business").getTopUnit());
            Assertions.assertEquals("business", f.catalogs.getObjectById("business").getSourceId());
            f.entries.saveNewObject(row("business", "target-only", "Remove on ordinary overwrite", null));
            source.put("dataDictionaries", JSONArray.of(entry("parent", "Updated source", null)));
            FrozenPlan second = f.plan(source);
            Assertions.assertEquals(first.bindings().get(key("business")).target(), second.bindings().get(key("business")).target());
            Assertions.assertEquals("RESOURCE", second.bindings().get(key("business")).mode());
            f.apply(second);
            Assertions.assertEquals(Map.of("parent", "Updated source"), f.values("business"));
            Assertions.assertEquals(0, f.env.mappingCount());
        }
    }

    @Test
    void fiveBuiltinCatalogsInitializeNativelyAndMergeInPlaceAcrossRepeatedImport() {
        Fixture f = new Fixture(false);
        try (var security = Mockito.mockStatic(SecurityMetadata.class); var cache = Mockito.mockStatic(CodeRepositoryCache.class)) {
            List<JSONObject> sources = new ArrayList<>();
            for (var definition : TenantBuiltinCatalogs.DEFINITIONS) {
                sources.add(catalog("source-tenant" + definition.suffix(), "F", "L",
                        entry("source-child", "Source child", "parent"), entry("parent", "Source parent", null)));
                if ("-ST".equals(definition.suffix())) {
                    DataCatalog target = definition.create("tenant", "target-owner"); target.setCatalogName("Keep target configuration");
                    target.setNeedCache("T"); target.setDataDictionaries(List.of(row(target.getCatalogCode(), "parent", "Old parent", null), row(target.getCatalogCode(), "target-child", "Target child", "parent")));
                    f.manager.saveNewDataCatalog(target);
                }
            }
            FrozenPlan first = f.plan(sources.toArray(JSONObject[]::new)); f.apply(first);
            for (var definition : TenantBuiltinCatalogs.DEFINITIONS) {
                String targetCode = "tenant" + definition.suffix(); DataCatalog stored = f.catalogs.getObjectById(targetCode);
                Assertions.assertEquals("F", stored.getCatalogStyle()); Assertions.assertEquals("L", stored.getCatalogType());
                Assertions.assertEquals("tenant", stored.getTopUnit()); Assertions.assertEquals("Source parent", f.values(targetCode).get("parent"));
                Assertions.assertEquals("parent", f.entries.getDataDictionary(targetCode, "source-child").getParentCode());
                if ("-ST".equals(definition.suffix())) {
                    Assertions.assertEquals("Keep target configuration", stored.getCatalogName()); Assertions.assertEquals("target-owner", stored.getCreator()); Assertions.assertEquals("T", stored.getNeedCache());
                    Assertions.assertEquals("parent", f.entries.getDataDictionary(targetCode, "target-child").getParentCode());
                } else {
                    Assertions.assertEquals(definition.name(), stored.getCatalogName());
                    Assertions.assertTrue(f.values(targetCode).containsKey(definition.defaults().get(0)));
                }
                Assertions.assertNull(f.catalogs.getObjectById("source-tenant" + definition.suffix()));
            }
            FrozenPlan repeat = f.plan(sources.toArray(JSONObject[]::new));
            for (var binding : first.bindings().bindings().values()) Assertions.assertEquals(binding.target(), repeat.bindings().get(binding.source()).target());
            f.apply(repeat); Assertions.assertEquals(5, f.env.jdbc.queryForObject("select count(*) from F_DATA_CATALOG", Integer.class));
            Assertions.assertEquals(0, f.env.mappingCount());
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void builtinEntryEqualityUsesTheNativeColumnCollationAndPreservesChildLinks(boolean ignoreCase) {
        Fixture f = new Fixture(ignoreCase);
        try (var security = Mockito.mockStatic(SecurityMetadata.class); var cache = Mockito.mockStatic(CodeRepositoryCache.class)) {
            DataCatalog target = TenantBuiltinCatalogs.find("tenant", "tenant-ST").create("tenant", "owner");
            target.setDataDictionaries(List.of(row("tenant-ST", "a", "Target parent", null), row("tenant-ST", "child", "Target child", "a")));
            f.manager.saveNewDataCatalog(target);
            f.apply(f.plan(catalog("source-tenant-ST", "F", "L", entry("A", "Source parent", null))));
            Map<String, String> values = f.values("tenant-ST");
            Assertions.assertEquals(ignoreCase ? 2 : 3, values.size()); Assertions.assertEquals("Source parent", values.get("A"));
            Assertions.assertEquals(ignoreCase ? "A" : "a", f.entries.getDataDictionary("tenant-ST", "child").getParentCode());
            // Missing builtins use the same native equality against their platform defaults.
            f.apply(f.plan(catalog("source-tenant-DT", "F", "L", entry("a", "Incoming native default", null))));
            Assertions.assertEquals(ignoreCase ? 1 : 2, f.values("tenant-DT").size());
        }
    }

    @Test
    void concurrentCreationOrEntryChangeInvalidatesThePlanWithoutOverwritingOrAdvancingProject() {
        Fixture f = new Fixture(false);
        try (var security = Mockito.mockStatic(SecurityMetadata.class); var cache = Mockito.mockStatic(CodeRepositoryCache.class)) {
            JSONObject source = catalog("business", "D", "L", entry("one", "Source", null));
            FrozenPlan create = f.plan(source);
            DataCatalog target = source.toJavaObject(DataCatalog.class); target.setTopUnit("tenant"); target.setCatalogName("Concurrent creator");
            f.manager.saveNewDataCatalog(target);
            Assertions.assertThrows(ObjectException.class, () -> f.apply(create));
            Assertions.assertEquals("Concurrent creator", f.catalogs.getObjectById("business").getCatalogName()); f.env.assertCounters(7, 2);
            FrozenPlan update = f.plan(source);
            f.env.jdbc.update("update F_DATA_DICTIONARY set DATA_VALUE='Concurrent entry' where CATALOG_CODE='business' and DATA_CODE='one'");
            Assertions.assertThrows(ObjectException.class, () -> f.apply(update));
            Assertions.assertEquals("Concurrent entry", f.values("business").get("one")); f.env.assertCounters(7, 2);
        }
    }

    @Test
    void foreignTenantCatalogCannotBeOverwrittenAndOrdinarySuffixIsNotTreatedAsBuiltin() {
        Fixture f = new Fixture(false);
        try (var security = Mockito.mockStatic(SecurityMetadata.class); var cache = Mockito.mockStatic(CodeRepositoryCache.class)) {
            JSONObject source = catalog("ordinary-DT", "D", "L", entry("x", "Source", null));
            f.apply(f.plan(source)); Assertions.assertNotNull(f.catalogs.getObjectById("ordinary-DT")); Assertions.assertNull(f.catalogs.getObjectById("tenant-DT"));
            f.env.jdbc.update("update F_DATA_CATALOG set TOP_UNIT='another-tenant' where CATALOG_CODE='ordinary-DT'");
            FrozenPlan plan = f.plan(source);
            String allocated = plan.bindings().get(key("ordinary-DT")).target().key().getString("catalogCode");
            Assertions.assertNotEquals("ordinary-DT", allocated);
            f.apply(plan);
            Assertions.assertEquals("another-tenant", f.catalogs.getObjectById("ordinary-DT").getTopUnit());
            Assertions.assertEquals("ordinary-DT", f.catalogs.getObjectById(allocated).getSourceId());
            FrozenPlan repeat = f.plan(source);
            Assertions.assertEquals(allocated, repeat.bindings().get(key("ordinary-DT")).target().key().getString("catalogCode"));
        }
    }

    @Test
    void catalogUsesOriginalSourceIdAcrossRenamedSourceAndTargetCodes() {
        Fixture f = new Fixture(false);
        try (var security = Mockito.mockStatic(SecurityMetadata.class); var cache = Mockito.mockStatic(CodeRepositoryCache.class)) {
            JSONObject source = catalog("source-copy", "D", "L", entry("x", "First", null)); source.put("sourceId", "original-code");
            f.apply(f.plan(source));
            Assertions.assertEquals("original-code", f.catalogs.getObjectById("source-copy").getSourceId());
            source.put("catalogCode", "second-copy"); source.put("dataDictionaries", JSONArray.of(entry("x", "Updated", null)));
            FrozenPlan repeat = f.plan(source);
            Assertions.assertEquals("source-copy", repeat.bindings().get(key("second-copy")).target().key().getString("catalogCode"));
            f.apply(repeat);
            Assertions.assertEquals(Map.of("x", "Updated"), f.values("source-copy"));
            Assertions.assertEquals("original-code", f.catalogs.getObjectById("source-copy").getSourceId());
            Assertions.assertEquals(1, f.env.jdbc.queryForObject("select count(*) from F_DATA_CATALOG", Integer.class));
            DataCatalog duplicate = f.catalogs.getObjectById("source-copy"); duplicate.setCatalogCode("duplicate");
            f.catalogs.saveNewObject(duplicate);
            Assertions.assertThrows(ObjectException.class, () -> f.preview(source));
        }
    }

    private static TypedKey key(String code) { return TypedKey.of("catalog", JSONObject.of("catalogCode", code)); }
    private static JSONObject entry(String code, String value, String parent) { return JSONObject.of("dataCode", code, "dataValue", value, "parentCode", parent, "dataStyle", "S", "dataStatus", "T"); }
    private static DataDictionary row(String catalog, String code, String value, String parent) { DataDictionary row = entry(code, value, parent).toJavaObject(DataDictionary.class); row.setCatalogCode(catalog); return row; }
    private static JSONObject catalog(String code, String style, String type, JSONObject... entries) {
        return JSONObject.of("catalogCode", code, "catalogName", "Source name", "topUnit", "source-tenant", "catalogStyle", style, "catalogType", type, "dataDictionaries", new JSONArray(List.of(entries)));
    }
    private static class Fixture {
        final ProjectImportApplyManagerH2Test.Environment env = new ProjectImportApplyManagerH2Test.Environment();
        final DataCatalogDao catalogs = new DataCatalogDao(); final DataDictionaryDao entries = new DataDictionaryDao();
        final DictionaryManagerImpl manager = new DictionaryManagerImpl(); final ProjectImportPlanManagerImpl planner = new ProjectImportPlanManagerImpl();
        Fixture(boolean ignoreCase) {
            ProjectImportApplyManagerH2Test.schema(env.jdbc, DataCatalog.class); ProjectImportApplyManagerH2Test.schema(env.jdbc, DataDictionary.class);
            if (ignoreCase) env.jdbc.execute("alter table F_DATA_DICTIONARY alter column DATA_CODE varchar_ignorecase(2000)");
            catalogs.setDataSource(env.applications.getDataSource()); entries.setDataSource(env.applications.getDataSource());
            ReflectionTestUtils.setField(env.targets, "catalogs", catalogs);
            var identities = new ProjectImportIdentityResolver(); ReflectionTestUtils.setField(identities, "targets", env.targets);
            ReflectionTestUtils.setField(planner, "identities", identities);
            ReflectionTestUtils.setField(manager, "dataCatalogDao", catalogs); ReflectionTestUtils.setField(manager, "dataDictionaryDao", entries);
            Object writer = ReflectionTestUtils.getField(env.apply, "drafts"); ReflectionTestUtils.setField(writer, "catalogs", catalogs);
            ReflectionTestUtils.setField(writer, "dictionaries", entries); ReflectionTestUtils.setField(writer, "dictionaryManager", manager);
            var verifier = new ProjectImportBindingVerifierImpl(); ReflectionTestUtils.setField(verifier, "applications", env.applications);
            ReflectionTestUtils.setField(verifier, "writeGate", env.gate); ReflectionTestUtils.setField(verifier, "catalogs", catalogs);
            ReflectionTestUtils.setField(verifier, "dictionaries", entries); ReflectionTestUtils.setField(verifier, "nativeTargets", env.targets);
            ReflectionTestUtils.setField(env.apply, "verifier", verifier);
            ReflectionTestUtils.setField(planner, "applications", env.applications); ReflectionTestUtils.setField(planner, "snapshots", new ProjectSnapshotManagerImpl());
            ReflectionTestUtils.setField(planner, "mappings", env.mapping); ReflectionTestUtils.setField(planner, "targets", env.targets);
            ReflectionTestUtils.setField(planner, "verifier", verifier); ReflectionTestUtils.setField(planner, "references", ReflectionTestUtils.getField(env.apply, "references"));
            ReflectionTestUtils.setField(planner, "workspace", ReflectionTestUtils.getField(env.apply, "workspace"));
        }
        JSONObject preview(JSONObject... bodies) {
            ApplicationInfo source = new ApplicationInfo(); source.setApplicationId("A"); source.setTopUnit("source-tenant"); source.setProjectIdentity("A".repeat(22)); source.setProjectRevision(1L);
            List<SnapshotDefinition> definitions = new ArrayList<>(); JSONArray selected = new JSONArray();
            definitions.add(new SnapshotDefinition("application", JSONObject.of("applicationId", "A"), "CURRENT", null, null, "PROJECT", JSONObject.of("applicationId", "A", "appName", "Source")));
            for (JSONObject body : bodies) {
                definitions.add(new SnapshotDefinition("catalog", JSONObject.of("catalogCode", body.getString("catalogCode")), "CURRENT", null, null, "TENANT", body));
                selected.add(JSONObject.of("kind", "catalog", "portableKey", body.getString("catalogCode")));
            }
            ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(new LoadedProject(source, JSONObject.of("nodes", new JSONArray()), definitions, new JSONArray()),
                    new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "source");
            ApplicationInfo target = env.applications.getObjectById("B");
            JSONObject command = JSONObject.of("uploadId", "catalog-fixture", "selection", JSONObject.of("mode", "SELECTED", "nodeIds", new JSONArray(), "objectKeys", selected),
                    "targetDirectoryId", null, "moduleBindings", new JSONArray(), "resourceBindings", new JSONArray(), "confirmedUpdateKeys", new JSONArray(),
                    "expectedRevision", target.getProjectRevision().toString(), "expectedGeneration", target.getGeneration().toString());
            return planner.planArchivePrepared("B", command, archive, new JSONArray(), env.user);
        }
        FrozenPlan plan(JSONObject... bodies) {
            JSONObject preview = preview(bodies); Assertions.assertTrue(preview.getBooleanValue("canExecute"), preview.toJSONString());
            return planner.getFrozenPlan("B", preview.getString("planId"), preview.getString("fingerprint"), env.user).withOperationId(UUID.randomUUID().toString().replace("-", "").substring(0, 22));
        }
        void apply(FrozenPlan plan) { env.registerPlan(plan, "B"); env.transaction.executeWithoutResult(status -> env.apply.apply("B", plan, env.user)); }
        Map<String, String> values(String code) { return entries.listDataDictionary(code).stream().collect(Collectors.toMap(DataDictionary::getDataCode, DataDictionary::getDataValue)); }
    }
}
