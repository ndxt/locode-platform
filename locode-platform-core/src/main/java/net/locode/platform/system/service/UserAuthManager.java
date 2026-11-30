package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.TreeNode;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.system.dto.AutoLoginDto;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;

import java.util.List;
import java.util.Set;

public interface UserAuthManager {
    UserInfo fetchLoginUser(String userId);

    UserInfo userLogin(LoginDto loginUser, HttpServletRequest request);

    UserInfo userAutoLogin(AutoLoginDto credential, HttpServletRequest request);

    void userLogout(LoginInfo loginInfo);

    boolean checkUserId(String userId);

    Set<String> listUserOptPowers(String userCode, String applicationId);

    /**
     * 查询用户在指定租户下、通过 ROLE_TYPE='S' 的应用角色归属的应用列表
     * @param topUnit 租户代码
     * @param userCode 用户代码
     * @return 应用列表 JSONArray
     */
    JSONArray listUserApplications(String topUnit, String userCode);

    List<TreeNode<ModuleInfo>> listUserOptModules(String userCode, String applicationId);

    List<TreeNode<ModuleInfo>> listAnonymousOptModules(String applicationId);

    UserInfo validatePasswordCredential(LoginDto loginUser);
}
