package net.locode.platform.resource.service;


import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;

/**
 * 元数据缓存接口
 * @author codefan
 */
public interface MetaDataCache {

    /**
     * 获取缓存的资源信息
     * @param serviceId 资源id
     * @return 资源信息
     */
    DataService getDataService(String serviceId);
    /**
     * 获取元数据
     * @param tableId 表id
     * @return 表的元数据
     */
    MetaTable getTableInfo(String tableId);

    /**
     * 获取元数据，包括字段和子表信息
     * @param tableId 表id
     * @return 表的元数据
     */
    MetaTable getTableInfoWithRelations(String tableId);

    /**
     * 获取元数据，包括父表信息
     * @param tableId 表id
     * @return 表的元数据
     */
    MetaTable getTableInfoWithParents(String tableId);

    /**
     * 获取元数据，包括字段、子表和父表信息
     * @param tableId 表id
     * @return 表的元数据
     */
    MetaTable getTableInfoAll(String tableId);

    /**
     * 失效指定表的元数据缓存（元数据表/列变更后调用，使改动即时生效，不再等 30s TTL）
     */
    void evictTableInfo(String tableId);

    /**
     * 失效指定数据源的缓存（数据源变更后调用）
     */
    void evictDataService(String serviceId);

    /** 失效指定资源及其已缓存表的元数据，保留其他数据库资源的缓存。 */
    void evictDataServiceMetadata(String serviceId);

    /**
     * 清空全部元数据缓存
     */
    void evictAll();
}
