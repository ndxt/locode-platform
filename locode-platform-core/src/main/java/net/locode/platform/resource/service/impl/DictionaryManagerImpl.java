package net.locode.platform.resource.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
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
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.*;

@Service
@Transactional
public class DictionaryManagerImpl implements DictionaryManager {

    @Override
    public DataCatalog createDataCatalog(DataCatalog catalog) {
        catalog.setDataDictionaries(null);
        saveNewDataCatalog(catalog);
        evictDictionaryAfterCommit(catalog.getCatalogCode());
        return dataCatalogDao.getObjectById(catalog.getCatalogCode());
    }

    @Override
    public DataCatalog updateDataCatalog(DataCatalog catalog, String[] fields) {
        requireCatalog(catalog.getTopUnit(), catalog.getCatalogCode());
        catalog.setDataDictionaries(null);
        catalog.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        List<String> updated = new ArrayList<>(Arrays.asList(fields));
        updated.add("lastUpdator");
        updated.add("lastUpdateTime");
        dataCatalogDao.updateObject(updated.toArray(String[]::new), catalog);
        evictDictionaryAfterCommit(catalog.getCatalogCode());
        return dataCatalogDao.getObjectById(catalog.getCatalogCode());
    }

    @Override
    public int deleteDataCatalog(String topUnit, String catalogCode) {
        DataCatalog catalog = requireCatalog(topUnit, catalogCode);
        if ("F".equals(catalog.getCatalogStyle())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.permission_denied"));
        }
        deleteDataDictionary(catalogCode);
        evictDictionaryAfterCommit(catalogCode);
        return 1;
    }

    @Override
    public DataDictionary createDataDictionary(String applicationId, String topUnit, DataDictionary dictionary) {
        requireWritableDictionary(applicationId, topUnit, dictionary.getCatalogCode());
        if (dataDictionaryDao.getDataDictionaryForUpdate(dictionary.getCatalogCode(), dictionary.getDataCode()) != null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.dictionary_data_code_exists", dictionary.getDataCode()));
        }
        dictionary.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        dataDictionaryDao.saveNewObject(dictionary);
        evictDictionaryAfterCommit(dictionary.getCatalogCode());
        return dataDictionaryDao.getDataDictionary(dictionary.getCatalogCode(), dictionary.getDataCode());
    }

    @Override
    public DataDictionary updateDataDictionary(String applicationId, String topUnit, DataDictionary dictionary, String[] fields) {
        requireWritableDictionary(applicationId, topUnit, dictionary.getCatalogCode());
        if (dataDictionaryDao.getDataDictionaryForUpdate(dictionary.getCatalogCode(), dictionary.getDataCode()) == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("error.604.object_not_found", "DataDictionary", dictionary.getDataCode()));
        }
        dictionary.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        List<String> updated = new ArrayList<>(Arrays.asList(fields));
        updated.add("lastUpdateTime");
        dataDictionaryDao.updateObject(updated.toArray(String[]::new), dictionary);
        evictDictionaryAfterCommit(dictionary.getCatalogCode());
        return dataDictionaryDao.getDataDictionary(dictionary.getCatalogCode(), dictionary.getDataCode());
    }

    @Override
    public int deleteDataDictionary(String applicationId, String topUnit, String catalogCode, String dataCode) {
        requireWritableDictionary(applicationId, topUnit, catalogCode);
        DataDictionary dictionary = dataDictionaryDao.getDataDictionaryForUpdate(catalogCode, dataCode);
        if (dictionary == null) {
            return 0;
        }
        dataDictionaryDao.deleteObject(dictionary);
        evictDictionaryAfterCommit(catalogCode);
        return 1;
    }

    private void requireWritableDictionary(String applicationId, String topUnit, String catalogCode) {
        if (!applicationResourcesDao.lockWritableDictionary(applicationId, topUnit, catalogCode)) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.permission_denied"));
        }
        requireCatalog(topUnit, catalogCode);
    }

    private DataCatalog requireCatalog(String topUnit, String catalogCode) {
        DataCatalog catalog = dataCatalogDao.lockCatalog(catalogCode);
        if (catalog == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("error.604.object_not_found", "DataCatalog", catalogCode));
        }
        if (StringUtils.isBlank(topUnit) || !topUnit.equals(catalog.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.permission_denied"));
        }
        return catalog;
    }

    private void evictDictionaryAfterCommit(String catalogCode) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                CodeRepositoryCache.evictCache("DataDictionary", catalogCode);
            }
        });
    }

    @Override
    public void upsertDataDictionary(DataDictionary dictionary) {
        dataCatalogDao.lockCatalog(dictionary.getCatalogCode());
        dictionary.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        if (dataDictionaryDao.getDataDictionaryForUpdate(dictionary.getCatalogCode(), dictionary.getDataCode()) == null) {
            dataDictionaryDao.saveNewObject(dictionary);
        } else {
            dataDictionaryDao.updateDictionary(dictionary);
        }
        evictDictionaryAfterCommit(dictionary.getCatalogCode());
    }

    @Autowired
    private DataCatalogDao dataCatalogDao;

    @Autowired
    private DataDictionaryDao dataDictionaryDao;

    @Autowired
    private ApplicationResourcesDao applicationResourcesDao;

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
