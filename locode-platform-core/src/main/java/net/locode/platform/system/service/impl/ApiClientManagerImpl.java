package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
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
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service("apiClientManager")
@Transactional
@Conditional(OnM2mEnabledCondition.class)
public class ApiClientManagerImpl implements ApiClientManager {

    private static final String CLIENT_CREDENTIALS = "client_credentials";

    @Autowired
    private ApiClientDao apiClientDao;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtTokenService jwtTokenService;

    @Override
    public ApiClient createApiClient(ApiClient createRequest) {
        if (StringUtils.isAnyBlank(createRequest.getClientSecret(), createRequest.getApplicationId(),
                createRequest.getBoundRoleCode())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.oauth_client_fields_required"));
        }
        validateApplication(createRequest.getTopUnit(), createRequest.getApplicationId());

        String clientId = StringUtils.trimToNull(createRequest.getClientId());
        if (clientId == null) {
            clientId = UuidOpt.getUuidAsString22();
        }
        if (apiClientDao.getObjectById(clientId) != null) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_CONFLICT,
                    I18nSupport.getMessage("error.702.oauth_client_id_exists", clientId));
        }

        ApiClient apiClient = new ApiClient();
        apiClient.setClientId(clientId);
        apiClient.setClientSecretHash(encodeClientSecret(clientId, createRequest.getClientSecret()));
        apiClient.setApplicationId(createRequest.getApplicationId());
        apiClient.setTopUnit(createRequest.getTopUnit());
        apiClient.setClientName(StringUtils.trimToNull(createRequest.getClientName()));
        apiClient.setClientDesc(StringUtils.trimToNull(createRequest.getClientDesc()));
        apiClient.setBoundRoleCode(createRequest.getBoundRoleCode());
        apiClient.setStatus(StringUtils.defaultIfBlank(createRequest.getStatus(),
                ConstValueRepo.DATA_VALID_STATUS_TRUE));
        validateStatus(apiClient.getStatus());
        apiClient.setCreateTime(DatetimeOpt.currentUtilDate());
        apiClient.setLastUpdateTime(apiClient.getCreateTime());
        apiClientDao.saveNewObject(apiClient);
        return apiClient;
    }

    @Override
    public ApiClient updateApiClient(ApiClient updateRequest) {
        ApiClient apiClient = requireTenantApiClient(updateRequest.getTopUnit(), updateRequest.getClientId());
        String status = StringUtils.trimToNull(updateRequest.getStatus());
        validateStatus(status);
        apiClient.setClientName(StringUtils.trimToNull(updateRequest.getClientName()));
        apiClient.setStatus(status);
        apiClient.setClientDesc(StringUtils.trimToNull(updateRequest.getClientDesc()));
        apiClient.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        apiClientDao.updateObject(new String[]{"clientName", "status", "clientDesc", "lastUpdateTime"}, apiClient);
        return apiClient;
    }

    @Override
    public void deleteApiClient(String topUnit, String clientId) {
        ApiClient apiClient = requireTenantApiClient(topUnit, clientId);
        apiClientDao.deleteObjectById(apiClient.getClientId());
    }

    @Override
    public List<ApiClient> listApiClients(String topUnit, PageDesc pageDesc) {
        validateTopUnit(topUnit);
        return apiClientDao.listObjectsByProperties(Map.of("topUnit", topUnit.trim()), pageDesc);
    }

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

    private ApiClient requireTenantApiClient(String topUnit, String clientId) {
        validateTopUnit(topUnit);
        if (StringUtils.isBlank(clientId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.oauth_client_id_required"));
        }
        ApiClient apiClient = apiClientDao.getObjectById(clientId);
        if (apiClient == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.oauth_client_not_found", clientId));
        }
        if (!Strings.CS.equals(topUnit, apiClient.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.oauth_client_not_belong_to_tenant"));
        }
        return apiClient;
    }

    private void validateTopUnit(String topUnit) {
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.topunit_required"));
        }
    }

    private void validateApplication(String topUnit, String applicationId) {
        ApplicationInfo application = applicationManager.getApplicationInfoById(applicationId);
        if (application == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.application_not_exist", applicationId));
        }
        if (!Strings.CS.equals(topUnit.trim(), application.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.oauth_application_not_belong_to_tenant"));
        }
    }

    private String encodeClientSecret(String clientId, String clientSecret) {
        UserInfo secretHolder = new UserInfo();
        secretHolder.setUserCode(clientId);
        return passwordEncoder.encodePassword(secretHolder, clientSecret);
    }

    private void validateStatus(String status) {
        if (!Strings.CS.equalsAny(status, ConstValueRepo.DATA_VALID_STATUS_TRUE,
                ConstValueRepo.DATA_VALID_STATUS_FALSE)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.oauth_client_status_invalid"));
        }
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
