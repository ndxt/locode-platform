package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionScope;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Locale;
import java.util.UUID;

/** Actual sqlQuery parameter conversion and JDBC execution share an isolated local H2 database. */
class QuerySqlEmptyFiltersH2Test {
    private DataService service;
    private SingleConnectionDataSource database;
    private JdbcTemplate jdbc;
    private QuerySqlOperation operation;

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
    }

    @AfterEach
    void close() {
        if (service != null) AbstractDBConnectPools.delDataSource(service);
        if (jdbc != null) jdbc.execute("shutdown");
        if (database != null) database.destroy();
    }

    private JSONArray query(String sql, Object filters) throws Exception {
        JSONObject config = JSONObject.of("databaseId", service.getServiceId(), "querySql", sql,
                "queryParams", new JSONArray(), "extraFilters", filters);
        OptNode node = new OptNode(JSONObject.of("id", "query", "type", "sqlQuery", "callParams", config));
        BizModel model = new BizModel();
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            ResponseData response = operation.runOpt(model, node, new DataOptContext(Locale.CHINA));
            Assertions.assertEquals(ResponseData.RESULT_OK, response.getCode());
            JSONArray result = Assertions.assertInstanceOf(JSONArray.class, model.getDataSet("query"));
            scope.commit();
            return result;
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
}
