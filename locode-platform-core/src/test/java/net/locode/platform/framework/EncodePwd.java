package net.locode.platform.framework;

import net.locode.platform.framework.certification.DefaultPasswordEncoder;
import net.locode.platform.system.po.UserInfo;

public class EncodePwd {

   // "SM3"; "BCrypt"; "Sha1_SALT"  "SM3_SALT";

    public static void main(String[] args) {
        UserInfo userInfo = new UserInfo();
        String pwd = "abc@LOCO1";
        userInfo.setUserCode("U0000000");
        DefaultPasswordEncoder encoder = new DefaultPasswordEncoder("BCrypt");
        System.out.print("BCrypt:");
        System.out.println(encoder.encodePassword(userInfo, pwd));
        encoder = new DefaultPasswordEncoder("SM3_SALT");
        System.out.print("SM3_SALT:");
        System.out.println(encoder.encodePassword(userInfo, pwd));
        encoder = new DefaultPasswordEncoder("SM3");
        System.out.print("SM3:");
        System.out.println(encoder.encodePassword(userInfo, pwd));
        encoder = new DefaultPasswordEncoder("Sha1_SALT");
        System.out.print("Sha1_SALT:");
        System.out.println(encoder.encodePassword(userInfo, pwd));
    }
}
