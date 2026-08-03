package net.locode.platform.system.service.impl;


import com.alibaba.fastjson2.JSON;
import com.aliyun.auth.credentials.Credential;
import com.aliyun.auth.credentials.provider.StaticCredentialProvider;
import com.aliyun.sdk.service.dysmsapi20170525.AsyncClient;
import com.aliyun.sdk.service.dysmsapi20170525.models.SendSmsRequest;
import com.aliyun.sdk.service.dysmsapi20170525.models.SendSmsResponseBody;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.image.CaptchaImageUtil;
import com.centit.support.security.SecurityOptUtils;
import darabonba.core.client.ClientOverrideConfiguration;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.EmailMessageSender;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.VerifyCodeDao;
import net.locode.platform.system.dto.UserInfoDto;
import net.locode.platform.system.dto.VerifyCodeDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.VerifyCode;
import net.locode.platform.system.service.CodeVerifyManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
@Slf4j(topic = "codeVerifyManager")
public class CodeVerifyManagerImpl implements CodeVerifyManager {

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private VerifyCodeDao verifyCodeDao;

    @Autowired
    private UserInfoDao userInfoDao;

    private StaticCredentialProvider credentialProvider = null;
    private AsyncClient createAliyunSmsClient(){
        if(credentialProvider==null) {
            // Configure Credentials authentication information, including ak, secret, token
            credentialProvider = StaticCredentialProvider.create(Credential.builder()
                    .accessKeyId(SecurityOptUtils.decodeSecurityString(
                            applicationProperties.getAliyunSmsService().getAccessKey()))
                    .accessKeySecret(SecurityOptUtils.decodeSecurityString(
                            applicationProperties.getAliyunSmsService().getAccessSecret()))
                    //.securityToken("<your-token>") // use STS token
                    .build());
        }
        // Configure the Client
        return AsyncClient.builder()
                .region(applicationProperties.getAliyunSmsService().getRegion()) // Region ID
                //.httpClient(httpClient) // Use the configured HttpClient, otherwise use the default HttpClient (Apache HttpClient)
                .credentialsProvider(credentialProvider)
                //.serviceConfiguration(Configuration.create()) // Service-level configuration
                // Client-level configuration rewrite, can set Endpoint, Http request parameters, etc.
                .overrideConfiguration(
                        ClientOverrideConfiguration.create()
                                .setEndpointOverride(applicationProperties.getAliyunSmsService().getEndpoint())//"dysmsapi.aliyuncs.com"
                        //.setConnectTimeout(Duration.ofSeconds(30))
                )
                .build();
    }

    private String sendSmsCode(String mobile, String code, String signName, String templateCode) throws Exception{
        VerifyCode verifyCode = new VerifyCode();
        verifyCode.setVerifyId(mobile);
        verifyCode.setRandCode(code);
        verifyCode.setSendParams(JSON.toJSONString(CollectionsOpt.createHashMap("code", code)));

        try (AsyncClient client = this.createAliyunSmsClient()) {
            SendSmsRequest sendSmsRequest = SendSmsRequest.builder()
                    .signName(signName)
                    .templateCode(templateCode)
                    .phoneNumbers(mobile)
                    .templateParam(verifyCode.getSendParams()).build();
            // 复制代码运行请自行打印 API 的返回值
            SendSmsResponseBody result = client.sendSms(sendSmsRequest).get().getBody();

            if(result == null) {
                log.error("阿里云短信发送失败，返回体为空。mobile={}, signName={}, templateCode={}, endpoint={}, region={}",
                        maskMobile(mobile), signName, templateCode,
                        applicationProperties.getAliyunSmsService().getEndpoint(),
                        applicationProperties.getAliyunSmsService().getRegion());
                return "阿里云短信发送失败，返回体为空";
            }
            if(!Strings.CS.equals(result.getCode(), "OK")) {
                log.error("阿里云短信发送失败。mobile={}, signName={}, templateCode={}, code={}, message={}, requestId={}, bizId={}",
                        maskMobile(mobile), signName, templateCode, result.getCode(), result.getMessage(),
                        result.getRequestId(), result.getBizId());
                return result.getMessage();
            }

            verifyCode.setSendTime(DatetimeOpt.currentUtilDate());
            verifyCodeDao.saveVerifyCode(verifyCode);
            return "OK";
        } catch (Exception e) {
            log.error("调用阿里云短信接口异常。mobile={}, signName={}, templateCode={}, endpoint={}, region={}, accessKeyConfigured={}, accessSecretConfigured={}, accessSecretUnresolved={}",
                    maskMobile(mobile), signName, templateCode,
                    applicationProperties.getAliyunSmsService().getEndpoint(),
                    applicationProperties.getAliyunSmsService().getRegion(),
                    hasConfiguredValue(applicationProperties.getAliyunSmsService().getAccessKey()),
                    hasConfiguredValue(applicationProperties.getAliyunSmsService().getAccessSecret()),
                    isUnresolvedPlaceholder(applicationProperties.getAliyunSmsService().getAccessSecret()), e);
            throw new ObjectException(I18nSupport.getMessage("error.704.sms_send_fail"), e);
        }
    }

    private String maskMobile(String mobile) {
        if(StringUtils.length(mobile) <= 7) {
            return "****";
        }
        return StringUtils.left(mobile, 3) + "****" + StringUtils.right(mobile, 4);
    }

    private boolean hasConfiguredValue(String value) {
        return StringUtils.isNotBlank(value) && !isUnresolvedPlaceholder(value);
    }

    private boolean isUnresolvedPlaceholder(String value) {
        return Strings.CS.startsWith(value, "${") && Strings.CS.endsWith(value, "}");
    }

    private String createVerifyCode(int length, boolean numberOnly) {
        if(numberOnly)
            return CaptchaImageUtil.getRandomNumber(length);
        return CaptchaImageUtil.getRandomString(length);
    }

    private boolean checkVerifyCode(String id, String code){
        VerifyCode verifyCode = verifyCodeDao.getVerifyCode(id);
        return verifyCode != null && verifyCode.getRandCode().equals(code) &&
                verifyCode.getSendTime().after(DatetimeOpt.addMinutes(DatetimeOpt.currentUtilDate(), -10));
    }

    private ResponseData sendRegisterSmsCode(String mobile, String code) {
        try {
            String str =  this.sendSmsCode(mobile, code, applicationProperties.getAliyunSmsService().getSmsSignature(),
                    applicationProperties.getAliyunSmsService().getSmsTemplate().getRegister());
            if("OK".equals(str)){
                return ResponseData.makeSuccessResponse();
            }
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED , str);
        } catch (Exception e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_ERROR , e.getMessage());
        }
    }

    private ResponseData sendConfirmationSmsCode(String mobile, String code) {
        try {
            String str = this.sendSmsCode(mobile, code, applicationProperties.getAliyunSmsService().getSmsSignature(),
                    applicationProperties.getAliyunSmsService().getSmsTemplate().getValidate());
            if("OK".equals(str)){
                return ResponseData.makeSuccessResponse();
            }
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED , str);
        } catch (Exception e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_ERROR , e.getMessage());
        }
    }

    private ResponseData sendEmailVerificationCode(String email, String code, String subject) {
        String message = "您的验证码为:" + code + "，该码有效期为10分钟，有效期内可以多次输入!\n" +
                "Your verify code is :" + code + ", validity period is 10 minutes!";
        VerifyCode verifyCode = new VerifyCode();
        verifyCode.setVerifyId(email);
        verifyCode.setRandCode(code);
        verifyCode.setSendParams(JSON.toJSONString(CollectionsOpt.createHashMap("code", code, "subject", subject)));
        verifyCode.setSendTime(DatetimeOpt.currentUtilDate());
        verifyCodeDao.saveVerifyCode(verifyCode);
        try {
            String sendUser = SecurityOptUtils.decodeSecurityString(
                    applicationProperties.getEmailService().getSmtpUser());
            EmailMessageSender.sendEmail(applicationProperties.getEmailService().getSmtpHost(),
                    applicationProperties.getEmailService().getSmtpPort(),
                    sendUser,
                    SecurityOptUtils.decodeSecurityString(
                            applicationProperties.getEmailService().getSmtpPassword()),
                    email, sendUser, subject, message);
            return ResponseData.makeSuccessResponse();
        } catch (Exception e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
        }

    }

    private ResponseData sendRegisterEmailCode(String email, String code) {
        return sendEmailVerificationCode(email, code, "乐扣研发平台用户注册验证码");
    }

    private ResponseData sendConfirmationEmailCode(String email, String code) {
        return sendEmailVerificationCode(email, code, "乐扣研发平台身份确认验证码");
    }

    private void checkCurrentSession(String userCode, UserInfo currentUser) {
        if(currentUser==null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.302.user_not_login"));
        }

        if(!Strings.CS.equals(currentUser.getUserCode(), userCode)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.403.can_only_operate_own_account"));
        }
    }

    @Override
    public ResponseData sendVerifyCode(VerifyCodeDto verifyCode,  UserInfo currentUser) {
        if("V".equals(verifyCode.getVerifyType())){ // 验证用户合法性
            //检查用户
            checkCurrentSession(verifyCode.getUserCode(), currentUser);
            UserInfo userInfo = userInfoDao.getUserByCode(verifyCode.getUserCode());
            if("P".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(userInfo.getPhoneNumber())){
                return sendConfirmationSmsCode(userInfo.getPhoneNumber(),
                        createVerifyCode(6, true));
            } else if ("E".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(userInfo.getEmailId())){
                return sendConfirmationEmailCode(userInfo.getEmailId(),
                        createVerifyCode(6, true));
            }
        } else if("C".equals(verifyCode.getVerifyType())){ // 更改手机或者邮箱
            checkCurrentSession(verifyCode.getUserCode(), currentUser);
            if("P".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getPhoneNumber())){
                return sendConfirmationSmsCode(verifyCode.getPhoneNumber(),
                        createVerifyCode(6, true));
            } else if ("E".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getEmailId())){
                return sendConfirmationEmailCode(verifyCode.getEmailId(),
                        createVerifyCode(6, true));
            }
        } else if("F".equals(verifyCode.getVerifyType())){ // 找回密码
            if("P".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getPhoneNumber())){
                UserInfo userInfo = userInfoDao.getUserByPhoneNumber(verifyCode.getPhoneNumber());
                if(userInfo == null) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.no_user_for_phone", verifyCode.getPhoneNumber()));
                }
                return sendConfirmationSmsCode(verifyCode.getPhoneNumber(),
                        createVerifyCode(6, true));
            } else if ("E".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getEmailId())){
                UserInfo userInfo = userInfoDao.getUserByEmailId(verifyCode.getEmailId());
                if(userInfo == null) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.no_user_for_email", verifyCode.getEmailId()));
                }
                return sendConfirmationEmailCode(verifyCode.getEmailId(),
                        createVerifyCode(6, true));
            }
        } else if("R".equals(verifyCode.getVerifyType())){ // 注册
            if("P".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getPhoneNumber())){
                UserInfo userInfo = userInfoDao.getUserByPhoneNumber(verifyCode.getPhoneNumber());
                if(userInfo != null) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.phone_already_registered", verifyCode.getPhoneNumber()));
                }
                return sendRegisterSmsCode(verifyCode.getPhoneNumber(),
                        createVerifyCode(6, true));
            } else if ("E".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getEmailId())){
                UserInfo userInfo = userInfoDao.getUserByEmailId(verifyCode.getEmailId());
                if(userInfo != null) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.email_already_registered", verifyCode.getEmailId()));
                }
                return sendRegisterEmailCode(verifyCode.getEmailId(),
                        createVerifyCode(6, true));
            }
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.verify_request_incomplete"));
    }


    @Override
    public void checkVerifyCode(UserInfoDto userInfo, boolean useDBInfo) {
        //从数据库中获取 用户的手机号和email账号
        if("P".equals(userInfo.getVerifyChannel())){
            String phoneNumber;
            if(useDBInfo){
                UserInfo currentUser = userInfoDao.getUserByCode(userInfo.getUserCode());
                phoneNumber = currentUser.getPhoneNumber();
            } else {
                phoneNumber = userInfo.getPhoneNumber();
            }
            if(!checkVerifyCode(phoneNumber, userInfo.getVerifyCode())){
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.701.invalid_check_code"));
            }
        } else if ("E".equals(userInfo.getVerifyChannel())){
            String emailId;
            if(useDBInfo){
                UserInfo currentUser = userInfoDao.getUserByCode(userInfo.getUserCode());
                emailId = currentUser.getEmailId();
            } else {
                emailId = userInfo.getEmailId();
            }
            if(!checkVerifyCode(emailId, userInfo.getVerifyCode())){
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.701.invalid_check_code"));
            }
        } else {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.701.input_not_valid"));
        }
    }
}
