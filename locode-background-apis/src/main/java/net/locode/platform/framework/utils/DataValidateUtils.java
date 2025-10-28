package net.locode.platform.framework.utils;

public abstract class DataValidateUtils {

    public static boolean isCellPhoneNumber(String phoneNumber) {
        if(phoneNumber == null || phoneNumber.length() != 11) {
            return false;
        }
        if(phoneNumber.charAt(0) != '1') {
            return false;
        }
        for(int i = 1; i < phoneNumber.length(); i++) {
            char c = phoneNumber.charAt(i);
            if(c < '0' || c > '9') {
                return false;
            }
        }
        return true;
    }
}
