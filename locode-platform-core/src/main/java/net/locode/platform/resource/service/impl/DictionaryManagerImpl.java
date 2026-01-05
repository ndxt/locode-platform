package net.locode.platform.resource.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.apache.commons.lang3.tuple.Triple;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;
import java.util.Map;

@Service
@Transactional
public class DictionaryManagerImpl implements DictionaryManager {

    @Autowired
    private DataCatalogDao dataCatalogDao;

    @Autowired
    private DataDictionaryDao dataDictionaryDao;

    @Override
    public List<DataCatalog> listDataCatalogs(Map<String, Object> searchColumn, PageDesc pageDesc) {
        return dataCatalogDao.listObjectsByProperties(searchColumn, pageDesc);
    }

    @Override
    public DataCatalog getCatalogIncludeDataPiece(String catalogCode) {
        return dataCatalogDao.getObjectById(catalogCode);
    }

    @Override
    public DataCatalog getDataCatalog(String catalogCode) {
        return dataCatalogDao.getObjectById(catalogCode);
    }

    @Override
    public void saveDataCatalog(DataCatalog dataCatalog) {
        if(StringUtils.isNotBlank(dataCatalog.getCatalogCode()) &&
                dataCatalogDao.checkObjectExistsById(dataCatalog.getCatalogCode())>0){
            throw new RuntimeException("字典类别代码已存在!");
        }
        dataCatalogDao.saveNewObject(dataCatalog);
    }

    @Override
    public void saveDataDictionaryPiece(String catalogCode, List<DataDictionary> newDictionaries) {
        List<DataDictionary> oldData = dataDictionaryDao.listDataDictionary(catalogCode);
        Triple<List<DataDictionary>, List<Pair<DataDictionary, DataDictionary>>, List<DataDictionary>>
                dbOptList = CollectionsOpt.compareTwoList(oldData, newDictionaries,
                Comparator.comparing(DataDictionary::getDataCode));

        if (dbOptList.getRight() != null) {
            for (DataDictionary dp : dbOptList.getRight()) {
                dataDictionaryDao.deleteObject(dp);
            }
        }
        if (dbOptList.getLeft() != null) {
            for (DataDictionary dp : dbOptList.getLeft()) {
                //if ((isAdmin || !"F".equals(dp.getDataStyle()))) {
                dataDictionaryDao.saveNewObject(dp);
                //}
            }
        }

        if (null != dbOptList.getMiddle()) {
            for (Pair<DataDictionary, DataDictionary> updateDp : dbOptList.getMiddle()) {
                DataDictionary newD = updateDp.getRight();
                dataDictionaryDao.updateDictionary(newD);
            }
        }
        CodeRepositoryCache.evictCache("DataDictionary", catalogCode);
    }

    @Override
    public void updateDataCatalog(DataCatalog dataCatalog) {
        dataCatalogDao.updateObject(dataCatalog);
    }

    @Override
    public List<DataDictionary> listDataDictionaries(Map<String, Object> searchColumn) {
        return dataDictionaryDao.listObjectsByProperties(searchColumn);
    }

    @Override
    public DataDictionary getDataDictionaryPiece(String catalogCode, String dataCode) {
        return dataDictionaryDao.getDataDictionary(catalogCode, dataCode);
    }

    @Override
    public void saveDataDictionaryPiece(DataDictionary dataDictionary) {
        dataDictionaryDao.saveNewObject(dataDictionary);
    }

    @Override
    public void deleteDataDictionary(String catalogCode) {
        dataCatalogDao.deleteObjectById(catalogCode);
    }

    @Override
    public List<DataCatalog> appendRelativeAppInfo(List<DataCatalog> listObjects) {
        // 这里可以添加附加信息的逻辑
        // 添加和资源关联的信息
        // 目前直接返回原列表
        return listObjects;
    }
}
