package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.TenantManager;
import net.locode.platform.system.service.UserInfoManager;
import net.locode.platform.system.utils.UserInfoUtil;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * @author codefan@sina.com
 * 用户管理接口， 对应用户表 f_user_info
 * 用户注册、新建用户、修改密码、修改基本信息、修改关键信息、用户注销
 */
@Tag(name = "用户管理接口", description = "用户注册、新建用户、修改密码、修改基本信息、修改关键信息、用户注销")
@Controller
@RequestMapping("/sys/user")
public class UserManagerController extends BaseController {

    @Autowired
    private TenantManager tenantManager;

    @Autowired
    protected UserInfoManager userInfoManager;

    @Autowired
    protected PasswordEncoder passwordEncoder;

    @Operation(summary = "查询用户", description = "通过自定义参数查询")
    @GetMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit") //topUnit 必须有供权限判断
    public PageQueryResult<Object> list(PageDesc pageDesc, String topUnit, HttpServletRequest request) {
        Map<String, Object> filters = BaseController.collectRequestParameters(request);
        filters.put("topUnit", topUnit);
        List<UserInfo> users = userInfoManager.listUsersByProperties(filters, pageDesc);
        return PageQueryResult.createJSONArrayResult(
                UserInfoUtil.toJsonArrayWithoutSensitive(users), pageDesc);
    }

    @Operation(summary = "修改用户信息（维护接口，只能维护管理员创建的用户")
    @PutMapping("/update")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN)
    @RecordOperationLog(content = "修改用户信息：{userInfo.userName}({userInfo.userCode})", module = "user", method = "update", topUnit = "topUnit")
    public void updateUserInfo(@RequestBody UserInfo userInfo, String topUnit) {
        if(!SecurityMetadata.isTenantUser(topUnit, userInfo.getUserCode())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.403.user_not_in_tenant_detail", userInfo.getUserCode(), topUnit));
        }
        UserInfo dbUser = userInfoManager.getUserByCode(userInfo.getUserCode());
        if(!ConstValueRepo.USER_TYPE_ADMIN_CREATE.equals(dbUser.getUserType())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.403.user_not_admin_created", userInfo.getUserCode()));
        }
        userInfo.setUserType(ConstValueRepo.USER_TYPE_ADMIN_CREATE);
        userInfoManager.updateUserInfo(userInfo);
        CodeRepositoryCache.evictCache("UserInfo", topUnit);
    }

    @Operation(summary = "后台修改用户登录密码", description = "后台管理员修改用户密码")
    @PutMapping("/changeUserPassword")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN)
    @RecordOperationLog(content = "重置用户密码：{loginDto.userCode}", module = "user", method = "changePassword", topUnit = "topUnit")
    public void changeUserPassword(@RequestBody LoginDto loginDto, String topUnit) {
        if(!SecurityMetadata.isTenantUser(topUnit, loginDto.getUserCode())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.403.user_not_in_tenant_detail", loginDto.getUserCode(), topUnit));
        }
        loginDto.setNewPassword(SecurityOptUtils.decodeSecurityString(loginDto.getNewPassword()));
        if (passwordEncoder.isWeakPassword(loginDto.getNewPassword(), 6)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.weak_password"));
        }
        UserInfo dbUser = userInfoManager.getUserByCode(loginDto.getUserCode());
        if(dbUser == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.user_not_exist"));
        }
        userInfoManager.changeUserPassword(loginDto, 2);
    }

    @Operation(summary = "修改用户状态")
    @PutMapping("/changeStatus")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "topUnit")
    @RecordOperationLog(content = "变更用户状态：{userInfo.userCode}", module = "user", method = "changeStatus", topUnit = "topUnit")
    public void changeUserStatus(@RequestBody UserInfo userInfo, String topUnit) {
        //检查用户类别， 检查用户所在的租户
        userInfoManager.changeUserStatus(userInfo.getUserCode(), userInfo.getUserStatus());
    }

    @Operation(summary = "创建用户", description = "创建用户")
    @PostMapping(value = "/create")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "userAndUnitInfo.topUnit")
    public UserInfo createUser(@RequestBody JSONObject userAndUnitInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        UserInfo userInfo = userAndUnitInfo.toJavaObject(UserInfo.class);
        UserUnit userUnit = userAndUnitInfo.toJavaObject(UserUnit.class);
        userInfo.setCreator(currentUser.getUserCode());
        userInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        userUnit.setLastUpdator(currentUser.getUserCode());
        userUnit.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        UserInfo createdUser = userInfoManager.createUser(userInfo, userUnit);
        OperationLogCenter.log(OperationLog.create()
            .module("user").method("create")
            .user(currentUser.getUserCode())
            .topUnit(userUnit.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("创建用户：" + userInfo.getUserName() + "(" + userInfo.getUserCode() + ")"));
        return createdUser;
    }

    /**
     * 查询用户信息
     */
    @Operation(summary = "查询用户信息", description = "根据用户代码查询用户详细信息")
    @GetMapping(value = "/get/{userCode}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public JSONObject getUserInfo(@PathVariable String userCode, String topUnit) {
        if(!SecurityMetadata.isTenantUser(topUnit, userCode)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.403.user_not_in_tenant_detail", userCode, topUnit));
        }
        UserInfo userInfo = userInfoManager.getUserByCode(userCode);
        if(userInfo == null) {
            return null;
        }
        return UserInfoUtil.toJsonWithoutSensitive(userInfo, 1);
    }
    /**
     * 精确查询用户接口
     */
    @Operation(summary = "精确查询用户接口，只能通过登录名、用户名、电话、email精确匹配", description = "用户组织架构管理员邀请用户")
    @GetMapping(value = "/exactQueryUser")
    @WrapUpResponseBody
    @CertificateFilter// 登录用户都可以查询
    public JSONArray exactQueryUser(HttpServletRequest request) {
        Map<String, Object> filters = BaseController.collectRequestParameters(request);
        Map<String, Object> exactFilter = new HashMap<>();
        for(String key : filters.keySet()){
            if(StringUtils.equalsAny(key, "loginName", "userName", "phoneNumber", "emailId")) {
                exactFilter.put(key, filters.get(key));
            }
        }
        if(exactFilter.isEmpty()){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.no_exact_query_condition"));
        }
        return UserInfoUtil.toJsonArrayWithoutSensitive(
                userInfoManager.listUsersByProperties(exactFilter));
    }
    /**
     * 从租户中删除或者移出租户，根据用户类型判断
     */
    @Operation(summary = "从租户中删除或移出租户", description = "根据用户类型判断是删除还是移出租户")
    @DeleteMapping(value = "/remove/{topUnit}/{userCode}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "topUnit")
    @RecordOperationLog(content = "移出租户用户：{userCode}", module = "user", method = "removeFromTenant", topUnit = "topUnit")
    public void removeUserFromTenant( @PathVariable String topUnit, @PathVariable String userCode) {
        userInfoManager.deleteUser(topUnit, userCode, true);
    }

    @Operation(summary = "查询用户所有租户; 用于切换租户和判断是否可以创建租户 creator 或者 ownUser 只要有一个是自己就不能创建租户")
    @GetMapping(value = "/listTenant")
    @WrapUpResponseBody
    @CertificateFilter
    public JSONArray listUserTenant(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return tenantManager.listUserTenants(userInfo.getUserCode());
    }
}
