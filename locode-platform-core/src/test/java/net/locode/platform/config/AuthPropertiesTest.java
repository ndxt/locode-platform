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
        values.put("auth.login-captcha.enabled", false);
        values.put("auth.usb-key.enabled", true);
        values.put("auth.usb-key.challenge-expire-seconds", 90);
        values.put("auth.usb-key.auth-level", 4);
        values.put("auth.usb-key.default-algorithm", "SHA256withECDSA");
        values.put("auth.sso.callback-base-url", "https://platform.example.com/apis");
        values.put("auth.sso.state-expire-seconds", 600);
        values.put("auth.sso.default-redirect-uri", "/home");
        values.put("auth.m2m.enabled", true);
        values.put("auth.m2m.issuer", "locode-test");
        values.put("auth.m2m.signing-key-base64", "dGVzdC1zaWduaW5nLWtleQ==");
        values.put("auth.m2m.access-token-seconds", 1800);
        values.put("auth.m2m.resource-path-prefix", "/dde/gateway");
        values.put("auth.mcp-token.enabled", true);
        values.put("auth.mcp-token.default-expire-days", 60);
        values.put("auth.mcp-token.max-expire-days", 180);
        values.put("auth.mcp-token.max-active-tokens", 5);
        values.put("auth.mcp-token.redis-key-prefix", "locode:test:pat");
        values.put("auth.mcp-token.history-retention-days", 14);
        values.put("auth.mcp-token.max-retained-tokens", 25);
        values.put("auth.third-party.wx.enabled", true);
        values.put("auth.third-party.wx.app-id", "wx-app-id");
        values.put("auth.third-party.qrcode.expire-minutes", 8);
        values.put("auth.third-party.security.validate-redirect-uri", true);
        values.put("auth.third-party.security.redirect-uri-whitelist[0]", "https://trusted.example.com/");

        Binder binder = new Binder(
                ConfigurationPropertySources.from(new MapPropertySource("auth-test", values)));
        AuthProperties properties = binder.bind(AuthProperties.PREFIX, Bindable.of(AuthProperties.class)).get();
        Assertions.assertFalse(properties.getLoginCaptcha().isEnabled());
        Assertions.assertTrue(new AuthProperties().getLoginCaptcha().isEnabled());

        Assertions.assertTrue(properties.getUsbKey().isEnabled());
        Assertions.assertEquals(90, properties.getUsbKey().getChallengeExpireSeconds());
        Assertions.assertEquals(4, properties.getUsbKey().getAuthLevel());
        Assertions.assertEquals("SHA256withECDSA", properties.getUsbKey().getDefaultAlgorithm());
        Assertions.assertEquals("https://platform.example.com/apis", properties.getSso().getCallbackBaseUrl());
        Assertions.assertEquals(600, properties.getSso().getStateExpireSeconds());
        Assertions.assertEquals("/home", properties.getSso().getDefaultRedirectUri());
        Assertions.assertTrue(properties.getM2m().isEnabled());
        Assertions.assertEquals("locode-test", properties.getM2m().getIssuer());
        Assertions.assertEquals(1800, properties.getM2m().getAccessTokenSeconds());
        Assertions.assertEquals("/dde/gateway", properties.getM2m().getResourcePathPrefix());
        Assertions.assertTrue(properties.getMcpToken().isEnabled());
        Assertions.assertEquals(60, properties.getMcpToken().getDefaultExpireDays());
        Assertions.assertEquals(180, properties.getMcpToken().getMaxExpireDays());
        Assertions.assertEquals(5, properties.getMcpToken().getMaxActiveTokens());
        Assertions.assertEquals("locode:test:pat", properties.getMcpToken().getRedisKeyPrefix());
        Assertions.assertEquals(14, properties.getMcpToken().getHistoryRetentionDays());
        Assertions.assertEquals(25, properties.getMcpToken().getMaxRetainedTokens());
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
                .withProperty("auth.usb-key.enabled", "true");
        ConditionContext context = new TestConditionContext(environment);

        boolean matches = new OnUsbKeyEnabledCondition().matches(context, null);

        Assertions.assertTrue(matches);
    }

    @Test
    void m2mConditionUsesUnifiedPrefix() {
        MockEnvironment environment = new MockEnvironment()
                .withProperty("auth.m2m.enabled", "true");
        ConditionContext context = new TestConditionContext(environment);

        boolean matches = new OnM2mEnabledCondition().matches(context, null);

        Assertions.assertTrue(matches);
    }

    @Test
    void mcpTokenConditionIsDisabledByDefaultAndUsesUnifiedPrefix() {
        ConditionContext disabledContext = new TestConditionContext(new MockEnvironment());
        ConditionContext enabledContext = new TestConditionContext(
                new MockEnvironment().withProperty("auth.mcp-token.enabled", "true"));

        Assertions.assertFalse(new OnMcpTokenEnabledCondition().matches(disabledContext, null));
        Assertions.assertTrue(new OnMcpTokenEnabledCondition().matches(enabledContext, null));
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
