package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.impl.DictionaryManagerImpl;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.service.OrganizeManager;
import net.locode.platform.system.service.impl.OrganizeManagerImpl;
import net.locode.platform.workflow.dao.FlowOrganizeDefineDao;
import net.locode.platform.workflow.dao.FlowRoleDefineDao;
import net.locode.platform.workflow.dao.FlowStageDefineDao;
import net.locode.platform.workflow.dao.FlowVariableDefineDao;
import net.locode.platform.workflow.po.FlowOrganizeDefine;
import net.locode.platform.workflow.po.FlowRoleDefine;
import net.locode.platform.workflow.po.FlowStageDefine;
import net.locode.platform.workflow.po.FlowVariableDefine;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** Private H2 database and real native module/dictionary DAOs. Never loads configured MySQL. */
class FlowModuleContextManagerImplTest {
    private JdbcTemplate jdbc;
    private TransactionTemplate transaction;
    private FlowModuleContextManagerImpl manager;
    private OrganizeManager organizeManager;
    private ProjectWriteGateManager gate;
    private DataCatalogDao catalogDao;

    @BeforeEach
    void setup() throws Exception {
        var database = new DriverManagerDataSource("jdbc:h2:mem:r04-" + UUID.randomUUID()
            + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        jdbc = new JdbcTemplate(database);
        transaction = new TransactionTemplate(new DataSourceTransactionManager(database));
        for (Class<?> type : List.of(ModuleInfo.class, FlowVariableDefine.class, FlowStageDefine.class,
            FlowRoleDefine.class, FlowOrganizeDefine.class, DataCatalog.class, DataDictionary.class)) createTable(type);
        var modules = new ModuleInfoDao(); modules.setDataSource(database);
        var variables = new FlowVariableDefineDao(); variables.setDataSource(database);
        var stages = new FlowStageDefineDao(); stages.setDataSource(database);
        var roles = new FlowRoleDefineDao(); roles.setDataSource(database);
        var organizes = new FlowOrganizeDefineDao(); organizes.setDataSource(database);
        var catalogs = new DataCatalogDao(); catalogs.setDataSource(database);
        catalogDao = catalogs;
        var dictionaries = new DataDictionaryDao(); dictionaries.setDataSource(database);
        var definitions = new FlowModuleManagerImpl();
        ReflectionTestUtils.setField(definitions, "moduleInfoDao", modules);
        ReflectionTestUtils.setField(definitions, "flowVariableDefineDao", variables);
        ReflectionTestUtils.setField(definitions, "flowStageDefineDao", stages);
        ReflectionTestUtils.setField(definitions, "flowRoleDefineDao", roles);
        ReflectionTestUtils.setField(definitions, "flowOrganizeDefineDao", organizes);
        var dictionaryManager = new DictionaryManagerImpl();
        ReflectionTestUtils.setField(dictionaryManager, "dataCatalogDao", catalogs);
        ReflectionTestUtils.setField(dictionaryManager, "dataDictionaryDao", dictionaries);
        ApplicationManager applications = Mockito.mock(ApplicationManager.class);
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app"); application.setTopUnit("tenant");
        Mockito.when(applications.getApplicationInfoById("app")).thenReturn(application);
        organizeManager = Mockito.mock(OrganizeManager.class);
        Mockito.when(organizeManager.listUnitInfosByParams("tenant", Map.of())).thenReturn(List.of(unit("unit", "tenant")));
        Mockito.when(organizeManager.getUnitByCode("unit")).thenReturn(unit("unit", "tenant"));
        Mockito.when(organizeManager.getUnitByCode("foreign")).thenReturn(unit("foreign", "other"));
        Mockito.when(organizeManager.listUnitUsers("unit")).thenReturn(List.of());
        gate = Mockito.mock(ProjectWriteGateManager.class);
        manager = new FlowModuleContextManagerImpl();
        ReflectionTestUtils.setField(manager, "moduleInfoDao", modules);
        ReflectionTestUtils.setField(manager, "applicationManager", applications);
        ReflectionTestUtils.setField(manager, "flowModuleManager", definitions);
        ReflectionTestUtils.setField(manager, "metadataService", new FlowDefinitionMetadataServiceImpl());
        ReflectionTestUtils.setField(manager, "organizeManager", organizeManager);
        ReflectionTestUtils.setField(manager, "dictionaryManager", dictionaryManager);
        ReflectionTestUtils.setField(manager, "dataCatalogDao", catalogs);
        ReflectionTestUtils.setField(manager, "dataDictionaryDao", dictionaries);
        ReflectionTestUtils.setField(manager, "projectWriteGateManager", gate);
        jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE) values('module','app','Business','O'),('common','app','Common','C')");
        jdbc.update("insert into F_DATA_CATALOG(CATALOG_CODE,TOP_UNIT,CATALOG_STYLE,CATALOG_TYPE) values('tenant-RT','tenant','F','L'),('tenant-ST','tenant','F','L')");
    }

    @AfterEach
    void cleanup() { jdbc.execute("drop all objects"); }

    @Test
    void nativeContextIncludesCommonOriginsAndPreservesOmittedDefinitions() {
        jdbc.update("insert into F_FLOW_VARIABLE_DEFINE(MODULE_ID,VAR_NAME,VAR_DESC,VAR_TYPE,DEFAULT_VALUE) values('module','own','Own','E','old'),('common','shared','Shared','S','global')");
        JSONObject before = manager.readModuleContext("module");
        Assertions.assertEquals("common", before.getString("commonModuleId"));
        Assertions.assertEquals(2, before.getJSONArray("variables").size());
        JSONObject input = mutation("variable", before.getString("fingerprint"), JSONObject.of("varName", "own", "defaultValue", "new"));
        JSONObject preview = manager.updateModuleContext("module", input, "developer");
        Assertions.assertFalse(preview.getBooleanValue("updated"));
        Assertions.assertEquals("old", jdbc.queryForObject("select DEFAULT_VALUE from F_FLOW_VARIABLE_DEFINE where MODULE_ID='module'", String.class));
        input.put("confirmWrite", true);
        JSONObject written = transaction.execute(status -> manager.updateModuleContext("module", input, "developer"));
        Assertions.assertEquals(preview.getString("proposedFingerprint"), written.getJSONObject("after").getString("fingerprint"));
        Assertions.assertEquals("Own", jdbc.queryForObject("select VAR_DESC from F_FLOW_VARIABLE_DEFINE where MODULE_ID='module'", String.class));
        Assertions.assertEquals("global", jdbc.queryForObject("select DEFAULT_VALUE from F_FLOW_VARIABLE_DEFINE where MODULE_ID='common'", String.class));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateModuleContext("module", input, "developer"));
        Mockito.verify(gate).requireScope("app", ProjectWriteGateManager.WriteMode.CONTENT);
        Mockito.verify(gate).markChanged("app");
    }

    @Test
    void allFourDefinitionKindsWriteNativeRowsAndRepeatedPreviewIsEmpty() {
        for (var entry : List.of(
            Map.entry("variable", JSONObject.of("varName", "newVar", "varDesc", "Variable", "varType", "E")),
            Map.entry("stage", JSONObject.of("stageCode", "review", "stageName", "Review", "stageOrder", 1)),
            Map.entry("role", JSONObject.of("roleCode", "applicant", "roleName", "Applicant", "formulaCode", "D(F)")),
            Map.entry("organize", JSONObject.of("roleCode", "ownerUnit", "roleName", "Owner unit")))) {
            JSONObject input = mutation(entry.getKey(), manager.readModuleContext("module").getString("fingerprint"), entry.getValue());
            input.put("confirmWrite", true);
            JSONObject written = transaction.execute(status -> manager.updateModuleContext("module", input, "developer"));
            Assertions.assertEquals(written.getString("proposedFingerprint"), written.getJSONObject("after").getString("fingerprint"));
            input.put("expectedFingerprint", written.getJSONObject("after").getString("fingerprint"));
            JSONObject replay = transaction.execute(status -> manager.updateModuleContext("module", input, "developer"));
            Assertions.assertTrue(replay.getJSONArray("diff").isEmpty());
        }
        Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from F_FLOW_ROLE_DEFINE where ROLE_CODE='applicant'", Integer.class));
        Mockito.verify(gate, Mockito.times(4)).markChanged("app");
    }

    @Test
    void largeDefinitionAndDictionaryBatchesUseTheSameNativeVersionAndRowContracts() {
        JSONArray roles = new JSONArray();
        JSONArray ranks = new JSONArray();
        for (int index = 0; index < 101; index++) {
            roles.add(JSONObject.of("roleCode", "role-" + index, "roleName", "Role " + index));
            ranks.add(JSONObject.of("dataCode", "rank-" + index, "dataValue", "Rank " + index));
        }
        JSONObject moduleInput = JSONObject.of("kind", "role", "entries", roles, "confirmWrite", true,
            "expectedFingerprint", manager.readModuleContext("module").getString("fingerprint"));
        JSONObject moduleResult = transaction.execute(status -> manager.updateModuleContext("module", moduleInput, "developer"));
        Assertions.assertEquals(101, moduleResult.getJSONObject("after").getJSONArray("roles").size());
        Assertions.assertEquals(101, jdbc.queryForObject("select count(*) from F_FLOW_ROLE_DEFINE where MODULE_ID='module'", Integer.class));
        JSONObject dictionaryInput = JSONObject.of("kind", "rank", "entries", ranks, "confirmWrite", true,
            "expectedFingerprint", dictionary("rank").getString("fingerprint"));
        JSONObject dictionaryResult = transaction.execute(status -> manager.updateOrganizationDictionary("module", dictionaryInput));
        Assertions.assertEquals(101, dictionaryResult.getJSONObject("after").getJSONArray("entries").size());
        Assertions.assertEquals(101, jdbc.queryForObject("select count(*) from F_DATA_DICTIONARY where CATALOG_CODE='tenant-RT'", Integer.class));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateModuleContext("module", moduleInput, "developer"));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateOrganizationDictionary("module", dictionaryInput));
    }

    @Test
    void commonEditsInvalidateSnapshotAndForeignOriginsUnknownFieldsDuplicateCodesAreRejected() {
        JSONObject before = manager.readModuleContext("module");
        jdbc.update("insert into F_FLOW_ROLE_DEFINE(MODULE_ID,ROLE_CODE,ROLE_NAME) values('common','owner','Owner')");
        JSONObject input = mutation("role", before.getString("fingerprint"), JSONObject.of("roleCode", "reviewer", "roleName", "Reviewer"));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateModuleContext("module", input, "developer"));
        input.put("expectedFingerprint", manager.readModuleContext("module").getString("fingerprint"));
        input.getJSONArray("entries").getJSONObject(0).put("moduleId", "common");
        Assertions.assertThrows(ObjectException.class, () -> manager.updateModuleContext("module", input, "developer"));
        input.getJSONArray("entries").getJSONObject(0).remove("moduleId");
        input.getJSONArray("entries").add(input.getJSONArray("entries").getJSONObject(0));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateModuleContext("module", input, "developer"));
        Mockito.verifyNoInteractions(gate);
    }

    @Test
    void paddedModuleAnd32ColumnDefinitionIdentitiesPersistAsCanonicalValues() {
        Assertions.assertEquals(manager.readModuleContext("module"), manager.readModuleContext(" module "));
        String boundary = "S".repeat(32);
        JSONObject stage = mutation("stage", manager.readModuleContext("module").getString("fingerprint"),
            JSONObject.of("stageCode", " " + boundary + " ", "stageName", "Stage", "expireCallApi", " callback "));
        stage.put("confirmWrite", true);
        JSONObject written = transaction.execute(status -> manager.updateModuleContext(" module ", stage, "developer"));
        Assertions.assertEquals("module", written.getJSONObject("after").getString("moduleId"));
        Assertions.assertEquals(boundary, jdbc.queryForObject("select STAGE_CODE from F_FLOW_STAGE_DEFINE", String.class));
        Assertions.assertEquals("callback", jdbc.queryForObject("select EXPIRE_CALL_API from F_FLOW_STAGE_DEFINE", String.class));
        JSONObject organize = mutation("organize", written.getJSONObject("after").getString("fingerprint"),
            JSONObject.of("roleCode", " ownerUnit ", "roleName", "Owner unit"));
        organize.put("confirmWrite", true);
        transaction.execute(status -> manager.updateModuleContext(" module ", organize, "developer"));
        Assertions.assertEquals("ownerUnit", jdbc.queryForObject("select ROLE_CODE from F_FLOW_ORGANIZE_DEFINE", String.class));
        String longBusinessCode = "R".repeat(80);
        JSONObject role = mutation("role", manager.readModuleContext("module").getString("fingerprint"),
            JSONObject.of("roleCode", longBusinessCode, "roleName", "Long role"));
        role.put("confirmWrite", true);
        transaction.execute(status -> manager.updateModuleContext("module", role, "developer"));
        Assertions.assertEquals(longBusinessCode, jdbc.queryForObject("select ROLE_CODE from F_FLOW_ROLE_DEFINE", String.class));
        JSONObject duplicate = mutation("stage", manager.readModuleContext("module").getString("fingerprint"),
            JSONObject.of("stageCode", " duplicated ", "stageName", "One"));
        duplicate.getJSONArray("entries").add(JSONObject.of("stageCode", "duplicated", "stageName", "Two"));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateModuleContext("module", duplicate, "developer"));
        JSONObject oversized = mutation("stage", manager.readModuleContext("module").getString("fingerprint"),
            JSONObject.of("stageCode", "S".repeat(33), "stageName", "Oversized"));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateModuleContext("module", oversized, "developer"));
        Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from F_FLOW_STAGE_DEFINE", Integer.class));
    }

    @Test
    void directNativeDefinitionCrudUsesTheSame32ColumnIdentityBoundary() {
        FlowModuleManagerImpl definitions = (FlowModuleManagerImpl) ReflectionTestUtils.getField(manager, "flowModuleManager");
        FlowStageDefine stage = new FlowStageDefine();
        stage.setModuleId(" module "); stage.setStageCode(" review "); stage.setStageName("Review"); stage.setExpireCallApi(" callback ");
        definitions.saveFlowStageDefine(stage);
        Assertions.assertEquals("module", stage.getModuleId()); Assertions.assertEquals("review", stage.getStageCode());
        Assertions.assertEquals("callback", jdbc.queryForObject("select EXPIRE_CALL_API from F_FLOW_STAGE_DEFINE", String.class));
        Assertions.assertEquals(1, definitions.listFlowStageDefinesForMap(" module ").size());
        stage.setModuleId(" module "); stage.setStageCode(" review "); stage.setStageName("Updated");
        definitions.updateFlowStageDefine(stage);
        Assertions.assertEquals("Updated", jdbc.queryForObject("select STAGE_NAME from F_FLOW_STAGE_DEFINE", String.class));
        definitions.deleteFlowStageDefineById(" module ", " review ");
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_FLOW_STAGE_DEFINE", Integer.class));
        FlowOrganizeDefine organize = new FlowOrganizeDefine(); organize.setModuleId(" module ");
        organize.setRoleCode(" owner "); organize.setRoleName("Owner");
        definitions.saveFlowOrganizeDefine(organize);
        Assertions.assertEquals("owner", jdbc.queryForObject("select ROLE_CODE from F_FLOW_ORGANIZE_DEFINE", String.class));
        definitions.deleteFlowOrganizeDefineById(" module ", " owner ");
        organize.setRoleCode("R".repeat(33));
        Assertions.assertThrows(ObjectException.class, () -> definitions.saveFlowOrganizeDefine(organize));
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_FLOW_ORGANIZE_DEFINE", Integer.class));
    }

    @Test
    void roleCatalogAloneNeverSelectsAnApproverAndExactUnitReturnsAllAppointments() {
        jdbc.update("insert into F_DATA_DICTIONARY(CATALOG_CODE,DATA_CODE,DATA_VALUE,DATA_STYLE,DATA_STATUS) values('tenant-RT','rank-code','Rank','U','T')");
        JSONObject unselected = manager.readAssignmentContext("module", null, "XZ", "rank-code");
        Assertions.assertTrue(unselected.getBooleanValue("requiresUnitSelection"));
        Assertions.assertTrue(unselected.getJSONArray("candidates").isEmpty());
        Mockito.verify(organizeManager, Mockito.never()).listUnitUsers(Mockito.anyString());
        Mockito.when(organizeManager.listUnitUsers("unit")).thenReturn(List.of(
            appointment("first", "tenant", "rank-code", "station-code"),
            appointment("second", "tenant", "rank-code", "station-code"),
            appointment("excluded-rank", "tenant", "other-rank", "other-station"),
            appointment("excluded-tenant", "other", "rank-code", "station-code")));
        JSONObject selected = manager.readAssignmentContext("module", "unit", "XZ", "rank-code");
        Assertions.assertEquals(2, selected.getJSONArray("candidates").size());
        Assertions.assertEquals(2, manager.readAssignmentContext("module", "unit", "GW", "station-code").getJSONArray("candidates").size());
        Assertions.assertTrue(selected.getJSONObject("roleTypes").containsKey("BJ"));
        Assertions.assertThrows(ObjectException.class, () -> manager.readAssignmentContext("module", "foreign", "XZ", "rank-code"));
        Assertions.assertThrows(ObjectException.class, () -> manager.readAssignmentContext("module", "unit", "RO", "admin"));
    }

    @Test
    void assignmentContextSupportsNativeOrganizeManagerTenantFilterMutation() {
        createTable(UnitInfo.class);
        createTable(UserUnit.class);
        UnitInfoDao units = new UnitInfoDao();
        units.setDataSource(jdbc.getDataSource());
        UserUnitDao appointments = new UserUnitDao();
        appointments.setDataSource(jdbc.getDataSource());
        OrganizeManagerImpl nativeOrganizeManager = new OrganizeManagerImpl();
        ReflectionTestUtils.setField(nativeOrganizeManager, "unitInfoDao", units);
        ReflectionTestUtils.setField(nativeOrganizeManager, "userUnitDao", appointments);
        ReflectionTestUtils.setField(manager, "organizeManager", nativeOrganizeManager);
        jdbc.update("insert into F_UNIT_INFO(UNIT_CODE,TOP_UNIT,UNIT_NAME,UNIT_STATUS) values('unit','tenant','Native unit','T'),('foreign','other','Foreign unit','T')");
        jdbc.update("insert into F_USER_UNIT(USER_UNIT_ID,UNIT_CODE,USER_CODE,TOP_UNIT,USER_RANK,USER_STATION,REL_TYPE) values"
            + "('first','unit','first','tenant','rank-code','station-code','F'),"
            + "('second','unit','second','tenant','rank-code','station-code','T'),"
            + "('foreign','unit','foreign','other','rank-code','station-code','F')");

        // The real manager adds topUnit to the supplied query map before invoking its real DAO.
        JSONObject unselected = manager.readAssignmentContext("module", null, null, null);
        Assertions.assertEquals(1, unselected.getJSONArray("units").size());
        Assertions.assertEquals("unit", unselected.getJSONArray("units").getJSONObject(0).getString("unitCode"));
        Assertions.assertTrue(unselected.getBooleanValue("requiresUnitSelection"));
        Assertions.assertTrue(unselected.getJSONArray("candidates").isEmpty());
        JSONObject ranks = manager.readAssignmentContext("module", "unit", "XZ", "rank-code");
        Assertions.assertEquals(2, ranks.getJSONArray("candidates").size());
        Assertions.assertEquals(2, manager.readAssignmentContext("module", "unit", "GW", "station-code").getJSONArray("candidates").size());
        Assertions.assertThrows(ObjectException.class, () -> manager.readAssignmentContext("module", "foreign", "XZ", "rank-code"));
        Mockito.verifyNoInteractions(gate);
    }

    @Test
    void fixedRankAndStationUpsertsPreserveCatalogMetadataOtherRowsAndProtectSystemEntries() {
        jdbc.update("insert into F_DATA_DICTIONARY(CATALOG_CODE,DATA_CODE,DATA_VALUE,DATA_STYLE,DATA_STATUS) values('tenant-RT','keep','Keep','U','T'),('tenant-RT','system','System','S','T')");
        for (String kind : List.of("rank", "station")) {
            JSONObject before = dictionary(kind);
            JSONObject input = mutation(kind, before.getString("fingerprint"), JSONObject.of("dataCode", "reviewer", "dataValue", "Reviewer"));
            JSONObject preview = manager.updateOrganizationDictionary("module", input);
            Assertions.assertFalse(preview.getBooleanValue("updated"));
            input.put("confirmWrite", true);
            JSONObject written = transaction.execute(status -> manager.updateOrganizationDictionary("module", input));
            Assertions.assertEquals(preview.getString("proposedFingerprint"), written.getJSONObject("after").getString("fingerprint"));
            Assertions.assertThrows(ObjectException.class, () -> transaction.execute(status -> manager.updateOrganizationDictionary("module", input)));
            input.put("expectedFingerprint", dictionary(kind).getString("fingerprint"));
            Assertions.assertTrue(transaction.execute(status -> manager.updateOrganizationDictionary("module", input)).getJSONArray("diff").isEmpty());
        }
        Assertions.assertEquals("Keep", jdbc.queryForObject("select DATA_VALUE from F_DATA_DICTIONARY where CATALOG_CODE='tenant-RT' and DATA_CODE='keep'", String.class));
        Assertions.assertEquals("F", jdbc.queryForObject("select CATALOG_STYLE from F_DATA_CATALOG where CATALOG_CODE='tenant-RT'", String.class));
        JSONObject protectedInput = mutation("rank", dictionary("rank").getString("fingerprint"), JSONObject.of("dataCode", "system", "dataValue", "Changed"));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateOrganizationDictionary("module", protectedInput));
        protectedInput.getJSONArray("entries").getJSONObject(0).put("catalogCode", "other-RT");
        Assertions.assertThrows(ObjectException.class, () -> manager.updateOrganizationDictionary("module", protectedInput));
        protectedInput.put("kind", "arbitrary");
        Assertions.assertThrows(ObjectException.class, () -> manager.updateOrganizationDictionary("module", protectedInput));
        Mockito.verify(gate, Mockito.times(2)).markChanged("app");
    }

    private JSONObject dictionary(String kind) {
        return manager.readAssignmentContext("module", null, null, null).getJSONObject("rank".equals(kind) ? "ranks" : "stations");
    }

    @Test
    void concurrentCatalogWriterCannotReuseAnOldFingerprintAfterWaitingForTheSharedLock() throws Exception {
        String fingerprint = dictionary("rank").getString("fingerprint");
        JSONObject first = mutation("rank", fingerprint, JSONObject.of("dataCode", "reviewer", "dataValue", "First"));
        JSONObject second = mutation("rank", fingerprint, JSONObject.of("dataCode", "reviewer", "dataValue", "Second"));
        first.put("confirmWrite", true); second.put("confirmWrite", true);
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch secondStarted = new CountDownLatch(1);
        var executor = Executors.newFixedThreadPool(2);
        try {
            var winner = executor.submit(() -> transaction.execute(status -> {
                catalogDao.lockCatalog("tenant-RT");
                locked.countDown();
                try { if (!release.await(5, TimeUnit.SECONDS)) throw new AssertionError("release timeout"); }
                catch (InterruptedException exception) { throw new IllegalStateException(exception); }
                return manager.updateOrganizationDictionary("module", first);
            }));
            Assertions.assertTrue(locked.await(5, TimeUnit.SECONDS));
            var stale = executor.submit(() -> {
                secondStarted.countDown();
                return transaction.execute(status -> manager.updateOrganizationDictionary("module", second));
            });
            Assertions.assertTrue(secondStarted.await(5, TimeUnit.SECONDS));
            Assertions.assertThrows(TimeoutException.class, () -> stale.get(100, TimeUnit.MILLISECONDS));
            release.countDown();
            Assertions.assertTrue(winner.get(5, TimeUnit.SECONDS).getBooleanValue("updated"));
            var rejected = Assertions.assertThrows(java.util.concurrent.ExecutionException.class, () -> stale.get(5, TimeUnit.SECONDS));
            Assertions.assertInstanceOf(ObjectException.class, rejected.getCause());
            Assertions.assertEquals("First", jdbc.queryForObject("select DATA_VALUE from F_DATA_DICTIONARY where CATALOG_CODE='tenant-RT' and DATA_CODE='reviewer'", String.class));
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }

    private static JSONObject mutation(String kind, String fingerprint, JSONObject row) {
        return JSONObject.of("kind", kind, "expectedFingerprint", fingerprint, "entries", JSONArray.of(row));
    }

    private static UnitInfo unit(String code, String tenant) {
        UnitInfo unit = new UnitInfo(); unit.setUnitCode(code); unit.setTopUnit(tenant); unit.setUnitName(code); unit.setUnitStatus("T"); return unit;
    }

    private static UserUnit appointment(String user, String tenant, String rank, String station) {
        UserUnit row = new UserUnit(); row.setUserUnitId(user); row.setUserCode(user); row.setUnitCode("unit"); row.setTopUnit(tenant);
        row.setUserRank(rank); row.setUserStation(station); row.setRelType("T"); return row;
    }

    private void createTable(Class<?> type) {
        List<String> columns = new ArrayList<>();
        List<String> keys = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class);
            if (column == null) continue;
            String sqlType = Date.class.isAssignableFrom(field.getType()) ? "timestamp" : Number.class.isAssignableFrom(field.getType()) ? "bigint" : "varchar(4096)";
            columns.add(column.name() + " " + sqlType);
            if (field.isAnnotationPresent(Id.class)) keys.add(column.name());
        }
        columns.add("primary key (" + String.join(",", keys) + ")");
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + " (" + String.join(",", columns) + ")");
    }
}
