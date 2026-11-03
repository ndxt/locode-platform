package net.locode.platform.resource.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.cache.RefreshableCache;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import org.apache.commons.lang3.tuple.MutablePair;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

@Service
public class MetaDataCacheImpl implements MetaDataCache {

    /** 模式 B：refreshAfterWrite，读不阻塞（DataService 无渐进加载） */
    private final RefreshableCache<String, DataService> dataServiceCachedMap =
            RefreshableCache.refreshing(this::loadDataServices, 900L, 3600L, null);
    /**
     * Integer 11 parent,relation（位标记：个位=relation，十位=parent）
     * 模式 A：ttl 30s（不用 refresh —— 异步刷新会重置位标记；ttl 与原行为一致、最稳妥）
     */
    private final RefreshableCache<String, MutablePair<Integer, MetaTable>> metaTableCache =
        RefreshableCache.ttl(
            ( tableId )-> {
                MetaTable metaTable = this.getTableInfoWithColumns(tableId);
                if(metaTable==null) return null;
                return new MutablePair<>(0, metaTable);
            },
            30L, null);

    @Autowired
    private DataServiceDao dataServiceDao;

    @Autowired
    private MetaTableDao metaTableDao;

    private MetaTable getTableInfoWithColumns(String tableId){
        MetaTable metaTable = this.metaTableDao.getObjectById(tableId);
        metaTableDao.fetchObjectReference(metaTable, "columns");//relations
        return metaTable;
    }

    protected DataService loadDataServices(String serviceId) {
        return dataServiceDao.getDataServiceById(serviceId);
    }

    @Override
    public DataService getDataService(String serviceId) {
        return dataServiceCachedMap.getCachedValue(serviceId);
    }

    @Override
    public MetaTable getTableInfo(String tableId){
        MutablePair<Integer, MetaTable> tableMutablePair = metaTableCache.getCachedValue(tableId);
        if (tableMutablePair==null) {
            throw new ObjectException(ObjectException.SYSTEM_CONFIG_ERROR,
                I18nSupport.getMessage("error.613.meta_table_config_incomplete", tableId));
        }
        MetaTable metaTable = tableMutablePair.getRight();
        if (metaTable==null) {
            throw new ObjectException(ObjectException.SYSTEM_CONFIG_ERROR,
                I18nSupport.getMessage("error.613.meta_table_config_incomplete", tableId));
        }
        return metaTable;
    }

    @Override
    public MetaTable getTableInfoWithRelations(String tableId){
        MutablePair<Integer, MetaTable> tablePair = metaTableCache.getCachedValue(tableId);
        if(tablePair == null){
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.meta_table_struct_not_found", tableId));
        }
        MetaTable metaTable = tablePair.getRight();
        if(metaTable == null){
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.meta_table_struct_not_found", tableId));
        }
        if(tablePair.getLeft() % 10 == 0){
            metaTableDao.fetchObjectReference(metaTable, "relations");
            tablePair.setLeft(tablePair.getLeft() + 1);
        }
        return metaTable;
    }

    @Override
    public MetaTable getTableInfoWithParents(String tableId){
        MutablePair<Integer, MetaTable> tablePair = metaTableCache.getCachedValue(tableId);
        if(tablePair == null){
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.meta_table_struct_not_found", tableId));
        }
        MetaTable metaTable = tablePair.getRight();
        if(tablePair.getLeft() / 10 == 0){
            metaTableDao.fetchObjectReference(metaTable, "parents");
            tablePair.setLeft(tablePair.getLeft() +10);
        }
        return metaTable;
    }

    @Override
    public MetaTable getTableInfoAll(String tableId){
        MutablePair<Integer, MetaTable> tablePair = metaTableCache.getCachedValue(tableId);
        if(tablePair == null){
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.meta_table_struct_not_found", tableId));
        }
        MetaTable metaTable = tablePair.getRight();
        if(tablePair.getLeft() % 10 == 0){
            metaTableDao.fetchObjectReference(metaTable, "relations");
        }
        if(tablePair.getLeft() / 10 == 0){
            metaTableDao.fetchObjectReference(metaTable, "parents");
        }
        tablePair.setLeft(11);
        return metaTable;
    }

    @Override
    public void evictTableInfo(String tableId){
        metaTableCache.evictIdentifiedCache(tableId);
    }

    @Override
    public void evictDataService(String serviceId){
        dataServiceCachedMap.evictIdentifiedCache(serviceId);
    }

    @Override
    public void evictDataServiceMetadata(String serviceId) {
        metaTableCache.evictMatchingCache((tableId, value) ->
                java.util.Objects.equals(serviceId, value.getRight().getServiceId()));
        evictDataService(serviceId);
    }

    @Override
    public void evictAll(){
        metaTableCache.evictCache();
        dataServiceCachedMap.evictCache();
    }
}
