package net.locode.platform.config;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.env.Environment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.mock.env.MockEnvironment;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 验证统一认证配置的三个子配置块能正确绑定。
 */
class AuthPropertiesTest {

    @Test
    void bindAllAuthenticationSections() {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("auth.usbkey.enabled", true);
        values.put("auth.usbkey.challenge-expire-seconds", 90);
        values.put("auth.usbkey.auth-level", 4);
        values.put("auth.usbkey.default-algorithm", "SHA256withECDSA");
        values.put("auth.sso.callback-base-url", "https://platform.example.com/apis");
        values.put("auth.sso.state-expire-seconds", 600);
        values.put("auth.sso.default-redirect-uri", "/home");
        values.put("auth.third-party.wx.enabled", true);
        values.put("auth.third-party.wx.app-id", "wx-app-id");
        values.put("auth.third-party.qrcode.expire-minutes", 8);
        values.put("auth.third-party.security.validate-redirect-uri", true);
        values.put("auth.third-party.security.redirect-uri-whitelist[0]", "https://trusted.example.com/");

        Binder binder = new Binder(
                ConfigurationPropertySources.from(new MapPropertySource("auth-test", values)));
        AuthProperties properties = binder.bind(AuthProperties.PREFIX, Bindable.of(AuthProperties.class)).get();

        Assertions.assertTrue(properties.getUsbkey().isEnabled());
        Assertions.assertEquals(90, properties.getUsbkey().getChallengeExpireSeconds());
        Assertions.assertEquals(4, properties.getUsbkey().getAuthLevel());
        Assertions.assertEquals("SHA256withECDSA", properties.getUsbkey().getDefaultAlgorithm());
        Assertions.assertEquals("https://platform.example.com/apis", properties.getSso().getCallbackBaseUrl());
        Assertions.assertEquals(600, properties.getSso().getStateExpireSeconds());
        Assertions.assertEquals("/home", properties.getSso().getDefaultRedirectUri());
        Assertions.assertTrue(properties.getThirdParty().getWx().isEnabled());
        Assertions.assertEquals("wx-app-id", properties.getThirdParty().getWx().getAppId());
        Assertions.assertEquals(8, properties.getThirdParty().getQrcode().getExpireMinutes());
        Assertions.assertTrue(properties.getThirdParty()
                .isValidRedirectUri("https://trusted.example.com/callback"));
        Assertions.assertFalse(properties.getThirdParty()
                .isValidRedirectUri("https://untrusted.example.com/callback"));
    }

    @Test
    void usbKeyConditionUsesUnifiedPrefix() {
        MockEnvironment environment = new MockEnvironment()
                .withProperty("auth.usbkey.enabled", "true");
        ConditionContext context = new TestConditionContext(environment);

        boolean matches = new OnUsbKeyEnabledCondition().matches(context, null);

        Assertions.assertTrue(matches);
    }

    private static class TestConditionContext implements ConditionContext {

        private final Environment environment;

        private TestConditionContext(Environment environment) {
            this.environment = environment;
        }

        @Override
        public BeanDefinitionRegistry getRegistry() {
            return null;
        }

        @Override
        public ConfigurableListableBeanFactory getBeanFactory() {
            return null;
        }

        @Override
        public Environment getEnvironment() {
            return environment;
        }

        @Override
        public ResourceLoader getResourceLoader() {
            return null;
        }

        @Override
        public ClassLoader getClassLoader() {
            return null;
        }
    }
}
