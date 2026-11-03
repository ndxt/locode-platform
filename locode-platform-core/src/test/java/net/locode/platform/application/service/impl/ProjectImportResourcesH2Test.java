package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataCheckRuleDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.dao.RoleFormulaDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataCheckRule;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.po.RoleFormula;
import net.locode.platform.resource.service.impl.DictionaryManagerImpl;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.reflect.Field;
import java.util.*;

/** Actual shared resource rows/child replacement; mocked seams are project membership and resource-admin decisions. */
class ProjectImportResourcesH2Test {
    private SingleConnectionDataSource data;
    private JdbcTemplate jdbc;
    private ProjectImportBindingVerifierImpl verifier;
    private ProjectImportDraftWriter writer;
    private final ApplicationInfo app = new ApplicationInfo();
    private final UserInfo user = new UserInfo();

    @BeforeEach void setup() {
        data = new SingleConnectionDataSource("jdbc:h2:mem:import_resources_" + UUID.randomUUID() + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        jdbc = new JdbcTemplate(data);
        table(ApplicationInfo.class, "F_APPLICATION_INFO"); table(DataCatalog.class, "F_DATA_CATALOG"); table(DataDictionary.class, "F_DATA_DICTIONARY");
        table(DataCheckRule.class, "F_DATA_CHECK_RULE"); table(RoleFormula.class, "F_ROLE_FORMULA");
        app.setApplicationId("B"); app.setTopUnit("tenant"); app.setProjectIdentity("B".repeat(22)); app.setAppStatus("T"); user.setUserCode("author");
        jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,PROJECT_IDENTITY,APP_STATUS) values('B','tenant',?,'T')", app.getProjectIdentity());
        jdbc.update("insert into F_DATA_CATALOG(CATALOG_CODE,TOP_UNIT,CATALOG_TYPE,CATALOG_STYLE,CATALOG_NAME) values('target-cat','tenant','L','D','Before'),('keep-cat','tenant','L','D','Keep')");
        jdbc.update("insert into F_DATA_DICTIONARY(CATALOG_CODE,DATA_CODE,DATA_VALUE) values('target-cat','old','Old'),('target-cat','same','Before'),('keep-cat','keep','Keep')");
        jdbc.update("insert into F_DATA_CHECK_RULE(RULE_ID,TOP_UNIT,RULE_TYPE,RULE_FORMULA) values('target-rule','tenant','old','before')");
        jdbc.update("insert into F_ROLE_FORMULA(FORMULA_CODE,TOP_UNIT,ROLE_TYPE,ROLE_FORMULA) values('target-formula','tenant','old','before')");
        ApplicationInfoDao applications = dao(new ApplicationInfoDao()); DataCatalogDao catalogs = dao(new DataCatalogDao()); DataDictionaryDao dictionaries = dao(new DataDictionaryDao());
        DataCheckRuleDao rules = dao(new DataCheckRuleDao()); RoleFormulaDao formulas = dao(new RoleFormulaDao());
        verifier = new ProjectImportBindingVerifierImpl(); ReflectionTestUtils.setField(verifier, "applications", applications);
        ReflectionTestUtils.setField(verifier, "catalogs", catalogs); ReflectionTestUtils.setField(verifier, "dictionaries", dictionaries);
        ReflectionTestUtils.setField(verifier, "rules", rules); ReflectionTestUtils.setField(verifier, "formulas", formulas);
        ProjectImportNativeTargetLoader nativeTargets = Mockito.mock(ProjectImportNativeTargetLoader.class);
        Mockito.when(nativeTargets.loadNativeTargets(Mockito.any(), Mockito.anyList(), Mockito.anyBoolean())).thenReturn(Map.of()); ReflectionTestUtils.setField(verifier, "nativeTargets", nativeTargets);
        DictionaryManagerImpl dictionaryManager = new DictionaryManagerImpl(); ReflectionTestUtils.setField(dictionaryManager, "dataCatalogDao", catalogs); ReflectionTestUtils.setField(dictionaryManager, "dataDictionaryDao", dictionaries);
        writer = new ProjectImportDraftWriter(); ReflectionTestUtils.setField(writer, "gate", Mockito.mock(ProjectWriteGateManager.class));
        ReflectionTestUtils.setField(writer, "catalogs", catalogs); ReflectionTestUtils.setField(writer, "rules", rules); ReflectionTestUtils.setField(writer, "formulas", formulas); ReflectionTestUtils.setField(writer, "dictionaryManager", dictionaryManager);
    }

    @AfterEach void close() { data.destroy(); }

    @Test void authorizedOverwriteReplacesThreeResourceContentsAndOnlyTheSelectedCatalogChildren() {
        try (var security = Mockito.mockStatic(SecurityMetadata.class); var cache = Mockito.mockStatic(CodeRepositoryCache.class)) {
            var result = preflight(); Assertions.assertTrue(result.canExecute(), result.diagnostics().toString()); Assertions.assertEquals(3, result.definitions().size());
            new TransactionTemplate(new DataSourceTransactionManager(data)).executeWithoutResult(status -> {
                for (var definition : result.definitions()) writer.write(app, definition, Decision.UPDATE, binding(definition.sourceKey()).expectedTargetDigest(), user);
            });
            Assertions.assertEquals("After", jdbc.queryForObject("select CATALOG_NAME from F_DATA_CATALOG where CATALOG_CODE='target-cat'", String.class));
            Assertions.assertEquals(List.of("new:New", "same:After"), jdbc.queryForList("select DATA_CODE || ':' || DATA_VALUE from F_DATA_DICTIONARY where CATALOG_CODE='target-cat' order by DATA_CODE", String.class));
            Assertions.assertEquals("Keep", jdbc.queryForObject("select DATA_VALUE from F_DATA_DICTIONARY where CATALOG_CODE='keep-cat'", String.class));
            Assertions.assertEquals("after-rule", jdbc.queryForObject("select RULE_FORMULA from F_DATA_CHECK_RULE where RULE_ID='target-rule'", String.class));
            Assertions.assertEquals("after-formula", jdbc.queryForObject("select ROLE_FORMULA from F_ROLE_FORMULA where FORMULA_CODE='target-formula'", String.class));
            Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from F_DATA_CATALOG", Integer.class));
            Assertions.assertEquals("tenant", jdbc.queryForObject("select TOP_UNIT from F_DATA_CHECK_RULE where RULE_ID='target-rule'", String.class));
        }
    }

    @Test void readAccessOrForeignOwnershipCannotBecomeSharedResourceWritePermission() {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertResourceAdmin("tenant", "author")).thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Denied by native resource authorization"));
            Assertions.assertFalse(preflight().canExecute());
            Assertions.assertEquals("before", jdbc.queryForObject("select RULE_FORMULA from F_DATA_CHECK_RULE where RULE_ID='target-rule'", String.class));
        }
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            jdbc.update("update F_ROLE_FORMULA set TOP_UNIT='foreign' where FORMULA_CODE='target-formula'");
            Assertions.assertFalse(preflight().canExecute());
            Assertions.assertEquals("before", jdbc.queryForObject("select ROLE_FORMULA from F_ROLE_FORMULA where FORMULA_CODE='target-formula'", String.class));
        }
    }

    private net.locode.platform.application.service.ProjectImportReferenceManager.Preflight preflight() {
        List<ProjectImportDefinition> sources = sources(); List<Binding> bindings = sources.stream().map(value -> binding(value.sourceKey())).toList();
        return new ProjectImportReferenceManagerImpl().convert(app, sources, new ProjectImportBindingIndex(bindings), verifier, user);
    }
    private Binding binding(TypedKey key) {
        String field = switch (key.kind()) { case "catalog" -> "catalogCode"; case "rule" -> "ruleId"; default -> "formulaCode"; };
        String id = switch (key.kind()) { case "catalog" -> "target-cat"; case "rule" -> "target-rule"; default -> "target-formula"; };
        Binding provisional = new Binding(key, TypedKey.of(key.kind(), JSONObject.of(field, id)), "RESOURCE", "W", "0".repeat(64));
        var proof = verifier.proveBindings(app, user, sources(), List.of(provisional)).get(key);
        return new Binding(key, provisional.target(), "RESOURCE", "W", proof.contentDigest());
    }
    private static List<ProjectImportDefinition> sources() {
        return List.of(source("catalog", "catalogCode", "source-cat", JSONObject.of("catalogCode", "source-cat", "topUnit", "source-tenant", "catalogType", "T", "catalogStyle", "D", "catalogName", "After", "fieldDesc", JSONObject.of("new", "contract"),
                        "dataDictionaries", JSONArray.of(JSONObject.of("catalogCode", "source-cat", "dataCode", "same", "dataValue", "After"), JSONObject.of("catalogCode", "source-cat", "dataCode", "new", "dataValue", "New")))),
                source("rule", "ruleId", "source-rule", JSONObject.of("ruleId", "source-rule", "topUnit", "source-tenant", "ruleType", "new", "ruleFormula", "after-rule")),
                source("formula", "formulaCode", "source-formula", JSONObject.of("formulaCode", "source-formula", "topUnit", "source-tenant", "roleType", "new", "roleFormula", "after-formula")));
    }
    private static ProjectImportDefinition source(String kind, String field, String id, JSONObject body) { return ProjectImportDefinition.of(kind, JSONObject.of(field, id), "CURRENT", null, "TENANT", null, body); }
    private <T extends BaseDaoImpl<?, ?>> T dao(T value) { value.setDataSource(data); return value; }
    private void table(Class<?> type, String name) {
        List<String> fields = new ArrayList<>();
        for (Class<?> current = type; current != null; current = current.getSuperclass()) for (Field field : current.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String sqlType = Date.class.isAssignableFrom(field.getType()) ? "timestamp" : field.getType() == Long.class || field.getType() == long.class ? "bigint"
                    : field.getType() == Integer.class || field.getType() == int.class ? "integer" : field.getType() == Boolean.class || field.getType() == boolean.class ? "boolean" : "varchar(8000)";
            fields.add(column.name() + " " + sqlType);
        }
        jdbc.execute("create table " + name + "(" + String.join(",", fields) + ")");
    }
}
