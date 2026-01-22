package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.*;
import net.locode.platform.system.po.*;
import net.locode.platform.system.service.PersonalSettingManager;
import net.locode.platform.system.service.TenantManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class PersonalSettingManagerImpl implements PersonalSettingManager {

    @Autowired
    private UserAppSetUpDao userAppSetUpDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private UserBindInfoDao userBindInfoDao;

    @Autowired
    private TenantMemberApplyDao tenantMemberApplyDao;

    @Autowired
    private LoginInfoDao loginInfoDao;

    @Autowired
    private TenantManager tenantManager;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private WorkGroupDao workGroupDao;

    @Autowired
    private UserRoleDao userRoleDao;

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
        /* 这个地方不做权限检查，仅检查用户是否登录就可以
        if(!ConstValueRepo.LOCODE_APPLICATION_ID.equals(applicationId)){
            //SecurityMetadata.isTenantUser(applicationInfo.getTopUnit(), userCode)；
            Set<String> userApps = SecurityMetadata.getUserAppsByTopUnit(applicationInfo.getTopUnit(), userCode);
            if (userApps == null || !userApps.contains(applicationId)) {
                throw new ObjectException("用户无权限操作此应用的设置：" + applicationId);
            }
        }*/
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

    @Override
    public List<LoginInfo> listUserLoginInfo(String userCode) {
        return loginInfoDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("userCode", userCode));
    }

    @Override
    public void closeUserAutoLoginClient(LoginInfo loginInfo) {
        if (loginInfo != null) {
            loginInfo.setAutoLogin(false);
            loginInfoDao.updateObject(new String[]{"autoLogin"},loginInfo);
        }
    }

    @Override
    @Transactional
    public void createUserTenant(TenantInfo tenantInfo) {
        if (tenantInfo == null) {
            throw new ObjectException("租户信息不能为空");
        }
        if(tenantManager.countOwnerTenant(tenantInfo.getOwnUser()) > 0){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "用户只能创建一个租户!");
        }
        tenantManager.createTenant(tenantInfo);
    }

    @Override
    @Transactional
    public void applyJoinTenant(TenantMemberApply tenantMemberApply) {
        if (tenantMemberApply == null) {
            throw new ObjectException("申请信息不能为空");
        }
        tenantMemberApply.setApplyTime(DatetimeOpt.currentUtilDate());
        tenantMemberApply.setApplyType("U");
        tenantMemberApply.setApplyState("A");
        tenantMemberApplyDao.mergeObject(tenantMemberApply);
    }

    @Override
    @Transactional
    public void cancelApplyJoinTenant(TenantMemberApply tenantMemberApply) {
        if (tenantMemberApply == null || tenantMemberApply.getUserCode() == null || tenantMemberApply.getTopUnit() == null) {
            throw new ObjectException("申请信息不完整");
        }
        tenantMemberApply.setApplyState("D");
        tenantMemberApplyDao.updateObject(tenantMemberApply);
    }

    @Override
    @Transactional
    public void replyTenantInvite(TenantMemberApply tenantMemberApply, boolean isAccept) {
        if (tenantMemberApply == null || tenantMemberApply.getUserCode() == null || tenantMemberApply.getTopUnit() == null) {
            throw new ObjectException("申请信息不完整");
        }
        TenantMemberApply existApply = tenantMemberApplyDao.getObjectById(tenantMemberApply);
        if (existApply == null) {
            throw new ObjectException("申请记录不存在");
        }
        assert "T".equals(existApply.getApplyType()) && "A".equals(existApply.getApplyState());
        existApply.setApplyRemark(tenantMemberApply.getApplyRemark());
        if (isAccept) {
            existApply.setApplyState("C");
            tenantMemberApplyDao.updateObject(existApply);
            UserUnit userUnit = new UserUnit();
            userUnit.setUserUnitId(UuidOpt.getUuidAsString22());
            userUnit.setTopUnit(existApply.getTopUnit());
            userUnit.setUserCode(existApply.getUserCode());
            userUnit.setUnitCode(existApply.getUnitCode());
            userUnit.setUserStation(existApply.getUserStation());
            userUnit.setUserRank(existApply.getUserRank());
            userUnit.setPostRank(existApply.getPostRank());
            userUnit.setRelType("T");
            userUnit.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            userUnitDao.mergeObject(userUnit);
            //刷新缓存
            CodeRepositoryCache.evictCache("UserInfo", userUnit.getTopUnit());
            CodeRepositoryCache.evictCache("UserUnit", userUnit.getTopUnit());
        } else {
            existApply.setApplyState("R");
            tenantMemberApplyDao.updateObject(existApply);
        }
    }

    @Override
    public List<TenantMemberApply> listUserApplyJoinTenant(String userCode, String applyType, String applyStaus) {
        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("userCode", userCode);
        filterMap.put("applyType", "U".equals(applyType)?"U":"T");
        if(StringUtils.equalsAny(applyStaus, "A", "R", "C", "D")) {
            filterMap.put("applyState", applyStaus);
        }
        return tenantMemberApplyDao.listObjectsByProperties(filterMap);
    }

    @Override
    public void exitTenant(String topUnit, UserInfo userInfo) {
        if(!ConstValueRepo.USER_TYPE_SELF_REGISTER.equals(userInfo.getUserType())){
            return;
        }
        //判断用户和租户的关系
        WorkGroup workGroup = workGroupDao.getMember(topUnit, userInfo.getUserCode());
        if(workGroup.getRoleCode().equals(ConstValueRepo.GROUP_ROLE_TENANT_OWNER)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "不能移出租户归属人！");
        }
        userUnitDao.deleteUserUnitByUser(topUnit, userInfo.getUserCode());
        workGroupDao.deleteUserFromTenant(topUnit, userInfo.getUserCode());
        userRoleDao.deleteUserRoleByUserCode(topUnit, userInfo.getUserCode());
    }

}
