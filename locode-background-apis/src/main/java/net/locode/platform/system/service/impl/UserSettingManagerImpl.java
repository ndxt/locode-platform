package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.dao.UserAppSetUpDao;
import net.locode.platform.system.dao.UserBindInfoDao;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.service.UserSettingManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Set;

@Service
public class UserSettingManagerImpl implements UserSettingManager {

    @Autowired
    private UserAppSetUpDao userAppSetUpDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private UserBindInfoDao userBindInfoDao;

    @Override
    public JSONObject getUserAppSetUp(String userCode, String applicationId) {
        return userAppSetUpDao.getUserAppSetUpById(userCode, applicationId);
    }

    @Override
    public void saveUserAppSetUp(String userCode, String applicationId, JSONObject userSetUp) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException("应用不存在：" + applicationId);
        }

        Set<String> userApps = SecurityMetadata.getUserAppsByTopUnit(applicationInfo.getTopUnit(), userCode);
        if (userApps == null || !userApps.contains(applicationId)) {
            throw new ObjectException("用户无权限操作此应用的设置：" + applicationId);
        }

        userAppSetUpDao.saveUserAppSetUp(userCode, applicationId, userSetUp);
    }

    @Override
    public void bindClient(String userCode, String deviceType, String deviceId) {
        UserBindInfo bindInfo = new UserBindInfo();
        bindInfo.setUserCode(userCode);
        bindInfo.setInfoType(deviceType);
        bindInfo.setBindId(deviceId);
        bindInfo.setBindTime(DatetimeOpt.currentUtilDate());
        userBindInfoDao.mergeObject(bindInfo);
    }

    @Override
    public void unbindClient(String userCode, String deviceType, String deviceId) {
        userBindInfoDao.deleteObjectsByProperties(CollectionsOpt.createHashMap(
                "userCode", userCode,
                "infoType", deviceType,
                "bindId", deviceId
        ));
    }

    @Override
    public List<UserBindInfo> getUserBindInfos(String userCode) {
        return userBindInfoDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("userCode", userCode));
    }

}
