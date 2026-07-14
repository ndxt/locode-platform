package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.config.OnM2mEnabledCondition;
import net.locode.platform.framework.certification.JwtTokenService;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.ApiClientDao;
import net.locode.platform.system.dto.ApiClientPrincipal;
import net.locode.platform.system.dto.OAuthTokenResponse;
import net.locode.platform.system.po.ApiClient;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.ApiClientManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service("apiClientManager")
@Transactional
@Conditional(OnM2mEnabledCondition.class)
public class ApiClientManagerImpl implements ApiClientManager {

    private static final String CLIENT_CREDENTIALS = "client_credentials";

    @Autowired
    private ApiClientDao apiClientDao;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtTokenService jwtTokenService;

    @Override
    public OAuthTokenResponse issueClientCredentialsToken(String grantType, String clientId, String clientSecret) {
        if (!CLIENT_CREDENTIALS.equals(grantType)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.oauth_grant_type_unsupported"));
        }
        if (StringUtils.isAnyBlank(clientId, clientSecret)) {
            throw invalidClient();
        }
        ApiClient apiClient = apiClientDao.getObjectById(clientId);
        if (apiClient == null || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(apiClient.getStatus())) {
            throw invalidClient();
        }
        validateClientConfiguration(apiClient);
        UserInfo secretHolder = new UserInfo();
        secretHolder.setUserCode(apiClient.getClientId());
        secretHolder.setUserPin(apiClient.getClientSecretHash());
        if (!passwordEncoder.checkPassword(secretHolder, clientSecret)) {
            throw invalidClient();
        }

        ApiClientPrincipal principal = new ApiClientPrincipal();
        principal.setClientId(apiClient.getClientId());
        principal.setClientName(apiClient.getClientName());
        principal.setApplicationId(apiClient.getApplicationId());
        principal.setTopUnit(apiClient.getTopUnit());
        principal.setRoleCode(apiClient.getBoundRoleCode());

        OAuthTokenResponse response = new OAuthTokenResponse();
        response.setAccessToken(jwtTokenService.issueToken(principal));
        response.setExpiresIn(jwtTokenService.getAccessTokenSeconds());
        return response;
    }

    private void validateClientConfiguration(ApiClient apiClient) {
        if (StringUtils.isAnyBlank(apiClient.getClientSecretHash(), apiClient.getApplicationId(),
                apiClient.getTopUnit(), apiClient.getBoundRoleCode())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.oauth_client_config_invalid"));
        }
    }

    private ObjectException invalidClient() {
        return new ObjectException(ResponseData.ERROR_UNAUTHORIZED,
                I18nSupport.getMessage("error.401.oauth_invalid_client"));
    }
}
