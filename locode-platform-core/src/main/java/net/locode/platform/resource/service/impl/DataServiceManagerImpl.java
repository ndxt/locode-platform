package net.locode.platform.resource.service.impl;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.DataServiceManager;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractRedisConnectPools;
import net.locode.platform.system.service.TenantManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.List;
import java.util.Map;

@Service("dataServiceManager")
@Transactional
public class DataServiceManagerImpl implements DataServiceManager {

    @Autowired
    private DataServiceDao dataServiceDao;

    @Autowired
    private TenantManager tenantManager;

    @Autowired
    private MetaDataCache metaDataCache;

    @Override
    public void saveNewService(DataService dataService) {
        tenantManager.assertCanCreateResource(dataService.getTopUnit(), "S");
        dataServiceDao.saveNewObject(dataService);
        evictResourceAfterCommit(dataService.getServiceId());
    }

    @Override
    public DataService getDataService(String serviceId) {
        return dataServiceDao.getDataServiceById(serviceId);
    }

    @Override
    public void updateService(DataService dataService) {
        DataService previous = dataServiceDao.getDataServiceById(dataService.getServiceId());
        dataServiceDao.updateObject(dataService);
        refreshRuntimeResource(previous, dataService);
        evictResourceAfterCommit(dataService.getServiceId());
    }

    @Override
    public void deleteService(String resourceId) {
        DataService previous = dataServiceDao.getDataServiceById(resourceId);
        dataServiceDao.deleteObjectById(resourceId);
        deleteRuntimeResource(previous);
        evictResourceAfterCommit(resourceId);
    }

    private void evictResourceAfterCommit(String resourceId) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { metaDataCache.evictDataService(resourceId); }
            });
        } else {
            metaDataCache.evictDataService(resourceId);
        }
    }

    @Override
    public List<DataService> listResources(Map<String, Object> filterMap, PageDesc pageDesc) {
        return dataServiceDao.listObjectsByProperties(filterMap, pageDesc);
    }

    /**
     * 数据资源持久化更新后的运行时资源切换。旧类型和新类型分别处理，避免只依据新类型
     * 调用静态 refresh 而遗留旧数据库池或 Redis 客户端。
     */
    private static void refreshRuntimeResource(DataService previous, DataService current) {
        if (previous == null || current == null || !hasRuntimeConfigChanged(previous, current)) {
            return;
        }
        if (DataService.TYPE_DATABASE.equals(previous.getServiceType())) {
            if (DataService.TYPE_DATABASE.equals(current.getServiceType())) {
                AbstractDBConnectPools.refreshDataSource(current);
            } else {
                AbstractDBConnectPools.delDataSource(previous);
            }
        }
        if (DataService.TYPE_REDIS.equals(previous.getServiceType())) {
            if (DataService.TYPE_REDIS.equals(current.getServiceType())) {
                AbstractRedisConnectPools.refreshRedisClient(current);
            } else {
                AbstractRedisConnectPools.delRedisClient(previous);
            }
        }
        if (!DataService.TYPE_DATABASE.equals(previous.getServiceType())
            && DataService.TYPE_DATABASE.equals(current.getServiceType())) {
            AbstractDBConnectPools.refreshDataSource(current);
        }
        if (!DataService.TYPE_REDIS.equals(previous.getServiceType())
            && DataService.TYPE_REDIS.equals(current.getServiceType())) {
            AbstractRedisConnectPools.refreshRedisClient(current);
        }
    }

    private static void deleteRuntimeResource(DataService previous) {
        if (previous == null) {
            return;
        }
        if (DataService.TYPE_DATABASE.equals(previous.getServiceType())) {
            AbstractDBConnectPools.delDataSource(previous);
        } else if (DataService.TYPE_REDIS.equals(previous.getServiceType())) {
            AbstractRedisConnectPools.delRedisClient(previous);
        }
    }

    private static boolean hasRuntimeConfigChanged(DataService previous, DataService current) {
        return !java.util.Objects.equals(previous.getServiceType(), current.getServiceType())
            || !java.util.Objects.equals(previous.getServiceUrl(), current.getServiceUrl())
            || !java.util.Objects.equals(previous.getUsername(), current.getUsername())
            || !java.util.Objects.equals(previous.getPassword(), current.getPassword())
            || !java.util.Objects.equals(previous.getExtProps(), current.getExtProps());
    }
}
