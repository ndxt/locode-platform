package net.locode.platform.dde.service.impl;

import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;

@Service("optApiInfoManager")
@Transactional
public class OptApiInfoManagerImpl implements OptApiInfoManager {

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private OptApiDraftDao optApiDraftDao;

    @Override
    public OptApiInfo getOptApiInfo(String optApiId) {
        return optApiInfoDao.getObjectById(optApiId);
    }

    @Override
    public Date getApiPublishTime(String optApiId) {
        return optApiInfoDao.getApiPublishTime(optApiId);
    }

    @Override
    public OptApiDraft getOptApiDraft(String optApiId) {
        return optApiDraftDao.getObjectById(optApiId);
    }
}
