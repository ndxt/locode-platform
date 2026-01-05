package net.locode.platform.resource.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;

import java.util.List;
import java.util.Map;

public interface DictionaryManager {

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
    void saveDataCatalog(DataCatalog dataCatalog);

    /**
     * 保存数据字典类别（包含数据项）
     * @param catalogCode 数据字典类别
     * @param newDictionaries 新的数据项
     */
    void saveDataDictionaryPiece(String catalogCode, List<DataDictionary> newDictionaries);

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
     * 获取数据字典项
     * @param catalogCode 类别代码
     * @param dataCode 数据代码
     * @return 数据字典项
     */
    DataDictionary getDataDictionaryPiece(String catalogCode, String dataCode);

    /**
     * 保存数据字典项
     * @param dataDictionary 数据字典项
     */
    void saveDataDictionaryPiece(DataDictionary dataDictionary);

    /**
     * 删除数据字典
     * @param catalogCode 类别代码
     */
    void deleteDataDictionary(String catalogCode);

    /**
     * 附加相对的OS信息
     * @param listObjects 数据字典类别列表
     * @return 附加信息后的列表
     */
    List<DataCatalog> appendRelativeAppInfo(List<DataCatalog> listObjects);
}
