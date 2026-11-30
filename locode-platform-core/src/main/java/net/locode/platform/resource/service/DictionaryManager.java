package net.locode.platform.resource.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;

import java.util.List;
import java.util.Map;

public interface DictionaryManager {

    /** Create directory metadata only; nested entries are not written. */
    DataCatalog createDataCatalog(DataCatalog catalog);

    /** Update only explicitly supplied metadata fields, including explicit nulls. */
    DataCatalog updateDataCatalog(DataCatalog catalog, String[] fields);

    /** Delete a directory and its entries; the count refers to the directory itself. */
    int deleteDataCatalog(String topUnit, String catalogCode);

    /** Gateway item writes require a writable dictionary association in the executing application. */
    DataDictionary createDataDictionary(String applicationId, String topUnit, DataDictionary dictionary);

    DataDictionary updateDataDictionary(String applicationId, String topUnit, DataDictionary dictionary, String[] fields);

    /** Delete only the named entry; the directory and sibling entries remain. */
    int deleteDataDictionary(String applicationId, String topUnit, String catalogCode, String dataCode);

    /** Incremental import: upsert only the supplied item; never delete omitted siblings. */
    void upsertDataDictionary(DataDictionary dictionary);

    /**
     * 查询数据字典类别列表
     * @param searchColumn 查询条件
     * @param pageDesc 分页信息
     * @return 数据字典类别列表
     */
    List<DataCatalog> listDataCatalogs(Map<String, Object> searchColumn, PageDesc pageDesc);

    /**
     * 获取数据字典类别（包含数据项）
     * @param catalogCode 类别代码
     * @return 数据字典类别
     */
    DataCatalog getCatalogIncludeDataPiece(String catalogCode);

    /**
     * 获取数据字典类别
     * @param catalogCode 类别代码
     * @return 数据字典类别
     */
    DataCatalog getDataCatalog(String catalogCode);

    /**
     * 保存新的数据字典类别
     * @param dataCatalog 数据字典类别
     */
    void saveNewDataCatalog(DataCatalog dataCatalog);

    /**
     * 更新数据字典类别（包含数据项）
     * @param dataCatalog 数据字典类别
     * @param newDictionaries 新的数据项
     */
    void updateDataDictionaryPiece(DataCatalog dataCatalog, List<DataDictionary> newDictionaries);
    /**
     * 更新数据字典类别
     * @param dataCatalog 数据字典类别
     */
    void updateDataCatalog(DataCatalog dataCatalog);

    /**
     * 查询数据字典项列表
     * @param searchColumn 查询条件
     * @return 数据字典项列表
     */
    List<DataDictionary> listDataDictionaries(Map<String, Object> searchColumn);

    /**
     * 附加相对的OS信息
     * @param listObjects 数据字典类别列表
     * @return 附加信息后的列表
     */
    List<DataCatalog> appendRelativeAppInfo(List<DataCatalog> listObjects);

    /**
     * 删除整个字典目录及其全部条目
     * @param dictionaryCode 字典目录代码
     */
    void deleteDataDictionary(String dictionaryCode);
}
