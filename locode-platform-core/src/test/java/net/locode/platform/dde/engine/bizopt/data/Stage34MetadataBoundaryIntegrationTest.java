package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.engine.bizopt.hub.SchemaInspectOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** M3.1 外部边界：跨 catalog、最小权限可见性和 1K/2K 对象资源基线。 */
@Tag("middle-platform")
class Stage34MetadataBoundaryIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String SERVICE_ID = "dde-m31-boundary";
    private static final String USER_SERVICE_ID = "dde-m31-boundary-limited";
    private static final String CATALOG_A = "dde_m31_catalog_a";
    private static final String CATALOG_B = "dde_m31_catalog_b";
    private static final String LARGE_CATALOG = "dde_m31_catalog_large";
    private static final String OBJECT_PATTERN = "dde_m31_%";
    private static final String LIMITED_USER = "dde_m31_limited";
    private DataService rootService;

    @BeforeEach
    void setup() throws Exception {
        rootService = newDataService(SERVICE_ID, 20);
        rootService.setTopUnit("system");
        cleanup();
        executeRoot("create database " + CATALOG_A);
        executeRoot("create database " + CATALOG_B);
        executeRoot("create database " + LARGE_CATALOG);
        executeRoot("create table " + CATALOG_A + ".dde_m31_same_name (id bigint primary key, value_a varchar(32))");
        executeRoot("create table " + CATALOG_B + ".dde_m31_same_name (id bigint primary key, value_b varchar(32))");
    }

    @AfterEach
    void teardown() {
        cleanup();
    }

    @Test
    void crossCatalogObjectsRemainDistinctAndRequiredCatalogsAreVisible() throws Exception {
        JSONObject output = inspect(rootService, new JSONObject()
            .fluentPut("databaseId", SERVICE_ID)
            .fluentPut("catalog", null)
            .fluentPut("schema", null)
            .fluentPut("objectName", "dde_m31_same_name")
            .fluentPut("objectTypes", "TABLE")
            .fluentPut("requiredCatalogs", List.of(CATALOG_A, CATALOG_B))
            .fluentPut("maxObjects", 10)
            .fluentPut("maxDetailsPerObject", 10)
            .fluentPut("includeIndexes", true)
            .fluentPut("includeForeignKeys", false));

        JSONArray tables = output.getJSONArray("tables");
        assertEquals(2, tables.size(), "两个 catalog 中的同名对象都必须可见");
        assertTrue(output.getJSONObject("summary").getBooleanValue("totalKnown"));
        assertEquals(0, output.getJSONObject("summary").getIntValue("inaccessibleCount"));
        assertTrue(tables.stream().map(value -> ((JSONObject) value).getString("catalog"))
            .anyMatch(CATALOG_A::equals));
        assertTrue(tables.stream().map(value -> ((JSONObject) value).getString("catalog"))
            .anyMatch(CATALOG_B::equals));
    }

    @Test
    void limitedAccountCannotTurnInvisibleRequiredCatalogIntoSuccessfulCompleteScan() throws Exception {
        String password = "DdeM31_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16) + "!";
        createLimitedUser(password);
        DataService limited = newDataServiceWithCredentials(USER_SERVICE_ID, 5, LIMITED_USER, password);
        limited.setServiceUrl(jdbcUrlForCatalog(CATALOG_A));
        limited.setTopUnit("system");
        JSONObject output = inspect(limited, new JSONObject()
            .fluentPut("databaseId", USER_SERVICE_ID)
            .fluentPut("catalog", null)
            .fluentPut("schema", null)
            .fluentPut("objectName", "dde_m31_same_name")
            .fluentPut("objectTypes", "TABLE")
            .fluentPut("requiredCatalogs", List.of(CATALOG_A, CATALOG_B))
            .fluentPut("maxObjects", 10)
            .fluentPut("maxDetailsPerObject", 10));

        JSONObject summary = output.getJSONObject("summary");
        assertFalse(summary.getBooleanValue("totalKnown"),
            "调用方声明的必需 catalog 不可见时不能发布为完整扫描");
        assertEquals(1, summary.getIntValue("inaccessibleCount"));
        JSONArray issues = summary.getJSONArray("inaccessibleObjects");
        assertTrue(issues.stream().map(value -> (JSONObject) value)
            .anyMatch(issue -> CATALOG_B.equals(issue.getString("name"))
                && "catalog".equals(issue.getString("part"))));
        assertEquals(1, output.getJSONArray("tables").size(), "最小权限账号只应看到获授权 catalog");
    }

    @Test
    void metadataInspectRecordsOneThousandAndTwoThousandObjectResourceBaselines() throws Exception {
        seedLargeCatalog(2_000);
        ResourceSample oneThousand = inspectResource(1_000);
        ResourceSample twoThousand = inspectResource(2_000);

        assertEquals(1_000, oneThousand.rows());
        assertEquals(2_000, twoThousand.rows());
        assertTrue(oneThousand.elapsedMs() < 30_000, "1K 对象探查应在 30s 内结束");
        assertTrue(twoThousand.elapsedMs() < 30_000, "2K 对象探查应在 30s 内结束");
        System.out.println("[M3.1 metadata resource] 1K elapsedMs=" + oneThousand.elapsedMs()
            + " memDeltaKB=" + oneThousand.memDeltaKb() + "; 2K elapsedMs="
            + twoThousand.elapsedMs() + " memDeltaKB=" + twoThousand.memDeltaKb());
    }

    @Test
    void tenThousandObjectsCanBeCoveredByProjectShardsWithoutRaisingOperatorLimit() throws Exception {
        seedLargeCatalog(10_000);
        long before = PerformanceSampler.memoryAfterGc();
        long started = System.nanoTime();
        Set<String> objectNames = new HashSet<>();
        for (int shard = 0; shard < 5; shard++) {
            JSONObject output = inspect(rootService, new JSONObject()
                .fluentPut("databaseId", SERVICE_ID)
                .fluentPut("catalog", LARGE_CATALOG)
                .fluentPut("schema", null)
                .fluentPut("objectName", "dde_m31_s" + shard + "_%")
                .fluentPut("objectTypes", "TABLE")
                .fluentPut("maxObjects", 2_000)
                .fluentPut("maxDetailsPerObject", 1)
                .fluentPut("includeColumns", false)
                .fluentPut("includeIndexes", false)
                .fluentPut("includeForeignKeys", false));
            assertFalse(output.getBooleanValue("truncated"), "每个项目分片都必须保持在 2K 硬上限内");
            JSONArray tables = output.getJSONArray("tables");
            assertEquals(2_000, tables.size(), "每个分片应精确覆盖 2K 对象");
            for (Object value : tables) {
                JSONObject table = (JSONObject) value;
                assertEquals(LARGE_CATALOG, table.getString("catalog"));
                assertTrue(objectNames.add(table.getString("name")), "分片之间不得重复对象");
            }
        }
        long elapsedMs = (System.nanoTime() - started) / 1_000_000;
        long after = PerformanceSampler.memoryAfterGc();
        assertEquals(10_000, objectNames.size(), "五个白名单分片应覆盖全部 10K 对象");
        assertTrue(elapsedMs < 30_000, "10K 分片探查应在 30s 内结束，实际 " + elapsedMs + "ms");
        System.out.println("[M3.1 metadata sharded 10K] rows=" + objectNames.size()
            + " shards=5 elapsedMs=" + elapsedMs + " memDeltaKB=" + ((after - before) / 1024));
    }

    private ResourceSample inspectResource(int maxObjects) throws Exception {
        long before = PerformanceSampler.memoryAfterGc();
        long started = System.nanoTime();
        JSONObject output = inspect(rootService, new JSONObject()
            .fluentPut("databaseId", SERVICE_ID)
            .fluentPut("catalog", LARGE_CATALOG)
            .fluentPut("schema", null)
            .fluentPut("objectName", OBJECT_PATTERN)
            .fluentPut("objectTypes", "TABLE")
            .fluentPut("maxObjects", maxObjects)
            .fluentPut("maxDetailsPerObject", 1)
            .fluentPut("includeColumns", false)
            .fluentPut("includeIndexes", false)
            .fluentPut("includeForeignKeys", false));
        long elapsedMs = (System.nanoTime() - started) / 1_000_000;
        long after = PerformanceSampler.memoryAfterGc();
        return new ResourceSample(output.getJSONArray("tables").size(), elapsedMs, (after - before) / 1024);
    }

    private JSONObject inspect(DataService service, JSONObject params) throws Exception {
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService(params.getString("databaseId"))).thenReturn(service);
        BizModel model = new BizModel();
        DataOptContext context = new DataOptContext(Locale.CHINA);
        IOptApiInfo api = mock(IOptApiInfo.class);
        when(api.getTopUnit()).thenReturn("system");
        context.setOptApiInfo(api);
        ResponseData response = runInScope(new SchemaInspectOperation(cache, messageSource()), model,
            node("inspect", "schemaInspect", params), context);
        assertEquals(ResponseData.RESULT_OK, response.getCode(), response::getMessage);
        return (JSONObject) model.getDataSet("inspect");
    }

    private void seedLargeCatalog(int count) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(rootService);
             Statement statement = connection.createStatement()) {
            for (int i = 1; i <= count; i++) {
                statement.addBatch("create table " + LARGE_CATALOG + "." + largeObjectName(i)
                    + " (id bigint primary key)");
                if (i % 100 == 0) statement.executeBatch();
            }
            statement.executeBatch();
            connection.commit();
        }
    }

    private static String largeObjectName(int oneBasedIndex) {
        int zeroBased = oneBasedIndex - 1;
        return "dde_m31_s" + (zeroBased / 2_000) + "_object_"
            + String.format("%04d", (zeroBased % 2_000) + 1);
    }

    private void createLimitedUser(String password) throws SQLException {
        executeRoot("drop user if exists '" + LIMITED_USER + "'@'%'");
        executeRoot("create user '" + LIMITED_USER + "'@'%' identified by '" + password + "'");
        executeRoot("grant select on " + CATALOG_A + ".* to '" + LIMITED_USER + "'@'%'");
    }

    private void executeRoot(String sql) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(rootService);
             Statement statement = connection.createStatement()) {
            statement.execute(sql);
            connection.commit();
        }
    }

    private static String jdbcUrlForCatalog(String catalog) {
        int question = MYSQL_URL.indexOf('?');
        String base = question < 0 ? MYSQL_URL : MYSQL_URL.substring(0, question);
        int slash = base.lastIndexOf('/');
        return base.substring(0, slash + 1) + catalog
            + (question < 0 ? "" : MYSQL_URL.substring(question));
    }

    private void cleanup() {
        if (rootService == null) return;
        try {
            AbstractDBConnectPools.closeAllDataSources();
            executeRoot("drop user if exists '" + LIMITED_USER + "'@'%'");
            executeRoot("drop database if exists " + CATALOG_A);
            executeRoot("drop database if exists " + CATALOG_B);
            executeRoot("drop database if exists " + LARGE_CATALOG);
        } catch (Exception exception) {
            fail("M3.1 边界 fixture 清理失败", exception);
        }
    }

    private record ResourceSample(int rows, long elapsedMs, long memDeltaKb) {
    }
}
