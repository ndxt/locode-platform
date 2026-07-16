package net.locode.platform.system.controller;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.OnM2mEnabledCondition;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.system.dto.OAuthErrorResponse;
import net.locode.platform.system.dto.OAuthTokenResponse;
import net.locode.platform.system.po.ApiClient;
import net.locode.platform.system.service.ApiClientManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Conditional;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "M2M接口", description = "M2M API客户端维护和client_credentials访问令牌签发")
@Controller
@RequestMapping("/sys/m2m")
@Conditional(OnM2mEnabledCondition.class)
public class M2MTokenController extends BaseController {

    private static final String CLIENT_CREDENTIALS = "client_credentials";

    @Autowired
    private ApiClientManager apiClientManager;

    @Operation(summary = "新建API客户端", description = "客户端密钥仅用于本次创建，服务端只保存其哈希值")
    @PostMapping("/clients")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "createRequest.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    @RecordOperationLog(content = "创建API客户端：{createRequest.clientName}", module = "m2mClient",
            method = "create", topUnit = "createRequest.topUnit")
    public ApiClient createApiClient(
            @RequestBody ApiClient createRequest) {
        return apiClientManager.createApiClient(createRequest);
    }

    @Operation(summary = "修改API客户端", description = "只能修改客户端名称、状态和说明")
    @PutMapping("/clients")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "updateRequest.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    @RecordOperationLog(content = "修改API客户端：{updateRequest.clientId}", module = "m2mClient",
            method = "update", topUnit = "updateRequest.topUnit")
    public ApiClient updateApiClient(
            @RequestBody ApiClient updateRequest) {
        return apiClientManager.updateApiClient(updateRequest);
    }

    @Operation(summary = "删除API客户端")
    @DeleteMapping("/clients/{topUnit}/{clientId}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    @RecordOperationLog(content = "删除API客户端：{clientId}", module = "m2mClient",
            method = "delete", topUnit = "topUnit")
    public void deleteApiClient(
            @Parameter(description = "租户代码", required = true) @PathVariable String topUnit,
            @Parameter(description = "客户端ID", required = true) @PathVariable String clientId) {
        apiClientManager.deleteApiClient(topUnit, clientId);
    }

    @Operation(summary = "查询当前租户的API客户端")
    @GetMapping("/clients/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public PageQueryResult<ApiClient> listApiClients(
            @Parameter(description = "租户代码", required = true) @PathVariable String topUnit,
            PageDesc pageDesc) {
        List<ApiClient> apiClients = apiClientManager.listApiClients(topUnit, pageDesc);
        return PageQueryResult.createResult(apiClients, pageDesc);
    }

    /**
     * 采用OAuth协议签发M2M访问令牌
     * 在客户端凭证模式（Client Credentials） 的 M2M 场景中，使用 refresh_token 不仅多余，反而会引入不必要的安全风险。
     * 最佳实践是直接禁用 Refresh Token 的颁发。
     * @param grantType 授权模式，必须为 client_credentials
     * @param clientId 客户端id
     * @param clientSecret 客户端密钥
     * @return 访问令牌
     */
    @Operation(summary = "采用OAuth协议签发M2M访问令牌",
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
