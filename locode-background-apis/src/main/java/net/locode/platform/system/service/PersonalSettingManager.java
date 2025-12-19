package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.TenantMemberApply;
import net.locode.platform.system.po.UserBindInfo;

import java.util.List;

public interface PersonalSettingManager {

    JSONObject getUserAppSetUp(String userCode, String applicationId);

    void saveUserAppSetUp(String userCode, String applicationId, JSONObject userSetUp);

    void bindClient(String userCode, String deviceType, String deviceId);

    void unbindClient(String userCode, String deviceType, String deviceId);

    List<UserBindInfo> getUserBindInfos(String userCode);

    /**
     * 查询用户的登录信息
     * 调用 LoginInfoDao中方法查询LoginInfo信息，oginInfo中描述了用户登录的表结构信息
     * 用户申请加入租户
     * @param userCode 用户代阿明
     */
    List<LoginInfo> listUserLoginInfo(String userCode);

    //关闭用户的自动登录的客户端
    void closeUserAutoLoginClient(LoginInfo loginInfo);

    /**
     * 个人创建社区租户，一用户只能创建一个社区租户
     * 调用 TenantManager 中的创建接口创建
     * @param tenantInfo 租户信息
     */
    void createUserTenant(TenantInfo tenantInfo);

    /**
     * 调用 TenantMemberApplyDao接口持久化邀请信息，TenantMemberApply中描述了表结构数据
     * 用户申请加入租户
     * @param tenantMemberApply 申请信息
     */
    void applyJoinTenant(TenantMemberApply tenantMemberApply);

    void cancelApplyJoinTenant(TenantMemberApply tenantMemberApply);

    void replyTenantInvite(TenantMemberApply tenantMemberApply, boolean isAccept);

    /**
     * 查询用户申请加入租户信息
     * @param userCode 用户代码
     * @param applyType 申请类别
     * @return 用户申请加入租户信息
     */
    List<TenantMemberApply> listUserApplyJoinTenant(String userCode, String applyType, String applyStaus);
}
