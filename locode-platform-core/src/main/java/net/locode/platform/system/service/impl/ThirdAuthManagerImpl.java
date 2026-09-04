package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import jakarta.annotation.PostConstruct;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.system.auth.ThirdPartyAuthenticationMethod;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.ThirdAuthStateDao;
import net.locode.platform.system.dao.UserBindInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.*;
import net.locode.platform.system.po.ThirdAuthState;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.ThirdAuthManager;
import net.locode.platform.system.utils.LoginSessionHelper;
import net.locode.platform.system.utils.UserInfoUtil;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.*;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestTemplate;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;

@Service
@Transactional
public class ThirdAuthManagerImpl implements ThirdAuthManager {

    private static final Logger logger = LoggerFactory.getLogger(ThirdAuthManagerImpl.class);

    // 状态有效期默认值：5分钟
    private static final int DEFAULT_STATE_EXPIRE_MINUTES = 5;
    // 支持的平台类型
    private static final Set<String> SUPPORTED_PLATFORMS = Set.of("WX", "DD", "QQ", "FS");
    // HTTP 连接超时时间（毫秒）
    private static final int HTTP_CONNECT_TIMEOUT = 5000;
    // HTTP 读取超时时间（毫秒）
    private static final int HTTP_READ_TIMEOUT = 10000;
    // 授权码最大长度
    private static final int MAX_CODE_LENGTH = 1024;

    @Autowired
    private ThirdAuthStateDao thirdAuthStateDao;

    @Autowired
    private UserBindInfoDao userBindInfoDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private LoginInfoDao loginInfoDao;

    @Autowired
    private AuthProperties authProperties;

    @Autowired
    private SessionDataManager sessionDataManager;

    /** 便捷访问第三方账号配置块 */
    private AuthProperties.ThirdParty thirdParty() {
        return authProperties.getThirdParty();
    }

    private RestTemplate restTemplate;

    @PostConstruct
    public void init() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(HTTP_CONNECT_TIMEOUT);
        factory.setReadTimeout(HTTP_READ_TIMEOUT);
        this.restTemplate = new RestTemplate(factory);
    }

    /**
     * 获取State过期时间（分钟）
     */
    private int getStateExpireMinutes() {
        if (thirdParty().getSecurity() != null
            && thirdParty().getSecurity().getStateExpireMinutes() > 0) {
            return thirdParty().getSecurity().getStateExpireMinutes();
        }
        return DEFAULT_STATE_EXPIRE_MINUTES;
    }

    @Override
    public String generateAuthUrl(ThirdAuthRequestDto request, String userCode, HttpServletRequest httpRequest) {
        // 验证平台类型
        String platform = request.getPlatform();
        if (!SUPPORTED_PLATFORMS.contains(platform)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.unsupported_platform", platform));
        }

        // 绑定操作必须有用户
        if ("BIND".equals(request.getAction()) && StringUtils.isBlank(userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.bind_requires_login"));
        }
        if (StringUtils.isNotBlank(request.getFrontRedirectUri())
                && !thirdParty().isValidRedirectUri(request.getFrontRedirectUri())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.redirect_uri_not_allowed"));
        }

        // 生成state参数并保存
        String stateId = UuidOpt.getUuidAsString22();
        ThirdAuthState state = new ThirdAuthState();
        state.setStateId(stateId);
        state.setAuthType(platform);
        state.setAuthAction(request.getAction());
        state.setUserCode(userCode);
        state.setClientType(StringUtils.defaultIfBlank(request.getClientType(), "WEB"));
        state.setRedirectUri(request.getFrontRedirectUri());
        state.setTopUnit(request.getTopUnit());
        state.setApplicationId(request.getApplicationId());
        state.setSessionId(httpRequest.getSession(true).getId());
        state.setAuthStatus("P");
        state.setCreateTime(DatetimeOpt.currentUtilDate());
        // 使用配置的过期时间，如果未配置则使用默认值
        int expireMinutes = getStateExpireMinutes();
        state.setExpireTime(DatetimeOpt.addMinutes(DatetimeOpt.currentUtilDate(), expireMinutes));
        thirdAuthStateDao.saveNewObject(state);

        // 构建授权URL
        return buildAuthUrl(platform, stateId, request.getClientType());
    }

    private String buildAuthUrl(String platform, String state, String clientType) {
        AuthProperties.ThirdParty.PlatformConfig config = thirdParty().getPlatformConfig(platform);
        if (config == null || !config.isEnabled() || StringUtils.isBlank(config.getAppId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.platform_login_not_configured", getPlatformName(platform)));
        }

        try {
            String encodedRedirectUri = URLEncoder.encode(config.getRedirectUri(), StandardCharsets.UTF_8);
            return switch (platform) {
                case "WX" -> {
                    String wxScope = "APP".equals(clientType) ? "snsapi_login" : StringUtils.defaultIfBlank(config.getScope(), "snsapi_userinfo");
                    String wxAuthUrl = "APP".equals(clientType)
                        ? "https://open.weixin.qq.com/connect/qrconnect"
                        : "https://open.weixin.qq.com/connect/oauth2/authorize";
                    yield String.format("%s?appid=%s&redirect_uri=%s&response_type=code&scope=%s&state=%s#wechat_redirect",
                        wxAuthUrl, config.getAppId(), encodedRedirectUri, wxScope, state);
                }
                case "DD" ->
                    String.format("https://login.dingtalk.com/oauth2/auth?client_id=%s&redirect_uri=%s&response_type=code&scope=%s&state=%s&prompt=consent",
                        config.getAppId(), encodedRedirectUri, StringUtils.defaultIfBlank(config.getScope(), "openid"), state);
                case "QQ" ->
                    String.format("https://graph.qq.com/oauth2.0/authorize?client_id=%s&redirect_uri=%s&response_type=code&scope=%s&state=%s",
                        config.getAppId(), encodedRedirectUri, StringUtils.defaultIfBlank(config.getScope(), "get_user_info"), state);
                case "FS" ->
                    String.format("https://open.feishu.cn/open-apis/authen/v1/authorize?app_id=%s&redirect_uri=%s&state=%s",
                        config.getAppId(), encodedRedirectUri, state);
                default -> throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.unsupported_platform", platform));
            };
        } catch (ObjectException e) {
            throw e;
        } catch (Exception e) {
            logger.error("构建授权URL失败", e);
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.704.build_auth_url_failed", e.getMessage()));
        }
    }

    private String getPlatformName(String platform) {
        return switch (platform) {
            case "WX" -> "微信";
            case "DD" -> "钉钉";
            case "QQ" -> "QQ";
            case "FS" -> "飞书";
            default -> platform;
        };
    }

    @Override
    public ThirdAuthResultDto handleCallback(String platform, ThirdAuthCallbackDto callback, HttpServletRequest httpRequest) {
        // 检查错误
        if (StringUtils.isNotBlank(callback.getError())) {
            return ThirdAuthResultDto.error("UNKNOWN", "ERROR",
                "授权失败: " + callback.getErrorDescription());
        }

        // 验证授权码
        if (StringUtils.isBlank(callback.getCode())) {
            return ThirdAuthResultDto.error("UNKNOWN", "ERROR", "授权码不能为空");
        }
        if (callback.getCode().length() > MAX_CODE_LENGTH) {
            return ThirdAuthResultDto.error("UNKNOWN", "ERROR", "授权码格式错误");
        }

        // 验证state
        if (StringUtils.isBlank(callback.getState())) {
            return ThirdAuthResultDto.error("UNKNOWN", "ERROR", "授权状态不能为空");
        }
        ThirdAuthState state = thirdAuthStateDao.getValidState(callback.getState());
        if (state == null) {
            return ThirdAuthResultDto.error("UNKNOWN", "ERROR", "授权已过期或无效");
        }

        // 检查state是否已被使用（防止重放攻击）
        if (!"P".equals(state.getAuthStatus())) {
            logger.warn("State已被使用, stateId={}, status={}", state.getStateId(), state.getAuthStatus());
            return ThirdAuthResultDto.error("UNKNOWN", "ERROR", "授权状态无效，请重新发起授权");
        }

        // 验证平台类型匹配
        if (!platform.equals(state.getAuthType())) {
            return ThirdAuthResultDto.error(state.getAuthAction(), "ERROR", "平台类型不匹配");
        }
        if (StringUtils.isBlank(state.getSessionId())
                || httpRequest == null
                || httpRequest.getSession(false) == null
                || !Strings.CS.equals(state.getSessionId(), httpRequest.getSession(false).getId())) {
            return ThirdAuthResultDto.error(state.getAuthAction(), "ERROR", "授权状态无效，请重新发起授权");
        }

        try {
            // 获取第三方用户信息
            ThirdUserInfoDto thirdUser = fetchThirdUserInfo(platform, callback.getCode());
            if (thirdUser == null || StringUtils.isBlank(thirdUser.getOpenId())) {
                thirdAuthStateDao.updateStatusFrom(state.getStateId(), "P", "F");
                return ThirdAuthResultDto.error(state.getAuthAction(), "ERROR", "获取第三方用户信息失败");
            }

            // 保存第三方用户信息到state，标记为已使用
            if (thirdAuthStateDao.updateStateWithThirdUser(state.getStateId(), "C",
                    thirdUser.getOpenId(), JSON.toJSONString(thirdUser)) != 1) {
                return ThirdAuthResultDto.error(state.getAuthAction(), "ERROR", "授权状态已被使用，请重新发起授权");
            }

            // 根据操作类型处理
            if ("BIND".equals(state.getAuthAction())) {
                return handleBindCallback(state, thirdUser);
            } else {
                return handleLoginCallback(state, thirdUser, httpRequest);
            }
        } catch (Exception e) {
            logger.error("处理OAuth回调失败", e);
            thirdAuthStateDao.updateStatusFrom(state.getStateId(), "P", "F");
            return ThirdAuthResultDto.error(state.getAuthAction(), "ERROR", "处理授权回调失败: " + e.getMessage());
        }
    }

    private ThirdAuthResultDto handleBindCallback(ThirdAuthState state, ThirdUserInfoDto thirdUser) {
        // 检查该第三方账号是否已被其他用户绑定
        UserBindInfo existBind = userBindInfoDao.getByBindId(state.getAuthType(), thirdUser.getOpenId());
        if (existBind != null) {
            if (existBind.getUserCode().equals(state.getUserCode())) {
                logger.info("用户重复绑定同一账号, userCode={}, platform={}, openId={}",
                    state.getUserCode(), state.getAuthType(), thirdUser.getOpenId());
                return ThirdAuthResultDto.error("BIND", "BINDEXIST", "您已绑定该账号");
            } else {
                logger.warn("第三方账号已被其他用户绑定, platform={}, openId={}, existUserCode={}",
                    state.getAuthType(), thirdUser.getOpenId(), existBind.getUserCode());
                return ThirdAuthResultDto.error("BIND", "BINDEXIST", "该第三方账号已被其他用户绑定");
            }
        }

        // 执行绑定
        UserBindInfo bindInfo = new UserBindInfo();
        bindInfo.setUserCode(state.getUserCode());
        bindInfo.setInfoType(state.getAuthType());
        bindInfo.setBindId(thirdUser.getOpenId());
        bindInfo.setBindTime(DatetimeOpt.currentUtilDate());
        userBindInfoDao.mergeObject(bindInfo);

        logger.info("用户绑定第三方账号成功, userCode={}, platform={}, openId={}",
            state.getUserCode(), state.getAuthType(), thirdUser.getOpenId());

        ThirdAuthResultDto result = ThirdAuthResultDto.success("BIND", "绑定成功");
        result.setRedirectUri(state.getRedirectUri());
        return result;
    }

    private ThirdAuthResultDto handleLoginCallback(ThirdAuthState state, ThirdUserInfoDto thirdUser,
                                                   HttpServletRequest httpRequest) {
        // 查询绑定关系
        UserBindInfo bindInfo = userBindInfoDao.getByBindId(state.getAuthType(), thirdUser.getOpenId());

        if (bindInfo == null) {
            // 未绑定，返回第三方用户信息供前端处理
            ThirdAuthResultDto result = ThirdAuthResultDto.error("LOGIN", "NOTBOUND", "该账号未绑定平台用户");
            result.setThirdUserInfo(thirdUser);
            result.setTempToken(state.getStateId()); // 用state作为临时令牌
            result.setRedirectUri(state.getRedirectUri());
            return result;
        }

        // 已绑定，执行登录
        UserInfo userInfo = thirdPartyLogin(state.getAuthType(), thirdUser,
            state.getTopUnit(), state.getApplicationId(), httpRequest);

        if (userInfo == null) {
            return ThirdAuthResultDto.error("LOGIN", "ERROR", "登录失败，用户不存在或已禁用");
        }

        ThirdAuthResultDto result = ThirdAuthResultDto.success("LOGIN", "登录成功");
        result.setUserInfo(UserInfoUtil.toJsonWithoutSensitive(userInfo));
        result.setRedirectUri(state.getRedirectUri());
        return result;
    }

    /**
     * 获取第三方用户信息
     * 根据不同平台调用对应的API获取用户信息
     */
    private ThirdUserInfoDto fetchThirdUserInfo(String platform, String code) {
        // authorization code 属于一次性凭证，不写入日志。
        logger.info("获取第三方用户信息, platform={}", platform);
        try {
            return switch (platform) {
                case "WX" -> fetchWxUserInfo(code);
                case "DD" -> fetchDdUserInfo(code);
                case "QQ" -> fetchQqUserInfo(code);
                case "FS" -> fetchFsUserInfo(code);
                default -> {
                    logger.error("不支持的平台类型: {}", platform);
                    yield null;
                }
            };
        } catch (Exception e) {
            logger.error("获取第三方用户信息失败, platform={}", platform, e);
            return null;
        }
    }

    // ========== 微信用户信息获取 ==========

    /**
     * 获取微信用户信息
     * 1. 用code换取access_token和openid
     * 2. 用access_token和openid获取用户信息
     */
    private ThirdUserInfoDto fetchWxUserInfo(String code) {
        AuthProperties.ThirdParty.PlatformConfig config = thirdParty().getWx();
        if (config == null || !config.isEnabled()) {
            logger.error("微信配置未启用");
            return null;
        }

        // 1. 用code换取access_token
        String tokenUrl = String.format(
            "https://api.weixin.qq.com/sns/oauth2/access_token?appid=%s&secret=%s&code=%s&grant_type=authorization_code",
            config.getAppId(), config.getAppSecret(), code);

        JSONObject tokenResult = restTemplate.getForObject(tokenUrl, JSONObject.class);
        if (tokenResult == null || tokenResult.containsKey("errcode")) {
            logger.error("微信获取access_token失败: {}", tokenResult);
            return null;
        }

        String accessToken = tokenResult.getString("access_token");
        String openId = tokenResult.getString("openid");
        String unionId = tokenResult.getString("unionid");

        // 2. 获取用户信息
        String userInfoUrl = String.format(
            "https://api.weixin.qq.com/sns/userinfo?access_token=%s&openid=%s&lang=zh_CN",
            accessToken, openId);

        JSONObject userResult = restTemplate.getForObject(userInfoUrl, JSONObject.class);
        if (userResult == null || userResult.containsKey("errcode")) {
            logger.error("微信获取用户信息失败: {}", userResult);
            return null;
        }

        ThirdUserInfoDto userInfo = new ThirdUserInfoDto();
        userInfo.setPlatform("WX");
        userInfo.setOpenId(openId);
        userInfo.setUnionId(unionId);
        userInfo.setNickname(userResult.getString("nickname"));
        userInfo.setAvatarUrl(userResult.getString("headimgurl"));
        // 微信性别: 1-男, 2-女, 0-未知
        Integer sex = userResult.getInteger("sex");
        userInfo.setGender(sex);
        userInfo.setRawData(userResult.toJSONString());

        logger.info("微信用户信息获取成功, openId={}, nickname={}", openId, userInfo.getNickname());
        return userInfo;
    }

    // ========== 钉钉用户信息获取 ==========

    /**
     * 获取钉钉用户信息
     * 1. 用code换取user_access_token
     * 2. 用user_access_token获取用户信息
     */
    private ThirdUserInfoDto fetchDdUserInfo(String code) {
        AuthProperties.ThirdParty.PlatformConfig config = thirdParty().getDd();
        if (config == null || !config.isEnabled()) {
            logger.error("钉钉配置未启用");
            return null;
        }

        // 1. 用code换取user_access_token
        String tokenUrl = "https://api.dingtalk.com/v1.0/oauth2/userAccessToken";

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);

        JSONObject tokenBody = new JSONObject();
        tokenBody.put("clientId", config.getAppId());
        tokenBody.put("clientSecret", config.getAppSecret());
        tokenBody.put("code", code);
        tokenBody.put("grantType", "authorization_code");

        HttpEntity<String> tokenRequest = new HttpEntity<>(tokenBody.toJSONString(), headers);
        ResponseEntity<JSONObject> tokenResponse = restTemplate.exchange(
            tokenUrl, HttpMethod.POST, tokenRequest, JSONObject.class);

        JSONObject tokenResult = tokenResponse.getBody();
        if (tokenResult == null || StringUtils.isBlank(tokenResult.getString("accessToken"))) {
            logger.error("钉钉获取access_token失败: {}", tokenResult);
            return null;
        }

        String accessToken = tokenResult.getString("accessToken");

        // 2. 获取用户信息
        String userInfoUrl = "https://api.dingtalk.com/v1.0/contact/users/me";

        HttpHeaders userHeaders = new HttpHeaders();
        userHeaders.set("x-acs-dingtalk-access-token", accessToken);

        HttpEntity<Void> userRequest = new HttpEntity<>(userHeaders);
        ResponseEntity<JSONObject> userResponse = restTemplate.exchange(
            userInfoUrl, HttpMethod.GET, userRequest, JSONObject.class);

        JSONObject userResult = userResponse.getBody();
        if (userResult == null) {
            logger.error("钉钉获取用户信息失败");
            return null;
        }

        ThirdUserInfoDto userInfo = new ThirdUserInfoDto();
        userInfo.setPlatform("DD");
        userInfo.setOpenId(userResult.getString("openId"));
        userInfo.setUnionId(userResult.getString("unionId"));
        userInfo.setNickname(userResult.getString("nick"));
        userInfo.setAvatarUrl(userResult.getString("avatarUrl"));
        userInfo.setEmail(userResult.getString("email"));
        userInfo.setMobile(userResult.getString("mobile"));
        userInfo.setRawData(userResult.toJSONString());

        logger.info("钉钉用户信息获取成功, openId={}, nickname={}", userInfo.getOpenId(), userInfo.getNickname());
        return userInfo;
    }

    // ========== QQ用户信息获取 ==========

    /**
     * 获取QQ用户信息
     * 1. 用code换取access_token
     * 2. 用access_token获取openid
     * 3. 用access_token和openid获取用户信息
     */
    private ThirdUserInfoDto fetchQqUserInfo(String code) {
        AuthProperties.ThirdParty.PlatformConfig config = thirdParty().getQq();
        if (config == null || !config.isEnabled()) {
            logger.error("QQ配置未启用");
            return null;
        }

        // 1. 用code换取access_token
        String tokenUrl = String.format(
            "https://graph.qq.com/oauth2.0/token?grant_type=authorization_code&client_id=%s&client_secret=%s&code=%s&redirect_uri=%s&fmt=json",
            config.getAppId(), config.getAppSecret(), code,
            URLEncoder.encode(config.getRedirectUri(), StandardCharsets.UTF_8));

        JSONObject tokenResult = restTemplate.getForObject(tokenUrl, JSONObject.class);
        if (tokenResult == null || StringUtils.isBlank(tokenResult.getString("access_token"))) {
            logger.error("QQ获取access_token失败: {}", tokenResult);
            return null;
        }

        String accessToken = tokenResult.getString("access_token");

        // 2. 获取openid
        String openIdUrl = String.format(
            "https://graph.qq.com/oauth2.0/me?access_token=%s&fmt=json", accessToken);

        JSONObject openIdResult = restTemplate.getForObject(openIdUrl, JSONObject.class);
        if (openIdResult == null || StringUtils.isBlank(openIdResult.getString("openid"))) {
            logger.error("QQ获取openid失败: {}", openIdResult);
            return null;
        }

        String openId = openIdResult.getString("openid");

        // 3. 获取用户信息
        String userInfoUrl = String.format(
            "https://graph.qq.com/user/get_user_info?access_token=%s&oauth_consumer_key=%s&openid=%s",
            accessToken, config.getAppId(), openId);

        JSONObject userResult = restTemplate.getForObject(userInfoUrl, JSONObject.class);
        if (userResult == null || userResult.getIntValue("ret") != 0) {
            logger.error("QQ获取用户信息失败: {}", userResult);
            return null;
        }

        ThirdUserInfoDto userInfo = new ThirdUserInfoDto();
        userInfo.setPlatform("QQ");
        userInfo.setOpenId(openId);
        userInfo.setNickname(userResult.getString("nickname"));
        // 优先使用100x100头像，否则使用40x40头像
        String avatarUrl = userResult.getString("figureurl_qq_2");
        if (StringUtils.isBlank(avatarUrl)) {
            avatarUrl = userResult.getString("figureurl_qq_1");
        }
        userInfo.setAvatarUrl(avatarUrl);
        // QQ性别: 男/女 -> 1/2/0
        String genderStr = userResult.getString("gender");
        if ("男".equals(genderStr)) {
            userInfo.setGender(1);
        } else if ("女".equals(genderStr)) {
            userInfo.setGender(2);
        } else {
            userInfo.setGender(0);
        }
        userInfo.setRawData(userResult.toJSONString());

        logger.info("QQ用户信息获取成功, openId={}, nickname={}", openId, userInfo.getNickname());
        return userInfo;
    }

    // ========== 飞书用户信息获取 ==========

    /**
     * 获取飞书用户信息
     * 1. 用code换取user_access_token
     * 2. 用user_access_token获取用户信息
     */
    private ThirdUserInfoDto fetchFsUserInfo(String code) {
        AuthProperties.ThirdParty.PlatformConfig config = thirdParty().getFs();
        if (config == null || !config.isEnabled()) {
            logger.error("飞书配置未启用");
            return null;
        }

        // 1. 用code换取user_access_token
        String tokenUrl = "https://open.feishu.cn/open-apis/authen/v1/oidc/access_token";

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);

        JSONObject tokenBody = new JSONObject();
        tokenBody.put("grant_type", "authorization_code");
        tokenBody.put("code", code);

        // 飞书需要先获取app_access_token
        String appAccessToken = getFsAppAccessToken(config);
        if (StringUtils.isBlank(appAccessToken)) {
            logger.error("飞书获取app_access_token失败");
            return null;
        }
        headers.set("Authorization", "Bearer " + appAccessToken);

        HttpEntity<String> tokenRequest = new HttpEntity<>(tokenBody.toJSONString(), headers);
        ResponseEntity<JSONObject> tokenResponse = restTemplate.exchange(
            tokenUrl, HttpMethod.POST, tokenRequest, JSONObject.class);

        JSONObject tokenResult = tokenResponse.getBody();
        if (tokenResult == null || tokenResult.getIntValue("code") != 0) {
            logger.error("飞书获取user_access_token失败: {}", tokenResult);
            return null;
        }

        JSONObject tokenData = tokenResult.getJSONObject("data");
        String userAccessToken = tokenData.getString("access_token");
        String openId = tokenData.getString("open_id");
        String unionId = tokenData.getString("union_id");

        // 2. 获取用户信息
        String userInfoUrl = "https://open.feishu.cn/open-apis/authen/v1/user_info";

        HttpHeaders userHeaders = new HttpHeaders();
        userHeaders.set("Authorization", "Bearer " + userAccessToken);

        HttpEntity<Void> userRequest = new HttpEntity<>(userHeaders);
        ResponseEntity<JSONObject> userResponse = restTemplate.exchange(
            userInfoUrl, HttpMethod.GET, userRequest, JSONObject.class);

        JSONObject userResult = userResponse.getBody();
        if (userResult == null || userResult.getIntValue("code") != 0) {
            logger.error("飞书获取用户信息失败: {}", userResult);
            return null;
        }

        JSONObject userData = userResult.getJSONObject("data");

        ThirdUserInfoDto userInfo = new ThirdUserInfoDto();
        userInfo.setPlatform("FS");
        userInfo.setOpenId(openId);
        userInfo.setUnionId(unionId);
        userInfo.setNickname(userData.getString("name"));
        userInfo.setAvatarUrl(userData.getString("avatar_url"));
        userInfo.setEmail(userData.getString("email"));
        userInfo.setMobile(userData.getString("mobile"));
        userInfo.setRawData(userResult.toJSONString());

        logger.info("飞书用户信息获取成功, openId={}, nickname={}", openId, userInfo.getNickname());
        return userInfo;
    }

    /**
     * 获取飞书应用的app_access_token
     */
    private String getFsAppAccessToken(AuthProperties.ThirdParty.PlatformConfig config) {
        String url = "https://open.feishu.cn/open-apis/auth/v3/app_access_token/internal";

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);

        JSONObject body = new JSONObject();
        body.put("app_id", config.getAppId());
        body.put("app_secret", config.getAppSecret());

        HttpEntity<String> request = new HttpEntity<>(body.toJSONString(), headers);
        ResponseEntity<JSONObject> response = restTemplate.exchange(
            url, HttpMethod.POST, request, JSONObject.class);

        JSONObject result = response.getBody();
        if (result == null || result.getIntValue("code") != 0) {
            logger.error("飞书获取app_access_token失败: {}", result);
            return null;
        }

        return result.getString("app_access_token");
    }

    @Override
    public boolean bindThirdAccount(String userCode, BindThirdAccountDto bindDto, HttpServletRequest httpRequest) {
        // 验证临时令牌
        ThirdAuthState state = thirdAuthStateDao.getValidState(bindDto.getTempToken());
        if (state == null || !"C".equals(state.getAuthStatus())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.temp_token_invalid"));
        }
        if (httpRequest == null || httpRequest.getSession(false) == null
                || StringUtils.isBlank(state.getSessionId())
                || !Strings.CS.equals(state.getSessionId(), httpRequest.getSession(false).getId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.temp_token_invalid"));
        }

        // 验证平台类型
        if (!bindDto.getPlatform().equals(state.getAuthType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.platform_type_mismatch"));
        }

        // 检查是否已被绑定
        if (userBindInfoDao.isAlreadyBound(state.getAuthType(), state.getThirdUserId())) {
            logger.warn("第三方账号已被绑定, platform={}, thirdUserId={}", state.getAuthType(), state.getThirdUserId());
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.702.third_account_already_bound"));
        }

        // 执行绑定
        UserBindInfo bindInfo = new UserBindInfo();
        bindInfo.setUserCode(userCode);
        bindInfo.setInfoType(state.getAuthType());
        bindInfo.setBindId(state.getThirdUserId());
        bindInfo.setBindTime(DatetimeOpt.currentUtilDate());
        userBindInfoDao.mergeObject(bindInfo);

        // 标记state为已使用
        if (thirdAuthStateDao.updateStatusFrom(state.getStateId(), "C", "U") != 1) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.temp_token_invalid"));
        }

        logger.info("用户通过临时令牌绑定第三方账号成功, userCode={}, platform={}, thirdUserId={}",
            userCode, state.getAuthType(), state.getThirdUserId());

        return true;
    }

    @Override
    public boolean unbindThirdAccount(String userCode, String platform) {
        if (!SUPPORTED_PLATFORMS.contains(platform)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.unsupported_platform_type"));
        }

        userBindInfoDao.deleteObjectsByProperties(
            com.centit.support.algorithm.CollectionsOpt.createHashMap(
                "userCode", userCode,
                "infoType", platform
            )
        );

        logger.info("用户解绑第三方账号, userCode={}, platform={}", userCode, platform);

        return true;
    }

    @Override
    public List<UserBindInfo> listUserThirdBindings(String userCode) {
        return userBindInfoDao.listThirdBindings(userCode);
    }

    @Override
    public UserInfo thirdPartyLogin(String platform, ThirdUserInfoDto thirdUser,
                                    String topUnit, String applicationId,
                                    HttpServletRequest httpRequest) {
        UserInfo userInfo = validateThirdPartyBinding(platform, thirdUser);
        if (userInfo == null) {
            return null;
        }
        // 创建登录信息
        LoginContext ctx = LoginContext.builder()
                .loginSource(thirdUser.getPlatform())
                .autoLogin(false)
                .topUnit(topUnit)
                .applicationId(applicationId)
                .methodCode(ConstValueRepo.USER_LOGIN_TYPE_THIRD_APP)
                .authLevel(1)
                .build();
        return LoginSessionHelper.completeLogin(httpRequest, userInfo, ctx, sessionDataManager, loginInfoDao);
    }

    /**
     * 校验第三方账号是否已绑定本地用户，返回绑定的用户；未绑定或用户已禁用返回 null。
     * 不写 Session、不落登录记录。供 {@link ThirdPartyAuthenticationMethod} 复用。
     */
    @Override
    public UserInfo validateThirdPartyBinding(String platform, ThirdUserInfoDto thirdUser) {
        // 查询绑定关系
        UserBindInfo bindInfo = userBindInfoDao.getByBindId(platform, thirdUser.getOpenId());
        if (bindInfo == null) {
            return null;
        }

        // 查询用户信息
        UserInfo userInfo = userInfoDao.getObjectById(bindInfo.getUserCode());
        if (userInfo == null || "F".equals(userInfo.getUserStatus())) {
            return null;
        }
        return userInfo;
    }

    // ========== 扫码登录相关 ==========

    @Override
    public QrCodeLoginDto generateQrCode(HttpServletRequest httpRequest) {
        if (thirdParty().getQrcode() == null || !thirdParty().getQrcode().isEnabled()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.qrcode_login_not_enabled"));
        }
        String qrToken = UuidOpt.getUuidAsString22();

        // 获取二维码过期时间配置
        int expireMinutes = 3;
        if (thirdParty().getQrcode() != null && thirdParty().getQrcode().getExpireMinutes() > 0) {
            expireMinutes = thirdParty().getQrcode().getExpireMinutes();
        }

        // 创建扫码状态
        ThirdAuthState state = new ThirdAuthState();
        state.setStateId(qrToken);
        state.setAuthType("SCAN");
        state.setAuthAction("LOGIN");
        state.setAuthStatus("P"); // 待扫描
        state.setClientType("WEB");
        state.setSessionId(httpRequest.getSession(true).getId());
        state.setCreateTime(DatetimeOpt.currentUtilDate());
        state.setExpireTime(DatetimeOpt.addMinutes(DatetimeOpt.currentUtilDate(), expireMinutes));
        thirdAuthStateDao.saveNewObject(state);

        // 构建二维码内容
        String qrCodeBaseUrl = thirdParty().getQrcode() != null ? thirdParty().getQrcode().getBaseUrl() : null;
        String qrContent = StringUtils.isNotBlank(qrCodeBaseUrl)
            ? qrCodeBaseUrl + "?token=" + qrToken
            : "locode://scan-login?token=" + qrToken;

        QrCodeLoginDto dto = new QrCodeLoginDto();
        dto.setQrToken(qrToken);
        dto.setQrContent(qrContent);
        dto.setStatus("PENDING");
        dto.setExpireTime(state.getExpireTime().getTime());
        return dto;
    }

    @Override
    public QrCodeLoginDto checkQrCodeStatus(String qrToken, HttpServletRequest httpRequest) {
        ThirdAuthState state = thirdAuthStateDao.getObjectById(qrToken);
        if (state == null) {
            QrCodeLoginDto dto = new QrCodeLoginDto();
            dto.setQrToken(qrToken);
            dto.setStatus("EXPIRED");
            return dto;
        }

        // 检查是否过期
        if (state.getExpireTime().before(DatetimeOpt.currentUtilDate())) {
            QrCodeLoginDto dto = new QrCodeLoginDto();
            dto.setQrToken(qrToken);
            dto.setStatus("EXPIRED");
            return dto;
        }
        if (!isQrBrowserSession(state, httpRequest)) {
            QrCodeLoginDto dto = new QrCodeLoginDto();
            dto.setQrToken(qrToken);
            dto.setStatus("EXPIRED");
            return dto;
        }

        QrCodeLoginDto dto = new QrCodeLoginDto();
        dto.setQrToken(qrToken);
        dto.setExpireTime(state.getExpireTime().getTime());

        switch (state.getAuthStatus()) {
            case "P" ->
                dto.setStatus("PENDING");
            case "S" -> {
                dto.setStatus("SCANNED");
                // 获取扫码用户名称
                if (StringUtils.isNotBlank(state.getUserCode())) {
                    UserInfo user = userInfoDao.getObjectById(state.getUserCode());
                    if (user != null) {
                        dto.setScannedUserName(user.getUserName());
                    }
                }
            }
            case "C" -> {
                dto.setStatus("CONFIRMED");
                // 获取用户信息
                if (StringUtils.isNotBlank(state.getUserCode())) {
                    UserInfo user = userInfoDao.getObjectById(state.getUserCode());
                    if (user != null) {
                        dto.setUserInfo(UserInfoUtil.toJsonWithoutSensitive(user));
                    }
                }
            }
            case "F" ->
                dto.setStatus("CANCELLED");
            default ->
                dto.setStatus("EXPIRED");
        }

        return dto;
    }

    @Override
    public boolean scanQrCode(String qrToken, String userCode, String userName) {
        ThirdAuthState state = thirdAuthStateDao.getValidState(qrToken);
        if (state == null || !"SCAN".equals(state.getAuthType())) {
            return false;
        }

        // 只有待扫描状态才能扫描
        if (!"P".equals(state.getAuthStatus())) {
            return false;
        }

        // 更新为已扫描状态
        return thirdAuthStateDao.updateScanStatus(qrToken, "S", userCode) == 1;
    }

    @Override
    public boolean confirmQrCodeLogin(String qrToken, String userCode) {
        ThirdAuthState state = thirdAuthStateDao.getValidState(qrToken);
        if (state == null || !"SCAN".equals(state.getAuthType())) {
            return false;
        }

        // 只有已扫描状态才能确认
        if (!"S".equals(state.getAuthStatus())) {
            return false;
        }

        // 验证是同一个用户
        if (!userCode.equals(state.getUserCode())) {
            return false;
        }

        // 更新为已确认状态
        return thirdAuthStateDao.updateStatusFrom(qrToken, "S", "C") == 1;
    }

    @Override
    public boolean cancelQrCodeLogin(String qrToken, HttpServletRequest httpRequest) {
        ThirdAuthState state = thirdAuthStateDao.getValidState(qrToken);
        if (state == null || !"SCAN".equals(state.getAuthType())) {
            return false;
        }
        if (!isQrBrowserSession(state, httpRequest)) {
            return false;
        }

        // 更新为已取消状态
        return thirdAuthStateDao.updateStatusFrom(qrToken, "P", "F") == 1
                || thirdAuthStateDao.updateStatusFrom(qrToken, "S", "F") == 1;
    }

    @Override
    public UserInfo completeQrCodeLogin(String qrToken, HttpServletRequest httpRequest) {
        ThirdAuthState state = thirdAuthStateDao.getObjectById(qrToken);
        if (state == null || !"SCAN".equals(state.getAuthType()) || !"C".equals(state.getAuthStatus())) {
            return null;
        }
        if (!isQrBrowserSession(state, httpRequest)) {
            return null;
        }

        // 先原子消费已确认状态，避免并发 complete 创建多个 Session。
        if (thirdAuthStateDao.updateStatusFrom(qrToken, "C", "U") != 1) {
            return null;
        }

        // 获取用户信息
        UserInfo userInfo = userInfoDao.getObjectById(state.getUserCode());
        if (userInfo == null || "F".equals(userInfo.getUserStatus())) {
            return null;
        }

        // 创建登录信息
        LoginContext ctx = LoginContext.builder()
                .loginSource("WEB")
                .autoLogin(false)
                .topUnit(state.getTopUnit())
                .applicationId(state.getApplicationId())
                .methodCode(ConstValueRepo.USER_LOGIN_TYPE_THIRD_APP) // 扫码登录也算第三方登录
                .authLevel(2) // 设备认证级别
                .build();
        UserInfo loggedInUser = LoginSessionHelper.completeLogin(httpRequest, userInfo, ctx, sessionDataManager, loginInfoDao);
        return loggedInUser;
    }

    private boolean isQrBrowserSession(ThirdAuthState state, HttpServletRequest request) {
        return request != null
                && request.getSession(false) != null
                && StringUtils.isNotBlank(state.getSessionId())
                && Strings.CS.equals(state.getSessionId(), request.getSession(false).getId());
    }
}
