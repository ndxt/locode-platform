package net.locode.platform.system.service;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;

public interface UserAuthManager {
    UserInfo fetchLoginUser(String userId);

    UserInfo userLogin(LoginDto loginUser, HttpServletRequest request);

    UserInfo userAutoLogin(LoginDto loginUser, HttpServletRequest request);

    void userLogout(LoginInfo loginInfo);

    boolean checkUserId(String userId);
}
