package net.locode.platform.framework.auth;

import com.centit.support.security.Sha1Encoder;
import net.locode.platform.framework.module.UserInfo;
import org.apache.commons.lang3.StringUtils;

public abstract class PasswordEncoderUtils {
    public static String encodePassword(UserInfo userInfo, String password){
        return Sha1Encoder.encodeBase64( userInfo.getUserCode() + password, true);
    }

    public static boolean checkPassword(UserInfo userInfo, String password){
        return StringUtils.equals(
                userInfo.getUserPin(),
                encodePassword(userInfo, password));
    }
}
