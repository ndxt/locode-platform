package net.locode.platform.system.service;

import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.UserInfo;

public interface UserAuthManager {
    UserInfo fetchLoginUser(String userId);

    UserInfo userLogin(LoginDto loginUser, String pswEncryptType);

    void userLogout(LoginDto loginUser);

}
