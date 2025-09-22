package net.locode.platform.system.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.dto.UserInfoDto;
import net.locode.platform.system.po.UserInfo;

import java.util.List;
import java.util.Map;

public interface UserInfoManager {

    UserInfo registerUser(UserInfoDto userInfo);

    void blankOut(String userCode);

    void updateUserInfo(UserInfo userInfo);

    void changeLoginName(String userCode, String loginName);

    void changePhoneNumber(String userCode, String phoneNumber);

    void changeEmailNo(String userCode, String emailNo);

    void changeUserPassword(String userCode, String password);

    void changeUserType(String userCode, String innerDesc, String userType);

    void changeUserStatus(String userCode, String userStatus);

    List<UserInfo> queryUsers(Map<String, Object> filter, PageDesc pageDesc);


    UserInfo getUserById(String userCode);
}
