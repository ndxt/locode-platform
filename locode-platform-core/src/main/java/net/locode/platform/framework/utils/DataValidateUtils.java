package net.locode.platform.framework.utils;

import org.apache.commons.lang3.StringUtils;

public final class DataValidateUtils {

    private static final int PHONE_NUMBER_LENGTH = 11;
    private static final int ID_CARD_LENGTH_15 = 15;
    private static final int ID_CARD_LENGTH_18 = 18;

    private DataValidateUtils() {
        throw new IllegalAccessError("Utility class");
    }

    public static boolean isCellPhoneNumber(String phoneNumber) {
        if(phoneNumber == null || phoneNumber.length() != PHONE_NUMBER_LENGTH) {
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

    /**
     * 十七位数字本体码权重
     */
    private static final int[] WEIGHT = {7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2};
    /**
     * mod11,对应校验码字符值
     */
    private static final char[] VALIDATE = {'1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'};
    public static boolean checkIdCardNo(String idCard) {
        if (StringUtils.isBlank(idCard)) {
            return false;
        }
        String idCardNo = idCard.trim();
        //32012378 1030153
        if (idCardNo.length() == ID_CARD_LENGTH_15) {
            for(int i = 0; i < ID_CARD_LENGTH_15; i++){
                if(idCard.charAt(i) < '0' || idCard.charAt(i) > '9'){
                    return false;
                }
            }
            int month = Integer.parseInt(idCard.substring(8, 10));
            int day = Integer.parseInt(idCard.substring(10, 12));
            return month > 0 && month < 13 && day > 0 && day < 32;
        }
        if (idCardNo.length() != ID_CARD_LENGTH_18) {
            return false;
        }
        // wi*Ai和
        int sum = 0;
        // 进行模11运算
        int mod;

        for (int i = 0; i < 17; i++) {
            char curChar = idCardNo.charAt(i);
            if (curChar < '0' || curChar > '9') {
                return false;
            }
            sum += (idCardNo.charAt(i) - '0') * WEIGHT[i];
        }
        int year = Integer.parseInt(idCard.substring(6, 10));
        int month = Integer.parseInt(idCard.substring(10, 12));
        int day = Integer.parseInt(idCard.substring(12, 14));
        // 进行模11运算 codefan@sina.com
        mod = sum % 11;
        return VALIDATE[mod] == idCardNo.charAt(17) &&
                year > 1900 && year < 2100 && month > 0 && month < 13 && day > 0 && day < 32;
    }

}
