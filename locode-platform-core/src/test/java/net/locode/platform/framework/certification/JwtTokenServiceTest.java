package net.locode.platform.framework.certification;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.system.dto.ApiClientPrincipal;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Date;

public class JwtTokenServiceTest {

    private static final String SIGNING_KEY = "0123456789abcdef0123456789abcdef";

    @Test
    void issueAndValidateToken() throws Exception {
        JwtTokenService service = createService("locode-test");
        ApiClientPrincipal source = principal();

        String token = service.issueToken(source);
        ApiClientPrincipal validated = service.validateToken(token);
        Assertions.assertTrue(SignedJWT.parse(token).getJWTClaimsSet().getExpirationTime().after(new Date()));

        Assertions.assertEquals(source.getClientId(), validated.getClientId());
        Assertions.assertEquals(source.getApplicationId(), validated.getApplicationId());
        Assertions.assertEquals(source.getTopUnit(), validated.getTopUnit());
        Assertions.assertEquals(source.getRoleCode(), validated.getRoleCode());
    }

    @Test
    void rejectTamperedToken() {
        JwtTokenService service = createService("locode-test");
        String token = service.issueToken(principal());
        // 篡改签名段的首字符。不能篡改末字符：HS256 签名 32 字节 Base64URL 编码后
        // 最后一个字符只含 4 个有效位，'A'/'B' 高位相同会导致解码字节不变、签名依然有效。
        int signatureStart = token.lastIndexOf('.') + 1;
        char replacement = token.charAt(signatureStart) == 'A' ? 'B' : 'A';
        String tampered = token.substring(0, signatureStart) + replacement + token.substring(signatureStart + 1);

        Assertions.assertThrows(IllegalArgumentException.class,
                () -> service.validateToken(tampered));
    }

    @Test
    void rejectWrongIssuer() {
        String token = createService("issuer-a").issueToken(principal());

        Assertions.assertThrows(IllegalArgumentException.class,
                () -> createService("issuer-b").validateToken(token));
    }

    @Test
    void rejectExpiredToken() throws Exception {
        Date now = new Date();
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .issuer("locode-test")
                .subject("m2mApi:client-1")
                .audience("app-1")
                .issueTime(new Date(now.getTime() - 120_000L))
                .expirationTime(new Date(now.getTime() - 60_000L))
                .claim("clientId", "client-1")
                .claim("topUnit", "tenant-1")
                .claim("roleCode", "ROLE_API")
                .build();
        SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
        jwt.sign(new MACSigner(SIGNING_KEY.getBytes(StandardCharsets.UTF_8)));

        Assertions.assertThrows(IllegalArgumentException.class,
                () -> createService("locode-test").validateToken(jwt.serialize()));
    }

    @Test
    void rejectShortSigningKey() {
        AuthProperties properties = new AuthProperties();
        properties.getM2m().setSigningKeyBase64(Base64.getEncoder()
                .encodeToString("short-key".getBytes(StandardCharsets.UTF_8)));
        JwtTokenService service = new JwtTokenService();
        ReflectionTestUtils.setField(service, "authProperties", properties);

        Assertions.assertThrows(IllegalStateException.class, service::init);
    }

    public static JwtTokenService createService(String issuer) {
        AuthProperties properties = new AuthProperties();
        properties.getM2m().setIssuer(issuer);
        properties.getM2m().setAccessTokenSeconds(600);
        properties.getM2m().setSigningKeyBase64(Base64.getEncoder().encodeToString(
                SIGNING_KEY.getBytes(StandardCharsets.UTF_8)));
        JwtTokenService service = new JwtTokenService();
        ReflectionTestUtils.setField(service, "authProperties", properties);
        service.init();
        return service;
    }

    public static ApiClientPrincipal principal() {
        ApiClientPrincipal principal = new ApiClientPrincipal();
        principal.setClientId("client-1");
        principal.setClientName("测试客户端");
        principal.setApplicationId("app-1");
        principal.setTopUnit("tenant-1");
        principal.setRoleCode("ROLE_API");
        return principal;
    }
}
