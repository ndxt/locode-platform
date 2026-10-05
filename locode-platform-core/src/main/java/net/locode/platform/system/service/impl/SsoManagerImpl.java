package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import jakarta.annotation.PostConstruct;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.system.dao.*;
import net.locode.platform.system.dto.LoginContext;
import net.locode.platform.system.po.TenantUserDirectory;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserRole;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.SsoManager;
import net.locode.platform.system.sso.SsoProtocolAdapter;
import net.locode.platform.system.sso.SsoUserPrincipal;
import net.locode.platform.system.utils.LoginSessionHelper;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.URISyntaxException;
import java.time.Duration;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * SSO 编排实现。协议适配器通过 Spring 注入，按 {@link SsoProtocolAdapter#protocol()} 建立索引。
 * <p>
 * CAS 打样阶段只注册了 {@link net.locode.platform.system.sso.CasProtocolAdapter}，
 * 后续 OIDC/SAML2 适配器以同形态加入即可，本类无需改动。
 */
@Service("ssoManager")
@Transactional
public class SsoManagerImpl implements SsoManager {

    private static final Logger logger = LoggerFactory.getLogger(SsoManagerImpl.class);

    private static final String STATE_KEY_PREFIX = "sso:state:";
    private static final String CALLBACK_PATH = "/sys/sso/callback/";

    @Autowired
    private TenantUserDirectoryDao tenantUserDirectoryDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private UserRoleDao userRoleDao;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private SessionDataManager sessionDataManager;

    @Autowired
    private LoginInfoDao loginInfoDao;

    @Autowired
    private AuthProperties authProperties;

    @Autowired(required = false)
    @Qualifier("cacheRedisTemplate")
    private StringRedisTemplate cacheRedisTemplate;

    @Autowired
    private List<SsoProtocolAdapter> adapters;

    private final Map<String, SsoProtocolAdapter> adapterByProtocol = new HashMap<>();

    @PostConstruct
    public void init() {
        for (SsoProtocolAdapter adapter : adapters) {
            adapterByProtocol.put(adapter.protocol(), adapter);
        }
    }

    @Override
    public String generateAuthUrl(String directoryId, String frontRedirectUri, HttpServletRequest request) {
        requireStateStore();
        TenantUserDirectory directory = loadDirectory(directoryId);
        SsoProtocolAdapter adapter = requireAdapter(directory.getDirectoryType());
        String callbackBaseUrl = resolveCallbackBaseUrl(request);
        String safeRedirectUri = validateFrontRedirectUri(frontRedirectUri);

        String state = UuidOpt.getUuidAsString22();
        JSONObject statePayload = new JSONObject();
        statePayload.put("directoryId", directoryId);
        statePayload.put("sessionId", request.getSession(true).getId());
        statePayload.put("redirectUri", safeRedirectUri);
        statePayload.put("createdAt", System.currentTimeMillis());
        cacheRedisTemplate.opsForValue().set(STATE_KEY_PREFIX + state,
                statePayload.toJSONString(),
                Duration.ofSeconds(Math.max(1, authProperties.getSso().getStateExpireSeconds())));

        String callbackServiceUrl = callbackBaseUrl + CALLBACK_PATH + directoryId + "?state=" + state;
        return adapter.buildAuthUrl(extProps(directory), callbackServiceUrl, state);
    }

    @Override
    public String handleCallback(String directoryId, HttpServletRequest request) {
        requireStateStore();
        TenantUserDirectory directory = loadDirectory(directoryId);
        SsoProtocolAdapter adapter = requireAdapter(directory.getDirectoryType());

        String state = request.getParameter("state");
        if (StringUtils.isBlank(state)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_state_invalid"));
        }
        String stateValue = cacheRedisTemplate.opsForValue().getAndDelete(STATE_KEY_PREFIX + state);
        JSONObject statePayload;
        try {
            statePayload = StringUtils.isBlank(stateValue) ? null : JSONObject.parseObject(stateValue);
        } catch (Exception e) {
            statePayload = null;
        }
        if (statePayload == null
                || !Strings.CS.equals(directoryId, statePayload.getString("directoryId"))) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_state_invalid"));
        }
        String initiatingSessionId = statePayload.getString("sessionId");
        if (StringUtils.isBlank(initiatingSessionId)
                || request.getSession(false) == null
                || !Strings.CS.equals(initiatingSessionId, request.getSession(false).getId())) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_state_invalid"));
        }
        String callbackBaseUrl = resolveCallbackBaseUrl(request);
        // 与 generateAuthUrl 用同一公式构造，保证 CAS 票据绑定的 service 精确匹配
        String callbackServiceUrl = callbackBaseUrl + CALLBACK_PATH + directoryId + "?state=" + state;

        SsoUserPrincipal principal = adapter.handleCallback(extProps(directory), callbackServiceUrl, request);

        String topUnit = directory.getTopUnit();
        UserInfo userInfo = userInfoDao.getUserByUserWord(buildUserWord(topUnit, directory.getDirectoryType(), principal.getSubject()));
        if (userInfo == null) {
            userInfo = createUserFromSso(directory, principal, topUnit, DatetimeOpt.currentUtilDate());
        } else if (ConstValueRepo.DATA_VALID_STATUS_FALSE.equals(userInfo.getUserStatus())) {
            throw new ObjectException(I18nSupport.getMessage("error.611.user_deregistered"));
        }

        LoginContext ctx = LoginContext.builder()
                .loginSource(adapter.protocol())
                .autoLogin(false)
                .topUnit(topUnit)
                .applicationId(null)
                .methodCode(ConstValueRepo.USER_LOGIN_TYPE_ENTERPRISE)
                .authLevel(1)
                .build();
        LoginSessionHelper.completeLogin(request, userInfo, ctx, sessionDataManager, loginInfoDao);

        String defaultRedirectUri = validateFrontRedirectUri(authProperties.getSso().getDefaultRedirectUri());
        return StringUtils.defaultIfBlank(statePayload.getString("redirectUri"), defaultRedirectUri);
    }

    private void requireStateStore() {
        if (cacheRedisTemplate == null) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_state_invalid"));
        }
    }

    private TenantUserDirectory loadDirectory(String directoryId) {
        TenantUserDirectory directory = tenantUserDirectoryDao.getObjectById(directoryId);
        if (directory == null || !BooleanBaseOpt.castObjectToBoolean(directory.getCanLogin(), false)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_directory_not_found"));
        }
        return directory;
    }

    private SsoProtocolAdapter requireAdapter(String directoryType) {
        SsoProtocolAdapter adapter = adapterByProtocol.get(directoryType);
        if (adapter == null) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_protocol_unsupported", directoryType));
        }
        return adapter;
    }

    private JSONObject extProps(TenantUserDirectory directory) {
        return directory.getExtProps() != null ? directory.getExtProps() : new JSONObject();
    }

    private String resolveCallbackBaseUrl(HttpServletRequest request) {
        if (StringUtils.isNotBlank(authProperties.getSso().getCallbackBaseUrl())) {
            String configured = Strings.CS.removeEnd(authProperties.getSso().getCallbackBaseUrl().trim(), "/");
            try {
                URI uri = new URI(configured);
                if (!uri.isAbsolute() || uri.getHost() == null || uri.getUserInfo() != null
                        || uri.getFragment() != null
                        || !("http".equalsIgnoreCase(uri.getScheme())
                        || "https".equalsIgnoreCase(uri.getScheme()))) {
                    throw new URISyntaxException(configured, "invalid callback base URL");
                }
            } catch (URISyntaxException e) {
                throw new ObjectException(I18nSupport.getMessage("error.611.sso_state_invalid"));
            }
            return configured;
        }
        // 配置缺失时从请求推导（反向代理部署下需配置 callbackBaseUrl 或开启 forwarded-headers）
        String scheme = StringUtils.defaultIfBlank(request.getHeader("X-Forwarded-Proto"), request.getScheme());
        if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.sso_state_invalid"));
        }
        int port = request.getServerPort();
        StringBuilder sb = new StringBuilder()
                .append(scheme).append("://").append(request.getServerName());
        if (port > 0 && !(("http".equals(scheme) && port == 80) || ("https".equals(scheme) && port == 443))) {
            sb.append(":").append(port);
        }
        sb.append(request.getContextPath());
        return sb.toString();
    }

    /**
     * SSO 回跳地址默认只允许站内相对路径，避免 state 被利用为开放重定向。
     * 如确需跨域前端，应在网关层提供固定映射，而不是把任意绝对 URL 放入 state。
     */
    private String validateFrontRedirectUri(String redirectUri) {
        if (StringUtils.isBlank(redirectUri)) {
            return null;
        }
        String value = redirectUri.trim();
        if (value.startsWith("/") && !value.startsWith("//")
                && value.indexOf('\\') < 0
                && value.chars().noneMatch(Character::isISOControl)) {
            return value;
        }
        throw new ObjectException(I18nSupport.getMessage("error.611.sso_state_invalid"));
    }

    /** SSO 用户在本地的稳定标识，避免与 LDAP/本地用户冲突 */
    public static String buildUserWord(String topUnit, String directoryType, String subject) {
        return topUnit + ":" + directoryType + ":" + subject;
    }

    /**
     * SSO 首次登录的 JIT 建号：创建用户 + 默认角色 + 加入租户根机构。
     * 比 LDAP 的 createUserFromLdap 精简（SSO 用户没有 LDAP 的 memberOf 组结构）。
     */
    private UserInfo createUserFromSso(TenantUserDirectory directory, SsoUserPrincipal principal,
                                       String topUnit, Date now) {
        String loginName = StringUtils.defaultIfBlank(principal.getUsername(), principal.getSubject());
        while (userInfoDao.isExistsLoginName(null, loginName)) {
            loginName = principal.getUsername() + "_" + UuidOpt.randomString(4);
        }

        UserInfo userInfo = new UserInfo();
        userInfo.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        userInfo.setLoginName(loginName);
        userInfo.setUserName(StringUtils.defaultIfBlank(principal.getDisplayName(), loginName));
        userInfo.setEmailId(principal.getEmail());
        userInfo.setPhoneNumber(principal.getMobile());
        userInfo.setUserType(ConstValueRepo.USER_TYPE_ADMIN_CREATE);
        userInfo.setUserWord(buildUserWord(topUnit, directory.getDirectoryType(), principal.getSubject()));
        userInfo.setCreateTime(now);
        userInfo.setLastUpdateTime(now);
        userInfoDao.saveUserInfo(userInfo);

        if (StringUtils.isNotBlank(directory.getDefaultUserRole())) {
            UserRole role = new UserRole(userInfo.getUserCode(), directory.getDefaultUserRole(), topUnit);
            role.setCreateTime(now);
            role.setChangeDesc(directory.getDirectoryType() + " 单点登录时自动创建。");
            userRoleDao.saveNewObject(role);
        }

        UserUnit userUnit = new UserUnit();
        userUnit.setUserUnitId(UuidOpt.getUuidAsString());
        userUnit.setUnitCode(topUnit);
        userUnit.setUserCode(userInfo.getUserCode());
        userUnit.setTopUnit(topUnit);
        userUnit.setRelType("T");
        userUnit.setUserRank(directory.getDefaultRank());
        userUnit.setUserStation(directory.getDefaultStation());
        userUnit.setLastUpdateTime(now);
        userUnitDao.saveNewObject(userUnit);

        logger.info("{} 单点登录 JIT 建号, userCode={}, subject={}",
                directory.getDirectoryType(), userInfo.getUserCode(), principal.getSubject());
        return userInfo;
    }
}
