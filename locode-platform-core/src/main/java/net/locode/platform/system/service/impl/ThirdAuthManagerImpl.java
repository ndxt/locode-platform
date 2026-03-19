package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.config.ThirdAuthProperties;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.ThirdAuthStateDao;
import net.locode.platform.system.dao.UserBindInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.*;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.ThirdAuthState;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.ThirdAuthManager;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.List;
import java.util.Set;

@Service
@Transactional
public class ThirdAuthManagerImpl implements ThirdAuthManager {

    private static final Logger logger = LoggerFactory.getLogger(ThirdAuthManagerImpl.class);

    // 状态有效期：5分钟
    private static final int STATE_EXPIRE_MINUTES = 5;
    // 支持的平台类型
    private static final Set<String> SUPPORTED_PLATFORMS = Set.of("WX", "DD", "QQ", "FS");

    @Autowired
    private ThirdAuthStateDao thirdAuthStateDao;

    @Autowired
    private UserBindInfoDao userBindInfoDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private LoginInfoDao loginInfoDao;

    @Autowired
    private ThirdAuthProperties thirdAuthProperties;

    @Override
    public String generateAuthUrl(ThirdAuthRequestDto request, String userCode) {
        // 验证平台类型
        String platform = request.getPlatform();
        if (!SUPPORTED_PLATFORMS.contains(platform)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "不支持的第三方平台: " + platform);
        }

        // 绑定操作必须有用户
        if ("BIND".equals(request.getAction()) && StringUtils.isBlank(userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "绑定操作需要先登录");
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
        state.setAuthStatus("P");
        state.setCreateTime(DatetimeOpt.currentUtilDate());
        state.setExpireTime(DatetimeOpt.addMinutes(DatetimeOpt.currentUtilDate(), STATE_EXPIRE_MINUTES));
        thirdAuthStateDao.saveNewObject(state);

        // 构建授权URL
        return buildAuthUrl(platform, stateId, request.getClientType());
    }

    private String buildAuthUrl(String platform, String state, String clientType) {
        ThirdAuthProperties.PlatformConfig config = thirdAuthProperties.getPlatformConfig(platform);
        if (config == null || !config.isEnabled() || StringUtils.isBlank(config.getAppId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                getPlatformName(platform) + "登录未配置或未启用");
        }

        try {
            String encodedRedirectUri = URLEncoder.encode(config.getRedirectUri(), StandardCharsets.UTF_8);
            switch (platform) {
                case "WX":
                    String wxScope = "APP".equals(clientType) ? "snsapi_login" : StringUtils.defaultIfBlank(config.getScope(), "snsapi_userinfo");
                    String wxAuthUrl = "APP".equals(clientType)
                        ? "https://open.weixin.qq.com/connect/qrconnect"
                        : "https://open.weixin.qq.com/connect/oauth2/authorize";
                    return String.format("%s?appid=%s&redirect_uri=%s&response_type=code&scope=%s&state=%s#wechat_redirect",
                        wxAuthUrl, config.getAppId(), encodedRedirectUri, wxScope, state);

                case "DD":
                    return String.format("https://login.dingtalk.com/oauth2/auth?client_id=%s&redirect_uri=%s&response_type=code&scope=%s&state=%s&prompt=consent",
                        config.getAppId(), encodedRedirectUri, StringUtils.defaultIfBlank(config.getScope(), "openid"), state);

                case "QQ":
                    return String.format("https://graph.qq.com/oauth2.0/authorize?client_id=%s&redirect_uri=%s&response_type=code&scope=%s&state=%s",
                        config.getAppId(), encodedRedirectUri, StringUtils.defaultIfBlank(config.getScope(), "get_user_info"), state);

                case "FS":
                    return String.format("https://open.feishu.cn/open-apis/authen/v1/authorize?app_id=%s&redirect_uri=%s&state=%s",
                        config.getAppId(), encodedRedirectUri, state);

                default:
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "不支持的平台: " + platform);
            }
        } catch (ObjectException e) {
            throw e;
        } catch (Exception e) {
            logger.error("构建授权URL失败", e);
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "构建授权URL失败: " + e.getMessage());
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

        // 验证state
        ThirdAuthState state = thirdAuthStateDao.getValidState(callback.getState());
        if (state == null) {
            return ThirdAuthResultDto.error("UNKNOWN", "ERROR", "授权已过期或无效");
        }

        // 验证平台类型匹配
        if (!platform.equals(state.getAuthType())) {
            return ThirdAuthResultDto.error(state.getAuthAction(), "ERROR", "平台类型不匹配");
        }

        try {
            // 获取第三方用户信息（这里需要调用各平台API，暂时用模拟数据）
            ThirdUserInfoDto thirdUser = fetchThirdUserInfo(platform, callback.getCode());
            if (thirdUser == null || StringUtils.isBlank(thirdUser.getOpenId())) {
                thirdAuthStateDao.updateStatus(state.getStateId(), "F");
                return ThirdAuthResultDto.error(state.getAuthAction(), "ERROR", "获取第三方用户信息失败");
            }

            // 保存第三方用户信息到state
            thirdAuthStateDao.updateStateWithThirdUser(state.getStateId(), "C",
                thirdUser.getOpenId(), JSON.toJSONString(thirdUser));

            // 根据操作类型处理
            if ("BIND".equals(state.getAuthAction())) {
                return handleBindCallback(state, thirdUser);
            } else {
                return handleLoginCallback(state, thirdUser, httpRequest);
            }
        } catch (Exception e) {
            logger.error("处理OAuth回调失败", e);
            thirdAuthStateDao.updateStatus(state.getStateId(), "F");
            return ThirdAuthResultDto.error(state.getAuthAction(), "ERROR", "处理授权回调失败: " + e.getMessage());
        }
    }

    private ThirdAuthResultDto handleBindCallback(ThirdAuthState state, ThirdUserInfoDto thirdUser) {
        // 检查该第三方账号是否已被其他用户绑定
        UserBindInfo existBind = userBindInfoDao.getByBindId(state.getAuthType(), thirdUser.getOpenId());
        if (existBind != null) {
            if (existBind.getUserCode().equals(state.getUserCode())) {
                return ThirdAuthResultDto.error("BIND", "BINDEXIST", "您已绑定该账号");
            } else {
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
        UserInfo userInfo = thirdPartyLogin(state.getAuthType(), thirdUser.getOpenId(),
            state.getTopUnit(), state.getApplicationId(), httpRequest);

        if (userInfo == null) {
            return ThirdAuthResultDto.error("LOGIN", "ERROR", "登录失败，用户不存在或已禁用");
        }

        ThirdAuthResultDto result = ThirdAuthResultDto.success("LOGIN", "登录成功");
        result.setUserInfo(userInfo.toJsonWithoutSensitive());
        result.setRedirectUri(state.getRedirectUri());
        return result;
    }

    /**
     * 获取第三方用户信息
     * 注意：实际实现需要调用各平台的API，这里提供框架代码
     */
    private ThirdUserInfoDto fetchThirdUserInfo(String platform, String code) {
        // TODO: 实现各平台的用户信息获取
        // 这里需要：
        // 1. 用code换取access_token
        // 2. 用access_token获取用户信息
        // 各平台API不同，需要分别实现

        logger.info("获取第三方用户信息, platform={}, code={}", platform, code);

        // 暂时返回null，实际使用时需要实现
        // 可以通过RestTemplate或WebClient调用第三方API
        return null;
    }

    @Override
    public boolean bindThirdAccount(String userCode, BindThirdAccountDto bindDto) {
        // 验证临时令牌
        ThirdAuthState state = thirdAuthStateDao.getValidState(bindDto.getTempToken());
        if (state == null || !"C".equals(state.getAuthStatus())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "临时令牌无效或已过期");
        }

        // 验证平台类型
        if (!bindDto.getPlatform().equals(state.getAuthType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "平台类型不匹配");
        }

        // 检查是否已被绑定
        if (userBindInfoDao.isAlreadyBound(state.getAuthType(), state.getThirdUserId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "该第三方账号已被绑定");
        }

        // 执行绑定
        UserBindInfo bindInfo = new UserBindInfo();
        bindInfo.setUserCode(userCode);
        bindInfo.setInfoType(state.getAuthType());
        bindInfo.setBindId(state.getThirdUserId());
        bindInfo.setBindTime(DatetimeOpt.currentUtilDate());
        userBindInfoDao.mergeObject(bindInfo);

        return true;
    }

    @Override
    public boolean unbindThirdAccount(String userCode, String platform) {
        if (!SUPPORTED_PLATFORMS.contains(platform)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "不支持的平台类型");
        }

        userBindInfoDao.deleteObjectsByProperties(
            com.centit.support.algorithm.CollectionsOpt.createHashMap(
                "userCode", userCode,
                "infoType", platform
            )
        );
        return true;
    }

    @Override
    public List<UserBindInfo> listUserThirdBindings(String userCode) {
        return userBindInfoDao.listThirdBindings(userCode);
    }

    @Override
    public UserInfo thirdPartyLogin(String platform, String thirdUserId,
                                    String topUnit, String applicationId,
                                    HttpServletRequest httpRequest) {
        // 查询绑定关系
        UserBindInfo bindInfo = userBindInfoDao.getByBindId(platform, thirdUserId);
        if (bindInfo == null) {
            return null;
        }

        // 查询用户信息
        UserInfo userInfo = userInfoDao.getObjectById(bindInfo.getUserCode());
        if (userInfo == null || "F".equals(userInfo.getUserStatus())) {
            return null;
        }

        // 创建登录信息
        LoginInfo loginInfo = new LoginInfo();
        loginInfo.setUserCode(userInfo.getUserCode());
        loginInfo.setLoginSource("WEB");
        loginInfo.setLoginType("T"); // 第三方登录
        loginInfo.setAuthLevel(1);
        loginInfo.setAutoLogin(false);
        loginInfo.setLoginIp(getClientIp(httpRequest));
        loginInfo.setTopUnit(topUnit);
        loginInfo.setApplicationId(applicationId);
        loginInfoDao.saveLoginInfo(loginInfo);

        // 设置Session
        SessionDataUtils.setSessionUser(httpRequest, userInfo);
        SessionDataUtils.setSessionLoginInfo(httpRequest, loginInfo);

        return userInfo;
    }

    // ========== 扫码登录相关 ==========

    @Override
    public QrCodeLoginDto generateQrCode() {
        String qrToken = UuidOpt.getUuidAsString22();

        // 获取二维码过期时间配置
        int expireMinutes = 3;
        if (thirdAuthProperties.getQrcode() != null && thirdAuthProperties.getQrcode().getExpireMinutes() > 0) {
            expireMinutes = thirdAuthProperties.getQrcode().getExpireMinutes();
        }

        // 创建扫码状态
        ThirdAuthState state = new ThirdAuthState();
        state.setStateId(qrToken);
        state.setAuthType("SCAN");
        state.setAuthAction("LOGIN");
        state.setAuthStatus("P"); // 待扫描
        state.setClientType("WEB");
        state.setCreateTime(DatetimeOpt.currentUtilDate());
        state.setExpireTime(DatetimeOpt.addMinutes(DatetimeOpt.currentUtilDate(), expireMinutes));
        thirdAuthStateDao.saveNewObject(state);

        // 构建二维码内容
        String qrCodeBaseUrl = thirdAuthProperties.getQrcode() != null ? thirdAuthProperties.getQrcode().getBaseUrl() : null;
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
    public QrCodeLoginDto checkQrCodeStatus(String qrToken) {
        ThirdAuthState state = thirdAuthStateDao.getObjectById(qrToken);
        if (state == null) {
            QrCodeLoginDto dto = new QrCodeLoginDto();
            dto.setQrToken(qrToken);
            dto.setStatus("EXPIRED");
            return dto;
        }

        // 检查是否过期
        if (state.getExpireTime().before(new Date())) {
            QrCodeLoginDto dto = new QrCodeLoginDto();
            dto.setQrToken(qrToken);
            dto.setStatus("EXPIRED");
            return dto;
        }

        QrCodeLoginDto dto = new QrCodeLoginDto();
        dto.setQrToken(qrToken);
        dto.setExpireTime(state.getExpireTime().getTime());

        switch (state.getAuthStatus()) {
            case "P":
                dto.setStatus("PENDING");
                break;
            case "S":
                dto.setStatus("SCANNED");
                // 获取扫码用户名称
                if (StringUtils.isNotBlank(state.getUserCode())) {
                    UserInfo user = userInfoDao.getObjectById(state.getUserCode());
                    if (user != null) {
                        dto.setScannedUserName(user.getUserName());
                    }
                }
                break;
            case "C":
                dto.setStatus("CONFIRMED");
                // 获取用户信息
                if (StringUtils.isNotBlank(state.getUserCode())) {
                    UserInfo user = userInfoDao.getObjectById(state.getUserCode());
                    if (user != null) {
                        dto.setUserInfo(user.toJsonWithoutSensitive());
                    }
                }
                break;
            case "F":
                dto.setStatus("CANCELLED");
                break;
            default:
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
        thirdAuthStateDao.updateScanStatus(qrToken, "S", userCode);
        return true;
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
        thirdAuthStateDao.updateStatus(qrToken, "C");
        return true;
    }

    @Override
    public boolean cancelQrCodeLogin(String qrToken) {
        ThirdAuthState state = thirdAuthStateDao.getValidState(qrToken);
        if (state == null || !"SCAN".equals(state.getAuthType())) {
            return false;
        }

        // 更新为已取消状态
        thirdAuthStateDao.updateStatus(qrToken, "F");
        return true;
    }

    @Override
    public UserInfo completeQrCodeLogin(String qrToken, HttpServletRequest httpRequest) {
        ThirdAuthState state = thirdAuthStateDao.getObjectById(qrToken);
        if (state == null || !"SCAN".equals(state.getAuthType()) || !"C".equals(state.getAuthStatus())) {
            return null;
        }

        // 获取用户信息
        UserInfo userInfo = userInfoDao.getObjectById(state.getUserCode());
        if (userInfo == null || "F".equals(userInfo.getUserStatus())) {
            return null;
        }

        // 创建登录信息
        LoginInfo loginInfo = new LoginInfo();
        loginInfo.setUserCode(userInfo.getUserCode());
        loginInfo.setLoginSource("WEB");
        loginInfo.setLoginType("T"); // 扫码登录也算第三方登录
        loginInfo.setAuthLevel(2); // 设备认证级别
        loginInfo.setAutoLogin(false);
        loginInfo.setLoginIp(getClientIp(httpRequest));
        loginInfo.setTopUnit(state.getTopUnit());
        loginInfo.setApplicationId(state.getApplicationId());
        loginInfoDao.saveLoginInfo(loginInfo);

        // 设置Session
        SessionDataUtils.setSessionUser(httpRequest, userInfo);
        SessionDataUtils.setSessionLoginInfo(httpRequest, loginInfo);

        // 删除已使用的state
        thirdAuthStateDao.deleteObjectById(qrToken);

        return userInfo;
    }

    private String getClientIp(HttpServletRequest request) {
        String ip = request.getHeader("X-Forwarded-For");
        if (StringUtils.isBlank(ip) || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getHeader("X-Real-IP");
        }
        if (StringUtils.isBlank(ip) || "unknown".equalsIgnoreCase(ip)) {
            ip = request.getRemoteAddr();
        }
        // 多个代理时取第一个
        if (ip != null && ip.contains(",")) {
            ip = ip.split(",")[0].trim();
        }
        return ip;
    }
}
