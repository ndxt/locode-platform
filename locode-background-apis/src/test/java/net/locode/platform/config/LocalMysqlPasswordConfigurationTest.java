package net.locode.platform.config;

import net.locode.platform.framework.certification.DefaultPasswordEncoder;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;

class LocalMysqlPasswordConfigurationTest {

    @Test
    void localMysqlProfileVerifiesExistingBcryptPasswords() throws IOException {
        StandardEnvironment environment = new StandardEnvironment();
        YamlPropertySourceLoader loader = new YamlPropertySourceLoader();
        for (PropertySource<?> source : loader.load("default", new ClassPathResource("application.yaml"))) {
            environment.getPropertySources().addLast(source);
        }
        for (PropertySource<?> source : loader.load("local-mysql",
                new ClassPathResource("application-local-mysql.yaml"))) {
            environment.getPropertySources().addFirst(source);
        }
        ApplicationProperties properties = new ApplicationProperties();
        properties.setApp(Binder.get(environment)
                .bind("framework.app", ApplicationProperties.AppConfig.class).get());
        Assertions.assertEquals(ConstValueRepo.PSW_ENCRYPT_TYPE_BCRYPT,
                properties.getApp().getPswEncryptType());

        SystemBeanConfig beans = new SystemBeanConfig();
        ReflectionTestUtils.setField(beans, "applicationProperties", properties);
        PasswordEncoder configuredEncoder = beans.passwordEncoder();
        UserInfo holder = new UserInfo();
        holder.setUserCode("local-mysql-password-test");
        holder.setUserPin(new DefaultPasswordEncoder(ConstValueRepo.PSW_ENCRYPT_TYPE_BCRYPT)
                .encodePassword(holder, "correct-password"));

        Assertions.assertTrue(configuredEncoder.checkPassword(holder, "correct-password"));
        Assertions.assertFalse(configuredEncoder.checkPassword(holder, "wrong-password"));
    }
}
