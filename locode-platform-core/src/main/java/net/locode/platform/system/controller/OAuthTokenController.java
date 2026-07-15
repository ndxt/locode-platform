package net.locode.platform.system.controller;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.OnM2mEnabledCondition;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.system.dto.OAuthErrorResponse;
import net.locode.platform.system.dto.OAuthTokenResponse;
import net.locode.platform.system.service.ApiClientManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Conditional;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;

@Tag(name = "OAuth2令牌接口", description = "M2M client_credentials 访问令牌签发")
@Controller
@RequestMapping("/sys/auth/oauth")
@Conditional(OnM2mEnabledCondition.class)
public class OAuthTokenController extends BaseController {

    private static final String CLIENT_CREDENTIALS = "client_credentials";

    @Autowired
    private ApiClientManager apiClientManager;

    @Operation(summary = "签发M2M访问令牌",
            description = "仅支持 client_credentials。响应中的 expires_in 为秒数，" +
                    "令牌过期后使用相同客户端凭证再次调用本接口即可重新签发；不签发 refresh_token。")
    @PostMapping(value = "/token", consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseBody
    public ResponseEntity<?> token(
            @RequestParam(name = "grant_type", required = false) String grantType,
            @RequestParam(name = "client_id", required = false) String clientId,
            @RequestParam(name = "client_secret", required = false) String clientSecret) {
        if (StringUtils.isBlank(grantType)) {
            return noStore(ResponseEntity.badRequest()).body(new OAuthErrorResponse(
                    "invalid_request", "grant_type is required"));
        }
        if (!CLIENT_CREDENTIALS.equals(grantType)) {
            return noStore(ResponseEntity.badRequest()).body(new OAuthErrorResponse(
                    "unsupported_grant_type", "Only client_credentials is supported"));
        }
        try {
            OAuthTokenResponse response = apiClientManager.issueClientCredentialsToken(
                    grantType, clientId, clientSecret);
            return noStore(ResponseEntity.ok()).body(response);
        } catch (ObjectException e) {
            if (e.getExceptionCode() == ResponseData.ERROR_UNAUTHORIZED) {
                return noStore(ResponseEntity.badRequest())
                        .body(new OAuthErrorResponse("invalid_client", "Invalid client credentials"));
            }
            return noStore(ResponseEntity.badRequest()).body(
                    new OAuthErrorResponse("invalid_request", e.getMessage()));
        }
    }

    private static ResponseEntity.BodyBuilder noStore(ResponseEntity.BodyBuilder builder) {
        return builder.header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache");
    }
}
