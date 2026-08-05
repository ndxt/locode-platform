package net.locode.platform.resource.transaction;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.impl.DataSchemaServiceImpl;
import net.locode.platform.resource.service.impl.MetaObjectServiceImpl;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Locale;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** 低层动态 JDBC 入口及元数据服务的活动 scope 契约。 */
class ActiveScopeContractTest {

    @Test
    void lowLevelFetchRejectsMissingScope() {
        assertThrows(IllegalStateException.class,
            () -> AbstractSourceConnectThreadHolder.fetchConnect(h2Service()));
    }

    @Test
    void dataSchemaGenerateSqlFieldsRequiresScope() {
        DataService service = h2Service();
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService(service.getServiceId())).thenReturn(service);
        DataSchemaServiceImpl schema = new DataSchemaServiceImpl();
        ReflectionTestUtils.setField(schema, "metaDataCache", cache);

        assertThrows(IllegalStateException.class,
            () -> schema.generateSqlFields(service.getServiceId(), "select 1", Map.of()));
    }

    @Test
    void metaObjectQueryDatasRequiresScope() {
        DataService service = h2Service();
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService(service.getServiceId())).thenReturn(service);
        MetaObjectServiceImpl metaObject = new MetaObjectServiceImpl();
        ReflectionTestUtils.setField(metaObject, "metaDataCache", cache);

        assertThrows(IllegalStateException.class,
            () -> metaObject.queryDatas(service.getServiceId(), "select 1", Map.of()));
    }

    private static DataService h2Service() {
        DataService service = new DataService();
        service.setServiceId("dde-fix-scope-contract");
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl("jdbc:h2:mem:dde_fix_scope_contract;DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        service.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 1));
        return service;
    }
}
