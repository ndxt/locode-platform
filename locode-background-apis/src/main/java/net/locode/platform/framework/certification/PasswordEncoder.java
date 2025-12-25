package net.locode.platform.framework.certification;

import net.locode.platform.system.po.UserInfo;

public interface PasswordEncoder {
    /**
     * 检测密码强度
     * @param password 密码
     * @param minLength 密码的最小长度
     * @return 强度值是否达标
     */
    boolean checkPasswordStrength(String password, int minLength);
    /**
     * 对密码进行加密
     * @param userInfo 用户信息
     * @param password 密码
     * @return 加密后的密码
     */
    String encodePassword(UserInfo userInfo, String password);
    /**
     * 检测密码是否匹配
     * @param userInfo 用户信息
     * @param password 密码
     * @return 密码是否匹配
     */
    boolean checkPassword(UserInfo userInfo, String password);
}
