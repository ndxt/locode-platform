package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.bizopt.data.QuerySqlOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.DriverManager;
import java.util.Locale;
import java.util.UUID;

/** Execute the exact publishable graphs with the real SQL operator and isolated H2 data. */
class PilotStatisticsIntegrationTest {
    private DataService service;
    private BizOptFlowImpl engine;
    private JSONArray artifacts;

    @BeforeEach
    void setup() throws Exception {
        try (var input = getClass().getResourceAsStream("/business-assistant/p0-statistics-apis.json")) {
            Assertions.assertNotNull(input);
            artifacts = JSON.parseObject(new String(input.readAllBytes(), StandardCharsets.UTF_8))
                .getJSONArray("artifacts");
        }
        service = new DataService();
        service.setServiceId("stats-" + UUID.randomUUID());
        service.setServiceName(service.getServiceId());
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl("jdbc:h2:mem:" + service.getServiceId() + ";DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        service.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 2));
        try (var connection = DriverManager.getConnection(service.getServiceUrl(), "sa", ""); var sql = connection.createStatement()) {
            sql.execute("create table p2_purpose_request(request_id varchar(32) primary key, applicant_id varchar(32), department varchar(80), requested_at timestamp, review_state varchar(20))");
            sql.execute("create table p2_purpose_line(line_id varchar(32) primary key, request_id varchar(32), product_name varchar(80), quantity decimal(18,2))");
            sql.execute("insert into p2_purpose_request values ('r1','A','Dept','2026-09-01 00:00:00','approved'), ('r2','A','Dept','2026-09-02 23:59:59','pending'), ('old','A','Dept','2026-08-31 23:59:59','approved'), ('end','A','Dept','2026-09-03 00:00:00','approved'), ('other','B','Other','2026-09-01 12:00:00','approved')");
            sql.execute("insert into p2_purpose_line values ('l1','r1','Oil',10.11),('l2','r1','Oil',20.22),('l3','r2','Oil variant',0.67),('l4','old','Oil',88),('l5','end','Oil',99),('l6','other','Oil',1000)");
        }
        var messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/dde");
        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        Mockito.when(cache.getDataService(service.getServiceId())).thenReturn(service);
        QuerySqlOperation query = new QuerySqlOperation();
        ReflectionTestUtils.setField(query, "metaDataCache", cache);
        ReflectionTestUtils.setField(query, "messageSource", messages);
        ReflectionTestUtils.setField(query, "dataScopePowerManager", Mockito.mock(DataScopePowerManager.class));
        engine = new BizOptFlowImpl();
        ReflectionTestUtils.setField(engine, "messageSource", messages);
        engine.init();
        engine.registerOperation("sqlQuery", query);
    }

    @AfterEach
    void cleanup() throws Exception {
        AbstractDBConnectPools.closeAllDataSources();
        if (service != null) try (var connection = DriverManager.getConnection(service.getServiceUrl(), "sa", ""); var sql = connection.createStatement()) {
            sql.execute("shutdown");
        }
    }

    private JSONObject params() {
        return JSONObject.of("fromDate", "2026-09-01", "toDate", "2026-09-03", "reviewState", "all", "dimension", "product",
            "queryOwner", "B", "applicantId", "B", "__session_user", JSONObject.of("userCode", "B"));
    }

    private DataOptResult run(String key, String user, JSONObject params) throws Exception {
        JSONObject artifact = artifacts.toJavaList(JSONObject.class).stream().filter(item -> key.equals(item.getString("key"))).findFirst().orElseThrow();
        OptApiInfo api = JSON.parseObject(artifact.toJSONString(), OptApiInfo.class);
        for (Object item : api.getDataOptDescJson().getJSONArray("nodes")) {
            JSONObject node = (JSONObject) item;
            if ("sqlQuery".equals(node.getString("type"))) node.getJSONObject("callParams").put("databaseId", service.getServiceId());
        }
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setStackData("__session_user", JSONObject.of("userCode", user));
        context.setStackData("__request_params", params);
        return engine.run(api, context);
    }

    private JSONObject success(String key, String user, JSONObject params) throws Exception {
        DataOptResult result = run(key, user, params);
        Assertions.assertNull(result.getLastError(), () -> JSON.toJSONString(result.getLastError()));
        return JSON.parseObject(JSON.toJSONString(result.getResultData()));
    }

    @Test
    void publishedToolContractsHaveRequiredInputsAndReadOnlySemantics() {
        for (JSONObject artifact : artifacts.toJavaList(JSONObject.class)) {
            JSONObject tool = McpToolBuilder.buildFull(artifact);
            Assertions.assertTrue(tool.getJSONObject("annotations").getBooleanValue("readOnlyHint"));
            Assertions.assertTrue(tool.getJSONObject("_meta").getJSONArray("contractWarnings").isEmpty());
            JSONObject input = tool.getJSONObject("inputSchema");
            Assertions.assertEquals("dimension".equals(artifact.getString("key")) ? 4 : 3, input.getJSONArray("required").size());
            Assertions.assertEquals(5, input.getJSONObject("properties").getJSONObject("reviewState").getJSONArray("enum").size());
            Assertions.assertNotNull(tool.getJSONObject("outputSchema").getJSONObject("properties").getJSONObject("data").getJSONObject("properties").getJSONObject("truncated"));
        }
    }

    @Test
    void countsHeadersOnceAndBindsOwnerFromSessionWithHalfOpenDates() throws Exception {
        JSONObject data = success("status", "A", params());
        Assertions.assertEquals(JSONArray.of(JSONObject.of("dimensionValue", "approved", "value", 1), JSONObject.of("dimensionValue", "pending", "value", 1)), data.getJSONArray("rows"));
        Assertions.assertEquals(2, data.getIntValue("totalGroups"));
        Assertions.assertFalse(data.getBooleanValue("truncated"));
        Assertions.assertEquals(1, success("status", "B", params()).getJSONArray("rows").getJSONObject(0).getIntValue("value"));
    }

    @Test
    void sumsLinesExactlyAndFiltersStateWithoutTreatingApprovedAsOutbound() throws Exception {
        JSONObject data = success("daily", "A", params());
        JSONArray rows = data.getJSONArray("rows");
        Assertions.assertEquals(2, rows.size());
        Assertions.assertEquals("2026-09-01", rows.getJSONObject(0).getString("dimensionValue"));
        Assertions.assertEquals(0, new BigDecimal("30.33").compareTo(rows.getJSONObject(0).getBigDecimal("value")));
        Assertions.assertEquals(0, new BigDecimal("0.67").compareTo(rows.getJSONObject(1).getBigDecimal("value")));
        JSONObject params = params();
        params.put("reviewState", "approved");
        Assertions.assertEquals(1, success("daily", "A", params).getJSONArray("rows").size());
        Assertions.assertEquals("requestedQuantity", data.getString("metric"));
    }

    @Test
    void emptyPeriodsStayEmptyAndNamesAreNotMerged() throws Exception {
        JSONObject params = params();
        JSONObject data = success("dimension", "A", params);
        Assertions.assertEquals(2, data.getJSONArray("rows").size());
        params.put("dimension", "department");
        data = success("dimension", "A", params);
        Assertions.assertEquals(1, data.getJSONArray("rows").size());
        Assertions.assertEquals(0, new BigDecimal("31.00").compareTo(data.getJSONArray("rows").getJSONObject(0).getBigDecimal("value")));
        params.put("fromDate", "2099-01-01");
        params.put("toDate", "2099-01-02");
        for (String key : new String[]{"status", "daily", "dimension"}) {
            data = success(key, "A", params);
            Assertions.assertTrue(data.getJSONArray("rows").isEmpty());
            Assertions.assertEquals(0, data.getIntValue("totalGroups"));
        }
    }

    @Test
    void topTwentyReportsGroupCountAndTruncation() throws Exception {
        try (var connection = DriverManager.getConnection(service.getServiceUrl(), "sa", ""); var sql = connection.prepareStatement("insert into p2_purpose_line values (?, 'r1', ?, 1.00)")) {
            for (int i = 0; i < 25; i++) { sql.setString(1, "extra" + i); sql.setString(2, "product" + i); sql.executeUpdate(); }
        }
        JSONObject data = success("dimension", "A", params());
        Assertions.assertEquals(20, data.getJSONArray("rows").size());
        Assertions.assertEquals(27, data.getIntValue("totalGroups"));
        Assertions.assertTrue(data.getBooleanValue("truncated"));
    }

    @Test
    void rejectsInvalidDatesExcessiveRangesStatesAndDimensions() throws Exception {
        for (JSONObject change : new JSONObject[]{JSONObject.of("fromDate", "2026-02-30"), JSONObject.of("toDate", "2026-09-01"),
            JSONObject.of("fromDate", "2024-01-01"), JSONObject.of("reviewState", "approved' or 1=1 --"),
            JSONObject.of("dimension", "applicant_id"), JSONObject.of("reviewState", ""), JSONObject.of("fromDate", "")}) {
            JSONObject params = params();
            params.putAll(change);
            DataOptResult result = run("dimension", "A", params);
            Assertions.assertNotNull(result.getLastError(), change.toJSONString());
        }
        Assertions.assertNotNull(run("status", "", params()).getLastError());
    }
}
