package net.locode.platform.resource.service.impl;

import com.centit.support.common.CachedMap;
import com.centit.support.common.CachedObject;
import com.centit.support.common.ObjectException;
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

    private final CachedMap<String, DataService> dataServiceCachedMap =
            new CachedMap<>(this::loadDataServices, CachedObject.DEFAULT_REFRESH_PERIOD);
    /**
     * Integer 11 parent,relation
     */
    private final CachedMap<String, MutablePair<Integer, MetaTable>> metaTableCache =
        new CachedMap<>(
            ( tableId )-> {
                MetaTable metaTable = this.getTableInfoWithColumns(tableId);
                if(metaTable==null) return null;
                return new MutablePair<>(0, metaTable);
            },
            30);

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
}
