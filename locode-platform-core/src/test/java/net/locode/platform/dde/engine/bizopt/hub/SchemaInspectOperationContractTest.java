package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import org.junit.jupiter.api.Test;
import org.springframework.context.MessageSource;
import org.springframework.context.support.ResourceBundleMessageSource;

import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.mockito.Mockito.*;

/**
 * schemaInspect 算子级契约测试：参数、资源、类型与租户授权校验。
 * <p>仅覆盖 {@code fetchConnect} 之前的纯逻辑拒绝路径，不依赖真实数据库连接。
 * 真实 JDBC 元数据采集（表/列/外键/索引/截断）需集成环境，不在本类范围。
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

    // ---- 辅助 ----

    private ResponseData runInspect(JSONObject params, MetaDataCache cache, DataOptContext ctx) throws Exception {
        return new SchemaInspectOperation(cache, ddeMessageSource()).runOpt(new BizModel(), node(params), ctx);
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
