package net.locode.platform.system.service;

import net.locode.platform.system.dto.OAuthTokenResponse;

public interface ApiClientManager {

    OAuthTokenResponse issueClientCredentialsToken(String grantType, String clientId, String clientSecret);
}
