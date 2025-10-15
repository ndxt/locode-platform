package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSON;
import com.aliyun.dysmsapi20170525.Client;
import com.aliyun.dysmsapi20170525.models.SendSmsRequest;
import com.aliyun.dysmsapi20170525.models.SendSmsResponseBody;
import com.aliyun.teaopenapi.models.Config;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.image.CaptchaImageUtil;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.VerifyCodeDao;
import net.locode.platform.system.dto.UserInfoDto;
import net.locode.platform.system.dto.VerifyCodeDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.VerifyCode;
import net.locode.platform.system.service.CodeVerifyManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.mail.EmailException;
import org.apache.commons.mail.MultiPartEmail;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

@Service
@Transactional
@Slf4j(topic = "codeVerify")
public class CodeVerifyManagerImpl implements CodeVerifyManager {

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private VerifyCodeDao verifyCodeDao;

    @Autowired
    private UserInfoDao userInfoDao;

    private Client aliyunSmsClient = null;
    private Client fetchAliyunSmsClient() throws Exception {
        if(aliyunSmsClient==null) {
            Config config = new Config()
                    // 您的AccessKey ID
                    .setAccessKeyId(SecurityOptUtils.decodeSecurityString(
                            applicationProperties.getAliyunService().getAccessKey()))
                    // 您的AccessKey Secret
                    .setAccessKeySecret(SecurityOptUtils.decodeSecurityString(
                            applicationProperties.getAliyunService().getAccessSecret()));
            // 访问的域名
            config.endpoint = "dysmsapi.aliyuncs.com";

            aliyunSmsClient = new Client(config);
        }
        return aliyunSmsClient;
    }

    private String sendSmsCode(String mobile, String code, String signName, String templateCode) throws Exception{
        VerifyCode verifyCode = new VerifyCode();
        verifyCode.setVerifyId(mobile);
        verifyCode.setRandCode(code);
        verifyCode.setSendParams(JSON.toJSONString(CollectionsOpt.createHashMap("code", code)));

        Client client = this.fetchAliyunSmsClient();

        SendSmsRequest sendSmsRequest = new SendSmsRequest()
                .setSignName(signName)
                .setTemplateCode(templateCode)
                .setPhoneNumbers(mobile)
                .setTemplateParam(verifyCode.getSendParams());
        // 复制代码运行请自行打印 API 的返回值
        SendSmsResponseBody result = client.sendSms(sendSmsRequest).getBody();

        verifyCode.setSendTime(DatetimeOpt.currentUtilDate());
        verifyCodeDao.saveVerifyCode(verifyCode);
        return result.getCode().equals("OK")?"OK":result.getMessage();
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

    @Override
    public ResponseData sendRegisterSmsCode(String mobile, String code) {
        try {
            String str =  this.sendSmsCode(mobile, code, applicationProperties.getAliyunService().getSmsSignature(),
                    applicationProperties.getAliyunService().getSmsTemplate().getRegister());
            if("OK".equals(str)){
                return ResponseData.makeSuccessResponse();
            }
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED , str);
        } catch (Exception e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_ERROR , e.getMessage());
        }
    }

    @Override
    public ResponseData sendConfirmationSmsCode(String mobile, String code) {
        try {
            String str = this.sendSmsCode(mobile, code, applicationProperties.getAliyunService().getSmsSignature(),
                    applicationProperties.getAliyunService().getSmsTemplate().getValidate());
            if("OK".equals(str)){
                return ResponseData.makeSuccessResponse();
            }
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED , str);
        } catch (Exception e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_ERROR , e.getMessage());
        }
    }

    private String sendEmail(String mailTo,
                          String msgSubject, String msgContent) {
        try {
            MultiPartEmail multMail = new MultiPartEmail();
            // SMTP
            multMail.setHostName(applicationProperties.getEmailService().getSmtpHost());
            multMail.setSmtpPort(applicationProperties.getEmailService().getSmtpPort());
            // 需要提供公用的邮件用户名和密码
            String sendFrom = SecurityOptUtils.decodeSecurityString(
                    applicationProperties.getEmailService().getSmtpUser());
            multMail.setAuthentication(sendFrom,
                    SecurityOptUtils.decodeSecurityString(
                            applicationProperties.getEmailService().getSmtpPassword()));
            //multMail.setFrom(CodeRepositoryUtil.getRight("SysMail", "admin_email"));
            multMail.setFrom(sendFrom);
            multMail.addTo(mailTo);
            multMail.setCharset("utf-8");
            multMail.setSubject(msgSubject);
            msgContent = msgContent.trim();
            if (msgContent.endsWith("</html>") || msgContent.endsWith("</HTML>")) {
                multMail.addPart(msgContent, "text/html;charset=utf-8");
            } else {
                multMail.setContent(msgContent, "text/plain;charset=gb2312");
            }
            multMail.send();
            return  "OK";
        } catch (EmailException e) {
            log.error("邮件发送失败", e);
            return e.getMessage();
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
        String str = sendEmail(email, subject, message);

        if ("OK".equals(str)) {
            return ResponseData.makeSuccessResponse();
        }
        return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED, str);
    }

    @Override
    public ResponseData sendRegisterEmailCode(String email, String code) {
        return sendEmailVerificationCode(email, code, "编程爱好者用户注册验证码");
    }

    @Override
    public ResponseData sendConfirmationEmailCode(String email, String code) {
        return sendEmailVerificationCode(email, code, "编程爱好者身份确认验证码");
    }

    private void checkCurrentSession(String userCode, UserInfo currentUser) {
        if(currentUser==null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "用户未登录！");
        }

        if(!StringUtils.equals(currentUser.getUserCode(), userCode)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "用户只能操作自己的账户！");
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
            } else if ("E".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(userInfo.getEmailNo())){
                return sendConfirmationEmailCode(userInfo.getEmailNo(),
                        createVerifyCode(6, true));
            }
        } else if("C".equals(verifyCode.getVerifyType())){ // 更改手机或者邮箱
            checkCurrentSession(verifyCode.getUserCode(), currentUser);
            if("P".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getPhoneNumber())){
                return sendConfirmationSmsCode(verifyCode.getPhoneNumber(),
                        createVerifyCode(6, true));
            } else if ("E".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getEmailNo())){
                return sendConfirmationEmailCode(verifyCode.getEmailNo(),
                        createVerifyCode(6, true));
            }
        } else if("F".equals(verifyCode.getVerifyType())){ // 找回密码
            if("P".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getPhoneNumber())){
                UserInfo userInfo = userInfoDao.getUserByPhoneNumber(verifyCode.getPhoneNumber());
                if(userInfo == null) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            "没有关联"+ verifyCode.getPhoneNumber() + "的注册用户，请检查！");
                }
                return sendConfirmationSmsCode(verifyCode.getPhoneNumber(),
                        createVerifyCode(6, true));
            } else if ("E".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getEmailNo())){
                UserInfo userInfo = userInfoDao.getUserByEmailNo(verifyCode.getEmailNo());
                if(userInfo == null) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            "没有关联"+ verifyCode.getEmailNo() + "的注册用户，请检查！");
                }
                return sendConfirmationEmailCode(verifyCode.getEmailNo(),
                        createVerifyCode(6, true));
            }
        } else if("R".equals(verifyCode.getVerifyType())){ // 注册
            if("P".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getPhoneNumber())){
                UserInfo userInfo = userInfoDao.getUserByPhoneNumber(verifyCode.getPhoneNumber());
                if(userInfo != null) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            "已经有关联"+ verifyCode.getPhoneNumber() + "的注册用户，请检查！");
                }
                return sendRegisterSmsCode(verifyCode.getPhoneNumber(),
                        createVerifyCode(6, true));
            } else if ("E".equals(verifyCode.getVerifyChannel()) && StringUtils.isNotBlank(verifyCode.getEmailNo())){
                UserInfo userInfo = userInfoDao.getUserByEmailNo(verifyCode.getEmailNo());
                if(userInfo != null) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            "已经有关联"+ verifyCode.getEmailNo() + "的注册用户，请检查！");
                }
                return sendRegisterEmailCode(verifyCode.getEmailNo(),
                        createVerifyCode(6, true));
            }
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "前端传递的信息不完整，请检查！");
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
                        "验证码校验失败，请检查！");
            }
        } else if ("E".equals(userInfo.getVerifyChannel())){
            String emailNo;
            if(useDBInfo){
                UserInfo currentUser = userInfoDao.getUserByCode(userInfo.getUserCode());
                emailNo = currentUser.getEmailNo();
            } else {
                emailNo = userInfo.getEmailNo();
            }
            if(!checkVerifyCode(emailNo, userInfo.getVerifyCode())){
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        "验证码校验失败，请检查！");
            }
        } else {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "表单信息不完整，请检查！");
        }
    }
}
