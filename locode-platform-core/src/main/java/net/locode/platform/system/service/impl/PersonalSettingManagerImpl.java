package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.*;
import net.locode.platform.system.po.*;
import net.locode.platform.system.service.PersonalSettingManager;
import net.locode.platform.system.service.TenantManager;
import net.locode.platform.system.utils.UserInfoUtil;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional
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
            throw new ObjectException(I18nSupport.getMessage("error.604.application_not_exist", applicationId));
        }
        /* 这个地方不做权限检查，仅检查用户是否登录就可以
        if(!ConstValueRepo.LOCODE_APPLICATION_ID.equals(applicationId)){
            //SecurityMetadata.isTenantUser(applicationInfo.getTopUnit(), userCode)；
            Set<String> userApps = SecurityMetadata.getUserAppsByTopUnit(applicationInfo.getTopUnit(), userCode);
            if (userApps == null || !userApps.contains(applicationId)) {
                throw new ObjectException(I18nSupport.getMessage("error.403.no_dev_power", applicationInfo.getTopUnit()));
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
    public void deleteUserLoginInfo(String userCode, String loginSource) {
            loginInfoDao.deleteObjectsByProperties(CollectionsOpt.createHashMap(
                    "userCode", userCode,
                    "loginSource", loginSource));
    }

    @Override
    @Transactional
    public void createUserTenant(TenantInfo tenantInfo) {
        if(tenantManager.countUserCreateTenant(tenantInfo.getOwnUser()) > 0){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.user_can_only_create_one_tenant"));
        }
        tenantInfo.setTenantStatus("T");
        tenantInfo.setTenantDesc("用户"+ tenantInfo.getCreator()+"个人创建的租户：。" );
        tenantManager.createTenant(tenantInfo);
    }

    @Override
    @Transactional
    public void applyJoinTenant(TenantMemberApply tenantMemberApply) {
        if (tenantMemberApply == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.apply_info_required"));
        }
        if(SecurityMetadata.isTenantUser(tenantMemberApply.getTopUnit(), tenantMemberApply.getUserCode())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.user_already_join_tenant"));
        }
        tenantManager.assertCanCreateResource(tenantMemberApply.getTopUnit(), "U");
        tenantMemberApply.setApplyTime(DatetimeOpt.currentUtilDate());
        tenantMemberApply.setApplyType("U");
        tenantMemberApply.setApplyState("A");
        tenantMemberApplyDao.mergeObject(tenantMemberApply);
    }

    @Override
    @Transactional
    public void cancelApplyJoinTenant(TenantMemberApply tenantMemberApply) {
        if (tenantMemberApply == null || tenantMemberApply.getUserCode() == null || tenantMemberApply.getTopUnit() == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.apply_info_incomplete"));
        }
        tenantMemberApply.setApplyState("D");
        tenantMemberApplyDao.updateObject(tenantMemberApply);
    }

    @Override
    @Transactional
    public void replyTenantInvite(TenantMemberApply tenantMemberApply, boolean isAccept) {
        if (tenantMemberApply == null || tenantMemberApply.getUserCode() == null || tenantMemberApply.getTopUnit() == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.apply_info_incomplete"));
        }
        TenantMemberApply existApply = tenantMemberApplyDao.getObjectById(tenantMemberApply);
        if (existApply == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.apply_record_not_found"));
        }
        assert "T".equals(existApply.getApplyType()) && "A".equals(existApply.getApplyState());
        existApply.setApplyRemark(tenantMemberApply.getApplyRemark());
        if (isAccept) {
            existApply.setApplyState("C");
            tenantMemberApplyDao.updateObject(existApply);
            UserUnit userUnit = new UserUnit();
            userUnit.setUserUnitId(UuidOpt.getUuidAsString22());
            userUnit.copyForm(existApply);
            userUnitDao.saveNewObject(userUnit);
            //刷新缓存
            CodeRepositoryCache.evictCache("UserInfo", userUnit.getTopUnit());
            CodeRepositoryCache.evictCache("UserUnit", userUnit.getTopUnit());
            SecurityMetadata.evictUserPowerInfo(userUnit.getUserCode());
        } else {
            existApply.setApplyState("R");
            tenantMemberApplyDao.updateObject(existApply);
        }
    }

    @Override
    public JSONArray listUserApplyJoinTenant(String userCode, String applyType, String [] applyStates) {
        return tenantMemberApplyDao.listUserApplyJoinTenant(userCode, applyType, applyStates);
    }

    @Override
    public void exitTenant(String topUnit, UserInfo userInfo) {
        TenantInfo tenantInfo = tenantManager.getTenant(topUnit);
        if (tenantInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("error.604.tenant_not_found", topUnit));
        }
        if (!userUnitDao.isInTenant(topUnit, userInfo.getUserCode())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.403.user_not_in_tenant_unit", topUnit));
        }
        if(ConstValueRepo.USER_TYPE_ADMIN_CREATE.equals(userInfo.getUserType()) &&
                StringUtils.equals(topUnit, UserInfoUtil.extraTopUnitFromUserWord(userInfo.getUserWord()))){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.610.cannot_exit_create_tenant"));
        }
        //判断用户和租户的关系
        WorkGroup workGroup = workGroupDao.getMember(topUnit, userInfo.getUserCode());
        if(StringUtils.equals(tenantInfo.getOwnUser(), userInfo.getUserCode())
                || (workGroup != null && ConstValueRepo.GROUP_ROLE_TENANT_OWNER.equals(workGroup.getRoleCode()))){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.610.cannot_remove_tenant_owner"));
        }
        userUnitDao.deleteUserUnitByUser(topUnit, userInfo.getUserCode());
        workGroupDao.deleteUserFromTenant(topUnit, userInfo.getUserCode());
        userRoleDao.deleteUserRoleByUserCode(topUnit, userInfo.getUserCode());
        CodeRepositoryCache.evictCache("UserInfo", topUnit);
        CodeRepositoryCache.evictCache("UserUnit", topUnit);
        SecurityMetadata.evictUserPowerInfo(userInfo.getUserCode());
    }

}
