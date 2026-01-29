package net.locode.platform.resource.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.resource.po.I18nMessage;
import org.springframework.stereotype.Repository;

@Repository("i18nMessageDao")
public class I18nMessageDao extends BaseDaoImpl<I18nMessage, JSONObject> {

    public I18nMessage getI18nMessage(String applicationId, String msgKey) {
        return this.getObjectById(CollectionsOpt.createHashMap(
                "applicationId", applicationId,
                "msgKey", msgKey));
    }

    public int deleteI18nMessage(String applicationId, String msgKey) {
        return this.deleteObjectById(CollectionsOpt.createHashMap(
                "applicationId", applicationId,
                "msgKey", msgKey));
    }
}
