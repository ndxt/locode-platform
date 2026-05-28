package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.MobileApkInfoDao;
import net.locode.platform.application.po.MobileApkInfo;
import net.locode.platform.application.service.MobileApkManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional
public class MobileApkManagerImpl implements MobileApkManager {

    @Autowired
    private MobileApkInfoDao mobileApkInfoDao;

    @Override
    public JSONArray listMobileApkByTopUnit(String topUnit, String apkType, PageDesc pageDesc) {
        return mobileApkInfoDao.listMobileApkByTopUnit(topUnit, apkType, pageDesc);
    }

    @Override
    public MobileApkInfo createApkInfo(MobileApkInfo apkInfo) {
        apkInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        mobileApkInfoDao.saveNewObject(apkInfo);
        return apkInfo;
    }

    @Override
    public void deleteApkInfo(String apkId) {
        mobileApkInfoDao.deleteObjectById(apkId);
    }

    @Override
    public MobileApkInfo getApkInfoById(String apkId) {
        return mobileApkInfoDao.getObjectById(apkId);
    }
}
