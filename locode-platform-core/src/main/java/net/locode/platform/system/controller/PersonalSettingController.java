package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.dto.PasswordChangeResult;
import net.locode.platform.system.service.impl.CurrentUserPasswordManager;
import net.locode.platform.system.dto.UserInfoDto;
import net.locode.platform.system.po.*;
import net.locode.platform.system.service.*;
import net.locode.platform.system.utils.LoginUtil;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import org.springframework.session.web.http.HttpSessionIdResolver;

import java.util.List;

/**
 * @author codefan@sina.com
 * 用户个人设置信息，保存在服务端
 */

@Tag(name = "注册与个人设置接口", description = "用户租户管理、用户可以在服务端存储针对这应用的设置信息，设置信息有一个json保存内容由客户端定义")
@Controller
@RequestMapping("/sys/person")
public class PersonalSettingController extends BaseController {

    @Autowired
    private PersonalSettingManager personalSettingManager;

    @Autowired
    protected UserAuthManager userAuthManager;

    @Autowired
    protected UserInfoManager userInfoManager;

    @Autowired
    protected CodeVerifyManager codeVerifyManager;

    @Autowired
    protected PasswordEncoder passwordEncoder;

    @Autowired
    private TenantManager tenantManager;

    @Autowired
    private CurrentUserPasswordManager currentUserPasswordManager;

    @Autowired
    private HttpSessionIdResolver sessionIdResolver;

    //---  用户注册接口----
    @Operation(summary = "验证用户输入的关键字是否可用")
    @GetMapping(value = "/checkId/{userId}")
    @WrapUpResponseBody
    @CertificateFilter
    public void checkUserId(@PathVariable String userId) {
        if (!userAuthManager.checkUserId(userId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.id_already_used"));
        }
    }

    @Operation(summary = "用户注册", description = "输入用户信息完成注册")
    @PostMapping(value = "/register")
    @WrapUpResponseBody
    @RecordOperationLog(content = "用户注册：{userInfo.loginName}", module = "user", method = "create", topUnit = ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)
    public UserInfo registerUser(@RequestBody UserInfoDto userInfo) {
        userInfo.setLoginName(SecurityOptUtils.decodeSecurityString(userInfo.getLoginName()));
        userInfo.setPassword(SecurityOptUtils.decodeSecurityString(userInfo.getPassword()));
        if (passwordEncoder.isWeakPassword(userInfo.getPassword(), 6)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.weak_password"));
        }
        codeVerifyManager.checkVerifyCode(userInfo, false);
        return userInfoManager.registerUser(userInfo);
    }

    @Operation(summary = "用户修改自己登录密码", description = "修改用户密码，必须通过旧密码验证")
    @PutMapping("/changePassword")
    @WrapUpResponseBody
    public PasswordChangeResult changePassword(@RequestBody LoginDto loginDto, HttpServletRequest request,
                                              HttpServletResponse response) {
        LoginUtil.verifyCheckCode(request, loginDto.getCheckCode());
        loginDto.setPassword(SecurityOptUtils.decodeSecurityString(loginDto.getPassword()));
        loginDto.setNewPassword(SecurityOptUtils.decodeSecurityString(loginDto.getNewPassword()));
        loginDto.setUsername(SecurityOptUtils.decodeSecurityString(loginDto.getUsername()));
        currentUserPasswordManager.changePassword(loginDto, request);
        // 只记录结果和授权后的身份，不序列化密码；退出后也不由日志切面创建新 Session。
        try {
            OperationLogCenter.log(OperationLog.create().user(loginDto.getUserCode())
                    .module("user").method("changePassword").content("修改密码")
                    .topUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT));
        } catch (RuntimeException failure) {
            logger.warn("Password changed, but audit recording failed", failure);
        }
        boolean logoutCompleted = true;
        try {
            SessionDataUtils.clearSessionData(request);
        } catch (RuntimeException failure) {
            logoutCompleted = false;
            logger.warn("Password changed, but current session invalidation failed", failure);
        }
        try {
            sessionIdResolver.expireSession(request, response);
        } catch (RuntimeException failure) {
            logoutCompleted = false;
            logger.warn("Password changed, but session cookie expiry failed", failure);
        }
        return new PasswordChangeResult(true, logoutCompleted);
    }

    @Operation(summary = "修改用户信息（只能修改自己的基本信息）", description = "修改用户名、性别、生日、头像等等")
    @PutMapping("/updateSelf")
    @WrapUpResponseBody
    @CertificateFilter
    public void updateUserSelfInfo(@RequestBody UserInfo userInfo, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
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
    @CertificateFilter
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
    @CertificateFilter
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
    @CertificateFilter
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
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.no_user_for_phone", userInfoDto.getPhoneNumber()));
            }
        } else {
            userInfo = userAuthManager.fetchLoginUser(userInfoDto.getEmailId());
            if(userInfo == null){
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.no_user_for_email", userInfoDto.getEmailId()));
            }
        }
        userInfoDto.setUserCode(userInfo.getUserCode());
        codeVerifyManager.checkVerifyCode(userInfoDto, false);
        LoginDto loginDto = new LoginDto();
        loginDto.setUserCode(userInfo.getUserCode());
        loginDto.setNewPassword(userInfoDto.getNewPassword());
        userInfoManager.changeUserPassword(loginDto, 3);
        OperationLogCenter.log(OperationLog.create()
            .module("user").method("changePassword")
            .user(userInfo.getUserCode())
            .content("重置密码：" + userInfo.getUserCode()));
    }

    @Operation(summary = "用户注销账户")
    @PostMapping("/blankOut")
    @WrapUpResponseBody
    @RecordOperationLog(content = "用户注销账户", module = "user", method = "delete", topUnit = ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)
    public void blankOut(@RequestBody UserInfoDto userInfo, HttpServletRequest request) {
        SessionDataUtils.assertCurrentUser(userInfo.getUserCode(), request);
        codeVerifyManager.checkVerifyCode(userInfo, true);
        userInfoManager.blankOut(userInfo.getUserCode());
    }

    @Operation(
        summary = "获取当前用户应用设置信息",
        description = "根据应用ID获取当前登录用户在该应用下的个人设置信息，设置信息以JSON格式存储"
    )
    @ApiResponses(value = {
        @ApiResponse(responseCode = "200", description = "成功获取用户设置信息",
            content = @Content(mediaType = "application/json",
                schema = @Schema(implementation = JSONObject.class),
                examples = @ExampleObject(value = "{\"theme\":\"dark\",\"language\":\"zh-CN\",\"notifications\":true}"))),
        @ApiResponse(responseCode = "404", description = "应用不存在"),
        @ApiResponse(responseCode = "403", description = "用户无权限访问该应用")
    })
    @GetMapping(value = "/appSet/{applicationId}")
    @WrapUpResponseBody
    public JSONObject currentAppSetting(
        @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
        @PathVariable String applicationId,
        HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return personalSettingManager.getUserAppSetUp(userInfo.getUserCode(), applicationId);
    }

    @Operation(
        summary = "设置当前用户应用设置信息",
        description = "保存或更新当前登录用户在指定应用下的个人设置信息，设置信息会覆盖原有数据"
    )
    @PostMapping(value = "/appSet/{applicationId}")
    @WrapUpResponseBody
    public void updateAppSetting(
        @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
        @PathVariable String applicationId,
        @Parameter(description = "用户设置信息，JSON格式的配置数据", required = true,
            content = @Content(mediaType = "application/json",
                examples = @ExampleObject(value = "{\"theme\":\"light\",\"language\":\"en-US\",\"notifications\":false,\"pageSize\":20}")))
        @RequestBody JSONObject userSetUp,
        HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        personalSettingManager.saveUserAppSetUp(userInfo.getUserCode(), applicationId, userSetUp);
    }

    @Operation( summary = "获取当前用户详细信息，前端可以配置获取的信息清单" +
            "details = ['userInfo','loginInfo','appSet','appApis','appModules','tenantList','tenant','userPowers','applicationList']" +
            "其中 appSet、appApis、appModules 需要参数applicationId， tenant、userPowers、applicationList 需要参数 topUnit"
            )
    @GetMapping(value = "/userDetails")
    @WrapUpResponseBody
    public JSONObject currentUserDetails(String [] details, String applicationId, String topUnit, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        JSONObject result = new JSONObject();
        for(String detail: details){
            switch (detail){
                case "userInfo" -> result.put("userInfo", userInfo);
                case "loginInfo" ->
                    result.put("loginInfo", SessionDataUtils.getSessionLoginInfo(request));
                case "appSet" ->
                    result.put("appSet",
                        personalSettingManager.getUserAppSetUp(userInfo.getUserCode(), applicationId));
                case "appApis" ->
                    result.put("appApis",
                        userAuthManager.listUserOptPowers(userInfo.getUserCode(), applicationId));
                case "appModules" ->
                    result.put("appModules",
                        userAuthManager.listUserOptModules(userInfo.getUserCode(), applicationId));
                case "tenantList" ->
                    result.put("tenantList", tenantManager.listUserTenants(userInfo.getUserCode()));
                case "tenant" -> result.put("tenant", tenantManager.getTenant(topUnit));
                case "userPowers" ->
                    result.put("userPowers",
                        SecurityMetadata.getUserPowerInfo(topUnit, userInfo.getUserCode()));
                case "applicationList" ->
                    result.put("applicationList",
                        userAuthManager.listUserApplications(topUnit, userInfo.getUserCode()));
                default -> { }
            }
        }
        return result;
    }

    //-----------------------------绑定客户端设备相关接口------------------------------------------------------------------
    @Operation(summary = "绑定设备|客户端", description = "将用户与指定设备进行绑定，支持PC、手机等设备类型")
    @PostMapping(value = "/bindClient")
    @WrapUpResponseBody
    public void bindClient(
            @Parameter(description = "设备类型，如PC、CP(手机)等", required = true, example = "PC")
            @RequestParam String deviceType,
            @Parameter(description = "设备ID或设备串号", required = true, example = "device001")
            @RequestParam String deviceId,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        personalSettingManager.bindClient(userInfo.getUserCode(), deviceType, deviceId);
    }

    @Operation(summary = "解绑设备|客户端", description = "解除用户与指定设备的绑定关系")
    @PostMapping(value = "/unbindClient")
    @WrapUpResponseBody
    public void unbindClient(
            @Parameter(description = "设备类型，如PC、CP(手机)等", required = true, example = "PC")
            @RequestParam String deviceType,
            @Parameter(description = "设备ID或设备串号", required = true, example = "device001")
            @RequestParam String deviceId,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        personalSettingManager.unbindClient(userInfo.getUserCode(), deviceType, deviceId);
    }

    @Operation(summary = "获取用户绑定信息", description = "获取当前用户的所有绑定信息，包括设备和第三方账号")
    @GetMapping(value = "/bindInfos")
    @WrapUpResponseBody
    public List<UserBindInfo> getUserBindInfos(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return personalSettingManager.getUserBindInfos(userInfo.getUserCode());
    }

    /*---------------------------登录信息管理------------------------------------------*/

    @Operation(summary = "查询用户登录信息", description = "获取当前用户的所有登录信息")
    @GetMapping(value = "/loginInfos")
    @WrapUpResponseBody
    public List<LoginInfo> listUserLoginInfo(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return personalSettingManager.listUserLoginInfo(userInfo.getUserCode());
    }

    @Operation(summary = "关闭登录信息自动登录", description = "关闭指定登录信息的自动登录标记")
    @PutMapping(value = "/closeAutoLogin")
    @WrapUpResponseBody
    public void closeUserAutoLoginClient(@RequestBody LoginInfo loginInfo, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        loginInfo.setUserCode(userInfo.getUserCode());
        personalSettingManager.closeUserAutoLoginClient(loginInfo);
    }

    @Operation(summary = "删除登录信息", description = "删除指定的登录信息")
    @DeleteMapping(value = "/loginInfo/{loginSource}")
    @WrapUpResponseBody
    public void deleteUserLoginInfo(@PathVariable String loginSource, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        personalSettingManager.deleteUserLoginInfo(userInfo.getUserCode(), loginSource);
    }

    /*---------------------------社区功能------------------------------------------
     * 社区功能只有自行创建的租户才能使用，系统创建的租户不能使用下面的功能
    --*/

    @Operation(summary = "查询用户申请和邀请信息", description = "查询当前用户的租户申请信息和租户邀请信息")
    @GetMapping(value = "/applyList")
    @WrapUpResponseBody
    public JSONArray listUserApplyJoinTenant(
            @Parameter(description = "申请类型：U-用户申请加入租户，T-租户邀请用户", example = "U")
            @RequestParam String applyType,
            @Parameter(description = "申请状态：A-申请中，C-已接受，R-已拒绝，D-已撤销", example = "A")
            @RequestParam(required = false) String [] applyStates,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return personalSettingManager.listUserApplyJoinTenant(userInfo.getUserCode(), applyType, applyStates);
    }

    @Operation(summary = "判断用户是否可以创建租户")
    @GetMapping(value = "/canCreateTenant")
    @WrapUpResponseBody
    public boolean canCreateTenant(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        if(!ConstValueRepo.USER_TYPE_SELF_REGISTER.equals(userInfo.getUserType())){
            return false;
        }
        return tenantManager.countUserCreateTenant(userInfo.getUserCode()) == 0;
    }

    @Operation(summary = "创建个人租户, 只能指定租户名和logo，其他的又后台指定", description = "个人只能创建一个租户，如果名下已经有租户不能再次创建")
    @PostMapping(value = "/createTenant")
    @WrapUpResponseBody
    public TenantInfo createTenant(@RequestBody TenantInfo tenantInfo, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        if(!ConstValueRepo.USER_TYPE_SELF_REGISTER.equals(userInfo.getUserType())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.only_self_registered_user_can_create_tenant"));
        }
        TenantInfo newTenate = new TenantInfo();
        newTenate.setOwnUser(userInfo.getUserCode());
        newTenate.setCreator(userInfo.getUserCode());
        newTenate.setTenantName(tenantInfo.getTenantName());
        newTenate.setLogoFileId(tenantInfo.getLogoFileId());
        personalSettingManager.createUserTenant(newTenate);
        return newTenate;
    }

    @Operation(summary = "申请加入租户", description = "输入租户ID：topUnit，和申请理由")
    @PostMapping(value = "/applyJoinTenant")
    @WrapUpResponseBody
    public void applyJoinTenant(@RequestBody TenantMemberApply tenantMemberApply, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        //assert ConstValueRepo.USER_TYPE_SELF_REGISTER.equals(userInfo.getUserType());
        tenantMemberApply.setUserCode(userInfo.getUserCode());
        tenantMemberApply.setInviterUserCode(userInfo.getUserCode());
        personalSettingManager.applyJoinTenant(tenantMemberApply);
    }

    @Operation(summary = "撤销加入租户申请", description = "撤销加入租户申请，在租户管理员审批前可以撤销")
    @PostMapping(value = "/cancelJoinTenant")
    @WrapUpResponseBody
    public void cancelApplyJoinTenant(@RequestBody TenantMemberApply tenantMemberApply, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        tenantMemberApply.setUserCode(userInfo.getUserCode());
        personalSettingManager.cancelApplyJoinTenant(tenantMemberApply);
    }

    @PostMapping("/acceptTenant")
    @WrapUpResponseBody
    @Operation(summary = "接受租户邀请", description = "接受租户管理员邀请加入租户")
    public void acceptJoinTenant(@RequestBody TenantMemberApply tenantMemberApply,
                                          HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        tenantMemberApply.setUserCode(userInfo.getUserCode());
        personalSettingManager.replyTenantInvite(tenantMemberApply, true);
    }

    @PostMapping("/rejectTenant")
    @WrapUpResponseBody
    @Operation(summary = "拒绝租户邀请", description = "拒绝租户管理员邀请，不加入租户")
    public void rejectJoinTenant(@RequestBody TenantMemberApply tenantMemberApply,
                                          HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        tenantMemberApply.setUserCode(userInfo.getUserCode());
        personalSettingManager.replyTenantInvite(tenantMemberApply, false);
    }

    @Operation(summary = "退出租户", description = "退出指定租户，解除用户与租户的关联关系")
    @DeleteMapping(value = "/exitTenant")
    @WrapUpResponseBody
    public void exitTenant(
            @Parameter(description = "租户代码", required = true, example = "tenant001")
            @RequestParam String topUnit,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        personalSettingManager.exitTenant(topUnit, userInfo);
    }

}
