package net.locode.platform.framework.certification;

import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class DefaultPasswordEncoderTest {

    @Test
    void bcryptSecretCanBeVerified() {
        DefaultPasswordEncoder encoder = new DefaultPasswordEncoder(ConstValueRepo.PSW_ENCRYPT_TYPE_BCRYPT);
        UserInfo holder = new UserInfo();
        holder.setUserCode("client-1");
        holder.setUserPin(encoder.encodePassword(holder, "correct-secret"));

        Assertions.assertTrue(encoder.checkPassword(holder, "correct-secret"));
        Assertions.assertFalse(encoder.checkPassword(holder, "wrong-secret"));
    }

    @Test
    void sha1SaltBehaviorRemainsCompatible() {
        DefaultPasswordEncoder encoder = new DefaultPasswordEncoder(ConstValueRepo.PSW_ENCRYPT_TYPE_SHA1_SALT);
        UserInfo holder = new UserInfo();
        holder.setUserCode("client-1");
        holder.setUserPin(encoder.encodePassword(holder, "correct-secret"));

        Assertions.assertTrue(encoder.checkPassword(holder, "correct-secret"));
        Assertions.assertFalse(encoder.checkPassword(holder, "wrong-secret"));
    }
}
