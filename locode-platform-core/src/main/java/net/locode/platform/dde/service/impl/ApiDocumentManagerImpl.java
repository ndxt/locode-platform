package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.service.ApiDocumentManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@Transactional
public class ApiDocumentManagerImpl implements ApiDocumentManager {

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private OptApiDraftDao optApiDraftDao;

    @Autowired
    private OptApiInfoCache optApiInfoCache;

    @Override
    public void updateApiDocument(String optApiId, JSONObject requestParams, Object fakeData) {
        if (StringUtils.isBlank(optApiId)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                I18nSupport.getMessage("dde.611.opt_api_id_required"));
        }
        String fakeDataStr = normalizeFakeData(fakeData);
        optApiInfoDao.updateApiDocument(optApiId, requestParams, fakeDataStr);
        optApiDraftDao.updateApiDocument(optApiId, requestParams, fakeDataStr);
        // updateApiDocument 改 fakeData/EXT_PROPS 但不更新 publish_time，需主动失效缓存
        optApiInfoCache.evict(optApiId);
    }

    @Override
    public JSONObject getApiDocument(String optApiId) {
        if (StringUtils.isBlank(optApiId)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                I18nSupport.getMessage("dde.611.opt_api_id_required"));
        }
        return optApiInfoDao.getApiDocument(optApiId);
    }

    private String normalizeFakeData(Object fakeData) {
        if (fakeData == null) {
            return null;
        }
        if (fakeData instanceof String fakeDataStr) {
            return fakeDataStr;
        }
        return JSON.toJSONString(fakeData);
    }
}
