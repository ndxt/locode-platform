package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.MetaPublishLogDao;
import net.locode.platform.resource.po.TablePublishLog;
import net.locode.platform.resource.po.TableStruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;

/** Durable attempt boundary: an uncertain DDL must never be automatically replayed. */
@Service
public class TablePublishAttemptManager {
    @Autowired private MetaPublishLogDao logs;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public String begin(String fingerprint, TableStruct draft, String user, String script) {
        String id = fingerprint.substring(0, 32);
        if (logs.getObjectById(id) != null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.metadata.publish_unverified"));
        TablePublishLog log = new TablePublishLog();
        log.setPublishId(id); log.setTableId(draft.getTableId()); log.setServiceId(draft.getServiceId());
        log.setPublisher(user); log.setPublishTime(new Date()); log.setChangeScript(script);
        log.setPublishComment(JSONObject.of("status", "running", "fingerprint", fingerprint, "automaticRetryAllowed", false).toJSONString());
        logs.saveNewObject(log);
        return id;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void finish(String id, JSONObject result) {
        TablePublishLog log = logs.getObjectById(id);
        log.setPublishComment(result.toJSONString());
        logs.updateObject(new String[]{"publishComment"}, log);
    }
}
