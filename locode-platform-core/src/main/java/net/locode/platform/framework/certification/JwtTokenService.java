package net.locode.platform.framework.certification;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jose.crypto.MACVerifier;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import jakarta.annotation.PostConstruct;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.config.OnM2mEnabledCondition;
import net.locode.platform.system.dto.ApiClientPrincipal;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.text.ParseException;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.UUID;

/**
 * M2M JWT 签发与校验服务，当前使用 HS256。
 */
@Component
@Conditional(OnM2mEnabledCondition.class)
public class JwtTokenService {

    private static final int MINIMUM_HS256_KEY_BYTES = 32;

    @Autowired
    private AuthProperties authProperties;

    private byte[] signingKey;

    @PostConstruct
    public void init() {
        if (StringUtils.isBlank(authProperties.getM2m().getIssuer())) {
            throw new IllegalStateException("auth.m2m.issuer 未配置");
        }
        if (authProperties.getM2m().getAccessTokenSeconds() <= 0) {
            throw new IllegalStateException("auth.m2m.access-token-seconds 必须大于0");
        }
        String keyBase64 = authProperties.getM2m().getSigningKeyBase64();
        if (StringUtils.isBlank(keyBase64)) {
            throw new IllegalStateException("auth.m2m.signing-key-base64 未配置");
        }
        try {
            signingKey = Base64.getDecoder().decode(keyBase64.getBytes(StandardCharsets.US_ASCII));
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("auth.m2m.signing-key-base64 不是有效 Base64", e);
        }
        if (signingKey.length < MINIMUM_HS256_KEY_BYTES) {
            throw new IllegalStateException("auth.m2m.signing-key-base64 解码后不能少于32字节");
        }
    }

    public String issueToken(ApiClientPrincipal principal) {
        Date now = new Date();
        long expiresIn = authProperties.getM2m().getAccessTokenSeconds();
        Date expiresAt = new Date(now.getTime() + expiresIn * 1000L);
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .issuer(authProperties.getM2m().getIssuer())
                .subject(ApiClientPrincipal.USER_CODE_PREFIX + principal.getClientId())
                .audience(principal.getApplicationId())
                .issueTime(now)
                .expirationTime(expiresAt)
                .jwtID(UUID.randomUUID().toString())
                .claim("clientId", principal.getClientId())
                .claim("clientName", principal.getClientName())
                .claim("topUnit", principal.getTopUnit())
                .claim("roleCode", principal.getRoleCode())
                .build();
        SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
        try {
            jwt.sign(new MACSigner(signingKey));
            return jwt.serialize();
        } catch (JOSEException e) {
            throw new IllegalStateException("JWT签发失败", e);
        }
    }

    public ApiClientPrincipal validateToken(String token) {
        try {
            SignedJWT jwt = SignedJWT.parse(token);
            if (!JWSAlgorithm.HS256.equals(jwt.getHeader().getAlgorithm())
                    || !jwt.verify(new MACVerifier(signingKey))) {
                throw new IllegalArgumentException("JWT签名无效");
            }
            JWTClaimsSet claims = jwt.getJWTClaimsSet();
            Date now = new Date();
            if (!Strings.CS.equals(authProperties.getM2m().getIssuer(), claims.getIssuer())
                    || claims.getExpirationTime() == null
                    || !claims.getExpirationTime().after(now)
                    || claims.getIssueTime() == null
                    || claims.getIssueTime().after(new Date(now.getTime() + 60_000L))) {
                throw new IllegalArgumentException("JWT声明无效");
            }
            String clientId = claims.getStringClaim("clientId");
            String subject = claims.getSubject();
            List<String> audience = claims.getAudience();
            String applicationId = audience.size() == 1 ? audience.get(0) : null;
            String topUnit = claims.getStringClaim("topUnit");
            String roleCode = claims.getStringClaim("roleCode");
            if (StringUtils.isAnyBlank(clientId, applicationId, topUnit, roleCode)
                    || !Strings.CS.equals(ApiClientPrincipal.USER_CODE_PREFIX + clientId, subject)) {
                throw new IllegalArgumentException("JWT身份声明不完整");
            }
            ApiClientPrincipal principal = new ApiClientPrincipal();
            principal.setClientId(clientId);
            principal.setClientName(claims.getStringClaim("clientName"));
            principal.setApplicationId(applicationId);
            principal.setTopUnit(topUnit);
            principal.setRoleCode(roleCode);
            return principal;
        } catch (ParseException | JOSEException e) {
            throw new IllegalArgumentException("JWT无效", e);
        }
    }

    public long getAccessTokenSeconds() {
        return authProperties.getM2m().getAccessTokenSeconds();
    }
}
