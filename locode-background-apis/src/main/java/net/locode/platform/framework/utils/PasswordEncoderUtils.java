package net.locode.platform.framework.utils;

import com.centit.support.security.SM3Util;
import com.centit.support.security.Sha1Encoder;
import net.locode.platform.framework.dicitionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.codec.binary.Base64;
import org.apache.commons.lang3.StringUtils;

public abstract class PasswordEncoderUtils {

    public static int checkPasswordStrength(String password, int minLength){
        if(StringUtils.isBlank(password)){
            return -1;
        }
        int passwrodLen = password.length();
        int mathLength = passwrodLen>=minLength? 1 : -1;
        int hasDigit = 0, hasLowLetter = 0, hasUpLetter = 0, hasOtherLetter = 0;
        for(int i=0; i<passwrodLen; i++){
            char c = password.charAt(i);
            if(c>='0' && c<='9'){
                hasDigit = 1;
            } else if(c>='a' && c<='z'){
                hasLowLetter = 1;
            } else if(c>='A' && c<='Z'){
                hasUpLetter = 1;
            } else {
                hasOtherLetter = 1;
            }
        }
        return mathLength * (hasDigit + hasLowLetter + hasUpLetter + hasOtherLetter);
    }

    private static String encodePasswordUsShaCodeAsSalt(UserInfo userInfo, String password){
        return Sha1Encoder.encodeBase64( userInfo.getUserCode() + password, true);
    }

    private static boolean checkPasswordUsShaCodeAsSalt(UserInfo userInfo, String password){
        return StringUtils.equals(
                userInfo.getUserPin(),
                encodePasswordUsShaCodeAsSalt(userInfo, password));
    }

    private static String encodePasswordUsSM3CodeAsSalt(UserInfo userInfo, String password){
        return new String(Base64.encodeBase64URLSafe(
                SM3Util.hash((userInfo.getUserCode() +  password).getBytes())));
    }

    private static boolean checkPasswordUsSM3CodeAsSalt(UserInfo userInfo, String password){
        return StringUtils.equals(
                userInfo.getUserPin(),
                encodePasswordUsSM3CodeAsSalt(userInfo, password));
    }

    private static String encodePasswordUsSM3(UserInfo userInfo, String password){
         return new String(Base64.encodeBase64URLSafe(
                SM3Util.hash(password.getBytes())));
    }

    private static boolean checkPasswordUsSM3(UserInfo userInfo, String password){
        return StringUtils.equals(
                userInfo.getUserPin(),
                encodePasswordUsSM3(userInfo, password));
    }

    private static String encodePasswordUsBCrypt(UserInfo userInfo, String password){
        String salt = BCrypt.gensalt("$2a", 10);
        return BCrypt.hashpw(password, salt);
    }

    private static boolean checkPasswordUsBCrypt(UserInfo userInfo, String password){
        return BCrypt.checkpw(password, userInfo.getUserPin());
    }

    public static String encodePassword(UserInfo userInfo, String password, String pswEncryptType){
        return switch (pswEncryptType) {
            case ConstValueRepo.PSW_ENCRYPT_TYPE_SM3 -> encodePasswordUsSM3(userInfo, password);
            case ConstValueRepo.PSW_ENCRYPT_TYPE_SM3_SALT -> encodePasswordUsSM3CodeAsSalt(userInfo, password);
            case ConstValueRepo.PSW_ENCRYPT_TYPE_BCRYPT -> encodePasswordUsBCrypt(userInfo, password);
            default -> encodePasswordUsShaCodeAsSalt(userInfo, password);
        };
    }
    public static boolean checkPassword(UserInfo userInfo, String password, String pswEncryptType){
        return StringUtils.equals(
                userInfo.getUserPin(),
                encodePassword(userInfo, password, pswEncryptType));
    }

}
