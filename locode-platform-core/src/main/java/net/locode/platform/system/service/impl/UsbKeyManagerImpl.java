package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.config.OnUsbKeyEnabledCondition;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.system.auth.UsbKeyAuthenticationMethod;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.UserBindInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.LoginContext;
import net.locode.platform.system.dto.UsbKeyBindDto;
import net.locode.platform.system.dto.UsbKeyLoginCredential;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UsbKeyManager;
import net.locode.platform.system.service.UserAuthManager;
import net.locode.platform.system.utils.LoginSessionHelper;
import net.locode.platform.system.utils.UsbKeySignatureUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Conditional;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;

/**
 * USBKey 认证服务实现。
 * <p>
 * UKey 绑定信息复用 {@link UserBindInfo}（infoType=UK）：bindId 存 UKey 设备/证书序列号，
 * publicKey 存 Base64 公钥。签名算法走配置，不在每条绑定中存储。
 * <p>
 * 仅当 auth.usb-key.enabled=true 时注册。
 */
@Service("usbKeyManager")
@Conditional(OnUsbKeyEnabledCondition.class)
@Transactional
public class UsbKeyManagerImpl implements UsbKeyManager {

    private static final Logger logger = LoggerFactory.getLogger(UsbKeyManagerImpl.class);

    private static final String CHALLENGE_KEY_PREFIX = "usbkey:challenge:";

    private static final SecureRandom RANDOM = new SecureRandom();

    @Autowired
    private UserBindInfoDao userBindInfoDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private UserAuthManager userAuthManager;

    @Autowired
    private SessionDataManager sessionDataManager;

    @Autowired
    private LoginInfoDao loginInfoDao;

    @Autowired
    private AuthProperties authProperties;

    @Autowired
    @Qualifier("cacheRedisTemplate")
    private StringRedisTemplate cacheRedisTemplate;

    @Override
    public String generateChallenge(String userIdentifier) {
        if (StringUtils.isBlank(userIdentifier)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.user_code_required"));
        }
        UserInfo userInfo = resolveUser(userIdentifier);
        if (userInfo == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.user_not_exist"));
        }

        byte[] nonceBytes = new byte[32];
        RANDOM.nextBytes(nonceBytes);
        String nonce = Base64.getEncoder().encodeToString(nonceBytes);

        cacheRedisTemplate.opsForValue().set(
                CHALLENGE_KEY_PREFIX + userInfo.getUserCode(), nonce,
                Duration.ofSeconds(Math.max(1, authProperties.getUsbKey().getChallengeExpireSeconds())));
        return nonce;
    }

    @Override
    public UserInfo validateUsbKeyCredential(UsbKeyLoginCredential credential) {
        if (credential == null || StringUtils.isBlank(credential.getUserCode())) {
            throw new ObjectException(I18nSupport.getMessage("error.611.user_code_required"));
        }
        UserInfo userInfo = resolveUser(credential.getUserCode());
        if (userInfo == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.user_not_exist"));
        }
        if (ConstValueRepo.DATA_VALID_STATUS_FALSE.equals(userInfo.getUserStatus())) {
            throw new ObjectException(I18nSupport.getMessage("error.611.user_deregistered"));
        }

        String userCode = userInfo.getUserCode();
        // 先读取而不消费，避免错误签名或未绑定用户可以消耗合法挑战码。
        String challengeKey = CHALLENGE_KEY_PREFIX + userCode;
        String storedNonce = cacheRedisTemplate.opsForValue().get(challengeKey);
        if (StringUtils.isBlank(storedNonce)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.usbkey_challenge_expired"));
        }
        // 客户端回传的 nonce 必须与服务端下发的一致
        if (!storedNonce.equals(credential.getNonce())) {
            throw new ObjectException(I18nSupport.getMessage("error.611.usbkey_challenge_expired"));
        }

        UserBindInfo bindInfo = userBindInfoDao.getByUserCodeAndInfoType(
                userCode, ConstValueRepo.USER_BIND_INFO_TYPE_USB_KEY);
        if (bindInfo == null || StringUtils.isBlank(bindInfo.getPublicKey())) {
            throw new ObjectException(I18nSupport.getMessage("error.611.usbkey_not_bound"));
        }

        boolean valid = UsbKeySignatureUtils.verify(
                authProperties.getUsbKey().getDefaultAlgorithm(), bindInfo.getPublicKey(),
                storedNonce.getBytes(StandardCharsets.UTF_8), credential.getSignature());
        if (!valid) {
            throw new ObjectException(I18nSupport.getMessage("error.611.usbkey_signature_invalid"));
        }
        // 验签成功后再原子消费；并发请求中只有一个请求能取到挑战码。
        String consumedNonce = cacheRedisTemplate.opsForValue().getAndDelete(challengeKey);
        if (!Strings.CS.equals(storedNonce, consumedNonce)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.usbkey_challenge_expired"));
        }
        return userInfo;
    }

    @Override
    public UserInfo usbKeyLogin(UsbKeyLoginCredential credential, HttpServletRequest request) {
        UserInfo userInfo = validateUsbKeyCredential(credential);
        LoginContext ctx = LoginContext.builder()
                .loginSource("USB_KEY")
                .autoLogin(false)
                .topUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)
                .applicationId(null)
                .methodCode(ConstValueRepo.USER_LOGIN_TYPE_USB_KEY)
                .authLevel(authProperties.getUsbKey().getAuthLevel())
                .build();
        return LoginSessionHelper.completeLogin(request, userInfo, ctx, sessionDataManager, loginInfoDao);
    }

    @Override
    public void bindUsbKey(String userCode, UsbKeyBindDto bindDto) {
        if (StringUtils.isBlank(userCode)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.user_code_required"));
        }
        if (bindDto == null || StringUtils.isBlank(bindDto.getPublicKey())) {
            throw new ObjectException(I18nSupport.getMessage("error.611.usbkey_publickey_required"));
        }
        // 一个用户同一时间绑定一把 UKey：存在则覆盖
        UserBindInfo bindInfo = userBindInfoDao.getByUserCodeAndInfoType(
                userCode, ConstValueRepo.USER_BIND_INFO_TYPE_USB_KEY);
        if (bindInfo == null) {
            bindInfo = new UserBindInfo();
            bindInfo.setUserCode(userCode);
            bindInfo.setInfoType(ConstValueRepo.USER_BIND_INFO_TYPE_USB_KEY);
        }
        bindInfo.setBindId(bindDto.getKeySerial());
        bindInfo.setPublicKey(bindDto.getPublicKey());
        bindInfo.setBindTime(DatetimeOpt.currentUtilDate());
        userBindInfoDao.mergeObject(bindInfo);
        logger.info("用户绑定USBKey, userCode={}, keySerial={}", userCode, bindDto.getKeySerial());
    }

    @Override
    public void unbindUsbKey(String userCode) {
        UserBindInfo bindInfo = userBindInfoDao.getByUserCodeAndInfoType(
                userCode, ConstValueRepo.USER_BIND_INFO_TYPE_USB_KEY);
        if (bindInfo != null) {
            userBindInfoDao.deleteObject(bindInfo);
            logger.info("用户解绑USBKey, userCode={}", userCode);
        }
    }

    @Override
    public UserBindInfo getUsbKeyBinding(String userCode) {
        return userBindInfoDao.getByUserCodeAndInfoType(
                userCode, ConstValueRepo.USER_BIND_INFO_TYPE_USB_KEY);
    }

    /**
     * 解析用户标识（userCode / loginName / 手机号 / 邮箱）为 UserInfo。
     */
    private UserInfo resolveUser(String identifier) {
        if (StringUtils.isBlank(identifier)) {
            return null;
        }
        UserInfo userInfo = userAuthManager.fetchLoginUser(identifier);
        if (userInfo != null) {
            return userInfo;
        }
        return userInfoDao.getObjectById(identifier);
    }
}
