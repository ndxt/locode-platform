package net.locode.platform.system.service;

import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.dto.UserInfoDto;
import net.locode.platform.system.dto.VerifyCodeDto;
import net.locode.platform.system.po.UserInfo;

public interface CodeVerifyManager {

    ResponseData sendVerifyCode(VerifyCodeDto verifyCode, UserInfo currentUser);

    void checkVerifyCode(UserInfoDto userInfo, boolean useDBInfo);

    ResponseData sendRegisterSmsCode(String mobile, String code);

    ResponseData sendConfirmationSmsCode(String mobile, String code);

    ResponseData sendRegisterEmailCode(String email, String code);

    ResponseData sendConfirmationEmailCode(String email, String code);
}
