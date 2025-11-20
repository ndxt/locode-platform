package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.UserAppSetUpDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.UserAppManager;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Set;

@Service
public class UserAppManagerImpl implements UserAppManager {

    @Autowired
    private UserAppSetUpDao userAppSetUpDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private RolePowerDao rolePowerDao;

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Override
    public JSONObject getUserAppSetUp(String userCode, String appId) {
        return userAppSetUpDao.getUserAppSetUpById(userCode, appId);
    }

    @Override
    public void saveUserAppSetUp(String userCode, String appId, JSONObject userSetUp) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(appId);
        if (applicationInfo == null) {
            throw new ObjectException("应用不存在：" + appId);
        }

        Set<String> userApps = SecurityMetadata.getUserAppsByTopUnit(applicationInfo.getTopUnit(), userCode);
        if (userApps == null || !userApps.contains(appId)) {
            throw new ObjectException("用户无权限操作此应用的设置：" + appId);
        }

        userAppSetUpDao.saveUserAppSetUp(userCode, appId, userSetUp);
    }

    @Override
    public Set<String> getUserOptPowers(String userCode, String appId) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(appId);
        if (applicationInfo == null) {
            throw new ObjectException("应用不存在：" + appId);
        }

        List<String> userRoles = SecurityMetadata.getUserRolesByTopUnit(applicationInfo.getTopUnit(), userCode);
        if (userRoles == null || userRoles.isEmpty()) {
            return null;
        }
        return rolePowerDao.listApiIdsByRoleCodesAndAppId(userRoles, appId);
    }

}
