package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.metadata.SimpleTableInfo;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.vo.MetaTableCascade;

import java.util.List;
import java.util.Map;

/**
 * 元数据维护信息
 */
public interface MetaDataManager {

    /**
     * 分页查询元数据信息
     * @param filterMap 查询条件
     * @param pageDes 分页信息
     * @return 元数据列表
     */
    JSONArray listMetaTables(Map<String, Object> filterMap, PageDesc pageDes);

    /**
     * 获取一个数据源信息
     * @param databaseCode 数据库id
     * @return 数据源信息
     */
    DataService getDatabaseInfo(String databaseCode);

    /**
     * 列举业务系统关联的数据源信息
     * @param applicationId 业务系统id
     * @return 数据源信息
     */
    List<DataService> listDatabase(String applicationId);

    /**
     * 获取数据源中的数据库列表，反向工程
     * @param databaseCode 数据源id
     * @return 数据库中的表结构
     */
    List<SimpleTableInfo> listRealTablesWithoutColumn(String databaseCode);


    /**
     * 获取数据源中的数据库列表，反向工程
     * @param databaseCode 数据源id
     * @param tableName 获取的表名
     * @return 数据库中的表结构
     */
    SimpleTableInfo getRealTableWithColumns(String databaseCode, String tableName);

    /** Read complete JDBC column, key and index evidence; failures never return partial tables. */
    JSONObject verifyRealTable(String databaseCode, String tableName);

    /**
     * 同步数据库信息，反向工程
     * @param databaseCode 数据源id
     * @param recorder 操作人员
     * @param tableNames 同步的表格
     * @return 同步后的表信息，包含物理表、元数据表和重构表
     */
    JSONArray syncDb(String databaseCode, String recorder, String[] tableNames);

    /**
     * 同步数据库中单个表信息，反向工程
     * @param databaseCode 数据源id
     * @param recorder 操作人员
     * @param tableName 同步的表格
     * @param tableId 指定ID，这个是可选的
     */
    void syncSingleTable(String databaseCode, String recorder, String tableName, String tableId);

    /**
     * 更新元数据信息
     * @param metaTable 元数据信息
     */
    void updateMetaTable(MetaTable metaTable);

    /**
     * 获取元数据信息
     * @param tableId 表的id
     * @return 表的元数据信息
     */
    MetaTable getMetaTable(String tableId);

    /**
     * 获取元数据信息，包括字段字表等信息
     * @param tableId 表的id
     * @return 表的元数据信息
     */
    MetaTable getMetaTableWithReferences(String tableId);

    /**
     * 根据数据库id和表名称获取元数据信息
     * @param databaseCode 数据库ID
     * @param tableName 表名
     * @return 表的元数据信息
     */
    MetaTable getMetaTable(String databaseCode, String tableName);

    /**
     * 根据数据库id和表名称获取元数据信息，包括字段字表等信息
     * @param databaseCode 数据库ID
     * @param tableName 表名
     * @return 表的元数据信息
     */
    MetaTable getMetaTableWithReferences(String databaseCode, String tableName);

    /**
     * 获取表的关联关系信息
     * @param condition 查询条件
     * @param pageDesc 分页信息
     * @return 关联关系列表
     */
    List<MetaRelation> listMetaRelation(Map<String, Object> condition, PageDesc pageDesc);

    /**
     * 获取具体的表的关联关系信息
     * @param tableId 表id
     * @param pageDesc 分页信息
     * @return 关联关系列表
     */
    List<MetaRelation> listMetaRelation(String tableId, PageDesc pageDesc);

    /**
     * 获取表的字段信息
     * @param condition 查询条件
     * @param pageDesc 分页返回字段
     * @return 字段列表
     */
    List<MetaColumn> listMetaColumns(Map<String, Object> condition, PageDesc pageDesc);

    /**
     * 获取表的字段信息
     * @param tableId 表id
     * @return 字段列表
     */
    List<MetaColumn> listMetaColumns(String tableId);
    /**
     * 获取关联详细信息
     * @param relationId 关联id
     * @return 关联信息
     */
    MetaRelation getMetaRelationById(String relationId);

    /**
     * 根据名称获取关系信息
     * @param tableId 表的id
     * @param relationName 关联名称
     * @return 关联信息
     */
    MetaRelation getMetaRelationByName(String tableId, String relationName);

    /**
     * 获取关联列表
     * @param tableId 表id
     * @return 表的子表信息
     */
    List<MetaRelation> listMetaRelation(String tableId);

    /**
     * 保存关联信息
     * @param relation 关联信息
     */
    void createRelation(MetaRelation relation);

    /**
     * 保存关联信息
     * @param relation 关联信息
     */
    void updateRelation(MetaRelation relation);

    /**
     * 保存关联信息
     * @param relationId 关联信息
     */
    void deleteRelation(String relationId);


    /**
     * 获取字段详细信息
     * @param tableId 表Id
     * @param columnName 字段名称
     * @return 字段详细信息
     */
    MetaColumn getMetaColumn(String tableId, String columnName);

    /**
     * 更改字段详细信息
     * @param metaColumn 字段信息
     */
    void updateMetaColumn(MetaColumn metaColumn);

    /**
     * 按完整字段对象更新字段元数据，允许将可空配置显式清空。
     * @param metaColumn 字段完整信息
     */
    void updateMetaColumnWithNullField(MetaColumn metaColumn);

    /**
     * 按明确元数据 ID 批量修补表或同名汇总字段的白名单属性。
     * @param form tableIds + props（列修补含 columnName）
     * @param user 操作者
     * @param columnPatch true 修补字段属性，false 修补表属性
     * @return 逐表修补结果
     */
    JSONArray patchMetadata(JSONObject form, String user, boolean columnPatch);

    /**
     * 获取元数据的VTO信息
     * @param databaseCode 数据库id
     * @param tableCode 表代码
     * @return 返回前端要暂存的数据表模式信息
     */
    MetaTableCascade getMetaTableCascade(String databaseCode, String tableCode);

    /**
     *  查询符合条件的表
     * @param filter 过滤条件
     * @return 符合条件表
     */
    List<MetaTable> searchMateTable(JSONObject filter);

    /**
     * 按物理表名（忽略大小写，不限数据库）查询元数据表并装载字段列表。
     * 同名表可在多个数据库中重复定义，因此返回列表；无匹配返回空列表。
     * 供数据范围保存校验等按表名核对列存在性的场景使用。
     * @param tableName 物理表名
     * @return 匹配的元数据表（含字段列表）
     */
    List<MetaTable> listMetaTableByNameWithColumns(String tableName);
}
