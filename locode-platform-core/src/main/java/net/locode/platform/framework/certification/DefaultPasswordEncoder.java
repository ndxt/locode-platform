package net.locode.platform.framework.certification;

import com.centit.support.security.SM3Util;
import com.centit.support.security.Sha1Encoder;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.utils.BCrypt;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.codec.binary.Base64;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

public class DefaultPasswordEncoder implements PasswordEncoder{

    private final String pswEncryptType;

    public DefaultPasswordEncoder(String encryptType){
        this.pswEncryptType = encryptType;
    }

    @Override
    public boolean isWeakPassword(String password, int minLength){
        if(StringUtils.isBlank(password)){
            return true;
        }
        int passwordLen = password.length();
        if(passwordLen < minLength){
            return true;
        }
        int hasDigit = 0, hasLowLetter = 0, hasUpLetter = 0, hasOtherLetter = 0;
        for(int i=0; i<passwordLen; i++){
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
        return hasDigit + hasLowLetter + hasUpLetter + hasOtherLetter < 3;
    }

    private static String encodePasswordUsShaCodeAsSalt(UserInfo userInfo, String password){
        return Sha1Encoder.encodeBase64( userInfo.getUserCode() + password, true);
    }

    private static boolean checkPasswordUsShaCodeAsSalt(UserInfo userInfo, String password){
        return Strings.CS.equals(
                userInfo.getUserPin(),
                encodePasswordUsShaCodeAsSalt(userInfo, password));
    }

    private static String encodePasswordUsSM3CodeAsSalt(UserInfo userInfo, String password){
        return new String(Base64.encodeBase64URLSafe(
                SM3Util.hash((userInfo.getUserCode() +  password).getBytes())));
    }

    private static boolean checkPasswordUsSM3CodeAsSalt(UserInfo userInfo, String password){
        return Strings.CS.equals(
                userInfo.getUserPin(),
                encodePasswordUsSM3CodeAsSalt(userInfo, password));
    }

    private static String encodePasswordUsSM3(UserInfo userInfo, String password){
         return new String(Base64.encodeBase64URLSafe(
                SM3Util.hash(password.getBytes())));
    }

    private static boolean checkPasswordUsSM3(UserInfo userInfo, String password){
        return Strings.CS.equals(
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

    @Override
    public String encodePassword(UserInfo userInfo, String password){
        return switch (pswEncryptType) {
            case ConstValueRepo.PSW_ENCRYPT_TYPE_SM3 -> encodePasswordUsSM3(userInfo, password);
            case ConstValueRepo.PSW_ENCRYPT_TYPE_SM3_SALT -> encodePasswordUsSM3CodeAsSalt(userInfo, password);
            case ConstValueRepo.PSW_ENCRYPT_TYPE_BCRYPT -> encodePasswordUsBCrypt(userInfo, password);
            //case ConstValueRepo.PSW_ENCRYPT_TYPE_SHA1_SALT -> encodePasswordUsShaCodeAsSalt(userInfo, password);
            default -> encodePasswordUsShaCodeAsSalt(userInfo, password);
        };
    }

    @Override
    public boolean checkPassword(UserInfo userInfo, String password){
        return switch (pswEncryptType) {
            case ConstValueRepo.PSW_ENCRYPT_TYPE_SM3 -> checkPasswordUsSM3(userInfo, password);
            case ConstValueRepo.PSW_ENCRYPT_TYPE_SM3_SALT -> checkPasswordUsSM3CodeAsSalt(userInfo, password);
            case ConstValueRepo.PSW_ENCRYPT_TYPE_BCRYPT -> checkPasswordUsBCrypt(userInfo, password);
            default -> checkPasswordUsShaCodeAsSalt(userInfo, password);
        };
    }

}
