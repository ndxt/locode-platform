package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Connection;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.*;

class DataServiceManagerRuntimeRefreshTest {

    @AfterEach
    void cleanup() {
        AbstractDBConnectPools.closeAllDataSources();
    }

    @Test
    void updateServiceRefreshesDatabasePoolWithoutController() throws Exception {
        DataService oldService = database("dde-fix-service-refresh", "old");
        try (Connection ignored = AbstractDBConnectPools.getDbcpConnect(oldService)) {
            // 建立旧版本池，随后由绕过 Controller 的 service update 触发 draining。
        }
        long oldVersion = current(oldService).version();

        DataService updated = database(oldService.getServiceId(), "new");
        updated.setPassword("new-secret");
        updated.getExtProps().put("maxActive", 3);
        DataServiceDao dao = mock(DataServiceDao.class);
        when(dao.getDataServiceById(oldService.getServiceId())).thenReturn(oldService);
        DataServiceManagerImpl manager = new DataServiceManagerImpl();
        ReflectionTestUtils.setField(manager, "dataServiceDao", dao);

        manager.updateService(updated);

        assertTrue(current(updated).version() > oldVersion);
        verify(dao).updateObject(updated);
    }

    @Test
    void deleteServiceDrainsDatabasePoolWhenCalledDirectly() throws Exception {
        DataService service = database("dde-fix-service-delete", "old");
        try (Connection ignored = AbstractDBConnectPools.getDbcpConnect(service)) {
            // 建立旧池
        }
        DataServiceDao dao = mock(DataServiceDao.class);
        when(dao.getDataServiceById(service.getServiceId())).thenReturn(service);
        DataServiceManagerImpl manager = new DataServiceManagerImpl();
        ReflectionTestUtils.setField(manager, "dataServiceDao", dao);

        manager.deleteService(service.getServiceId());

        assertTrue(AbstractDBConnectPools.snapshotPoolStatus().isEmpty());
        verify(dao).deleteObjectById(service.getServiceId());
    }

    @Test
    void typeSwitchDatabaseToRedisDrainsOldDatabasePool() throws Exception {
        DataService oldService = database("dde-fix-service-type", "old");
        try (Connection ignored = AbstractDBConnectPools.getDbcpConnect(oldService)) {
            // pool exists
        }
        DataService redisService = new DataService();
        redisService.setServiceId(oldService.getServiceId());
        redisService.setServiceType(DataService.TYPE_REDIS);
        redisService.setServiceUrl("127.0.0.1");
        redisService.setUsername("");
        redisService.setPassword("");
        redisService.setExtProps(JSONObject.of("database", 0));

        DataServiceDao dao = mock(DataServiceDao.class);
        when(dao.getDataServiceById(oldService.getServiceId())).thenReturn(oldService);
        DataServiceManagerImpl manager = new DataServiceManagerImpl();
        ReflectionTestUtils.setField(manager, "dataServiceDao", dao);

        manager.updateService(redisService);

        assertTrue(AbstractDBConnectPools.snapshotPoolStatus().isEmpty());
    }

    @Test
    void typeSwitchRedisToDatabaseLetsNextScopeUseNewDatabaseConfig() throws Exception {
        DataService oldRedis = new DataService();
        oldRedis.setServiceId("dde-fix-service-r2d");
        oldRedis.setServiceType(DataService.TYPE_REDIS);
        oldRedis.setServiceUrl("127.0.0.1");
        DataService newDatabase = database(oldRedis.getServiceId(), "new");

        DataServiceDao dao = mock(DataServiceDao.class);
        when(dao.getDataServiceById(oldRedis.getServiceId())).thenReturn(oldRedis);
        DataServiceManagerImpl manager = new DataServiceManagerImpl();
        ReflectionTestUtils.setField(manager, "dataServiceDao", dao);

        manager.updateService(newDatabase);
        try (Connection ignored = AbstractDBConnectPools.getDbcpConnect(newDatabase)) {
            assertFalse(AbstractDBConnectPools.snapshotPoolStatus().isEmpty());
        }
    }

    private static DataService database(String id, String suffix) {
        DataService service = new DataService();
        service.setServiceId(id);
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl("jdbc:h2:mem:" + id + "_" + suffix + ";DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        service.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 2,
            "connectionTimeout", 500));
        return service;
    }

    private static AbstractDBConnectPools.PoolStatus current(DataService service) {
        return AbstractDBConnectPools.snapshotPoolStatus().get(service.getServiceId());
    }
}
