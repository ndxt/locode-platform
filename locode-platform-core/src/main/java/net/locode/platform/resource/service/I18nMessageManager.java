package net.locode.platform.resource.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.resource.po.I18nMessage;

import java.util.List;
import java.util.Map;

public interface I18nMessageManager {

    void saveNewI18nMessage(I18nMessage message);

    I18nMessage getI18nMessage(String applicationId, String msgKey);

    int updateI18nMessage(I18nMessage message);

    int deleteI18nMessage(String applicationId, String msgKey);

    List<I18nMessage> listI18nMessages(String applicationId, Map<String, Object> filterMap, PageDesc pageDesc);
}
