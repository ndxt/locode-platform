package net.locode.platform.framework.dicitionary;

public abstract class ConstValueRepo {

    public static final String DATA_VALID_STATUS_TRUE = "T";
    public static final String DATA_VALID_STATUS_FALSE = "F";

    public static final String USER_TYPE_NORMAL = "U";
    public static final String USER_TYPE_THIRD_APP = "T";
    public static final String USER_TYPE_ROBOT = "R";
    public static final String USER_TYPE_ANY = "A";

    public static final String PSW_ENCRYPT_TYPE_SM3 = "SM3";
    public static final String PSW_ENCRYPT_TYPE_BCRYPT = "BCrypt";
    //DEFAULT
    public static final String PSW_ENCRYPT_TYPE_SHA1_SALT = "Sha1_SALT";
    public static final String PSW_ENCRYPT_TYPE_SM3_SALT = "SM3_SALT";

    public static final String USER_LOGIN_DEFAULT_SOURCE = "web";
    /** 用户名密码 1 */
    public static final String USER_LOGIN_TYPE_PWD = "P";
    /** 第三方账号登录 1 */
    public static final String USER_LOGIN_TYPE_THIRD_APP = "T";
    /** 个人认证设备（可以是PC 或者 移动设备）登录 2 */
    public static final String USER_LOGIN_TYPE_DEVICE = "D";
    /** USB-KEY登录 3 */
    public static final String USER_LOGIN_TYPE_USB_KEY = "K";
    /** 生物认证  4 */
    public static final String USER_LOGIN_TYPE_BIOLOGICAL = "B";
}

