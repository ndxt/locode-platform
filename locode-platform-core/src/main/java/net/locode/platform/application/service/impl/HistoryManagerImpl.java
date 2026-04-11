package net.locode.platform.application.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.HistoryVersionDao;
import net.locode.platform.application.po.HistoryVersion;
import net.locode.platform.application.service.HistoryManager;
import net.locode.platform.framework.common.I18nSupport;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional
public class HistoryManagerImpl implements HistoryManager {

    @Autowired
    private HistoryVersionDao historyVersionDao;

    @Override
    public void saveHistoryVersion(HistoryVersion historyVersion) {
        historyVersion.setCreateTime(DatetimeOpt.currentUtilDate());
        historyVersionDao.saveHistoryVersion(historyVersion);
    }

    @Override
    public void updateHistoryVersion(HistoryVersion historyVersion) {
        if (historyVersion.getVersionId() == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.version_id_required"));
        }
        historyVersionDao.updateHistoryVersion(historyVersion);
    }

    @Override
    public void deleteHistoryVersion(String versionId) {
        historyVersionDao.deleteHistoryVersion(versionId);
    }

    @Override
    public HistoryVersion getHistoryVersion(String versionId) {
        return historyVersionDao.getHistoryVersion(versionId);
    }

    @Override
    public List<HistoryVersion> listHistoryVersions(String relationId, PageDesc pageDesc) {
        return historyVersionDao.listHistoryVersions(relationId, pageDesc);
    }
}
