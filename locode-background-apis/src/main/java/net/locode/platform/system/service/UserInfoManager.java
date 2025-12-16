package net.locode.platform.system.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.dto.UserInfoDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;

import java.util.Collection;
import java.util.List;
import java.util.Map;

public interface UserInfoManager {

    UserInfo registerUser(UserInfoDto userInfo);

    UserInfo createUser(UserInfo userInfo, UserUnit userUnit);

    void blankOut(String userCode);

    void updateUserInfo(UserInfo userInfo);

    void changeLoginName(String userCode, String loginName);

    void changePhoneNumber(String userCode, String phoneNumber);

    void changeEmailId(String userCode, String emailId);
    /**
     * 修改密码
     * @param loginDto 登录信息
     * @param changType 1:用户修改， 2:后台修改 3：找回密码
     */
    void changeUserPassword(LoginDto loginDto, int changType);

    void changeUserStatus(String userCode, String userStatus);

    List<UserInfo> listUsersByProperties(Map<String, Object> filterMap, PageDesc pageDesc);

    List<UserInfo> listUsersByProperties(Map<String, Object> filterMap);

    List<UserInfo> listUsersByCodes(Collection<String> userCodes);

    UserInfo getUserByCode(String userCode);

}
