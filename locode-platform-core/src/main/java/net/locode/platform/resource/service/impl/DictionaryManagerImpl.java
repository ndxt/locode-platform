package net.locode.platform.resource.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.List;
import java.util.Map;

@Service
@Transactional
public class DictionaryManagerImpl implements DictionaryManager {

    @Override
    public void upsertDataDictionary(DataDictionary dictionary) {
        dataCatalogDao.lockCatalog(dictionary.getCatalogCode());
        dictionary.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        if (dataDictionaryDao.getDataDictionaryForUpdate(dictionary.getCatalogCode(), dictionary.getDataCode()) == null) {
            dataDictionaryDao.saveNewObject(dictionary);
        } else {
            dataDictionaryDao.updateDictionary(dictionary);
        }
        org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
            new org.springframework.transaction.support.TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    CodeRepositoryCache.evictCache("DataDictionary", dictionary.getCatalogCode());
                }
            });
    }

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
        DataCatalog dataCatalog = dataCatalogDao.getObjectById(catalogCode);
        dataCatalogDao.fetchObjectReferences(dataCatalog);
        return dataCatalog;
    }

    @Override
    public DataCatalog getDataCatalog(String catalogCode) {
        return dataCatalogDao.getObjectById(catalogCode);
    }

    @Override
    public void saveNewDataCatalog(DataCatalog dataCatalog) {
        if(StringUtils.isNotBlank(dataCatalog.getCatalogCode()) &&
                dataCatalogDao.checkObjectExistsById(dataCatalog.getCatalogCode())>0){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.dictionary_catalog_code_exists"));
        }
        Date today = DatetimeOpt.currentUtilDate();
        dataCatalog.setCreateTime(today);
        dataCatalog.setLastUpdateTime(today);
        dataCatalogDao.saveNewObject(dataCatalog);
        if(dataCatalog.getDataDictionaries()!=null) {
            for (DataDictionary dp : dataCatalog.getDataDictionaries()) {
                dp.setCatalogCode(dataCatalog.getCatalogCode());
                dp.setLastUpdateTime(today);
            }
            dataDictionaryDao.mergeDictionaries(dataCatalog.getCatalogCode(), dataCatalog.getDataDictionaries());
            CodeRepositoryCache.evictCache("DataDictionary", dataCatalog.getCatalogCode());
        }
    }

    @Override
    public void updateDataCatalog(DataCatalog dataCatalog) {
        Date today = DatetimeOpt.currentUtilDate();
        dataCatalog.setLastUpdateTime(today);
        dataCatalogDao.updateObject(dataCatalog);
        if(dataCatalog.getDataDictionaries()!=null) {
            for (DataDictionary dp : dataCatalog.getDataDictionaries()) {
                dp.setCatalogCode(dataCatalog.getCatalogCode());
                dp.setLastUpdateTime(today);
            }
            dataDictionaryDao.mergeDictionaries(dataCatalog.getCatalogCode(), dataCatalog.getDataDictionaries());
        }
        CodeRepositoryCache.evictCache("DataDictionary", dataCatalog.getCatalogCode());
    }

    @Override
    public void updateDataDictionaryPiece(DataCatalog dataCatalog, List<DataDictionary> newDictionaries) {
        dataCatalog.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        dataCatalogDao.updateObject(new String[]{"lastUpdator", "lastUpdateTime"}, dataCatalog);
        if(newDictionaries!=null) {
            Date today = DatetimeOpt.currentUtilDate();
            for (DataDictionary dp : newDictionaries) {
                dp.setCatalogCode(dataCatalog.getCatalogCode());
                dp.setLastUpdateTime(today);
            }
        }
        dataDictionaryDao.mergeDictionaries(dataCatalog.getCatalogCode(), newDictionaries);
        CodeRepositoryCache.evictCache("DataDictionary", dataCatalog.getCatalogCode());
    }

    @Override
    public List<DataDictionary> listDataDictionaries(Map<String, Object> searchColumn) {
        return dataDictionaryDao.listObjectsByProperties(searchColumn);
    }


    @Override
    public void deleteDataDictionary(String catalogCode) {
        DataCatalog dataCatalog = dataCatalogDao.lockCatalog(catalogCode);
        if (dataCatalog == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("error.604.object_not_found"));
        }
        dataDictionaryDao.mergeDictionaries(catalogCode, null);
        dataCatalogDao.deleteCatalog(catalogCode);
        CodeRepositoryCache.evictCache("DataDictionary", catalogCode);
    }

    @Override
    public List<DataCatalog> appendRelativeAppInfo(List<DataCatalog> listObjects) {
        // 这里可以添加附加信息的逻辑
        // 添加和资源关联的信息
        // 目前直接返回原列表
        return listObjects;
    }
}
