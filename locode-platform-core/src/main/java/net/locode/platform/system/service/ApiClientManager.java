package net.locode.platform.system.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.dto.OAuthTokenResponse;
import net.locode.platform.system.po.ApiClient;

import java.util.List;

public interface ApiClientManager {

    ApiClient createApiClient(ApiClient createRequest);

    ApiClient updateApiClient(ApiClient updateRequest);

    void deleteApiClient(String topUnit, String clientId);

    List<ApiClient> listApiClients(String topUnit, PageDesc pageDesc);

    OAuthTokenResponse issueClientCredentialsToken(String grantType, String clientId, String clientSecret);
}
