package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataPowerFilter;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.dde.service.impl.DataScopePowerManagerImpl;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionScope;
import net.locode.platform.system.dao.UserAppSetUpDao;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Locale;
import java.util.List;
import java.util.UUID;

/** Actual SQL parameter conversion and JDBC execution share an isolated local H2 database. */
class QuerySqlEmptyFiltersH2Test {
    private DataService service;
    private SingleConnectionDataSource database;
    private JdbcTemplate jdbc;
    private QuerySqlOperation operation;
    private RunSqlOperation runOperation;

    @BeforeEach
    void setUp() {
        service = new DataService();
        service.setServiceId(UUID.randomUUID().toString().replace("-", ""));
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl("jdbc:h2:mem:" + service.getServiceId()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        service.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 2));
        database = new SingleConnectionDataSource(service.getServiceUrl(), "sa", "", true);
        jdbc = new JdbcTemplate(database);
        jdbc.execute("create table filter_fixture(id int primary key, name varchar(20))");
        jdbc.update("insert into filter_fixture values(1,'A'),(2,'B')");
        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        Mockito.when(cache.getDataService(service.getServiceId())).thenReturn(service);
        operation = new QuerySqlOperation();
        ReflectionTestUtils.setField(operation, "metaDataCache", cache);
        var messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/dde");
        messages.setDefaultEncoding("UTF-8");
        ReflectionTestUtils.setField(operation, "messageSource", messages);
        runOperation = new RunSqlOperation();
        ReflectionTestUtils.setField(runOperation, "metaDataCache", cache);
        ReflectionTestUtils.setField(runOperation, "messageSource", messages);
    }

    @AfterEach
    void close() {
        if (service != null) AbstractDBConnectPools.delDataSource(service);
        if (jdbc != null) jdbc.execute("shutdown");
        if (database != null) database.destroy();
    }

    private JSONArray query(String sql, Object filters) throws Exception {
        return query(sql, filters, new JSONArray(), new DataOptContext(Locale.CHINA));
    }

    private JSONArray query(String sql, Object filters, Object parameters, DataOptContext context) throws Exception {
        JSONObject config = JSONObject.of("databaseId", service.getServiceId(), "querySql", sql,
                "queryParams", parameters, "extraFilters", filters);
        OptNode node = new OptNode(JSONObject.of("id", "query", "type", "sqlQuery", "callParams", config));
        BizModel model = new BizModel();
        invoke(operation, model, node, context);
        return Assertions.assertInstanceOf(JSONArray.class, model.getDataSet("query"));
    }

    private JSONObject runSql(String sql, Object parameters, boolean batch, DataOptContext context) throws Exception {
        JSONObject config = JSONObject.of("databaseId", service.getServiceId(), "runSql", sql,
                "runParams", parameters, "isBatch", batch);
        OptNode node = new OptNode(JSONObject.of("id", "run", "type", "sqlRun", "callParams", config));
        BizModel model = new BizModel();
        invoke(runOperation, model, node, context);
        return Assertions.assertInstanceOf(JSONObject.class, model.getDataSet("run"));
    }

    private void invoke(BizOperation target, BizModel model, OptNode node, DataOptContext context) throws Exception {
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            ResponseData response = target.runOpt(model, node, context);
            Assertions.assertEquals(ResponseData.RESULT_OK, response.getCode());
            scope.commit();
        } catch (Exception | AssertionError error) {
            scope.rollback(error);
            throw error;
        } finally {
            scope.close();
        }
    }

    @Test
    void emptyFiltersNeedNoConditionAnchor() throws Exception {
        for (Object filters : new Object[]{null, new JSONObject(), new JSONArray(),
                JSONObject.of("__type__", "list-as-map", "value", new JSONArray())}) {
            JSONArray rows = query("select id, name from filter_fixture order by id", filters);
            Assertions.assertEquals(2, rows.size());
            Assertions.assertEquals(1, rows.getJSONObject(0).getIntValue("id"));
            Assertions.assertEquals(2, rows.getJSONObject(1).getIntValue("id"));
        }
    }

    @Test
    void anEmptyQueryResultIsARealEmptyArray() throws Exception {
        Assertions.assertTrue(query("select id from filter_fixture where id < 0", new JSONArray()).isEmpty());
    }

    @Test
    void nonemptyFiltersStillRequireTheConditionAnchor() {
        ObjectException rejected = Assertions.assertThrows(ObjectException.class,
                () -> query("select id from filter_fixture", JSONObject.of("id", 2)));
        Assertions.assertEquals(ObjectException.PARAMETER_NOT_CORRECT, rejected.getExceptionCode());
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from filter_fixture", Integer.class));
    }

    @Test
    void aNonemptyMapStillBindsAndFiltersTheRealQuery() throws Exception {
        JSONArray rows = query("select id, name from filter_fixture where 1=1 {condition} order by id",
                JSONObject.of("id", 2));
        Assertions.assertEquals(1, rows.size());
        Assertions.assertEquals(2, rows.getJSONObject(0).getIntValue("id"));
        Assertions.assertEquals("B", rows.getJSONObject(0).getString("name"));
    }

    @Test
    void invalidFilterFieldNamesRemainRejected() {
        Assertions.assertThrows(ObjectException.class, () -> query(
                "select id from filter_fixture where 1=1 {condition}", JSONObject.of("name.with.dot", "A")));
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from filter_fixture", Integer.class));
    }

    @Test
    void terminalSeparatorAndTailCommentDoNotChangeQueryResultsOrLiteralValues() throws Exception {
        JSONArray rows = query("select id, ';' as marker from filter_fixture order by id; -- tail", null);
        Assertions.assertEquals(2, rows.size());
        Assertions.assertEquals(";", rows.getJSONObject(0).getString("marker"));
    }

    @Test
    void pagingAndTotalCountUseTheNormalizedStatementWithoutMutatingItsDefinition() throws Exception {
        String sql = "select id, name from filter_fixture order by id; /* tail ; */ -- end";
        JSONObject config = JSONObject.of("databaseId", service.getServiceId(), "querySql", sql,
            "isPaging", true, "isReturnPageInfo", true, "pageNo", 2, "pageSize", 1);
        OptNode node = new OptNode(JSONObject.of("id", "query", "type", "sqlQuery", "callParams", config));
        BizModel model = new BizModel();

        invoke(operation, model, node, new DataOptContext(Locale.CHINA));

        JSONObject page = Assertions.assertInstanceOf(JSONObject.class, model.getDataSet("query"));
        Assertions.assertEquals(2, page.getJSONArray("objList").getJSONObject(0).getIntValue("id"));
        Assertions.assertEquals(2, ((PageDesc) page.get("pageDesc")).getTotalRows());
        Assertions.assertEquals(sql, config.getString("querySql"));
    }

    @Test
    void conditionalSqlRemainsReadOnlyAfterBranchesAreTranslated() throws Exception {
        String sql = "select id, name from filter_fixture where 1=1 [name| and name=:name] order by id;";
        Assertions.assertEquals(2, query(sql, null, new JSONObject(), new DataOptContext(Locale.CHINA)).size());
        JSONArray rows = query(sql, null, JSONObject.of("name", "A"), new DataOptContext(Locale.CHINA));
        Assertions.assertEquals(1, rows.size());
        Assertions.assertEquals("A", rows.getJSONObject(0).getString("name"));
    }

    @Test
    void aTranslatedConditionalSelectIntoIsRejectedBeforeJdbcExecution() {
        String sql = "select id IN[copy|TO] copied_fixture from filter_fixture;";
        ObjectException rejected = Assertions.assertThrows(ObjectException.class,
            () -> query(sql, null, JSONObject.of("copy", true), new DataOptContext(Locale.CHINA)));
        Assertions.assertEquals(ObjectException.PARAMETER_NOT_CORRECT, rejected.getExceptionCode());
        Assertions.assertEquals(0, jdbc.queryForObject(
            "select count(*) from information_schema.tables where table_name='copied_fixture'", Integer.class));
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from filter_fixture", Integer.class));
    }

    @Test
    void querySplitForInBindsEquivalentNewStringArrayWithoutChangingTheFilter() throws Exception {
        jdbc.update("insert into filter_fixture values(3,'C')");
        String[] codes = new String[]{"A", "B"};
        JSONArray rows = query("select id, name from filter_fixture where 1=1 "
                + "[codes:(splitforin)codes| and name in (:codes)] order by id",
            null, JSONObject.of("codes", codes), new DataOptContext(Locale.CHINA));

        Assertions.assertEquals(2, rows.size());
        Assertions.assertEquals("A", rows.getJSONObject(0).getString("name"));
        Assertions.assertEquals("B", rows.getJSONObject(1).getString("name"));
        Assertions.assertArrayEquals(new String[]{"A", "B"}, codes);
    }

    @ParameterizedTest(name = "sqlRun batch={0}")
    @ValueSource(booleans = {false, true})
    void runSqlSplitForInUsesTheActualArrayBindingsInSingleAndBatchPaths(boolean batch) throws Exception {
        jdbc.update("insert into filter_fixture values(3,'C')");
        String sql = "update filter_fixture set name='changed' where 1=1 "
            + "[codes:(splitforin)codes| and name in (:codes)]";
        String[] first = batch ? new String[]{"A"} : new String[]{"A", "B"};
        Object parameters = batch
            ? JSONArray.of(JSONObject.of("codes", first), JSONObject.of("codes", new String[]{"B", "C"}))
            : JSONObject.of("codes", first);

        JSONObject result = runSql(sql, parameters, batch, new DataOptContext(Locale.CHINA));

        Assertions.assertEquals(batch ? 3 : 2, result.getIntValue("affectedRows"));
        Assertions.assertEquals(batch ? 3 : 2, jdbc.queryForObject(
            "select count(*) from filter_fixture where name='changed'", Integer.class));
        Assertions.assertEquals(batch ? "[[\"A\"],[\"B\",\"C\"]]" : "[\"A\",\"B\"]",
            JSONArray.toJSONString(result.get("parameters")));
        Assertions.assertArrayEquals(batch ? new String[]{"A"} : new String[]{"A", "B"}, first);
    }

    @Test
    void queryStillRejectsCallerOverrideOfNativeScopeBindings() {
        String sql = "select f.id, f.name from filter_fixture f where 1=1 {required filter_fixture:f}";
        String injectedName = enableScope(sql);
        ObjectException rejected = Assertions.assertThrows(ObjectException.class,
            () -> query(sql, null, JSONObject.of(injectedName, "B"), scopeContext("fixture-role")));

        Assertions.assertEquals(ResponseData.ERROR_PRECONDITION_FAILED, rejected.getExceptionCode());
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from filter_fixture", Integer.class));
    }

    @ParameterizedTest(name = "scope conflict batch={0}")
    @ValueSource(booleans = {false, true})
    void runSqlStillRejectsCallerOverrideOfNativeScopeBindingsBeforeWriting(boolean batch) {
        String sql = "update filter_fixture f set name='changed' where 1=1 {required filter_fixture:f}";
        String injectedName = enableScope(sql);
        JSONObject row = JSONObject.of(injectedName, "B");
        Object parameters = batch ? JSONArray.of(row) : row;
        ObjectException rejected = Assertions.assertThrows(ObjectException.class,
            () -> runSql(sql, parameters, batch, scopeContext("fixture-role")));

        Assertions.assertEquals(ResponseData.ERROR_PRECONDITION_FAILED, rejected.getExceptionCode());
        Assertions.assertEquals(0, jdbc.queryForObject(
            "select count(*) from filter_fixture where name='changed'", Integer.class));
    }

    @Test
    void explicitAllRemovesOnlyTheScopeRestrictionOnTheSameRequiredQuery() throws Exception {
        useStoredScopeGrants();
        String sql = "select f.name from filter_fixture f where 1=1 {required filter_fixture:f}";
        Assertions.assertEquals(List.of("A"), names(sql, "department"));
        Assertions.assertEquals(List.of("A", "B"), names(sql, "unrestricted"));
        Assertions.assertEquals(List.of("A", "B"), names(sql, "department", "unrestricted"));
        Assertions.assertEquals(List.of("B"), names(sql + " and f.id=2", "unrestricted"));
        Assertions.assertEquals(List.of(), names(sql + " and 0=1", "unrestricted"));
        // An 'all' value from a non-API grant or no scope grant cannot satisfy a required anchor.
        Assertions.assertEquals(List.of(), names(sql, "menu-only"));
        Assertions.assertEquals(List.of(), names(sql, "no-grant"));
        Assertions.assertEquals(List.of(), names(sql, "unconfigured"));
        Assertions.assertEquals(List.of(), names(sql));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void unrestrictedRunSqlStillBindsTheBusinessPredicate(boolean batch) throws Exception {
        useStoredScopeGrants();
        String sql = "update filter_fixture f set name=:label where f.id=:id {required filter_fixture:f}";
        JSONObject row = JSONObject.of("label", "changed", "id", 2);
        JSONObject result = runSql(sql, batch ? JSONArray.of(row) : row, batch, scopeContext("unrestricted"));
        Assertions.assertEquals(1, result.getIntValue("affectedRows"));
        Assertions.assertEquals(List.of("A", "changed"), jdbc.queryForList(
            "select name from filter_fixture order by id", String.class));
    }

    private List<String> names(String sql, String... roles) throws Exception {
        return queryNames(sql + " order by f.id", new JSONObject(), scopeContext(roles));
    }

    private List<String> queryNames(String sql, JSONObject params, DataOptContext context) throws Exception {
        return query(sql, null, params, context).toList(JSONObject.class)
            .stream().map(row -> row.getString("name")).toList();
    }

    @Test
    void requestAndUserPreferencesCannotImpersonateAnotherTenantInTheScope() throws Exception {
        useStoredScopeGrants();
        String sql = "select f.name from filter_fixture f where 1=1 {required filter_fixture:f}";
        JSONObject forgedTenant = JSONObject.of("topUnitCode", "B");
        Assertions.assertEquals(List.of("A"), queryNames(sql, forgedTenant, scopeContext("department")));

        DataOptContext session = scopeContext("department");
        UserInfo user = new UserInfo();
        user.setUserCode("user-a");
        session.setStackData(ConstantValue.SESSION_DATA_TAG, user);
        jdbc.update("insert into f_user_app_set_up (user_code, application_id, user_set_up) values (?,?,?)",
            "user-a", "fixture-app", forgedTenant.toJSONString());
        try (var directory = Mockito.mockStatic(CodeRepositoryUtil.class)) {
            directory.when(() -> CodeRepositoryUtil.listUserUnits("A", "user-a")).thenReturn(List.of());
            Assertions.assertEquals(List.of("A"), queryNames(sql, new JSONObject(), session));
        }
    }

    @Test
    void roleOnlyRequestCannotInventMembershipsButCustomScopeVariablesStillBind() throws Exception {
        useStoredScopeGrants();
        String sql = "select f.name from filter_fixture f where 1=1 {required filter_fixture:f}";
        jdbc.update("update f_opt_data_scope set filter_condition=? where opt_scope_code='own'",
            "[filter_fixture.name] in ({userUnits})");
        ObjectException denied = Assertions.assertThrows(ObjectException.class, () -> query(
            sql, null, JSONObject.of("userUnits", List.of("B")), scopeContext("department")));
        Assertions.assertEquals(ResponseData.ERROR_PRECONDITION_FAILED, denied.getExceptionCode());
        jdbc.update("update f_opt_data_scope set filter_condition=? where opt_scope_code='own'",
            "[filter_fixture.name] in ({userUnits++:descendants})");
        ObjectException forgedDescendants = Assertions.assertThrows(ObjectException.class, () -> query(
            sql, null, JSONObject.of("userUnits++", "B"), scopeContext("department")));
        Assertions.assertEquals(ResponseData.ERROR_PRECONDITION_FAILED, forgedDescendants.getExceptionCode());
        jdbc.update("update f_opt_data_scope set filter_condition=? where opt_scope_code='own'",
            "[filter_fixture.name] = {customRegion}");
        Assertions.assertEquals(List.of("B"),
            queryNames(sql, JSONObject.of("customRegion", "B"), scopeContext("department")));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void runSqlCannotOverrideTheEffectiveTenantInAFilteredStatement(boolean batch) throws Exception {
        useStoredScopeGrants();
        JSONObject row = JSONObject.of("label", "changed", "topUnitCode", "B");
        String sql = "update filter_fixture f set name=:label where 1=1 {required filter_fixture:f}";
        runSql(sql, batch ? JSONArray.of(row) : row, batch, scopeContext("department"));
        Assertions.assertEquals(List.of("changed", "B"), jdbc.queryForList(
            "select name from filter_fixture order by id", String.class));
    }

    private void useStoredScopeGrants() {
        jdbc.execute("create table f_role_power(role_code varchar(32), opt_api_id varchar(32),"
            + " power_type char(1), opt_scope_codes varchar(32))");
        jdbc.execute("create table f_opt_data_scope(opt_scope_code varchar(32), filter_condition varchar(100))");
        jdbc.execute("create table f_user_app_set_up(user_code varchar(32), application_id varchar(32),"
            + " user_set_up varchar(4000), last_update_time timestamp, primary key(user_code, application_id))");
        jdbc.update("insert into f_opt_data_scope values('own', '[filter_fixture.name] = {topUnitCode}')");
        jdbc.update("insert into f_role_power values ('department','fixture-api','A','own'),"
            + " ('unrestricted','fixture-api','A','all'), ('menu-only','fixture-api','M','all'),"
            + " ('unconfigured','fixture-api','A',null)");
        RolePowerDao roles = new RolePowerDao();
        roles.setDataSource(database);
        OptDataScopeDao filters = new OptDataScopeDao();
        filters.setDataSource(database);
        UserAppSetUpDao preferences = new UserAppSetUpDao();
        preferences.setDataSource(database);
        DataScopePowerManagerImpl scopes = new DataScopePowerManagerImpl();
        ReflectionTestUtils.setField(scopes, "rolePowerDao", roles);
        ReflectionTestUtils.setField(scopes, "optDataScopeDao", filters);
        ReflectionTestUtils.setField(scopes, "userAppSetUpDao", preferences);
        ReflectionTestUtils.setField(operation, "dataScopePowerManager", scopes);
        ReflectionTestUtils.setField(runOperation, "dataScopePowerManager", scopes);
    }

    private String enableScope(String sql) {
        List<String> filters = List.of("[filter_fixture.name] = {topUnitCode}");
        DataPowerFilter filter = new DataPowerFilter("A");
        filter.addSourceData("topUnitCode", "A");
        String injectedName = filter.translateQuery(sql, filters).getParams().keySet().iterator().next();
        Assertions.assertTrue(injectedName.startsWith("__rs_"));
        DataScopePowerManager scopes = Mockito.mock(DataScopePowerManager.class);
        Mockito.when(scopes.listRoleDataFiltersByApiId("A", List.of("fixture-role"), "fixture-api"))
            .thenReturn(new DataScopePowerManager.ApiScope(false, filters));
        Mockito.when(scopes.createUserDataPowerFilter(null, "A", "fixture-app")).thenReturn(filter);
        ReflectionTestUtils.setField(operation, "dataScopePowerManager", scopes);
        ReflectionTestUtils.setField(runOperation, "dataScopePowerManager", scopes);
        return injectedName;
    }

    private DataOptContext scopeContext(String... roles) {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("fixture-api");
        api.setApplicationId("fixture-app");
        api.setTopUnit("A");
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setOptApiInfo(api);
        context.setDataScopeRoleCodes(List.of(roles));
        return context;
    }
}
