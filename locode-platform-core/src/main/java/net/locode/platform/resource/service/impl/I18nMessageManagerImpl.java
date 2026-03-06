package net.locode.platform.resource.service.impl;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.dao.I18nMessageDao;
import net.locode.platform.resource.po.I18nMessage;
import net.locode.platform.resource.service.I18nMessageManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service("i18nMessageManager")
@Transactional
public class I18nMessageManagerImpl implements I18nMessageManager {

    @Autowired
    private I18nMessageDao i18nMessageDao;

    @Override
    public void saveNewI18nMessage(I18nMessage message) {
        i18nMessageDao.saveNewObject(message);
    }

    @Override
    public I18nMessage getI18nMessage(String applicationId, String msgKey) {
        return i18nMessageDao.getI18nMessage(applicationId, msgKey);
    }

    @Override
    public int updateI18nMessage(I18nMessage message) {
        return i18nMessageDao.updateObject(message);
    }

    @Override
    public int deleteI18nMessage(String applicationId, String msgKey) {
        return i18nMessageDao.deleteI18nMessage(applicationId, msgKey);
    }

    @Override
    public List<I18nMessage> listI18nMessages(String applicationId, Map<String, Object> filterMap, PageDesc pageDesc) {
        Map<String, Object> queryMap = new HashMap<>();
        if (filterMap != null) {
            queryMap.putAll(filterMap);
        }
        queryMap.put("applicationId", applicationId);
        return i18nMessageDao.listObjectsByProperties(queryMap, pageDesc);
    }
}
