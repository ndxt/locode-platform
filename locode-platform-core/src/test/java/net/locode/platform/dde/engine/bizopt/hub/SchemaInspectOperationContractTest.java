package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.springframework.context.MessageSource;
import org.springframework.context.support.ResourceBundleMessageSource;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.mockito.Mockito.*;

/**
 * schemaInspect 算子级契约测试：参数、资源、类型与租户授权校验，以及 requiredCatalogs
 * 的默认兼容行为（fetchConnect 后用 mock DatabaseMetaData 断言是否枚举 catalog）。
 * <p>fetchConnect 之前的纯逻辑拒绝路径用 mock MetaDataCache；requiredCatalogs 默认兼容行为
 * 用 mockStatic 注入 mock Connection/DatabaseMetaData，证明省略或传空时不调用 getCatalogs()。
 * 真实 JDBC 元数据采集（表/列/外键/索引/截断规模）仍需集成环境，不在本类范围。
 *
 * @author codefan
 */
class SchemaInspectOperationContractTest {

    @Test
    void rejectsBlankDatabaseId() throws Exception {
        ResponseData rd = runInspect(new JSONObject(), mock(MetaDataCache.class), context());
        assertNotEquals(ResponseData.RESULT_OK, rd.getCode(), "databaseId 必填");
    }

    @Test
    void rejectsOutOfRangeMaxObjects() throws Exception {
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        params.put("maxObjects", 0);

        ResponseData rd = runInspect(params, mock(MetaDataCache.class), context());
        assertNotEquals(ResponseData.RESULT_OK, rd.getCode(), "maxObjects 必须在 1~2000 之间");
    }

    @Test
    void rejectsOutOfRangeMaxDetailsPerObject() throws Exception {
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        params.put("maxDetailsPerObject", 0);

        ResponseData rd = runInspect(params, mock(MetaDataCache.class), context());
        assertNotEquals(ResponseData.RESULT_OK, rd.getCode(), "maxDetailsPerObject 必须在 1~5000 之间");
    }

    @Test
    void rejectsOutOfRangeMaxFlatDetails() throws Exception {
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        params.put("flattenDetails", true);
        params.put("maxFlatDetails", 0);

        ResponseData rd = runInspect(params, mock(MetaDataCache.class), context());
        assertNotEquals(ResponseData.RESULT_OK, rd.getCode(), "maxFlatDetails 必须为正数");
    }

    @Test
    void flattenDetailsKeepsDefaultOutputContractWithoutConnection() throws Exception {
        // flattenDetails 是可选增强；默认参数校验在资源查找前完成，旧 flow 不需要该参数。
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService("db1")).thenReturn(null);

        ResponseData rd = runInspect(params, cache, context());
        assertNotEquals(ResponseData.RESULT_OK, rd.getCode());
        verify(cache).getDataService("db1");
    }

    @Test
    void defaultContractDoesNotRequireFlatDetailLimit() throws Exception {
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        params.put("maxFlatDetails", 0);
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService("db1")).thenReturn(null);

        ResponseData rd = runInspect(params, cache, context());
        assertNotEquals(ResponseData.RESULT_OK, rd.getCode());
        verify(cache).getDataService("db1");
    }

    @Test
    void rejectsMissingResource() throws Exception {
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService("db1")).thenReturn(null);

        ResponseData rd = runInspect(params, cache, context());
        assertNotEquals(ResponseData.RESULT_OK, rd.getCode(), "资源不存在应拒绝，不进入连接");
    }

    @Test
    void rejectsNonDatabaseServiceType() throws Exception {
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        MetaDataCache cache = mock(MetaDataCache.class);
        DataService ds = new DataService();
        ds.setServiceType("F");
        when(cache.getDataService("db1")).thenReturn(ds);

        ResponseData rd = runInspect(params, cache, context());
        assertNotEquals(ResponseData.RESULT_OK, rd.getCode(), "非关系型数据库资源应拒绝");
    }

    @Test
    void rejectsCrossTenantAccess() throws Exception {
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        MetaDataCache cache = mock(MetaDataCache.class);
        DataService ds = new DataService();
        ds.setServiceType(DataService.TYPE_DATABASE);
        ds.setTopUnit("T2");
        when(cache.getDataService("db1")).thenReturn(ds);

        ResponseData rd = runInspect(params, cache, contextWithTopUnit("T1"));
        assertEquals(ResponseData.ERROR_BAD_PROCESS_DATASCOPE, rd.getCode(),
            "跨租户资源应被数据权限拦截，不进入连接");
    }

    @Test
    void acceptsRequiredCatalogListUntilResourceValidation() throws Exception {
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        params.put("requiredCatalogs", "catalog_a,catalog_b");
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService("db1")).thenReturn(null);

        ResponseData rd = runInspect(params, cache, context());
        assertNotEquals(ResponseData.RESULT_OK, rd.getCode());
        verify(cache).getDataService("db1");
    }

    @Test
    void omitRequiredCatalogsDoesNotEnumerateCatalogs() throws Exception {
        // 省略 requiredCatalogs 时，schemaInspect 不得调用 DatabaseMetaData.getCatalogs()，
        // 保持未声明必需 catalog 时的性能与驱动兼容性（部分驱动/账号无权枚举 catalog）。
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        DatabaseMetaData md = newInspectMetaDataMock();

        ResponseData rd = runInspectWithConnection(params, md);

        assertEquals(ResponseData.RESULT_OK, rd.getCode(),
            "省略 requiredCatalogs 不应导致探查失败: " + rd.getMessage());
        verify(md, never()).getCatalogs();
    }

    @Test
    void blankRequiredCatalogsDoesNotEnumerateCatalogs() throws Exception {
        // 仅含空白的 requiredCatalogs 经 normalize 后等价于未声明，同样不得枚举 catalog。
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        params.put("requiredCatalogs", " , ");
        DatabaseMetaData md = newInspectMetaDataMock();

        ResponseData rd = runInspectWithConnection(params, md);

        assertEquals(ResponseData.RESULT_OK, rd.getCode(),
            "空白 requiredCatalogs 不应导致探查失败: " + rd.getMessage());
        verify(md, never()).getCatalogs();
    }

    @Test
    void declaredRequiredCatalogsEnumeratesCatalogs() throws Exception {
        // 只有声明非空 requiredCatalogs 时才枚举 JDBC catalog，用于区分
        // “可见但无匹配对象”与“当前账号权限不可见”，缺失项进入 inaccessibleObjects。
        JSONObject params = new JSONObject();
        params.put("databaseId", "db1");
        params.put("requiredCatalogs", "catalog_a,catalog_b");
        DatabaseMetaData md = newInspectMetaDataMock();
        ResultSet catalogs = emptyResultSet();
        when(md.getCatalogs()).thenReturn(catalogs);

        ResponseData rd = runInspectWithConnection(params, md);

        assertEquals(ResponseData.RESULT_OK, rd.getCode(),
            "声明 requiredCatalogs 不应导致探查失败: " + rd.getMessage());
        verify(md, times(1)).getCatalogs();
    }

    // ---- 辅助 ----

    private ResponseData runInspect(JSONObject params, MetaDataCache cache, DataOptContext ctx) throws Exception {
        return new SchemaInspectOperation(cache, ddeMessageSource()).runOpt(new BizModel(), node(params), ctx);
    }

    /** 构造一个返回空对象集合的 DatabaseMetaData mock，便于聚焦 catalog 枚举行为。 */
    private static DatabaseMetaData newInspectMetaDataMock() throws SQLException {
        DatabaseMetaData md = mock(DatabaseMetaData.class);
        when(md.getDatabaseProductName()).thenReturn("MockDB");
        ResultSet tables = emptyResultSet();
        when(md.getTables(any(), any(), any(), any())).thenReturn(tables);
        return md;
    }

    /**
     * 用 mockStatic 注入 mock Connection/DatabaseMetaData，执行到 runOpt 的 JDBC 元数据采集阶段；
     * topUnit 与 DataService 一致以通过租户授权并进入 fetchConnect。
     */
    private ResponseData runInspectWithConnection(JSONObject params, DatabaseMetaData md) throws Exception {
        DataService ds = new DataService();
        ds.setServiceType(DataService.TYPE_DATABASE);
        ds.setTopUnit("T1");
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService("db1")).thenReturn(ds);

        Connection conn = mock(Connection.class);
        when(conn.getMetaData()).thenReturn(md);

        try (MockedStatic<AbstractSourceConnectThreadHolder> mocked =
                 mockStatic(AbstractSourceConnectThreadHolder.class)) {
            mocked.when(() -> AbstractSourceConnectThreadHolder.fetchConnect(any(DataService.class)))
                .thenReturn(conn);
            return new SchemaInspectOperation(cache, ddeMessageSource())
                .runOpt(new BizModel(), node(params), contextWithTopUnit("T1"));
        }
    }

    private static ResultSet emptyResultSet() throws SQLException {
        ResultSet rs = mock(ResultSet.class);
        when(rs.next()).thenReturn(false);
        return rs;
    }

    private static DataOptContext context() {
        return new DataOptContext(Locale.CHINA);
    }

    /** 构造绑定了 topUnit（通过 optApiInfo）的上下文，用于租户授权校验。 */
    private static DataOptContext contextWithTopUnit(String topUnit) {
        DataOptContext ctx = context();
        IOptApiInfo optApi = mock(IOptApiInfo.class);
        lenient().when(optApi.getTopUnit()).thenReturn(topUnit);
        ctx.setOptApiInfo(optApi);
        return ctx;
    }

    private static OptNode node(JSONObject callParams) {
        JSONObject node = new JSONObject();
        node.put("id", "schemaInspect-node");
        node.put("type", "schemaInspect");
        node.put("name", "schemaInspect");
        node.put("exceptionAsError", true);
        node.put("callParams", callParams);
        return new OptNode(node);
    }

    private static MessageSource ddeMessageSource() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("i18n/dde");
        source.setDefaultEncoding("UTF-8");
        // 测试仅加载单 bundle；生产环境由聚合 MessageSource 解析通用错误码。
        // 找不到 key 时返回 code 本身，使参数校验拒绝路径可被断言，而非抛 NoSuchMessageException。
        source.setUseCodeAsDefaultMessage(true);
        return source;
    }
}
