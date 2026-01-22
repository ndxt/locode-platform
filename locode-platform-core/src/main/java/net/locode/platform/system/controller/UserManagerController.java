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
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.dto.UserInfoDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.CodeVerifyManager;
import net.locode.platform.system.service.TenantManager;
import net.locode.platform.system.service.UserAuthManager;
import net.locode.platform.system.service.UserInfoManager;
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
    protected UserAuthManager userAuthManager;

    @Autowired
    protected UserInfoManager userInfoManager;

    @Autowired
    protected CodeVerifyManager codeVerifyManager;

    @Autowired
    protected PasswordEncoder passwordEncoder;

    //---  用户注册接口----
    @Operation(summary = "验证用户输入的关键字是否可用")
    @GetMapping(value = "/checkId/{userId}")
    @WrapUpResponseBody
    @CertificateFilter
    public void checkUserId(@PathVariable String userId) {
        if (!userAuthManager.checkUserId(userId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "您输入的ID已经被占用，请重新输入！");
        }
    }

    @Operation(summary = "用户注册", description = "输入用户信息完成注册")
    @PostMapping(value = "/register")
    @WrapUpResponseBody
    public UserInfo registerUser(@RequestBody UserInfoDto userInfo) {
        userInfo.setLoginName(SecurityOptUtils.decodeSecurityString(userInfo.getLoginName()));
        userInfo.setPassword(SecurityOptUtils.decodeSecurityString(userInfo.getPassword()));
        if (passwordEncoder.isWeakPassword(userInfo.getPassword(), 6)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "密码强度太低，请输入符合要求的密码！");
        }
        codeVerifyManager.checkVerifyCode(userInfo, false);
        return userInfoManager.registerUser(userInfo);
    }

    @Operation(summary = "修改登录密码", description = "修改用户密码，必须通过旧密码验证")
    @PutMapping("/changePassword")
    @WrapUpResponseBody
    @CertificateFilter
    public void changePassword(@RequestBody LoginDto loginDto, HttpServletRequest request) {
        loginDto.setPassword(SecurityOptUtils.decodeSecurityString(loginDto.getPassword()));
        loginDto.setNewPassword(SecurityOptUtils.decodeSecurityString(loginDto.getNewPassword()));
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        loginDto.setUserCode(currentUser.getUserCode());
        userInfoManager.changeUserPassword(loginDto, 1);
    }

    @Operation(summary = "后台修改用户登录密码", description = "后台管理员修改用户密码")
    @PutMapping("/changeUserPassword")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN) // 需要添加数据范围
    public void changeUserPassword(@RequestBody LoginDto loginDto) {
        loginDto.setUsername(SecurityOptUtils.decodeSecurityString(loginDto.getUsername()));
        loginDto.setNewPassword(SecurityOptUtils.decodeSecurityString(loginDto.getNewPassword()));
        if (passwordEncoder.isWeakPassword(loginDto.getNewPassword(), 6)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "新的密码强度太低，请输入符合要求的密码！");
        }
        UserInfo dbUser = userAuthManager.fetchLoginUser(loginDto.getUsername());
        if(dbUser == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "用户不存在！");
        }
        loginDto.setUserCode(dbUser.getUserCode());
        userInfoManager.changeUserPassword(loginDto, 2);
    }

    @Operation(summary = "修改用户信息（只能修改自己的基本信息）", description = "修改用户名、性别、生日等等")
    @PutMapping("/updateSelf")
    @WrapUpResponseBody
    public void updateUserSelfInfo(@RequestBody UserInfo userInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.getSessionUser(request);
        userInfo.setUserCode(currentUser.getUserCode());
        UserInfo dbUser = userInfoManager.getUserByCode(userInfo.getUserCode());
        dbUser.copyNormalInfo(userInfo);
        userInfoManager.updateUserInfo(dbUser);
        currentUser.copyNormalInfo(userInfo);
        SessionDataUtils.setSessionUser(request, currentUser);
    }

    @Operation(summary = "修改用户手机号码")
    @PutMapping("/changePhone")
    @WrapUpResponseBody
    public void changePhoneNumber(@RequestBody UserInfoDto userInfo, HttpServletRequest request) {
        SessionDataUtils.assertCurrentUser(userInfo.getUserCode(), request);
        codeVerifyManager.checkVerifyCode(userInfo, false);
        userInfoManager.changePhoneNumber(userInfo.getUserCode(), userInfo.getPhoneNumber());
        UserInfo currentUser = SessionDataUtils.getSessionUser(request);
        currentUser.setPhoneNumber(userInfo.getPhoneNumber());
        SessionDataUtils.setSessionUser(request, currentUser);
    }

    @Operation(summary = "修改用户登录名")
    @PutMapping("/changeLoginName")
    @WrapUpResponseBody
    public void changeLoginName(@RequestBody UserInfoDto userInfo, HttpServletRequest request) {
        SessionDataUtils.assertCurrentUser(userInfo.getUserCode(), request);
        codeVerifyManager.checkVerifyCode(userInfo, true);
        userInfoManager.changeLoginName(userInfo.getUserCode(), userInfo.getLoginName());
        UserInfo currentUser = SessionDataUtils.getSessionUser(request);
        currentUser.setLoginName(userInfo.getLoginName());
        SessionDataUtils.setSessionUser(request, currentUser);
    }

    @Operation(summary = "修改用户Email")
    @PutMapping("/changeEmail")
    @WrapUpResponseBody
    public void changeEmailId(@RequestBody UserInfoDto userInfo, HttpServletRequest request) {
        SessionDataUtils.assertCurrentUser(userInfo.getUserCode(), request);
        codeVerifyManager.checkVerifyCode(userInfo, false);
        userInfoManager.changeEmailId(userInfo.getUserCode(), userInfo.getEmailId());
        UserInfo currentUser = SessionDataUtils.getSessionUser(request);
        currentUser.setEmailId(userInfo.getEmailId());
        SessionDataUtils.setSessionUser(request, currentUser);
    }

    @Operation(summary = "用户忘记密码，根据手机号或者email重置")
    @PutMapping("/resetPassword")
    @WrapUpResponseBody
    public void forgotPassword(@RequestBody UserInfoDto userInfoDto) {
        UserInfo userInfo;
        if("P".equals(userInfoDto.getVerifyChannel())){
            userInfo = userAuthManager.fetchLoginUser(userInfoDto.getPhoneNumber());
            if(userInfo == null){
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "没有对应 " + userInfoDto.getPhoneNumber() + " 的用户！");
            }
        } else {
            userInfo = userAuthManager.fetchLoginUser(userInfoDto.getEmailId());
            if(userInfo == null){
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "没有对应 " + userInfoDto.getEmailId() + " 的用户！");
            }
        }
        userInfoDto.setUserCode(userInfo.getUserCode());
        codeVerifyManager.checkVerifyCode(userInfoDto, false);
        LoginDto loginDto = new LoginDto();
        loginDto.setUserCode(userInfo.getUserCode());
        loginDto.setNewPassword(SecurityOptUtils.decodeSecurityString(userInfoDto.getNewPassword()));
        userInfoManager.changeUserPassword(loginDto, 3);
    }

    @Operation(summary = "用户注销账户")
    @PostMapping("/blankOut")
    @WrapUpResponseBody
    public void blankOut(@RequestBody UserInfoDto userInfo, HttpServletRequest request) {
        SessionDataUtils.assertCurrentUser(userInfo.getUserCode(), request);
        codeVerifyManager.checkVerifyCode(userInfo, true);
        userInfoManager.blankOut(userInfo.getUserCode());
    }
    // --- 管理用户接口

    @Operation(summary = "查询用户", description = "通过自定义参数查询")
    @GetMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN) //topUnit 必须有供权限判断
    public PageQueryResult<UserInfo> list(PageDesc pageDesc, String topUnit, HttpServletRequest request) {
        Map<String, Object> filters = BaseController.collectRequestParameters(request);
        filters.put("topUnit", topUnit);
        List<UserInfo> users = userInfoManager.listUsersByProperties(filters, pageDesc);
        return PageQueryResult.createResult(users, pageDesc);
    }

    @Operation(summary = "修改用户信息（只能修改自己的基本信息）", description = "修改用户名、性别、生日等等")
    @PutMapping("/update")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN) //topUnit 必须有供权限判断
    public void updateUserInfo(@RequestBody UserInfo userInfo, String topUnit, HttpServletRequest request) {
        if(!SecurityMetadata.isTenantUser(topUnit, userInfo.getUserCode())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "用户 " + userInfo.getUserCode() + " 不属于租户 " + topUnit + ", 您没有权限查看其详细信息！");
        }
        UserInfo dbUser = userInfoManager.getUserByCode(userInfo.getUserCode());
        if(!ConstValueRepo.USER_TYPE_ADMIN_CREATE.equals(dbUser.getUserType())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "用户 " + userInfo.getUserCode() + " 不是管理员创建用户， 您没有权限修改其信息！");
        }
        userInfo.setUserType(ConstValueRepo.USER_TYPE_ADMIN_CREATE);
        userInfoManager.updateUserInfo(userInfo);
        CodeRepositoryCache.evictCache("UserInfo", topUnit);
    }

    @Operation(summary = "修改用户状态")
    @PutMapping("/changeStatus")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, topUnit = "topUnit") // 需要添加数据范围
    public void changeUserStatus(@RequestBody UserInfo userInfo, String topUnit) { //topUnit 必须有供上面的权限判断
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
        return userInfoManager.createUser(userInfo, userUnit);
    }

    /**
     * 查询用户信息
     */
    @Operation(summary = "查询用户信息", description = "根据用户代码查询用户详细信息")
    @GetMapping(value = "/get/{userCode}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public UserInfo getUserInfo(@PathVariable String userCode, String topUnit) {
        if(!SecurityMetadata.isTenantUser(topUnit, userCode)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "用户 " + userCode + " 不属于租户 " + topUnit + ", 您没有权限查看其详细信息！");
        }
        return userInfoManager.getUserByCode(userCode);
    }
    /**
     * 精确查询用户接口
     */
    @Operation(summary = "精确查询用户接口，只能通过登录名、用户名、电话、email精确匹配", description = "用户组织架构管理员邀请用户")
    @GetMapping(value = "/exactQueryUser")
    @WrapUpResponseBody
    @CertificateFilter// 登录用户都可以查询
    public List<UserInfo> exactQueryUser(HttpServletRequest request) {
        Map<String, Object> filters = BaseController.collectRequestParameters(request);
        Map<String, Object> exactFilter = new HashMap<>();
        for(String key : filters.keySet()){
            if(StringUtils.equalsAny(key, "loginName", "userName", "phoneNumber", "emailId")) {
                exactFilter.put(key, filters.get(key));
            }
        }
        if(exactFilter.isEmpty()){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "没有指定精确查询条件！");
        }
        return userInfoManager.listUsersByProperties(exactFilter);
    }
    /**
     * 从租户中删除或者移出租户，根据用户类型判断
     */
    @Operation(summary = "从租户中删除或移出租户", description = "根据用户类型判断是删除还是移出租户")
    @DeleteMapping(value = "/remove/{topUnit}/{userCode}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "topUnit")
    public void removeUserFromTenant( @PathVariable String topUnit, @PathVariable String userCode) {
        userInfoManager.deleteUser(topUnit, userCode, true);
    }

    @Operation(summary = "查询用户所有租户", description = "查询用户所有租户")
    @GetMapping(value = "/listTenant")
    @WrapUpResponseBody
    @CertificateFilter
    public JSONArray listUserTenant(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return tenantManager.listUserTenants(userInfo.getUserCode());
    }
}
