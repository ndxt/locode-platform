package net.locode.platform.resource.service.impl;


import com.centit.support.common.CachedMap;
import com.centit.support.common.CachedObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.resource.dao.MetaRelationDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.ResourceInfoDao;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.ResourceInfo;
import net.locode.platform.resource.service.MetaDataCache;
import org.apache.commons.lang3.tuple.MutablePair;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

@Service
public class MetaDataCacheImpl implements MetaDataCache {


    private final CachedMap<String, ResourceInfo> resourceInfoCache =
            new CachedMap<>(this::loadResourceInfo, CachedObject.DEFAULT_REFRESH_PERIOD);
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
    private ResourceInfoDao resourceInfoDao;

    @Autowired
    private MetaTableDao metaTableDao;

    @Autowired
    private MetaRelationDao metaRelationDao;

    private MetaTable getTableInfoWithColumns(String tableId){
        MetaTable metaTable = this.metaTableDao.getObjectById(tableId);
        metaTableDao.fetchObjectReference(metaTable, "mdColumns");//mdRelations
        return metaTable;
    }

    protected ResourceInfo loadResourceInfo(String resourceId) {
        return resourceInfoDao.getResourceInfoById(resourceId);
    }

    @Override
    public ResourceInfo getResourceInfo(String resourceId) {
        return resourceInfoCache.getCachedValue(resourceId);
    }

    @Override
    public MetaTable getTableInfo(String tableId){
        MutablePair<Integer, MetaTable> tableMutablePair = metaTableCache.getCachedValue(tableId);
        if (tableMutablePair==null) {
            throw new ObjectException(ObjectException.SYSTEM_CONFIG_ERROR,
                "元数据配置不完整，缺少表信息：" + tableId);
        }
        MetaTable metaTable = tableMutablePair.getRight();
        if (metaTable==null) {
            throw new ObjectException(ObjectException.SYSTEM_CONFIG_ERROR,
                "元数据配置不完整，缺少表信息：" + tableId);
        }
        return metaTable;
    }

    private MetaTable fetchTableRelations(MetaTable metaTable){
        metaTableDao.fetchObjectReference(metaTable, "mdRelations");
        if (!metaTable.getRelations().isEmpty()) {
            for (MetaRelation mr : metaTable.getRelations()) {
                metaRelationDao.fetchObjectReference(mr, "relationDetails");
            }
        }
        return metaTable;
    }

    private MetaTable fetchTableParents(MetaTable metaTable){
        metaTableDao.fetchObjectReference(metaTable, "parents");
        if(!metaTable.getParents().isEmpty()) {
            for (MetaRelation parent : metaTable.getParents()){
                metaRelationDao.fetchObjectReference(parent, "relationDetails");
            }
        }
        return metaTable;
    }

    @Override
    public MetaTable getTableInfoWithRelations(String tableId){
        MutablePair<Integer, MetaTable> tablePair = metaTableCache.getCachedValue(tableId);
        if(tablePair == null){
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                "没有对应的表结构元数据：" + tableId);
        }
        MetaTable metaTable = tablePair.getRight();
        if(metaTable == null){
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                "没有对应的表结构元数据：" + tableId);
        }
        if(tablePair.getLeft() % 10 == 0){
            fetchTableRelations(metaTable);
            tablePair.setLeft(tablePair.getLeft() + 1);
        }
        return metaTable;
    }

    @Override
    public MetaTable getTableInfoWithParents(String tableId){
        MutablePair<Integer, MetaTable> tablePair = metaTableCache.getCachedValue(tableId);
        MetaTable metaTable = tablePair.getRight();
        if(tablePair.getLeft() / 10 == 0){
            fetchTableParents(metaTable);
            tablePair.setLeft(tablePair.getLeft() +10);
        }
        return metaTable;
    }

    @Override
    public MetaTable getTableInfoAll(String tableId){
        MutablePair<Integer, MetaTable> tablePair = metaTableCache.getCachedValue(tableId);
        MetaTable metaTable = tablePair.getRight();

        if(tablePair.getLeft() % 10 == 0){
            fetchTableRelations(metaTable);
        }
        if(tablePair.getLeft() / 10 == 0){
            fetchTableParents(metaTable);
        }
        tablePair.setLeft(11);
        return metaTable;
    }
}
