package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dicitionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.dto.UserInfoDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.CodeVerifyManager;
import net.locode.platform.system.service.UserAuthManager;
import net.locode.platform.system.service.UserInfoManager;
import net.locode.platform.utils.PasswordEncoderUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * @author codefan@sina.com
 * 用户管理接口， 对应用户表 f_user_info
 * 用户注册、新建用户、修改密码、修改基本信息、修改关键信息、用户注销
 */
@Tag(name = "用户管理接口", description = "用户注册、新建用户、修改密码、修改基本信息、修改关键信息、用户注销")
@Controller
@RequestMapping("/user")
public class UserController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    protected UserAuthManager userAuthManager;

    @Autowired
    protected UserInfoManager userInfoManager;

    @Autowired
    protected CodeVerifyManager codeVerifyManager;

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
        if (PasswordEncoderUtils.checkPasswordStrength(userInfo.getPassword(), 6 ) < 3) {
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

        if (PasswordEncoderUtils.checkPasswordStrength(loginDto.getNewPassword(), 6 ) < 3) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "新的密码强度太低，请输入符合要求的密码！");
        }
        UserInfo dbUser = userAuthManager.fetchLoginUser(loginDto.getUsername());
        if(dbUser == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "用户不存在！");
        }
        loginDto.setUserCode(dbUser.getUserCode());
        userInfoManager.changeUserPassword(loginDto, 2);
    }

    @Operation(summary = "修改用户信息", description = "修改用户名、性别、生日等等")
    @PutMapping("/updateSelf")
    @WrapUpResponseBody
    public void updateUserInfo(@RequestBody UserInfo userInfo, HttpServletRequest request) {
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
    public void changeEmailNo(@RequestBody UserInfoDto userInfo, HttpServletRequest request) {
        SessionDataUtils.assertCurrentUser(userInfo.getUserCode(), request);
        codeVerifyManager.checkVerifyCode(userInfo, false);
        userInfoManager.changeEmailNo(userInfo.getUserCode(), userInfo.getEmailNo());
        UserInfo currentUser = SessionDataUtils.getSessionUser(request);
        currentUser.setEmailNo(userInfo.getEmailNo());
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
            userInfo = userAuthManager.fetchLoginUser(userInfoDto.getEmailNo());
            if(userInfo == null){
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "没有对应 " + userInfoDto.getEmailNo() + " 的用户！");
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
    @CertificateFilter(topUnit = "topUnit")
    public PageQueryResult<UserInfo> list(PageDesc pageDesc, String topUnit, HttpServletRequest request) {
        Map<String, Object> filters = BaseController.collectRequestParameters(request);
        List<UserInfo> users = userInfoManager.queryUsers(filters, pageDesc);
        return PageQueryResult.createResult(users, pageDesc);
    }

    @Operation(summary = "修改用户状态")
    @PutMapping("/changeUserStatus")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN) // 需要添加数据范围
    public void changeUserStatus(@RequestBody UserInfo userInfo) {
        userInfoManager.changeUserStatus(userInfo.getUserCode(), userInfo.getUserStatus());
    }

    //TODO 管理用户接口列表

    // 创建用户

    // 删除用户

    // 移出租户


    // ---- 申请加入租户 ----
    @Operation(summary = "查询用户所在租户", description = "根据状态查询，默认不显示已经退出的团队")
    @Parameter(name = "includeAll", description = "是否包括已经退出的团队", required = false)
    @GetMapping(value = "/listTeam")
    @WrapUpResponseBody
    public JSONArray listUserTenant(HttpServletRequest request, String includeAll) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        boolean isIncludeAll = BooleanBaseOpt.castObjectToBoolean(includeAll, false);
        return null;
    }

    @Operation(summary = "加入租户", description = "输入租户ID：topUnit，和申请理由")
    @PostMapping(value = "/joinTeam")
    @WrapUpResponseBody
    public void joinTenant(@RequestBody UserUnit teamMember, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
    }

    // TODO 添加 确认租户的邀请

    @Operation(summary = "退出租户", description = "租户编号")
    @PutMapping(value = "/exitTeam")
    @WrapUpResponseBody
    public void exitTenant(@RequestBody UserUnit teamMember, HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
    }

}
