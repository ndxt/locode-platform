package net.locode.platform.application.service.impl;

import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 应用管理服务实现类
 * 实现应用相关的业务操作
 */
@Service("applicationManager")
@Transactional
public class ApplicationManagerImpl implements ApplicationManager {

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Override
    public ApplicationInfo getApplicationInfoById(String applicationId) {
        return applicationInfoDao.getObjectById(applicationId);
    }
}
