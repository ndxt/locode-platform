package net.locode.platform.system.service;

import com.centit.support.common.TreeNode;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;

import java.util.List;
import java.util.Set;

public interface UserAuthManager {
    UserInfo fetchLoginUser(String userId);

    UserInfo userLogin(LoginDto loginUser, HttpServletRequest request);

    UserInfo userAutoLogin(LoginDto loginUser, HttpServletRequest request);

    void userLogout(LoginInfo loginInfo);

    boolean checkUserId(String userId);

    Set<String> listUserOptPowers(String userCode, String applicationId);

    List<TreeNode<ModuleInfo>> listUserOptModules(String userCode, String applicationId);

    UserInfo validatePasswordCredential(LoginDto loginUser);
}
